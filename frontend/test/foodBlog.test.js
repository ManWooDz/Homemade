import assert from "node:assert/strict";
import test from "node:test";
import { bannerSwipeDirection, foodBlogArticlesPath, wrapBannerPosition } from "../src/utils/foodBlog.js";

test("article search encodes its title, category, and cursor together", () => {
    const path = foodBlogArticlesPath({ query: "  แกง & soup ", categoryId: "3", cursor: "12+1=" });
    const url = new URL(path, "https://homemade.test");
    assert.equal(url.pathname, "/api/food-blog/articles");
    assert.deepEqual(Object.fromEntries(url.searchParams), { q: "แกง & soup", category_id: "3", cursor: "12+1=" });
});

test("clearing an article title leaves the selected category in the request", () => {
    assert.equal(foodBlogArticlesPath({ query: " ", categoryId: "3" }), "/api/food-blog/articles?category_id=3");
});

test("the duplicate slides settle on the corresponding original and leave intermediate slides alone", () => {
    assert.equal(wrapBannerPosition(0, 5), 5);
    assert.equal(wrapBannerPosition(6, 5), 1);
    assert.equal(wrapBannerPosition(4, 5), 4);
});

test("banner follows a horizontal swipe with enough distance and otherwise settles back", () => {
    assert.equal(bannerSwipeDirection(-75, 350), 1);
    assert.equal(bannerSwipeDirection(75, 350), -1);
    assert.equal(bannerSwipeDirection(-24, 350), 0);
});
