import { useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import { useAdminWorkingDraft } from "../context/useAdminWorkingDraft";
import { Field, ResourceFeedback } from "./AdminCatalogControls";
import AdminLayout, { AdminEmpty, AdminRow, AdminSearchInput, AdminStatus } from "./AdminLayout";
import { button, card, field, primary, useAdminMutation, useAdminResource } from "./adminCatalogApi";

const blogPath = "/food-blog";
const articlePath = `${blogPath}/articles`;
const categoryPath = `${blogPath}/categories`;
const homePath = `${blogPath}/home`;
const statuses = {
    draft: ["ฉบับร่าง", "Draft"],
    published: ["เผยแพร่แล้ว", "Published"],
    hidden: ["ซ่อนแล้ว", "Hidden"],
};
const layout = "space-y-4";
const quiet = "text-sm text-gray-600";
const link = "inline-flex min-h-11 items-center font-semibold text-[#9F351F] underline underline-offset-4";

function Status({ value, copy }) {
    return <AdminStatus tone={value === "published" ? "success" : "neutral"}>{copy(...statuses[value])}</AdminStatus>;
}

function ErrorMessage({ error, copy }) {
    if (!error) return null;
    const messages = {
        404: ["ไม่พบรายการนี้", "This item was not found."],
        409: ["ข้อมูลอาจเปลี่ยนจากการแก้ไขพร้อมกัน กรุณาตรวจข้อมูลล่าสุด", "This information may have changed. Review the latest details."],
        413: ["ไฟล์รูปมีขนาดใหญ่เกิน 5 MB", "The image exceeds the 5 MB limit."],
        415: ["กรุณาใช้รูป JPG, PNG หรือ WebP", "Choose a JPG, PNG, or WebP image."],
        422: ["กรุณาตรวจข้อมูลที่กรอกหรือรูปที่เลือก แล้วลองใหม่", "Check the fields or image and try again."],
    };
    return <p role="alert" className="text-sm text-red-800">
        {copy(...(messages[error.status] ?? ["ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง", "Could not complete the request. Try again."]))}
    </p>;
}

function SearchArticles({ copy, children, onSearch, panel = false }) {
    const [query, setQuery] = useState("");
    return <form className={`admin-toolbar ${panel ? "admin-panel" : ""}`} onSubmit={event => { event.preventDefault(); onSearch(query.trim()); }}>
        <div className="min-w-0 flex-[1_1_11rem]">
            <Field label={copy("ค้นหาบทความ", "Search articles")}>
                <AdminSearchInput className={field} maxLength={160} value={query} onChange={event => setQuery(event.target.value)} />
            </Field>
        </div>
        {children}
        <button className={button} type="submit">{copy("ค้นหา", "Search")}</button>
    </form>;
}

function ArticlePages({ copy, cursors, setCursors, resource }) {
    const next = resource.data?.next_before_id;
    if (!cursors.length && next == null) return null;
    return <div className="flex flex-wrap gap-2">
        {cursors.length > 0 && <button className={button} type="button" onClick={() => setCursors(current => current.slice(0, -1))}>
            {copy("หน้าก่อนหน้า", "Previous page")}
        </button>}
        {next != null && <button className={button} type="button" disabled={resource.pending} onClick={() => setCursors(current => [...current, next])}>
            {copy("หน้าถัดไป", "Next page")}
        </button>}
    </div>;
}

function useArticles(query, status, cursor) {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (status) params.set("status", status);
    if (cursor != null) params.set("before_id", cursor);
    return useAdminResource(`${articlePath}?${params}`);
}

function Articles({ copy, onOpen }) {
    const mutation = useAdminMutation();
    const [title, setTitle] = useState("");
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("");
    const [cursors, setCursors] = useState([]);
    const resource = useArticles(query, status, cursors.at(-1));
    const items = resource.data?.items ?? [];

    async function create(event) {
        event.preventDefault();
        if (!title.trim()) return;
        const article = await mutation.run(request => request(articlePath, { method: "POST", body: { title: title.trim() } }));
        if (article) onOpen(article.id);
    }

    return <div className={layout}>
        <form className="admin-panel admin-toolbar" onSubmit={create}>
            <div className="min-w-0 flex-[1_1_14rem]">
                <Field label={copy("ชื่อบทความใหม่", "New article title")}>
                    <input className={field} value={title} required maxLength={160} disabled={mutation.busy}
                        onChange={event => setTitle(event.target.value)} />
                </Field>
            </div>
            <button className={primary} type="submit" disabled={mutation.busy || !title.trim()}>
                <Plus size={17} aria-hidden="true" />{copy("สร้างฉบับร่าง", "Create draft")}
            </button>
            {mutation.error && <div className="basis-full"><ErrorMessage error={mutation.error} copy={copy} /></div>}
        </form>
        <section className={layout} aria-label={copy("รายการบทความ", "Article list")}>
            <SearchArticles copy={copy} panel onSearch={value => { setQuery(value); setCursors([]); }}>
                <Field label={copy("สถานะ", "Status")}>
                    <select className={field} aria-label={copy("สถานะ", "Status")} value={status}
                        onChange={event => { setStatus(event.target.value); setCursors([]); }}>
                        <option value="">{copy("ทุกสถานะ", "All statuses")}</option>
                        {Object.entries(statuses).map(([value, names]) => <option key={value} value={value}>{copy(...names)}</option>)}
                    </select>
                </Field>
            </SearchArticles>
            <ResourceFeedback resource={resource} copy={copy} />
            {!resource.pending && !resource.error && !items.length && <AdminEmpty>{copy("ไม่พบบทความ", "No articles found.")}</AdminEmpty>}
            {items.length > 0 && <ul className="admin-list">
                {items.map(item => <AdminRow key={item.id} title={item.title} to={`?article=${item.id}`}
                    aside={<Status value={item.status} copy={copy} />}>
                    {item.category && <span className="admin-row-meta">{item.category.name}</span>}
                    {item.draft_title && item.draft_title !== item.title && <span className="admin-row-meta">
                        {copy("ชื่อในร่าง", "Draft title")} · {item.draft_title}
                    </span>}
                </AdminRow>)}
            </ul>}
            <ArticlePages copy={copy} cursors={cursors} setCursors={setCursors} resource={resource} />
        </section>
    </div>;
}

function Categories({ copy }) {
    const resource = useAdminResource(categoryPath);
    const mutation = useAdminMutation();
    const [name, setName] = useState("");
    const [edited, setEdited] = useState(null);
    const items = resource.data ?? [];

    async function add(event) {
        event.preventDefault();
        if (!name.trim()) return;
        const saved = await mutation.run(request => request(categoryPath, { method: "POST", body: { name: name.trim() } }));
        if (saved) { setName(""); resource.reload(); }
    }

    async function rename(event) {
        event.preventDefault();
        if (!edited.value.trim()) return;
        const saved = await mutation.run(request => request(`${categoryPath}/${edited.id}`, {
            method: "PATCH", body: { name: edited.value.trim(), expected_version: edited.version },
        }));
        if (saved) { setEdited(null); resource.reload(); }
    }

    async function loadCategories() {
        const latest = await mutation.run(request => request(categoryPath));
        if (!latest) return;
        const current = latest.find(item => item.id === edited.id);
        if (current) setEdited({ ...current, value: edited.value });
        resource.reload();
    }

    return <section className={card} aria-label={copy("จัดการหมวดหมู่", "Manage categories")}>
        <form className="flex flex-wrap items-end gap-3" onSubmit={add}>
            <div className="min-w-48 grow">
                <Field label={copy("ชื่อหมวดหมู่", "Category name")}>
                    <input className={field} required maxLength={100} value={name} disabled={mutation.busy} onChange={event => setName(event.target.value)} />
                </Field>
            </div>
            <button className={primary} type="submit" disabled={mutation.busy || !name.trim()}>{copy("เพิ่มหมวดหมู่", "Add category")}</button>
        </form>
        <ErrorMessage error={mutation.error} copy={copy} />
        <ResourceFeedback resource={resource} copy={copy} />
        {!resource.pending && !resource.error && !items.length && <p className={quiet}>{copy("ยังไม่มีหมวดหมู่", "No categories yet.")}</p>}
        {items.length > 0 && <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200">
            {items.map(item => <li key={item.id} className="px-4 py-3">
                {edited?.id === item.id ? <form className={layout} onSubmit={rename}>
                    <Field label={copy("แก้ชื่อหมวดหมู่", "Edit category name")}>
                        <input className={field} required maxLength={100} value={edited.value} disabled={mutation.busy}
                            onChange={event => setEdited({ ...edited, value: event.target.value })} />
                    </Field>
                    <p className={`${quiet} wrap-anywhere`}>{copy("ชื่อที่บันทึกอยู่", "Saved name")} · {edited.name}</p>
                    <div className="flex flex-wrap gap-2">
                        <button className={primary} type="submit" disabled={mutation.busy || edited.value.trim() === edited.name || !edited.value.trim()}>
                            {copy("บันทึกหมวดหมู่", "Save category")}
                        </button>
                        <button className={button} type="button" disabled={mutation.busy} onClick={() => setEdited(null)}>{copy("ยกเลิก", "Cancel")}</button>
                        {mutation.error?.status === 409 && <button className={button} type="button" disabled={mutation.busy} onClick={loadCategories}>
                            {copy("โหลดข้อมูลล่าสุด", "Load latest details")}
                        </button>}
                    </div>
                </form> : <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 font-semibold wrap-anywhere">{item.name}</span>
                    <button className={button} type="button" disabled={mutation.busy} onClick={() => setEdited({ ...item, value: item.name })}
                        aria-label={copy(`แก้ไข ${item.name}`, `Edit ${item.name}`)}>{copy("แก้ไข", "Edit")}</button>
                </div>}
            </li>)}
        </ul>}
    </section>;
}

function BannerPreview({ draft, copy }) {
    const image = draft.banner_url || draft.cover_url;
    return <section className="space-y-2" aria-label={copy("ตัวอย่างแบนเนอร์", "Banner preview")}>
        <h3 className="text-sm font-semibold">{copy("ตัวอย่างแบนเนอร์", "Banner preview")}</h3>
        <div className="relative isolate aspect-[2/1] max-w-xl overflow-hidden rounded-2xl bg-[#413028] text-white">
            {image && <img className={`absolute inset-0 h-full w-full ${draft.banner_url ? "object-contain" : "object-cover"}`} src={image} alt="" />}
            {!draft.banner_url && <div className="absolute inset-0 flex items-end bg-linear-to-t from-black/80 to-transparent p-3 sm:p-5">
                <span className="line-clamp-3 text-base font-bold wrap-anywhere sm:text-xl">{draft.title || copy("ชื่อบทความ", "Article title")}</span>
            </div>}
        </div>
    </section>;
}

function ImageField({ kind, draft, savedId, copy, onUpload, onRemove, uploading }) {
    const cover = kind === "cover";
    const name = cover ? copy("รูปปก", "Cover image") : copy("รูปแบนเนอร์", "Banner image");
    const label = cover ? copy("อัปโหลดรูปปก", "Upload cover image") : copy("อัปโหลดรูปแบนเนอร์", "Upload banner image");
    const hasImage = Boolean(draft[`${kind}_url`]);
    const isSaved = draft[`${kind}_id`] === savedId;
    return <div className="min-w-0 space-y-2">
        <h3 className="font-semibold">{name}</h3>
        <p role="status" className={`${quiet} wrap-anywhere`}>
            {uploading ? copy("กำลังอัปโหลด…", "Uploading…") : hasImage ? (isSaved ? copy("บันทึกในร่างแล้ว", "Saved in the draft")
                : copy("อัปโหลดแล้ว · รอบันทึกร่าง", "Uploaded · save the draft to keep it")) : copy("ยังไม่มีรูป", "No image selected")}
        </p>
        <label className="admin-button admin-upload-trigger">
            <input className="sr-only"
                type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
                    const [file] = event.target.files;
                    event.target.value = "";
                    if (file) onUpload(kind, file);
                }} />
            {label}
        </label>
        {hasImage && <div className="flex flex-wrap items-center gap-2">
            <img className="h-14 w-24 rounded-lg border border-gray-200 object-cover" src={draft[`${kind}_url`]} alt={name} />
            <button className={button} type="button" onClick={() => onRemove(kind)}>
                {cover ? copy("เอารูปปกออก", "Remove cover") : copy("เอารูปแบนเนอร์ออก", "Remove banner")}
            </button>
        </div>}
    </div>;
}

