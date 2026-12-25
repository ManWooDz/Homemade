const thumbnails = import.meta.glob("../assets/home-menu-thumbnails/*.webp", {
    eager: true,
    import: "default",
    query: "?url&no-inline",
});

export function homeMenuThumbnail(image) {
    const match = typeof image === "string" && /^\/images\/menus\/([a-z0-9_]+)\.png$/i.exec(image);
    return match ? thumbnails[`../assets/home-menu-thumbnails/${match[1].toLowerCase()}.webp`] : undefined;
}
