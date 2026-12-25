import { useEffect, useRef, useState } from "react";
import FoodThumbnail from "./FoodThumbnail";

export default function MenuCardImage({ image, thumbnail, eager, className = "" }) {
    const frame = useRef(null);
    const [showImage, setShowImage] = useState(() => eager || typeof IntersectionObserver === "undefined");
    const [failedThumbnail, setFailedThumbnail] = useState(null);
    const useThumbnail = thumbnail && thumbnail !== failedThumbnail;

    useEffect(() => {
        if (showImage) return;
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                setShowImage(true);
                observer.disconnect();
            }
        }, { rootMargin: "0px 0px 160px" });
        observer.observe(frame.current);
        return () => observer.disconnect();
    }, [showImage]);

    return (
        <span ref={frame} className="mb-3 block aspect-square w-full overflow-hidden rounded-full bg-gray-100">
            {showImage && (useThumbnail ? (
                <img src={thumbnail} alt="" className={`h-full w-full object-cover ${className}`}
                    onError={() => setFailedThumbnail(thumbnail)} />
            ) : (
                <FoodThumbnail key={image} image={image} className={className} />
            ))}
        </span>
    );
}

export function MenuCardSkeletons({ label, count = 2, className = "" }) {
    return (
        <div>
            <p role="status" className="sr-only">{label}</p>
            <div aria-hidden="true" className={`grid grid-cols-2 gap-4 ${className}`}>
                {Array.from({ length: count }, (_, index) => (
                    <div key={index} className="rounded-3xl border border-gray-200 bg-white p-3">
                        <div className="motion-safe:animate-pulse">
                            <div className="mb-3 aspect-square w-full rounded-full bg-gray-100" />
                            <div className="mb-2 flex h-6 items-center">
                                <div className="h-3 w-3/4 rounded-full bg-gray-200" />
                            </div>
                            <div className="flex flex-col gap-1">
                                <div className="h-5 w-1/2 rounded-full bg-gray-100" />
                                <div className="h-5 w-2/5 rounded-full bg-gray-100" />
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
