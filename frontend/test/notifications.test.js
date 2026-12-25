import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { expiryEventText, expirySummaryParts, notificationDisplayKind, notificationTimestamp } from "../src/utils/notificationPresentation.js";
import { expiryInstant } from "../src/utils/expiry.js";
import { translate } from "../src/utils/translations.js";

const require = createRequire(import.meta.url);
const result = await build({
    stdin: { contents: 'export { default as Notifications } from "./src/pages/Notifications.jsx"; export { default as Bell } from "./src/components/NotificationBell.jsx"; export { default as Toast } from "./src/components/NotificationToast.jsx"; export { setLocale } from "./src/context/LocaleContext";', resolveDir: fileURLToPath(new URL("../", import.meta.url)), loader: "jsx" },
    bundle: true, write: false, platform: "node", format: "cjs", packages: "external", jsx: "automatic", loader: { ".png": "dataurl" },
    plugins: [{ name: "locale", setup(build) {
        build.onResolve({ filter: /\/context\/LocaleContext$/ }, () => ({ path: "locale", namespace: "test" }));
        build.onLoad({ filter: /.*/, namespace: "test" }, () => ({ contents: 'import { translate } from "./translations.js"; let locale="th"; export function setLocale(value){locale=value} export function useLocale(){return {locale,t:(text,values)=>translate(text,locale,values)}}', resolveDir: fileURLToPath(new URL("../src/utils/", import.meta.url)) }));
    } }],
});
const module = { exports: {} };
new Function("require", "module", "exports", result.outputFiles[0].text)(require, module, module.exports);
const { Notifications, Bell, Toast, setLocale } = module.exports;
const record = { id: 1, kind: "expiry_near", target_type: "ingredient", target_id: 1, payload: { name: "ไข่ไก่ขนาดใหญ่ที่บันทึกไว้สำหรับทำอาหารหลายมื้อ", expiry_date: "2026-10-18" }, created_at: "2026-10-15T03:00:00+00:00", read_at: null };
const reportResult = { ...record, kind: "recipe_report_result", target_type: "recipe_report",
    payload: { name: "Soup", outcome: "escalated", message: "We confirmed the issue." } };

