export function hasFoodPhoto(image, ingredient = false) {
    return typeof image === "string" && Boolean(image.trim()) && !/no-image-available/i.test(image)
        && (!ingredient || !image.startsWith("https://images.unsplash.com/photo-1592924357228-91a4daadcfea"));
}
