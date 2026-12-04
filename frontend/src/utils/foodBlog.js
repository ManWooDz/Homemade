export function foodBlogArticlesPath({ query = "", categoryId = "", cursor = "" } = {}) {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (categoryId) params.set("category_id", categoryId);
    if (cursor) params.set("cursor", cursor);
    const search = params.toString();
    return `/api/food-blog/articles${search ? `?${search}` : ""}`;
}

export async function readFoodBlog(apiFetch, path, signal) {
    const response = await apiFetch(path, { signal });
    if (!response.ok) throw Object.assign(new Error("Food blog request failed"), { status: response.status });
    const result = await response.json();
    if (result.status !== "success") throw new Error("Food blog request failed");
    return result.data;
}

export function wrapBannerPosition(position, count) {
    if (position === 0) return count;
    if (position === count + 1) return 1;
    return position;
}

export function bannerSwipeDirection(shift, width) {
    if (Math.abs(shift) < Math.min(48, width * 0.2)) return 0;
    return shift < 0 ? 1 : -1;
}

export const foodBlogCopy = {
    th: {
        title: "บทความเกี่ยวกับอาหาร",
        viewAll: "ดูบทความทั้งหมด",
        home: "หน้าหลัก",
        search: "ค้นหาบทความ",
        clear: "ล้างคำค้น",
        category: "หมวดหมู่บทความ",
        allCategories: "ทุกหมวดหมู่",
        empty: "ไม่พบบทความ",
        loading: "กำลังโหลดบทความ",
        failed: "โหลดบทความไม่สำเร็จ",
        categoryFailed: "โหลดหมวดหมู่ไม่สำเร็จ",
        unavailable: "บทความนี้ไม่พร้อมให้อ่าน",
        retry: "ลองอีกครั้ง",
        more: "ดูบทความเพิ่มเติม",
    },
    en: {
        title: "Food Blog",
        viewAll: "View all articles",
        home: "Home",
        search: "Search articles",
        clear: "Clear search",
        category: "Article category",
        allCategories: "All categories",
        empty: "No articles found",
        loading: "Loading articles",
        failed: "Could not load articles",
        categoryFailed: "Could not load categories",
        unavailable: "This article is unavailable",
        retry: "Try again",
        more: "Load more articles",
    },
};
