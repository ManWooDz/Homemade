import { useEffect, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { ChevronLeft, Image, Search, X } from "lucide-react";
import PageShell from "../components/PageShell";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import { foodBlogArticlesPath, foodBlogCopy, readFoodBlog } from "../utils/foodBlog";

const actionClass = "min-h-11 rounded-full border border-[#9A341E] px-4 py-2 text-sm font-semibold text-[#9A341E] hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2";
const emptyPage = { items: [], nextCursor: null, loading: true, failed: false };

function BlogHeader({ to, children }) {
    return (
        <header className="border-b border-stone-100 px-4 pt-4 pb-2">
            <Link to={to} className="inline-flex min-h-11 items-center gap-1 rounded-md pr-2 text-sm font-semibold text-[#9A341E] focus-visible:outline-2 focus-visible:outline-offset-2">
                <ChevronLeft size={20} aria-hidden="true" />{children}
            </Link>
        </header>
    );
}

function BlogDate({ value, locale }) {
    const date = value && new Date(value);
    if (!date || Number.isNaN(date.getTime())) return null;
    const label = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "th-TH", {
        dateStyle: "medium", timeZone: "Asia/Bangkok",
    }).format(date);
    return <time dateTime={value}>{label}</time>;
}

function ArticleCard({ article, search, locale }) {
    return (
        <li>
            <Link to={`/food-blog/${article.id}`} state={{ listSearch: search }}
                className="flex min-w-0 gap-4 rounded-2xl border border-stone-200 p-3 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A341E]">
                <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-stone-100 text-stone-400">
                    {article.cover_url
                        ? <img src={article.cover_url} alt="" loading="lazy" className="size-full object-cover" />
                        : <Image size={25} aria-hidden="true" />}
                </div>
                <div className="flex min-w-0 flex-col justify-center gap-1 [overflow-wrap:anywhere]">
                    <p className="text-xs font-semibold text-[#9A341E]">{article.category?.name}</p>
                    <h2 className="font-bold leading-snug text-gray-900">{article.title}</h2>
                    <span className="text-xs text-gray-600"><BlogDate value={article.published_at} locale={locale} /></span>
                </div>
            </Link>
        </li>
    );
}

function ArticleResults({ query, categoryId, search, copy, locale }) {
    const { apiFetch } = useAuth();
    const [page, setPage] = useState(emptyPage);
    const [request, setRequest] = useState({ cursor: null });

    useEffect(() => {
        const controller = new AbortController();
        const load = async () => {
            try {
                const { items, next_cursor: nextCursor } = await readFoodBlog(apiFetch,
                    foodBlogArticlesPath({ query, categoryId, cursor: request.cursor }), controller.signal);
                if (controller.signal.aborted) return;
                setPage(previous => ({ items: request.cursor ? [...previous.items, ...items] : items,
                    nextCursor, loading: false, failed: false }));
            } catch {
                if (!controller.signal.aborted) setPage(previous => ({ ...previous, loading: false, failed: true }));
            }
        };
        const timer = window.setTimeout(load, query && !request.cursor ? 240 : 0);
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [apiFetch, categoryId, query, request]);

    function loadPage(cursor) {
        setPage(previous => ({ ...previous, loading: true, failed: false }));
        setRequest({ cursor });
    }

    return (
        <div className="mt-5">
            {page.items.length > 0 && (
                <ul className="space-y-3">
                    {page.items.map(article => <ArticleCard key={article.id} article={article} search={search} locale={locale} />)}
                </ul>
            )}
            {page.loading && <p role="status" className="py-4 text-center text-sm text-gray-600">{copy.loading}</p>}
            {page.failed && (
                <div className="space-y-3 py-4 text-center">
                    <p role="alert" className="text-sm text-gray-600">{copy.failed}</p>
                    <button type="button" onClick={() => loadPage(request.cursor)} className={actionClass}>{copy.retry}</button>
                </div>
            )}
            {!page.loading && !page.failed && (page.items.length === 0
                ? <p role="status" className="py-7 text-center text-sm text-gray-600">{copy.empty}</p>
                : page.nextCursor && <button type="button" className={`mx-auto mt-5 block ${actionClass}`}
                    onClick={() => loadPage(page.nextCursor)}>{copy.more}</button>)}
        </div>
    );
}

function BlogList({ copy, locale }) {
    const { apiFetch } = useAuth();
    const [params, setParams] = useSearchParams();
    const query = params.get("q") || "";
    const categoryId = params.get("category_id") || "";
    const [searchInput, setSearchInput] = useState(query);
    const [categories, setCategories] = useState([]);
    const [categoryError, setCategoryError] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        async function loadCategories() {
            try {
                const data = await readFoodBlog(apiFetch, "/api/food-blog/categories", controller.signal);
                if (!controller.signal.aborted) setCategories(data);
            } catch {
                if (!controller.signal.aborted) setCategoryError(true);
            }
        }
        void loadCategories();
        return () => controller.abort();
    }, [apiFetch, attempt]);

    function changeFilter(key, value) {
        setParams(previous => {
            const next = new URLSearchParams(previous);
            if (value) next.set(key, value);
            else next.delete(key);
            return next;
        }, { replace: true });
    }

    function changeSearch(value) {
        setSearchInput(value);
        changeFilter("q", value);
    }

    return (
        <>
            <BlogHeader to="/home">{copy.home}</BlogHeader>
            <main className="px-5 pt-5 pb-8">
                <h1 className="mb-4 text-2xl font-bold text-gray-900">{copy.title}</h1>
                <div role="search" className="flex min-h-12 items-center gap-2 rounded-xl border border-stone-300 px-3 focus-within:border-[#9A341E]">
                    <Search size={19} className="shrink-0 text-gray-500" aria-hidden="true" />
                    <input type="search" aria-label={copy.search} placeholder={copy.search} value={searchInput} maxLength={160}
                        onChange={event => changeSearch(event.target.value)}
                        className="min-h-11 min-w-0 flex-1 text-sm focus:outline-none [&::-webkit-search-cancel-button]:appearance-none" />
                    {searchInput && <button type="button" aria-label={copy.clear} onClick={() => changeSearch("")}
                        className="grid min-h-11 min-w-11 place-items-center rounded text-gray-600 focus-visible:outline-2">
                        <X size={18} aria-hidden="true" />
                    </button>}
                </div>
                <label htmlFor="food-blog-category" className="mt-3 block text-sm font-semibold text-gray-800">{copy.category}</label>
                <select id="food-blog-category" value={categoryId} onChange={event => changeFilter("category_id", event.target.value)}
                    className="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#9A341E]">
                    <option value="">{copy.allCategories}</option>
                    {categoryId && !categories.some(item => String(item.id) === categoryId) && (
                        <option value={categoryId} hidden>{copy.category}</option>
                    )}
                    {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
                {categoryError && <p role="alert" className="mt-2 text-sm text-gray-600">
                    {copy.categoryFailed}{" "}
                    <button type="button" className="min-h-11 px-1 text-[#9A341E] underline"
                        onClick={() => { setCategoryError(false); setAttempt(count => count + 1); }}>{copy.retry}</button>
                </p>}
                <ArticleResults key={JSON.stringify([query.trim(), categoryId])} query={query.trim()} categoryId={categoryId}
                    search={params.size ? `?${params}` : ""} copy={copy} locale={locale} />
            </main>
        </>
    );
}