const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const ast = require("@babel/parser").parse(appSource, { sourceType: "module", plugins: ["jsx"] });
const generateHandlers = [];
function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "JSXAttribute" && ["onGenerate", "onRecipeReady"].includes(node.name.name)) {
        generateHandlers.push({ name: node.name.name, handler: node.value.expression });
    }
    for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === "object") visit(value);
    }
}
visit(ast.program);
assert.equal(generateHandlers.length, 2);
const effectNodes = [];
function effects(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "CallExpression" && node.callee.name === "useEffect") effectNodes.push(node.arguments[0]);
    for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(effects);
        else if (value && typeof value === "object") effects(value);
    }
}
effects(ast.program);
const reconcileEffect = effectNodes.find(node => appSource.slice(node.start, node.end).includes("signature === notificationFridgeRef.current"));
test("authoritative ingredient refetch does not collapse notification pages when IDs and expiry dates match", () => {
    const signatureRef = { current: "1:2026-10-18:" };
    let checks = 0;
    const run = ingredients => new Function("userIngredients", "notificationFridgeRef", "setToastQueue", "syncNotifications", "expiryDeadlines", "expiryInstant", `return (${appSource.slice(reconcileEffect.start, reconcileEffect.end)})();`)(ingredients, signatureRef, update => update([]), async () => { checks++; }, { current: [] }, expiryInstant);
    run([{ id: 1, expiry_date: "2026-10-18", name: "Changed name" }]);
    assert.equal(checks, 0);
    run([{ id: 1, expiry_date: "2026-10-19" }]);
    assert.equal(checks, 1);
    run([]);
    assert.equal(checks, 2);
});
const appComponent = ast.program.body.find(node => node.type === "FunctionDeclaration" && node.id.name === "App");
test("a filtered inbox continues across nonmatching pages and resumes after its last match is read", () => {
    const declaration = name => appComponent.body.body.find(node => node.declarations?.some(item => item.id.name === name));
    const paging = appSource.slice(declaration("filteringInbox").start, declaration("loadMoreNotifications").end);
    const requests = [];
    const state = {
        currentView: "notifications", notificationTab: "unread", notificationKind: "recipe_favorite_added",
        notificationMatchGoal: 1, notificationCursor: 81, notificationItems: [{ id: 100, kind: "recipe_history_saved" }],
        notificationLoading: false, notificationPending: false, notificationError: "",
        useEffect: effect => effect(), notificationDisplayKind,
        loadNotifications: (tab, cursor) => requests.push([tab, cursor]),
        setNotificationMatchGoal: count => { state.notificationMatchGoal = count; },
    };
    const step = new Function(...Object.keys(state), `${paging}\nreturn loadMoreNotifications;`);
    const render = () => step(...Object.values(state));

    render();
    state.notificationCursor = 61;
    render();
    assert.deepEqual(requests, [["unread", 81], ["unread", 61]]);

    state.notificationItems.push({ id: 50, kind: "recipe_favorite_added" });
    state.notificationCursor = 41;
    const loadMore = render();
    assert.equal(requests.length, 2);
    loadMore();
    render();
    assert.deepEqual(requests.at(-1), ["unread", 41]);

    state.notificationLoading = true;
    render();
    state.notificationLoading = false;
    state.notificationError = "Network error";
    render();
    assert.equal(requests.length, 3);

    state.notificationError = "";
    state.notificationMatchGoal = 1;
    state.notificationItems = state.notificationItems.filter(item => item.id !== 50);
    state.notificationCursor = 21;
    render();
    assert.deepEqual(requests.at(-1), ["unread", 21]);
    state.notificationCursor = null;
    render();
    assert.equal(requests.length, 4);
});
test("the expiry CTA opens one ingredient directly or locates the first unread member of its batch", () => {
    const declarations = appComponent.body.body.flatMap(node => node.declarations || []);
    const functions = ["changeNotificationTab", "openToast"].map(name => {
        const node = declarations.find(declaration => declaration.id.name === name);
        return `const ${appSource.slice(node.start, node.end)};`;
    });
    const arrival = effectNodes.find(node => appSource.slice(node.start, node.end).includes("const batch = notificationArrivalRef.current"));
    const loads = [], targets = [], focused = [], scrolled = [];
    let kind = "recipe_favorite_added", matchGoal = 8;
    const context = {
        currentView: "home", notificationTab: "read", notificationItems: [], notificationCursor: null,
        notificationLoading: false, notificationPending: false, notificationError: "",
        notificationTabRef: { current: "read" }, notificationArrivalRef: { current: null },
        notificationScrollRef: { current: { unread: 400, read: 750 } },
        dismissToast() {}, setNotificationReturnView() {}, setCurrentView() {},
        setNotificationItems() {}, setNotificationCursor() {}, setNotificationTab() {},
        setNotificationKind: value => { kind = value; }, setNotificationMatchGoal: value => { matchGoal = value; },
        openNotificationTarget: (...args) => targets.push(args), loadNotifications: (...args) => loads.push(args),
        document: { getElementById: id => ({ focus: () => focused.push(id), scrollIntoView: () => scrolled.push(id) }) },
    };
    const open = new Function(...Object.keys(context), `${functions.join("\n")} return openToast;`)(...Object.values(context));
    open({ id: "single", items: [record] });
    assert.deepEqual(targets, [[record, "home"]]);
    assert.deepEqual(loads, []);
    assert.equal(kind, "recipe_favorite_added");
    open({ id: "group", items: [{ id: 4 }, { id: 3 }] });
    assert.equal(context.notificationTabRef.current, "unread");
    assert.deepEqual(context.notificationScrollRef.current, { unread: 0, read: 750 });
    assert.deepEqual(loads, [["unread"]]);
    assert.equal(kind, "all");
    assert.equal(matchGoal, 1);
    const runArrival = () => new Function(...Object.keys(context), `(${appSource.slice(arrival.start, arrival.end)})();`)(...Object.values(context));
    Object.assign(context, { currentView: "notifications", notificationTab: "unread", notificationItems: [{ id: 12 }], notificationCursor: 12 });
    runArrival();
    assert.deepEqual(loads.at(-1), ["unread", 12]);
    context.notificationItems.push({ id: 3 });
    runArrival();
    assert.deepEqual(focused, ["notification-3"]);
    assert.deepEqual(scrolled, focused);
    assert.equal(context.notificationArrivalRef.current, null);
});
const openHandler = appComponent.body.body.flatMap(node => node.declarations || []).find(node => node.id.name === "openNotificationTarget").init;
test("opening a recipe report result marks it read without opening another recipe", async () => {
    const requests = [];
    const context = {
        notificationReadRef: { current: false }, notificationOwnerRef: { current: 1 }, notificationLoadRef: { current: 1 },
        notificationTabRef: { current: "unread" }, user: { id: 1 },
        setNotificationPending() {}, setNotificationLoading() {}, setNotificationCount() {},
        setNotificationItems: update => assert.deepEqual(update([reportResult]), []),
        setToastQueue() {}, setNotificationError: error => assert.fail(error),
        apiFetch: async path => {
            requests.push(path);
            return { ok: true, json: async () => ({ status: "success", data: reportResult, unread_count: 0 }) };
        },
    };
    const open = new Function(...Object.keys(context), `return ${appSource.slice(openHandler.start, openHandler.end)}`)(...Object.values(context));
    await open(reportResult);
    assert.deepEqual(requests, ["/api/notifications/1/read"]);
});