function draftFields(draft) {
    return { title: draft.title, body: draft.body ?? "", category_id: draft.category_id ?? null,
        cover_id: draft.cover_id ?? null, banner_id: draft.banner_id ?? null };
}

function ArticleEditor({ initial, copy, categories }) {
    const { apiFetch } = useAuth();
    const mutation = useAdminMutation();
    const categoryMutation = useAdminMutation();
    const { restored, remember } = useAdminWorkingDraft(`article:${initial.id}`);
    const [article, setArticle] = useState(restored?.article ?? initial);
    const [draft, setDraft] = useState(restored?.values ?? initial.draft);
    const [latest, setLatest] = useState(() => restored && (restored.article.draft_version !== initial.draft_version
        || restored.article.version !== initial.version) ? initial : null);
    const [needsLatest, setNeedsLatest] = useState(false);
    const [notice, setNotice] = useState("");
    const [uploading, setUploading] = useState(null);
    const [addingCategory, setAddingCategory] = useState(false);
    const [categoryName, setCategoryName] = useState("");
    const [createdCategory, setCreatedCategory] = useState(null);
    const categoryPicker = useRef(null);
    const categoryInput = useRef(null);
    const categoryTrigger = useRef(null);
    const categoryFocusAfterClose = useRef(null);
    useLayoutEffect(() => {
        if (addingCategory) categoryInput.current?.focus();
        else if (categoryFocusAfterClose.current) {
            categoryFocusAfterClose.current.current?.focus();
            categoryFocusAfterClose.current = null;
        }
    }, [addingCategory]);
    const categoryOptions = categories.data ?? [];
    const selectableCategories = createdCategory && !categoryOptions.some(item => item.id === createdCategory.id)
        ? [...categoryOptions, createdCategory] : categoryOptions;
    const target = `${articlePath}/${article.id}`;
    const dirty = JSON.stringify(draftFields(draft)) !== JSON.stringify(draftFields(article.draft));
    useLayoutEffect(() => {
        remember(dirty ? { article, values: draft } : null);
    }, [article, dirty, draft, remember]);
    const conflict = Boolean(latest || needsLatest || mutation.error?.status === 409);
    const completeDraft = Boolean(draft.title.trim() && draft.body?.trim() && draft.category_id != null);
    const draftMatchesPublic = article.status === "published" && article.published
        && JSON.stringify(draftFields(draft)) === JSON.stringify(draftFields(article.published));
    const canPublish = completeDraft && !draftMatchesPublic && !dirty;

    async function addCategory() {
        if (!categoryName.trim()) return;
        const category = await categoryMutation.run(request => request(categoryPath, { method: "POST", body: { name: categoryName.trim() } }));
        if (!category) return;
        setCreatedCategory(category);
        setDraft(current => ({ ...current, category_id: category.id }));
        setCategoryName("");
        categoryFocusAfterClose.current = categoryPicker;
        setAddingCategory(false);
        categories.reload();
    }

    async function upload(kind, file) {
        setNotice("");
        setUploading(kind);
        const uploaded = await mutation.run(async () => {
            if (file.size > 5 * 1024 * 1024) throw Object.assign(new Error("Image too large"), { status: 413 });
            const body = new FormData();
            body.set("file", file);
            const response = await apiFetch(`/api/admin${blogPath}/images`, { method: "POST", body });
            const payload = await response.json().catch(() => null);
            if (!response.ok || payload?.status !== "success") throw Object.assign(new Error("Image upload failed"), { status: response.status });
            return payload.data;
        });
        setUploading(null);
        if (uploaded) setDraft(current => ({ ...current, [`${kind}_id`]: uploaded.id, [`${kind}_url`]: uploaded.url }));
    }

    async function save(event) {
        event.preventDefault();
        if (!dirty || !draft.title.trim() || conflict) return;
        setNotice("");
        const saved = await mutation.run(request => request(`${target}/draft`, {
            method: "PUT", body: { ...draftFields(draft), expected_draft_version: article.draft_version },
        }));
        if (saved) {
            remember(null, draft);
            setArticle(saved);
            setDraft(saved.draft);
            setNotice(copy("บันทึกร่างแล้ว", "Draft saved."));
        }
    }

    async function changeVisibility(action) {
        const hide = action === "hide";
        if (conflict || (!hide && !canPublish)) return;
        if (hide && !window.confirm(copy("ซ่อนบทความนี้จากหน้า Home และหน้ารวมบทความหรือไม่", "Hide this article from Home and the article list?"))) return;
        setNotice("");
        const changed = await mutation.run(request => request(`${target}/${action}`, {
            method: "POST", body: { expected_version: article.version, ...(!hide && { expected_draft_version: article.draft_version }) },
        }));
        if (changed) {
            setArticle(changed);
            if (!dirty) setDraft(changed.draft);
            if (dirty && changed.draft_version !== article.draft_version) setLatest(changed);
            setNotice(hide ? copy("ซ่อนบทความแล้ว", "Article hidden.") : copy("เผยแพร่บทความแล้ว", "Article published."));
        }
    }

    async function loadLatest() {
        setNeedsLatest(true);
        const result = await mutation.run(request => request(target));
        if (result) setLatest(result);
    }

    function resolveConflict(keepEdits) {
        setArticle(latest);
        if (!keepEdits) setDraft(latest.draft);
        setLatest(null);
        setNeedsLatest(false);
    }

    return <>
        <section className={card} aria-label={copy("สถานะบทความ", "Article visibility")}>
            <div className="flex flex-wrap items-start gap-3">
                <Status value={article.status} copy={copy} />
                {article.published && <p className={`${quiet} min-w-0 wrap-anywhere`}>
                    {article.status === "published" ? copy("ชื่อที่ผู้อ่านเห็น", "Live title") : copy("ชื่อที่เผยแพร่ล่าสุด", "Last published title")}
                    <strong className="block text-gray-900">{article.published.title}</strong>
                </p>}
            </div>
            {article.status === "published" && <div className="flex flex-wrap items-center gap-3">
                <button className={button} type="button" disabled={mutation.busy || conflict} onClick={() => changeVisibility("hide")}>
                    {copy("ซ่อนบทความ", "Hide article")}
                </button>
                <Link className={link} to={`/food-blog/${article.id}`}>{copy("เปิดหน้าอ่าน", "Open article")}</Link>
            </div>}
        </section>
        <form className={`${card} admin-editor`} onSubmit={save}>
            <h2 className="text-lg font-bold">{copy("แก้ไขฉบับร่าง", "Edit draft")}</h2>
            <div className="admin-editor-actions">
                <span className="admin-editor-state" role="status">{dirty ? copy("ยังไม่ได้บันทึก", "Unsaved changes") : copy("บันทึกแล้ว", "Saved")}</span>
                <button className={primary} type="submit" disabled={mutation.busy || conflict || !dirty || !draft.title.trim()}>{copy("บันทึกร่าง", "Save draft")}</button>
            </div>
            <fieldset disabled={mutation.busy || conflict} className={`${layout} min-w-0`}>
                <Field label={copy("ชื่อบทความ", "Article title")}>
                    <input className={field} required maxLength={160} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} />
                </Field>
                <Field label={copy("หมวดหมู่", "Category")}>
                    <select ref={categoryPicker} className={field} disabled={selectableCategories.length === 0} aria-label={copy("หมวดหมู่", "Category")} value={draft.category_id ?? ""}
                        onChange={event => setDraft({ ...draft, category_id: event.target.value ? Number(event.target.value) : null })}>
                        <option value="">{copy("เลือกหมวดหมู่", "Choose a category")}</option>
                        {selectableCategories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                </Field>
                <ResourceFeedback resource={categories} copy={copy} />
                {categories.data && !selectableCategories.length && <p className={quiet}>{copy("ยังไม่มีหมวดหมู่ เพิ่มหมวดหมู่ก่อนเผยแพร่บทความ", "Add the first category before publishing the article.")}</p>}
                {addingCategory ? <div className="space-y-2">
                    <Field label={copy("ชื่อหมวดหมู่ใหม่", "New category name")}>
                        <input ref={categoryInput} className={field} maxLength={100} value={categoryName} onChange={event => setCategoryName(event.target.value)}
                            onKeyDown={event => {
                                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                                event.preventDefault();
                                if (!categoryMutation.busy) void addCategory();
                            }} />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className={primary} disabled={categoryMutation.busy || !categoryName.trim()} onClick={addCategory}>{copy("เพิ่มและเลือกหมวดหมู่", "Add and select category")}</button>
                        <button type="button" className={button} disabled={categoryMutation.busy} onClick={() => {
                            categoryFocusAfterClose.current = categoryTrigger;
                            setAddingCategory(false);
                        }}>{copy("ยกเลิก", "Cancel")}</button>
                    </div>
                    {categoryMutation.error && <ErrorMessage error={categoryMutation.error} copy={copy} />}
                </div> : <button ref={categoryTrigger} type="button" className={`${button} justify-self-start`} onClick={() => setAddingCategory(true)}>{copy("เพิ่มหมวดหมู่", "Add category")}</button>}
                <Field label={copy("เนื้อหา", "Content")}>
                    <textarea className={`${field} min-h-48 resize-y`} aria-label={copy("เนื้อหา", "Content")} value={draft.body ?? ""} maxLength={12000}
                        onChange={event => setDraft({ ...draft, body: event.target.value })} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                    {["cover", "banner"].map(kind => <ImageField key={kind} kind={kind} copy={copy} draft={draft} savedId={article.draft[`${kind}_id`]}
                        uploading={uploading === kind} onUpload={upload}
                        onRemove={key => setDraft(current => ({ ...current, [`${key}_id`]: null, [`${key}_url`]: null }))} />)}
                </div>
                <p className={quiet}>{copy("JPG, PNG หรือ WebP ไม่เกิน 5 MB ต่อรูป", "JPG, PNG, or WebP up to 5 MB per image.")}</p>
                <BannerPreview draft={draft} copy={copy} />
                <div className="flex flex-wrap gap-2">
                    <button className={primary} type="button" disabled={!canPublish} onClick={() => changeVisibility("publish")}>
                        {copy("เผยแพร่ฉบับนี้", "Publish this draft")}
                    </button>
                </div>
                {!completeDraft && <p className={quiet}>{copy("ก่อนเผยแพร่ให้กรอกชื่อ เนื้อหา และเลือกหมวดหมู่", "Enter a title and content, and choose a category before publishing.")}</p>}
                {dirty && <p className={quiet}>{copy("บันทึกร่างก่อนเผยแพร่", "Save the draft before publishing.")}</p>}
            </fieldset>
            {notice && <p role="status" className="text-sm font-medium text-green-800">{notice}</p>}
            <ErrorMessage error={mutation.error} copy={copy} />
            {!latest && conflict && <button className={button} type="button" disabled={mutation.busy} onClick={loadLatest}>
                {copy("โหลดข้อมูลล่าสุด", "Load latest details")}
            </button>}
            {latest && <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <h3 className="font-semibold">{copy("ฉบับร่างที่บันทึกล่าสุด", "Latest saved draft")}</h3>
                <p className="font-semibold wrap-anywhere">{latest.draft.title}</p>
                <p className={`${quiet} wrap-anywhere`}>{copy("หมวดหมู่", "Category")} · {
                    (categories.data ?? []).find(item => item.id === latest.draft.category_id)?.name ?? copy("ยังไม่เลือก", "None selected")
                }</p>
                {latest.published && <p className={`${quiet} wrap-anywhere`}>{copy("ชื่อที่เผยแพร่ล่าสุด", "Last published title")} · {latest.published.title}</p>}
                <p className="max-h-40 overflow-auto text-sm whitespace-pre-wrap wrap-anywhere">{latest.draft.body}</p>
                <div className="flex flex-wrap gap-2">
                    {[latest.draft.cover_url, latest.draft.banner_url].filter(Boolean).map((url, index) => <img key={index} src={url}
                        className="h-14 w-24 rounded-lg object-cover" alt="" />)}
                </div>
                <div className="flex flex-wrap gap-2">
                    <button className={button} type="button" onClick={() => resolveConflict(false)}>{copy("ใช้ฉบับล่าสุด", "Use latest draft")}</button>
                    <button className={primary} type="button" onClick={() => resolveConflict(true)}>{copy("เก็บฉบับที่กำลังแก้", "Keep my edits")}</button>
                </div>
            </section>}
        </form>
    </>;
}

