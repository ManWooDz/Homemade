# Notifications — proposed contract (2026-10-15)

Status: implemented in authorized source, verified with synthetic SQLite/TestClient, and local PostgreSQL schema migrated/independently checked at b9c0d1e2f3a4 under separate approval. Real authenticated application/cross-device execution remains unverified; no server restart. Existing response fields remain compatible.

## Owner-scoped record

`id`, `kind`, `target_type`, `target_id`, bounded `payload` (source name and optional recorded expiry date/stage), UTC `created_at`, nullable UTC `read_at`. `withdrawn_at` is stored but withdrawn records are excluded from public lists/counts. No owner ID supplied by the client is trusted; ownership comes from authenticated cookie identity.

Kinds: `expiry_near`, `expiry_today`, `expiry_passed`, `recipe_history_saved`, `recipe_favorite_added`. Targets: `ingredient`, `history`, `base_recipe`. Clients render localized copy from typed data, never server-authored HTML. Read status, data state and toast dismissal are separate.

## APIs (source implemented; local schema ready)

Expiry rows and single-item toasts display the current owned ingredient's `image`, joined locally by target ID, with its status icon in the corner. Missing, placeholder and failed images display that same icon at full size. Expiry uses an hourglass for near, a calendar for the expiry day and a warning triangle for passed. Cooking history uses a book, favorites use a heart and a group toast uses a bell. Each row includes the corresponding status in text.

The inbox type filter applies within the current Read or Unread tab. The client uses the existing cursor API to look for matching records on older pages before displaying an empty result. Load more continues until another match appears or the feed ends. Historical expiry events keep their original kind. For reminders issued today, a timed `expiry_today` moves to the passed filter at its Bangkok deadline. The Unread count remains account-wide. Read all is available in the unfiltered Unread tab. Opening an expiry batch selects Unread and All types so its records can be found.

- `GET /api/notifications?state=unread|read&limit=20&before_id=...`: `{status: "success", data: {items, unread_count, next_before_id}}`. Validate state, IDs and limit (1–50); order by descending monotonically allocated ID. Pagination does not restrict unread_count.
- `POST /api/notifications/sync`: reconcile current owner fridge against today's Bangkok calendar and return `{status: "success", data: {created_items, unread_count}}`. No caller-provided ingredients, dates, names or kind. Only new current-stage expiry records appear in created_items; retry does not recreate them. Inventory edits withdraw invalid records; old-save backfill is excluded.
- `PUT /api/notifications/{id}/read`: idempotent owner-only read update; `{status: "success", data: record, unread_count}` returns the confirmed record/read timestamp and authoritative count. Unknown, inactive, or other-owner ID returns 404. Clients can update the clicked row while retaining loaded pages/scroll.
- `PUT /api/notifications/read-all`: mark the owner's active unread records read, including unloaded pages; return confirmed unread_count. Existing read timestamps are preserved.

Mutations use existing same-origin protection; reads use current authentication. Failures return bounded generic error details and roll back. Lists/counts are refreshed at foreground synchronization, not broadcast in realtime across devices. Direct reads never create expiry events; explicit sync is the mutation.

## Event identity and save integration

Unique `(user_id, event_key)` enforces one event per source occurrence. Expiry identity contains the ingredient ID, recorded date, optional Bangkok time and stage. Date-only ingredients keep their original event keys. Missing dates create no reminder. First observation after a gap creates only the present stage. Edits and deletion withdraw obsolete reminders. Returning to the same recorded date and time restores the earlier records and their read state.

History identity uses the committed history row. Favorite identity uses the new favorite occurrence and source type. Removing a base or generated favorite withdraws its favorite-added notices from both tabs and the unread count in the same transaction. Old notices for recipes that are no longer favorites are excluded from the feed and read actions. An idempotent PUT creates no event, and re-adding the favorite withdraws any old notices for that target before creating a fresh notice if enabled. Typed target resolution still validates current accessibility and ownership when opening the target.

The frontend refreshes the inbox after a confirmed favorite removal or when a successful generation or favorite-add response includes a top-level `notification` record. The Cooking result confirms history persistence using the returned `history_id`. Generation can succeed with a null history ID, in which case the page explains that the recipe was not saved. Favorite controls display membership confirmed by `data.is_favorite`. Primary save and its notification commit atomically in the owning repository. Favorite removals and no-ops have a null notification.

The foreground toast presents newly created expiry records. For one ingredient the action opens its owned detail and marks that notification read. For a batch it opens Unread and locates the first still-unread member across pages without marking the batch read. Dismissal leaves the unread count intact. Rows lead with the stored name. Same-day expiry reminders describe the remaining interval in Bangkok calendar days. Historical reminders show the recorded expiry date and the event time.

## Optional time on expiry notifications (2026-12-02 Bangkok)

The fridge list advertises support with top-level `supports_expiry_time: true`. Create and edit accept an optional `expiry_time` in 24-hour `HH:MM` format when a date is present. Null clears it. Older clients omitting the field preserve the clock on edits to the same date and clear it on a changed date.

Timed records contain `payload.expiry_time` as a Bangkok-local `HH:MM` string alongside `expiry_date`. Date-only records omit the clock. On the expiry date the server returns `expiry_today` before the recorded time and `expiry_passed` from the start of that minute. Date-only records enter the passed stage at the next Bangkok midnight. The lead-time preference uses calendar days for both.

An open, visible app checks for a crossed expiry time and syncs. Returning to the app also syncs. Same-day rows and single-item toasts show the clock when available, e.g. “หมดอายุภายในวันนี้ เวลา 18:30” before the deadline and “หมดอายุแล้ววันนี้ เวลา 18:30” after it. The inbox shows the expiry clock once and keeps the recorded calendar date visible. Historical rows show the actual expiry date and optional time alongside the stage of the original notification. The bell line labels the notification's own timestamp, using “วันนี้” on the day it was created in Bangkok and its full calendar date on later days.

## Account preferences (2026-11-27)

`GET /api/notifications/preferences` returns `{status: "success", data: preferences}`. `PUT` replaces all four fields and returns the saved values using the same envelope. Both require authenticated cookies and `X-Homemade-Account` containing the numeric ID of the account displayed in the client. The cookie still determines ownership. A mismatch returns 409 before reading or writing preferences, including an authenticated retry after cookies change in another tab. `PUT` also uses the existing same-origin check. Successful responses use `Cache-Control: no-store`.

| Field | Type | Effective default |
|---|---|---|
| `expiry_enabled` | Boolean | `true` |
| `history_saved_enabled` | Boolean | `true` |
| `favorite_added_enabled` | Boolean | `true` |
| `expiry_lead_days` | Integer from 0 to 30 | `3` |

Accounts without a stored row read the defaults. Settings never rewrite existing inbox records or read status. The save event still succeeds when its category is disabled and the optional notification is null. No saved actions are replayed when a category is re-enabled. Expiry reconciliation still withdraws obsolete reminders while the category is disabled, with an empty `created_items`. A lead time of zero starts on the recorded date and still allows passed-date reminders. Re-enabling respects the existing expiry event deduplication. The My Fridge badge retains its separate fixed threshold.

The account-wide server policy takes effect after settings save. Disabling expiry clears queued expiry summaries and suppresses late arrivals. The recipe preference switches control new inbox records. The heart and the Cooking result still report the outcome of the user's action. A foreground refresh rechecks cached settings before expiry sync. The inbox and its count follow stored records. Delivery remains foreground-only. The additive `notification_preferences` table has been rehearsed on isolated PostgreSQL and migrated on local `homemade` to `d1e2f3a4b5c6`, with old data verified unchanged.