test("the inbox renders the actual report result and keeps it filterable", () => {
    for (const locale of ["th", "en"]) {
        setLocale(locale);
        const html = renderToStaticMarkup(createElement(Notifications, { items: [reportResult], tab: "unread",
            kindFilter: "recipe_report_result" }));
        assert.ok(html.includes(translate("ส่งให้ทีมตรวจต่อแล้ว", locale)));
        assert.ok(html.includes(translate("ผลรายงานปัญหาสูตร", locale)));
        assert.ok(html.includes("We confirmed the issue."));
        assert.ok(html.includes("lucide-clipboard-check"));
    }
});

test("opening a confirmed notification retains loaded pages and uses the authoritative unread count", async () => {
    let items = Array.from({ length: 25 }, (_, index) => ({ ...record, id: 25 - index }));
    const requested = [], counts = [], views = [];
    const context = {
        apiFetch: async path => { requested.push(path); return { ok: true, json: async () => path.endsWith("/read") ? { status: "success", data: { ...record, read_at: "2026-10-15T03:01:00Z" }, unread_count: 24 } : { status: "success", data: [{ id: 1, name: "Egg" }] } }; },
        notificationReadRef: { current: false }, notificationOwnerRef: { current: 1 }, notificationLoadRef: { current: 3 }, user: { id: 1 },
        notificationTabRef: { current: "unread" }, setNotificationPending: () => {}, setNotificationLoading: () => {},
        setNotificationCount: value => counts.push(value), setNotificationItems: update => { items = update(items); }, setToastQueue: update => update([]),
        setNotificationError: () => {}, setNotificationDetailReturnView: () => {}, setUserIngredients: () => {}, setSelectedIngredientDetail: () => {}, setExpiryTimeEnabled: () => {},
        setCurrentView: value => views.push(value),
    };
    const open = new Function(...Object.keys(context), `return ${appSource.slice(openHandler.start, openHandler.end)}`)(...Object.values(context));
    await open(record);
    assert.equal(items.length, 24);
    assert.deepEqual(items.map(item => item.id), Array.from({ length: 24 }, (_, index) => 25 - index));
    assert.deepEqual(counts, [24]);
    assert.deepEqual(requested, ["/api/notifications/1/read", "/api/user-ingredients"]);
    assert.deepEqual(views, ["ingredient-detail"]);
    assert.equal(context.notificationLoadRef.current, 4);
    assert.equal(context.notificationReadRef.current, false);
    const errors = [];
    context.setNotificationError = value => errors.push(value);
    context.apiFetch = async path => {
        if (!path.endsWith("/read")) throw new Error("synthetic target fetch failure");
        return { ok: true, json: async () => ({ status: "success", data: { ...record, read_at: "2026-10-15T03:01:00Z" }, unread_count: 24 }) };
    };
    const retryOpen = new Function(...Object.keys(context), `return ${appSource.slice(openHandler.start, openHandler.end)}`)(...Object.values(context));
    await retryOpen(record);
    assert.deepEqual(errors, ["รายการนี้เปลี่ยนแปลงหรือไม่พร้อมใช้งานแล้ว"]);
});
for (const { name, handler } of generateHandlers) {
    const custom = name === "onRecipeReady";
    test(`${custom ? "Custom Cooking" : "Create Recipe"} returns confirmed history to Cooking and refreshes only a created inbox notification`, async () => {
        const scenarios = custom ? ["saved", "notification-disabled", "history-failed"]
            : ["saved", "notification-disabled", "history-failed", "http-failed"];
        for (const scenario of scenarios) {
            const generated = [], refreshed = [], notices = [];
            const saved = scenario === "saved" || scenario === "notification-disabled";
            const result = { status: "success", data: { history_id: saved ? 1 : null }, notification: scenario === "saved" ? { ...record, kind: "recipe_history_saved" } : null };
            const context = {
                apiFetch: async () => ({ ok: scenario !== "http-failed", json: async () => result }),
                validateAllergyPreferences: async () => null, toPresenceIngredients: items => items,
                selectedRecipe: { name: "Omelet" }, selectedIngredients: [], locale: "th", recipeNavigationSerial: { current: 0 },
                setCurrentView: () => {}, setCookingSource: () => {}, setGenerateError: () => {}, setIsGenerating: () => {},
                setCustomCookingDraft: () => {}, setSelectedRecipe: () => {},
                setGeneratedRecipe: value => generated.push(value), setCookingHistory: () => {},
                enqueueNotification: value => notices.push(value), loadNotifications: tab => refreshed.push(tab), notificationTabRef: { current: "unread" },
                toUserFacingGenerateError: () => "Error", console: { error: () => {} },
            };
            const generate = new Function(...Object.keys(context), `return ${appSource.slice(handler.start, handler.end)}`)(...Object.values(context));
            if (custom) generate(result, {});
            else await generate({}, []);
            assert.deepEqual(refreshed, scenario === "saved" ? ["unread"] : []);
            assert.deepEqual(notices, []);
            assert.equal(generated.filter(Boolean).length, scenario === "http-failed" ? 0 : 1);
            if (scenario !== "http-failed") assert.equal(generated.at(-1)._historyId, saved ? 1 : null);
        }
    });
}