function ArticleDetail({ id, copy }) {
    const resource = useAdminResource(`${articlePath}/${id}`);
    const categories = useAdminResource(categoryPath);
    return <div className={layout}>
        <Link className={link} to="/admin/food-blog">{copy("กลับไปรายการบทความ", "Back to articles")}</Link>
        <ResourceFeedback resource={resource} copy={copy} />
        {resource.data && <ArticleEditor initial={resource.data} copy={copy} categories={categories} />}
    </div>;
}

function orderedItems(settings) {
    return settings.article_ids.map(id => settings.items.find(item => item?.id === id)).filter(Boolean);
}

function HomeBanners({ initial, copy }) {
    const mutation = useAdminMutation();
    const [saved, setSaved] = useState(initial);
    const [selection, setSelection] = useState(() => orderedItems(initial));
    const [query, setQuery] = useState("");
    const [cursors, setCursors] = useState([]);
    const [notice, setNotice] = useState("");
    const resource = useArticles(query, "published", cursors.at(-1));
    const items = resource.data?.items ?? [];
    const changed = selection.map(item => item.id).join(",") !== saved.article_ids.join(",");
    const full = selection.length >= 5;

    function reorder(index, offset) {
        setSelection(current => {
            const order = [...current];
            [order[index], order[index + offset]] = [order[index + offset], order[index]];
            return order;
        });
        setNotice("");
    }

    async function save() {
        setNotice("");
        const result = await mutation.run(request => request(homePath, {
            method: "PUT", body: { expected_version: saved.version, article_ids: selection.map(item => item.id) },
        }));
        if (result) {
            setSaved(result);
            setSelection(orderedItems(result));
            setNotice(copy("บันทึกลำดับแล้ว", "Order saved."));
        }
    }

    async function loadSaved() {
        const latest = await mutation.run(request => request(homePath));
        if (latest) {
            setSaved(latest);
            setSelection(orderedItems(latest));
            resource.reload();
        }
    }

    return <div className="admin-blog-home">
        <section className={card} id="blog-banner-order" aria-label={copy("ลำดับแบนเนอร์", "Banner order")}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold">{copy("ลำดับแบนเนอร์หน้า Home", "Home banner order")}</h2>
                <span className="text-sm font-semibold tabular-nums">{selection.length} / 5</span>
            </div>
            {!selection.length && <p className={quiet}>{copy("หากเว้นลำดับไว้ ระบบจะแสดงบทความที่เผยแพร่ล่าสุดเมื่อมีบทความ",
                "Leave the order empty to show the latest published article when one is available.")}</p>}
            {selection.length > 0 && <ol className="divide-y divide-gray-200 rounded-xl border border-gray-200">
                {selection.map((item, index) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="min-w-0 font-semibold wrap-anywhere">{index + 1}. {item.title}</span>
                    <div className="flex flex-wrap gap-2">
                        <button className={`${button} admin-icon-button`} type="button" disabled={mutation.busy || index === 0} onClick={() => reorder(index, -1)}
                            aria-label={copy(`เลื่อน ${item.title} ขึ้น`, `Move ${item.title} up`)}><ArrowUp size={17} aria-hidden="true" /></button>
                        <button className={`${button} admin-icon-button`} type="button" disabled={mutation.busy || index === selection.length - 1} onClick={() => reorder(index, 1)}
                            aria-label={copy(`เลื่อน ${item.title} ลง`, `Move ${item.title} down`)}><ArrowDown size={17} aria-hidden="true" /></button>
                        <button className={button} type="button" disabled={mutation.busy} onClick={() => {
                            setSelection(current => current.filter(selected => selected.id !== item.id)); setNotice("");
                        }} aria-label={copy(`เอา ${item.title} ออก`, `Remove ${item.title}`)}>{copy("เอาออก", "Remove")}</button>
                    </div>
                </li>)}
            </ol>}
            <button className={primary} type="button" disabled={mutation.busy || !changed || mutation.error?.status === 409} onClick={save}>
                {copy("บันทึกลำดับ", "Save order")}
            </button>
            {notice && <p role="status" className="text-sm font-medium text-green-800">{notice}</p>}
            <ErrorMessage error={mutation.error} copy={copy} />
            {[409, 422].includes(mutation.error?.status) && <button className={button} type="button" disabled={mutation.busy} onClick={loadSaved}>
                {copy("ใช้ลำดับที่บันทึกล่าสุด", "Use latest saved order")}
            </button>}
        </section>
        <section className={card} aria-label={copy("เลือกบทความเผยแพร่", "Choose published articles")}>
            <h2 className="text-lg font-bold">{copy("เลือกบทความเผยแพร่", "Choose published articles")}</h2>
            <div className="admin-inline-actions">
                <span className={quiet} role="status">{copy("เลือกแล้ว", "Selected")} {selection.length} / 5</span>
                <a className="admin-text-action" href="#blog-banner-order">{copy("ไปจัดลำดับและบันทึก", "Go to order and save")}</a>
            </div>
            <SearchArticles copy={copy} onSearch={value => { setQuery(value); setCursors([]); }} />
            <ResourceFeedback resource={resource} copy={copy} />
            {!resource.pending && !resource.error && !items.length && <p className={quiet}>{copy("ไม่พบบทความเผยแพร่", "No published articles found.")}</p>}
            {items.length > 0 && <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200">
                {items.map(item => {
                    const selected = selection.some(choice => choice.id === item.id);
                    return <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" key={item.id}>
                        <span className="min-w-0 font-semibold wrap-anywhere">{item.title}</span>
                        <button className={button} type="button" disabled={selected || full || mutation.busy}
                            onClick={() => { setSelection(current => [...current, item]); setNotice(""); }}
                            aria-label={selected ? copy(`เลือก ${item.title} แล้ว`, `${item.title} selected`) : copy(`เพิ่ม ${item.title}`, `Add ${item.title}`)}>
                            {selected ? copy("เลือกแล้ว", "Selected") : copy("เพิ่ม", "Add")}
                        </button>
                    </li>;
                })}
            </ul>}
            <ArticlePages copy={copy} cursors={cursors} setCursors={setCursors} resource={resource} />
        </section>
    </div>;
}

