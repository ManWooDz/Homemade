---
version: 1
slug: "notifications-20261015"
primary_target: "frontend/src/pages/Notifications.jsx"
related_targets: ["frontend/src/components/NotificationBell.jsx","frontend/src/components/NotificationToast.jsx","frontend/src/App.jsx"]
---

# Account-owned in-app notifications

Mode: Operate. User confirmed the full notification brief and scoped backend work on 2026-10-15. Extend HomeMade's incumbent white/orange, Noto Sans Thai and 430px shell; supplied Figma is inspiration, not a full-app redesign. Page composition is specified by confirmed unread/read tabs and typed rows, so no concept tournament or raster comp is required.

THESIS: Show what needs attention in the fridge and what was saved, with explicit reading and a recoverable durable list.

OWN-WORLD: Existing centered HomeMade logo, neutral white list with row separators, restrained orange unread marker and contrast-safe orange controls, native accessible icons and 44px targets. No raster asset created or changed.

STORY: The bell opens the unread/read list. A single expiry toast names the ingredient and opens its details. A group summarizes the expiry stages and opens Unread at the first remaining event in that batch. Each row leads with its ingredient or recipe name. Past expiry events show the recorded date. Cooking confirms history persistence beside the recipe title, and the heart confirms favorite membership at the action. Recipe events remain available in the inbox. Date edits/deletion withdraw obsolete reminders.

FIRST VIEWPORT: Centered logo, Back, notification title/refresh, unread/read selector and explicit Read all lead to the rows. Each expiry row identifies the recorded expiry date and the notification time. Use Bangkok calendar days for relative copy. Keep stage labels with their counts at 320px and preserve access to the bell while a toast is visible. Desktop retains the centered shell.

EXPIRY COPY: Use “อีก 2 วันจะหมดอายุ”, “หมดอายุภายในวันนี้” and “เลยวันหมดอายุแล้ว 1 วัน”. When an ingredient has an expiry time, append the recorded Bangkok time to today's label. From the start of that minute use “หมดอายุแล้ววันนี้ เวลา 18:30”. Date-only entries keep their day-based wording.

IMAGES AND FILTERS: Use the ingredient photo with a small status icon, or show the same icon at full size when the photo is missing or fails. Use distinct shapes for each type: hourglass, calendar, warning triangle, book and heart. Repeat these shapes beside the five filter choices. Keep the type picker beneath Read/Unread so users can change one without losing the other. A grouped toast opens Unread and All types.

FORM: Code extension of the existing app. No new visual identity, comp or additional dependency. Thai/English interface; original source names stay unchanged. Toast lifetime remains in App across view returns and defers outside available main tabs.

FINISH: Inspect 390px Thai list/toast, 320px English list/error and 1366px desktop once, fix material findings together, confirm at most once, then independent finish review and incumbent-system documentation comparison. Existing DESIGN.md/design.json drift is reported, not repaired.