test("favorites show pending membership immediately and preserve confirmed membership on failure", async () => {
    const node = appComponent.body.body.flatMap(item => item.declarations || []).find(item => item.id.name === "saveFavorite").init;
    const pathNode = ast.program.body.flatMap(item => item.declarations || []).find(item => item.id.name === "favoritePath").init;
    const favoritePath = new Function(`return ${appSource.slice(pathNode.start, pathNode.end)}`)();
    for (const source of ["base", "history"]) {
        const path = favoritePath(source, 9);
        for (const next of [true, false]) {
            for (const scenario of ["saved", "notification-disabled", "rejected", "wrong-state", "offline"]) {
                const pending = { current: new Map() };
                const requests = [], changes = [], refresh = [], errors = [];
                let respond, reject, displayed;
                const scope = {
                    favoritePath, favoritePendingRef: pending, setPendingFavorites: values => { displayed = values; },
                    apiFetch: (url, options) => {
                        requests.push([url, options.method]);
                        return new Promise((resolve, rejectRequest) => { respond = resolve; reject = rejectRequest; });
                    },
                    notificationTabRef: { current: "unread" }, loadNotifications: tab => refresh.push(tab),
                    enqueueFavoriteError: () => errors.push("failed"), console: { error: () => {} },
                };
                const save = new Function(...Object.keys(scope), `return ${appSource.slice(node.start, node.end)}`)(...Object.values(scope));
                const update = () => changes.push(next);
                const result = save(source, 9, next, update);
                await save(source, 9, next, update);
                assert.deepEqual(requests, [[path, next ? "PUT" : "DELETE"]]);
                assert.deepEqual(displayed.get(path), { source, id: 9, next });
                assert.deepEqual(changes, []);
                assert.deepEqual(errors, []);
                assert.deepEqual(refresh, []);
                const ok = scenario !== "rejected";
                const created = next && scenario === "saved";
                if (scenario === "offline") reject(new Error("Offline"));
                else respond({ ok, json: async () => ({ status: ok ? "success" : "error", data: { is_favorite: scenario === "wrong-state" ? !next : next }, notification: created ? record : null }) });
                const expected = ok && scenario !== "wrong-state" && scenario !== "offline";
                assert.equal(await result, expected);
                assert.deepEqual(changes, expected ? [next] : []);
                assert.deepEqual(refresh, expected && (!next || created) ? ["unread"] : []);
                assert.deepEqual(errors, expected ? [] : ["failed"]);
                assert.equal(displayed.size, 0);
            }
        }
    }
});

