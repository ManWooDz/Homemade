import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const app = require("@babel/parser").parse(source, { sourceType: "module", plugins: ["jsx"] }).program.body
    .find(node => node.type === "FunctionDeclaration" && node.id.name === "App");

const defaults = { expiry_enabled: true, history_saved_enabled: true, favorite_added_enabled: true, expiry_lead_days: 3 };
const history = { id: 1, kind: "recipe_history_saved", read_at: null };
const favorite = { id: 2, kind: "recipe_favorite_added", read_at: null };
const expiry = { id: "expiry:3", kind: "expiry_summary", items: [{ id: 3, kind: "expiry_near", read_at: null }] };

async function notificationActions(apiFetch, previous = defaults) {
    const actions = ["applyNotificationPreferences", "loadNotificationPreferences", "saveNotificationPreferences", "enqueueNotification"];
    const declarations = app.body.body.flatMap(node => node.declarations || []);
    const callbacks = actions.map(name => {
        const declaration = declarations.find(node => node.id.name === name);
        assert.ok(declaration, `App should handle ${name}`);
        return `const ${source.slice(declaration.start, declaration.end)};`;
    });
    const { requestNotificationPreferences, allowsNotificationToast } = await import("../src/utils/notificationPreferences.js");
    const state = { queue: [history, favorite, expiry], syncs: 0 };
    const context = {
        apiFetch, requestNotificationPreferences, allowsNotificationToast,
        useCallback: callback => callback,
        user: { id: 1 }, notificationOwnerRef: { current: 1 },
        notificationPreferencesRef: { current: previous }, notificationPreferenceSaveRef: { current: null },
        notificationSeenRef: { current: new Set(state.queue.flatMap(notice => notice.items?.map(item => item.id) ?? [notice.id])) },
        setToastQueue: update => { state.queue = update(state.queue); },
        syncNotifications: async () => { state.syncs++; },
    };
    const actionsFromApp = new Function(...Object.keys(context), `${callbacks.join("\n")} return { ${actions.join(", ")} };`)(...Object.values(context));
    return { ...actionsFromApp, state, owner: context.notificationOwnerRef };
}

const success = data => ({ ok: true, json: async () => ({ status: "success", data }) });

test("saving preferences removes active and queued toasts and suppresses late responses for disabled groups", async () => {
    const updated = { expiry_enabled: false, history_saved_enabled: false, favorite_added_enabled: true, expiry_lead_days: 0 };
    const requests = [];
    const { state, saveNotificationPreferences, enqueueNotification } = await notificationActions(async (path, options) => {
        requests.push([path, options.method, options.headers["X-Homemade-Account"], JSON.parse(options.body)]);
        return success(updated);
    });
    await saveNotificationPreferences(updated);
    assert.deepEqual(requests, [["/api/notifications/preferences", "PUT", "1", updated]]);
    assert.deepEqual(state.queue, [favorite]);
    enqueueNotification({ ...history, id: 4 });
    enqueueNotification({ ...expiry, items: [{ ...expiry.items[0], id: 5 }] });
    enqueueNotification({ ...favorite, id: 6 });
    assert.deepEqual(state.queue.map(notice => notice.id), [2, 6]);
    assert.equal(state.syncs, 0);
});

test("loading persisted preferences and saving a changed enabled expiry window requests a foreground sync", async () => {
    const old = { ...defaults, expiry_enabled: false, favorite_added_enabled: false };
    let response = old;
    const { state, loadNotificationPreferences, saveNotificationPreferences, enqueueNotification } = await notificationActions(async (path, options) => {
        assert.equal(path, "/api/notifications/preferences");
        assert.equal(options.headers["X-Homemade-Account"], "1");
        return success(response);
    });
    assert.deepEqual(await loadNotificationPreferences(new AbortController().signal), old);
    enqueueNotification({ ...favorite, id: 7 });
    assert.deepEqual(state.queue, [history]);
    assert.equal(state.syncs, 0);
    response = { ...old, expiry_enabled: true };
    await saveNotificationPreferences(response);
    assert.equal(state.syncs, 1);
    response = { ...response, expiry_lead_days: 30 };
    await saveNotificationPreferences(response);
    assert.equal(state.syncs, 2);
    await saveNotificationPreferences(response);
    assert.equal(state.syncs, 2);
});

test("a failed save or a saved response from a previous account cannot change the current toast queue", async () => {
    const updated = { ...defaults, history_saved_enabled: false, expiry_lead_days: 0 };
    let release;
    let fail = true;
    const { state, owner, saveNotificationPreferences, enqueueNotification } = await notificationActions(async () => {
        if (fail) return { ok: false, json: async () => ({ detail: "invalid" }) };
        return new Promise(resolve => { release = resolve; });
    });
    await assert.rejects(saveNotificationPreferences(updated));
    enqueueNotification({ ...history, id: 4 });
    assert.deepEqual(state.queue.map(notice => notice.id), [1, 2, "expiry:3", 4]);
    fail = false;
    const pending = saveNotificationPreferences(updated);
    owner.current = 2;
    release(success(updated));
    await pending;
    assert.deepEqual(state.queue.map(notice => notice.id), [1, 2, "expiry:3", 4]);
    assert.equal(state.syncs, 0);
});
