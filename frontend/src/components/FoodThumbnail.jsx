import { useState } from "react";
import { Apple, Carrot, Drumstick, CookingPot, Package } from "lucide-react";
import { hasFoodPhoto } from "../utils/foodThumbnail";

const ingredientIcons = {
    "meat & poultry": [Drumstick, "bg-orange-50 text-orange-800"],
    vegetables: [Carrot, "bg-green-50 text-green-800"],
    fruits: [Apple, "bg-rose-50 text-rose-800"],
};

export default function FoodThumbnail({ image, ingredient = false, category, className = "" }) {
    const [failedImage, setFailedImage] = useState(null);
    if (hasFoodPhoto(image, ingredient) && image !== failedImage) {
        return <img src={image} alt="" className={`h-full w-full object-cover ${className}`} onError={() => setFailedImage(image)} />;
    }
    const categoryKey = typeof category === "string" ? category.toLowerCase() : "";
    const [Icon, color] = ingredient
        ? (Object.hasOwn(ingredientIcons, categoryKey) ? ingredientIcons[categoryKey] : [Package, "bg-stone-100 text-stone-700"])
        : [CookingPot, "bg-orange-50 text-[#9F351F]"];
    return <span aria-hidden="true" className={`grid h-full w-full place-items-center ${color} ${className}`}>
        <Icon className="h-[45%] w-[45%]" strokeWidth={1.5} />
    </span>;
}