for (const locale of ["th", "en"]) {
    test(`notification list has readable dates, source name, unread semantics and pagination in ${locale}`, () => {
        setLocale(locale);
        const html = renderToStaticMarkup(createElement(Notifications, { items: [record], count: 25, tab: "unread", nextCursor: 1, activeTab: "home" }));
        assert.ok(html.includes(record.payload.name));
        assert.ok(html.includes('aria-pressed="true"'));
        assert.match(html, /datetime="2026-10-15T03:00:00\+00:00"/i);
        assert.ok(html.includes(locale === "en" ? "Read all" : "อ่านทั้งหมด"));
        assert.ok(html.includes(locale === "en" ? "Load more" : "โหลดเพิ่มเติม"));
        const expiryLabel = locale === "en" ? "Expiry date:" : "วันหมดอายุ ";
        assert.ok(html.indexOf(expiryLabel) > html.indexOf(record.payload.name));
        assert.ok(html.includes(locale === "en" ? ">Notified on 15 Oct 2026 at 10:00<" : ">แอปแจ้งเตือน 15 ต.ค. 2569 เวลา 10:00 น.<"));
        assert.ok(html.includes('id="notification-1"'));
        assert.ok(!html.includes("Dates use Thailand time"));
        assert.ok(!html.includes("วันที่อ้างอิงเวลาไทย"));
    });
    test(`empty and loading/error states are distinct in ${locale}`, () => {
        setLocale(locale);
        const empty = renderToStaticMarkup(createElement(Notifications, { items: [], count: 0, tab: "unread" }));
        assert.ok(empty.includes(locale === "en" ? "No unread notifications" : "ไม่มีแจ้งเตือนที่ยังไม่อ่าน"));
        const error = renderToStaticMarkup(createElement(Notifications, { items: [], tab: "unread", error: "โหลดแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง" }));
        assert.ok(error.includes('role="alert"'));
        assert.ok(!error.includes(locale === "en" ? "No unread notifications" : "ไม่มีแจ้งเตือนที่ยังไม่อ่าน"));
    });
    test(`bell speaks exact large count while the badge is bounded in ${locale}`, () => {
        setLocale(locale);
        const html = renderToStaticMarkup(createElement(Bell, { count: 125 }));
        assert.ok(html.includes("125"));
        assert.ok(html.includes("99+"));
        assert.ok(renderToStaticMarkup(createElement(Bell, {})).includes(locale === "en" ? 'aria-label="Notifications"' : 'aria-label="แจ้งเตือน"'));
    });
    test(`single expiry names its ingredient and grouped expiry gives ordered stage counts in ${locale}`, () => {
        setLocale(locale);
        const render = items => renderToStaticMarkup(createElement(Toast, { notice: { kind: "expiry_summary", items } }));
        const single = render([record]);
        assert.ok(single.includes('role="status"'));
        assert.ok(single.includes(record.payload.name));
        assert.ok(single.includes(locale === "en" ? "View ingredient" : "ดูวัตถุดิบ"));
        const recent = { ...record, created_at: new Date().toISOString() };
        const grouped = render([recent, { ...recent, kind: "expiry_passed" }]);
        assert.ok(grouped.replace(/<[^>]+>/g, "").includes(locale === "en" ? "Expired: 1 · Expiring soon: 1" : "หมดอายุแล้ว 1 · ใกล้หมดอายุ 1"));
        assert.ok(grouped.includes(locale === "en" ? "View 2 items" : "ดู 2 รายการ"));
    });
    test(`relative expiry labels change to historical event labels at Bangkok midnight in ${locale}`, () => {
        const t = (key, values) => translate(key, locale, values);
        const event = { ...record, kind: "expiry_today", payload: { ...record.payload, expiry_date: "2026-10-15" } };
        const before = new Date("2026-10-15T16:59:59Z");
        const after = new Date("2026-10-15T17:00:00Z");
        const timestamp = notificationTimestamp("2026-10-15T11:31:00Z", t, locale, before);
        assert.equal(timestamp.text, locale === "en" ? "Notified today at 18:31" : "แอปแจ้งเตือนวันนี้ 18:31 น.");
        assert.equal(timestamp.full, locale === "en" ? "Notified on 15 Oct 2026 at 18:31" : "แอปแจ้งเตือน 15 ต.ค. 2569 เวลา 18:31 น.");
        assert.equal(notificationTimestamp("2026-10-15T11:31:00Z", t, locale, after).text, timestamp.full);
        assert.equal(expiryEventText(event, t, locale, before).headline, locale === "en" ? "Expires today" : "หมดอายุภายในวันนี้");
        assert.equal(expiryEventText(event, t, locale, after).detail, locale === "en" ? "Reminder on the expiry date" : "แจ้งเตือนในวันหมดอายุ");
        assert.match(expiryEventText(event, t, locale, after).headline, /15/);
        assert.deepEqual(expirySummaryParts([event], t, after), [locale === "en" ? "On the expiry date: 1" : "เตือนในวันหมดอายุ 1"]);
    });
    test(`expiry time switches at the recorded Bangkok minute in ${locale}`, () => {
        const t = (key, values) => translate(key, locale, values);
        const event = { ...record, kind: "expiry_today", payload: { ...record.payload, expiry_date: "2026-10-15", expiry_time: "18:30" } };
        const before = new Date("2026-10-15T11:29:59Z");
        const at = new Date("2026-10-15T11:30:00Z");
        assert.equal(expiryEventText(event, t, locale, before).headline, locale === "en" ? "Expires today at 18:30" : "หมดอายุภายในวันนี้ เวลา 18:30");
        assert.equal(expiryEventText(event, t, locale, at).headline, locale === "en" ? "Expired today at 18:30" : "หมดอายุแล้ววันนี้ เวลา 18:30");
        assert.equal(expiryEventText(event, t, locale, at).detail, locale === "en" ? "Expiry date: 15 Oct 2026" : "วันหมดอายุ 15 ต.ค. 2569");
        const future = { ...event, kind: "expiry_near", payload: { ...event.payload, expiry_date: "2026-10-17" } };
        assert.match(expiryEventText(future, t, locale, at).detail, /18:30/);
        assert.match(expiryEventText(event, t, locale, new Date("2026-10-20")).headline, /18:30/);
        assert.deepEqual(expirySummaryParts([event], t, at), [locale === "en" ? "Expired: 1" : "หมดอายุแล้ว 1"]);
        assert.equal(notificationDisplayKind(event, before), "expiry_today");
        assert.equal(notificationDisplayKind(event, at), "expiry_passed");
        assert.equal(notificationDisplayKind(event, new Date("2026-10-20")), "expiry_today");
        assert.deepEqual(expirySummaryParts([event], t, new Date("2026-10-20")), [locale === "en" ? "On the expiry date: 1" : "เตือนในวันหมดอายุ 1"]);
    });
}

