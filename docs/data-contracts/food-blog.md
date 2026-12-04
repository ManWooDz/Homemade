# Food Blog

## Data and visibility

- An article has a stable numeric ID. Its draft and last published revision store a title, plain-text body, category ID, and optional cover and Home banner image IDs. The article status is `draft`, `published`, or `hidden`.
- Saving a draft only changes the draft and advances `draft_version`. Publishing copies all draft fields together, records the publication timestamp in UTC, and advances `version`. Hiding advances `version`, keeps the previous publication available to administrators, and clears any selection on Home in the same transaction.
- Categories have a name and `version`. Category names are matched for uniqueness after space normalization, Unicode NFKC normalization, and case folding. A category rename changes its label wherever the category is used.
- Images are stored in the database as static JPEGs. The API accepts static JPEG, PNG, or WebP up to 5 MB and 16 megapixels. It applies EXIF orientation, fits within 1600 by 1600 pixels, and flattens transparency onto white. Processed images are limited to 2 MB.
- The published API and article links can be read without signing in. It serves an image only while at least one visible publication references it. All Food Blog API responses use `Cache-Control: no-store`.

## Administrator API

All routes under `/api/admin/food-blog` require an active administrator account. Mutations also check the request origin. JSON successes use `{status: "success", data: …}`. Invalid fields or references return HTTP 422, and a stale version or duplicate category name returns HTTP 409.

| Route | Request and response |
|---|---|
| `GET /categories` | Returns categories with `id`, `name`, and `version`. |
| `POST /categories` | Accepts `name` (1–100 characters) and creates a category. |
| `PATCH /categories/{id}` | Accepts `name` and `expected_version`, and returns the renamed category. |
| `GET /articles` | Supports `q`, `status`, `before_id`, and `limit`. Returns `items` and `next_before_id`. A row contains `id`, `status`, `version`, `title`, `draft_title`, `category`, and `published_at`. |
| `POST /articles` | Accepts `title` (1–160 characters) and creates an empty draft. |
| `GET /articles/{id}` | Returns `{id,status,version,draft_version,draft,published}`. Each revision contains `title`, `body`, `category_id`, `cover_id`, `banner_id`, `cover_url`, and `banner_url`. `published` is null until the first publication and has an additional `published_at` field. |
| `PUT /articles/{id}/draft` | Accepts the draft fields without URLs, plus `expected_draft_version`. Body is limited to 12,000 characters. Category and image IDs may be null. Returns article detail. |
| `POST /articles/{id}/publish` | Accepts `expected_version` and `expected_draft_version`. Body and category are required to publish. Returns article detail. |
| `POST /articles/{id}/hide` | Accepts `expected_version`. Only a published article can be hidden. Returns article detail. |
| `POST /images` | Accepts a multipart `file`. Returns `{id,url}` with an administrator preview URL. |
| `GET /images/{id}` | Returns the image as `image/jpeg`, including images used only in drafts. |
| `GET /home` | Returns `{version,article_ids,items}`. The IDs and items are in selection order. |
| `PUT /home` | Accepts `{expected_version,article_ids}`. Accepts zero to five unique published article IDs. Returns the saved configuration. |

## Published API

All routes below sit under `/api/food-blog`. A summary contains `id`, `title`, `category: {id,name}`, `cover_url`, `banner_url`, and `published_at`.

| Route | Response |
|---|---|
| `GET /home` | Returns the selected summaries in configured order. If none are selected, returns the newest publication, or an empty array when there are no publications. |
| `GET /categories` | Returns `{id,name}` for categories with at least one published article. |
| `GET /articles` | Combines a case-insensitive title search `q` with optional `category_id`. Returns `{items,next_cursor}`, newest publication first with ID as tie-breaker. Reuse the cursor with the same filters. `limit` defaults to 25 and accepts 1–100. |
| `GET /articles/{id}` | Returns the published summary and plain-text `body`. Draft-only and hidden articles return 404. |
| `GET /images/{id}` | Returns JPEG only for images referenced by a currently published article. Otherwise returns 404. |

The Home carousel displays an uploaded banner without cropping or adding the article headline. It overlays the headline when using an ordinary cover instead. With multiple publications it advances every 4 seconds, loops after the last slide, and starts a fresh interval after a drag settles. One article stays still. The article list and reader use `/food-blog` and `/food-blog/{id}`.