function BlogArticle({ articleId, copy, locale }) {
    const { apiFetch } = useAuth();
    const { state } = useLocation();
    const [result, setResult] = useState({ loading: true });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        async function loadArticle() {
            try {
                const article = await readFoodBlog(apiFetch, `/api/food-blog/articles/${encodeURIComponent(articleId)}`, controller.signal);
                if (!controller.signal.aborted) setResult({ article });
            } catch (error) {
                if (!controller.signal.aborted) setResult({ failed: true, unavailable: error.status === 404 });
            }
        }
        void loadArticle();
        return () => controller.abort();
    }, [apiFetch, articleId, attempt]);

    const { article } = result;
    return (
        <>
            <BlogHeader to={{ pathname: "/food-blog", search: state?.listSearch }}>{copy.viewAll}</BlogHeader>
            <main className="px-5 pt-5 pb-8">
                {result.loading && <p role="status" className="py-7 text-center text-sm text-gray-600">{copy.loading}</p>}
                {result.failed && (
                    <div className="space-y-3 py-7 text-center">
                        <h1 className="text-xl font-bold text-gray-900">{result.unavailable ? copy.unavailable : copy.failed}</h1>
                        {!result.unavailable && <button type="button" className={actionClass} onClick={() => {
                            setResult({ loading: true });
                            setAttempt(count => count + 1);
                        }}>{copy.retry}</button>}
                    </div>
                )}
                {article && <article className="[overflow-wrap:anywhere]">
                    <p className="mb-1 text-sm font-semibold text-[#9A341E]">{article.category?.name}</p>
                    <h1 className="text-2xl leading-snug font-bold text-gray-900">{article.title}</h1>
                    <p className="mt-2 text-sm text-gray-600"><BlogDate value={article.published_at} locale={locale} /></p>
                    {article.cover_url && <img src={article.cover_url} alt="" className="mt-5 aspect-2/1 w-full rounded-2xl object-cover" />}
                    <div className="mt-5 leading-relaxed whitespace-pre-wrap text-gray-800">{article.body}</div>
                </article>}
            </main>
        </>
    );
}

export default function FoodBlog() {
    const { articleId } = useParams();
    const { locale } = useLocale();
    const copy = foodBlogCopy[locale];
    return (
        <PageShell scrollKey={articleId}>
            {articleId
                ? <BlogArticle key={articleId} articleId={articleId} copy={copy} locale={locale} />
                : <BlogList copy={copy} locale={locale} />}
        </PageShell>
    );
}