test("expiry rows use the matching ingredient photo and keep icons for missing photos and recipe saves", () => {
    const photo = "/images/ingredients/egg.png";
    const render = (item, ingredients) => renderToStaticMarkup(createElement(Notifications, { items: [item], ingredients, tab: "unread" }));
    const withPhoto = render(record, [{ id: 1, image: photo }]);
    assert.ok(withPhoto.includes(`src="${photo}"`));
    assert.ok(withPhoto.includes("lucide-hourglass"));
    for (const ingredients of [[], [{ id: 2, image: photo }], [{ id: 1, image: null }], [{ id: 1, image: "/images/No-image-available.png" }]]) {
        const html = render(record, ingredients);
        assert.ok(!html.includes(`src="${photo}"`));
        assert.ok(html.includes("lucide-hourglass"));
    }
    const recipe = render({ ...record, kind: "recipe_history_saved", target_type: "history" }, [{ id: 1, image: photo }]);
    assert.ok(!recipe.includes(`src="${photo}"`));
    assert.ok(recipe.includes("lucide-book-open"));
    assert.ok(render({ ...record, kind: "expiry_today" }, []).includes("lucide-calendar-days"));
    assert.ok(render({ ...record, kind: "expiry_passed" }, []).includes("lucide-triangle-alert"));
    assert.ok(render({ ...record, kind: "recipe_favorite_added" }, []).includes("lucide-heart"));
});

