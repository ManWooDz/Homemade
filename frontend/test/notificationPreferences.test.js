import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const app = require("@babel/parser").parse(source, { sourceType: "module", plugins: ["jsx"] }).program.body
    .find(node => node.type === "FunctionDeclaration" && node.id.name === "App");

const defaults = { expiry_enabled: true, history_saved_enabled: true, favorite_added_enabled: true, expiry_lead_days: 3 };
const expiry = { id: "expiry:3", items: [{ id: 3, kind: "expiry_near", read_at: null }] };

async function notificationActions(apiFetch, previous = defaults) {
    const actions = ["applyNotificationPreferences", "loadNotificationPreferences", "saveNotificationPreferences", "enqueueExpiryToast", "enqueueSuccessToast", "dismissToast"];
    const declarations = app.body.body.flatMap(node => node.declarations || []);
    const callbacks = actions.map(name => {
        const declaration = declarations.find(node => node.id.name === name);
        assert.ok(declaration, `App should handle ${name}`);
        return `const ${source.slice(declaration.start, declaration.end)};`;
    });
    const { requestNotificationPreferences } = await import("../src/utils/notificationPreferences.js");
    const state = { queue: [expiry], syncs: 0 };
    const context = {
        apiFetch, requestNotificationPreferences,
        useCallback: callback => callback,
        user: { id: 1 }, notificationOwnerRef: { current: 1 },
        notificationPreferencesRef: { current: previous }, notificationPreferenceSaveRef: { current: null },
        notificationSeenRef: { current: new Set([3]) },
        successToastId: { current: 0 },
        setToastQueue: update => { state.queue = typeof update === "function" ? update(state.queue) : update; },
        syncNotifications: async () => { state.syncs++; },
    };
    const actionsFromApp = new Function(...Object.keys(context), `${callbacks.join("\n")} return { ${actions.join(", ")} };`)(...Object.values(context));
    return { ...actionsFromApp, state, owner: context.notificationOwnerRef };
}

const success = data => ({ ok: true, json: async () => ({ status: "success", data }) });

test("success messages share the expiry FIFO and survive removing expiry reminders", async () => {
    const { state, enqueueSuccessToast, enqueueExpiryToast, dismissToast, applyNotificationPreferences } = await notificationActions();
    enqueueSuccessToast("Profile saved");
    enqueueExpiryToast([{ ...expiry.items[0], id: 4 }]);
    enqueueSuccessToast("Profile saved");
    assert.deepEqual(state.queue.map(notice => notice.id), ["expiry:3", "success:1", "expiry:4", "success:2"]);
    dismissToast("success:1");
    assert.equal(state.queue[0].id, "expiry:3");
    dismissToast("expiry:3");
    applyNotificationPreferences({ ...defaults, expiry_enabled: false });
    assert.deepEqual(state.queue.map(notice => notice.id), ["success:1", "success:2"]);
    dismissToast("success:1");
    assert.equal(state.queue[0].id, "success:2");
});

test("disabling expiry removes active and queued summaries and suppresses late responses", async () => {
    const updated = { expiry_enabled: false, history_saved_enabled: false, favorite_added_enabled: true, expiry_lead_days: 0 };
    const requests = [];
    const { state, saveNotificationPreferences, enqueueExpiryToast } = await notificationActions(async (path, options) => {
        requests.push([path, options.method, options.headers["X-Homemade-Account"], JSON.parse(options.body)]);
        return success(updated);
    });
    enqueueExpiryToast([{ ...expiry.items[0], id: 4 }]);
    assert.equal(state.queue.length, 2);
    await saveNotificationPreferences(updated);
    assert.deepEqual(requests, [["/api/notifications/preferences", "PUT", "1", updated]]);
    enqueueExpiryToast([{ ...expiry.items[0], id: 5 }]);
    assert.deepEqual(state.queue, []);
    assert.equal(state.syncs, 0);
});

test("loading persisted preferences and saving a changed enabled expiry window requests a foreground sync", async () => {
    const old = { ...defaults, expiry_enabled: false, favorite_added_enabled: false };
    let response = old;
    const { state, loadNotificationPreferences, saveNotificationPreferences, enqueueExpiryToast } = await notificationActions(async (path, options) => {
        assert.equal(path, "/api/notifications/preferences");
        assert.equal(options.headers["X-Homemade-Account"], "1");
        return success(response);
    });
    assert.deepEqual(await loadNotificationPreferences(new AbortController().signal), old);
    enqueueExpiryToast([{ ...expiry.items[0], id: 7 }]);
    assert.deepEqual(state.queue, []);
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
    const updated = { ...defaults, expiry_enabled: false, expiry_lead_days: 0 };
    let release;
    let fail = true;
    const { state, owner, saveNotificationPreferences, enqueueExpiryToast } = await notificationActions(async () => {
        if (fail) return { ok: false, json: async () => ({ detail: "invalid" }) };
        return new Promise(resolve => { release = resolve; });
    });
    await assert.rejects(saveNotificationPreferences(updated));
    enqueueExpiryToast([{ ...expiry.items[0], id: 4 }]);
    assert.deepEqual(state.queue.map(notice => notice.id), ["expiry:3", "expiry:4"]);
    fail = false;
    const pending = saveNotificationPreferences(updated);
    owner.current = 2;
    release(success(updated));
    await pending;
    assert.deepEqual(state.queue.map(notice => notice.id), ["expiry:3", "expiry:4"]);
    assert.equal(state.syncs, 0);
});