function HomeBannerSettings({ copy }) {
    const resource = useAdminResource(homePath);
    return <>
        <ResourceFeedback resource={resource} copy={copy} />
        {resource.data && <HomeBanners initial={resource.data} copy={copy} />}
    </>;
}

export default function AdminFoodBlog() {
    const { user } = useAuth();
    const { locale } = useLocale();
    const copy = (th, en) => locale === "en" ? en : th;
    const [search, setSearch] = useSearchParams();
    if (!user?.is_admin) return <Navigate to="/home" replace />;

    const id = search.get("article");
    const selectedId = id && /^\d+$/.test(id) ? id : null;
    const section = search.get("section");
    const current = section === "categories" || section === "home" ? section : "articles";
    return <AdminLayout copy={copy} title={copy("บทความเกี่ยวกับอาหาร", "Food blog")}>
            <nav className="admin-tabs" aria-label={copy("งานจัดการบทความ", "Food blog administration")}>
                {[["articles", "บทความ", "Articles"], ["categories", "หมวดหมู่", "Categories"], ["home", "แบนเนอร์หน้า Home", "Home banners"]]
                    .map(([value, th, en]) => <Link key={value} to={value === "articles" ? "/admin/food-blog" : `?section=${value}`}
                        className="admin-tab" aria-current={current === value ? "page" : undefined}>{copy(th, en)}</Link>)}
            </nav>
            {current === "categories" && <Categories copy={copy} />}
            {current === "home" && <HomeBannerSettings copy={copy} />}
            {current === "articles" && (selectedId ? <ArticleDetail key={selectedId} id={selectedId} copy={copy} />
                : <Articles copy={copy} onOpen={article => setSearch({ article })} />)}
    </AdminLayout>;
}