test("filtered inbox shows matching types and reports empty only when all pages are checked", () => {
    setLocale("en");
    const favorite = { ...record, id: 2, kind: "recipe_favorite_added", payload: { name: "Test curry" } };
    const view = options => renderToStaticMarkup(createElement(Notifications, {
        items: [record, favorite], tab: "unread", count: 2, kindFilter: "recipe_favorite_added", ...options,
    }));
    const selected = view({});
    assert.ok(selected.includes("Test curry"));
    assert.ok(!selected.includes(record.payload.name));
    assert.ok(!selected.includes("Read all"));
    const searching = view({ items: [record], nextCursor: 1 });
    assert.ok(searching.includes("Loading notifications"));
    assert.ok(!searching.includes("No notifications of this type"));
    const empty = view({ items: [record] });
    assert.ok(empty.includes("No notifications of this type in this tab"));
    assert.ok(empty.includes("Show all types"));
});

test("only a single-ingredient expiry toast uses its photo; grouped reminders keep the bell", () => {
    const photo = "/images/ingredients/egg.png";
    const render = items => renderToStaticMarkup(createElement(Toast, { notice: { kind: "expiry_summary", items }, ingredients: [{ id: 1, image: photo }] }));
    assert.ok(render([record]).includes(`src="${photo}"`));
    assert.ok(!render([record, record]).includes(`src="${photo}"`));
    assert.ok(render([record, record]).includes("lucide-bell"));
});

test("a success toast announces the message and offers only dismissal", () => {
    setLocale("th");
    const markup = renderToStaticMarkup(createElement(Toast, { notice: { id: "success:1", message: "บันทึกโปรไฟล์แล้ว" } }));
    assert.match(markup, /role="status" aria-live="polite" aria-atomic="true"/);
    assert.match(markup, /บันทึกโปรไฟล์แล้ว/);
    assert.match(markup, /lucide-check/);
    assert.match(markup, /aria-label="ปิดแจ้งเตือน"/);
    assert.equal(markup.match(/<button\b/g)?.length, 1);
});

test("a favorite failure toast announces an error after the card can unmount", () => {
    setLocale("en");
    const notice = { id: "error:1", message: "Could not update favorites.", error: true };
    const markup = renderToStaticMarkup(createElement(Toast, { notice }));
    assert.match(markup, /role="alert" aria-live="assertive" aria-atomic="true"/);
    assert.match(markup, /Could not update favorites\./);
    assert.match(markup, /lucide-triangle-alert/);
    assert.match(markup, /aria-label="Dismiss notification"/);
});
