import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import { bannerSwipeDirection, foodBlogCopy, readFoodBlog, wrapBannerPosition } from "../utils/foodBlog";
import "./foodBlogBanner.css";

const AUTOPLAY_MS = 4000;
const TRANSITION_FALLBACK_MS = 360;
const HOME_REFRESH_MS = 30_000;
const MOTION_PREFERENCE = "(prefers-reduced-motion: reduce)";

function BannerLink({ article, focused = true }) {
    const photo = article.banner_url || article.cover_url;
    return (
        <Link to={`/food-blog/${article.id}`} aria-label={article.title} draggable={false} tabIndex={focused ? undefined : -1}
            className="food-blog-banner__link">
            {photo && <img src={photo} alt="" draggable={false} className={article.banner_url ? "food-blog-banner__artwork" : undefined} />}
            {!article.banner_url && <span>{article.title}</span>}
        </Link>
    );
}

function BannerCarousel({ articles, label }) {
    const count = articles.length;
    const [motion, setMotion] = useState({ position: 1, sliding: false });
    const [shift, setShift] = useState(0);
    const [held, setHeld] = useState(false);
    const [keyboardFocused, setKeyboardFocused] = useState(false);
    const [reduced, setReduced] = useState(() => window.matchMedia(MOTION_PREFERENCE).matches);
    const [visible, setVisible] = useState(() => !document.hidden);
    const pointer = useRef(null);
    const suppressClick = useRef(false);

    useEffect(() => {
        const query = window.matchMedia(MOTION_PREFERENCE);
        const updateMotion = event => setReduced(event.matches);
        const updateVisibility = () => setVisible(!document.hidden);
        query.addEventListener("change", updateMotion);
        document.addEventListener("visibilitychange", updateVisibility);
        return () => {
            query.removeEventListener("change", updateMotion);
            document.removeEventListener("visibilitychange", updateVisibility);
        };
    }, []);

    const settle = useCallback(() => {
        setMotion(previous => previous.sliding
            ? { position: wrapBannerPosition(previous.position, count), sliding: false }
            : previous);
    }, [count]);

    const slide = useCallback((direction, snapBack = false) => {
        setMotion(previous => {
            if (previous.sliding) return previous;
            const position = previous.position + direction;
            return reduced
                ? { position: wrapBannerPosition(position, count), sliding: false }
                : { position, sliding: direction !== 0 || snapBack };
        });
    }, [count, reduced]);

    useEffect(() => {
        if (motion.sliding) {
            // A short swipe can end exactly at the destination with no transition to observe.
            const timeout = window.setTimeout(settle, TRANSITION_FALLBACK_MS);
            return () => window.clearTimeout(timeout);
        }
        if (held || keyboardFocused || reduced || !visible) return;
        const timeout = window.setTimeout(() => slide(1), AUTOPLAY_MS);
        return () => window.clearTimeout(timeout);
    }, [held, keyboardFocused, motion, reduced, settle, slide, visible]);

    function beginDrag(event) {
        if (!event.isPrimary || event.button !== 0 || pointer.current) return;
        suppressClick.current = false;
        pointer.current = {
            id: event.pointerId, x: event.clientX, y: event.clientY, width: event.currentTarget.clientWidth,
            horizontal: false,
        };
        setHeld(true);
    }

    function moveDrag(event) {
        const start = pointer.current;
        if (start?.id !== event.pointerId) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8 && !start.horizontal) return;
        suppressClick.current = true;
        if (!start.horizontal && Math.abs(dx) > Math.abs(dy)) {
            event.currentTarget.setPointerCapture(event.pointerId);
            start.horizontal = true;
            if (motion.sliding) settle();
        }
        if (start.horizontal) setShift(Math.max(-start.width, Math.min(start.width, dx)));
    }

    function finishDrag(event, cancelled = false) {
        const start = pointer.current;
        if (start?.id !== event.pointerId) return;
        pointer.current = null;
        setHeld(false);
        setShift(0);
        if (start.horizontal) {
            const direction = cancelled ? 0 : bannerSwipeDirection(event.clientX - start.x, start.width);
            slide(direction, shift !== 0);
        }
    }

    return (
        <div className="food-blog-banner food-blog-banner--carousel" role="group" aria-label={label} tabIndex={0}
            onFocus={event => setKeyboardFocused(event.target.matches(":focus-visible"))}
            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocused(false); }}
            onKeyDown={event => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                event.currentTarget.focus();
                if (!held) slide(event.key === "ArrowRight" ? 1 : -1);
            }}
            onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={finishDrag}
            onPointerLeave={event => { if (event.pointerType === "mouse" && !pointer.current?.horizontal) finishDrag(event, true); }}
            onPointerCancel={event => finishDrag(event, true)}
            onLostPointerCapture={event => { if (event.target === event.currentTarget) finishDrag(event, true); }}
            onDragStart={event => event.preventDefault()}
            onClickCapture={event => {
                if (suppressClick.current && event.detail !== 0) {
                    event.preventDefault();
                    event.stopPropagation();
                }
            }}>
            <div className="food-blog-banner__track"
                style={{ transform: `translate3d(calc(${-motion.position * 100}% + ${shift}px), 0, 0)`, transition: motion.sliding ? undefined : "none" }}
                onTransitionEnd={event => { if (event.target === event.currentTarget && event.propertyName === "transform") settle(); }}>
                {[articles[count - 1], ...articles, articles[0]].map((article, index) => (
                    <div key={`${index}-${article.id}`} className="food-blog-banner__slide" aria-hidden={index !== motion.position}>
                        <BannerLink article={article} focused={index === motion.position} />
                    </div>
                ))}
            </div>
        </div>
    );
}

export default function FoodBlogBanner() {
    const { apiFetch } = useAuth();
    const { locale } = useLocale();
    const copy = foodBlogCopy[locale];
    const [articles, setArticles] = useState([]);

    useEffect(() => {
        let controller;
        const load = async () => {
            controller?.abort();
            const request = new AbortController();
            controller = request;
            try {
                const data = await readFoodBlog(apiFetch, "/api/food-blog/home", request.signal);
                if (!request.signal.aborted) setArticles(data.slice(0, 5));
            } catch { /* The Home page still works when this section is unavailable. */ }
        };
        void load();
        const refresh = window.setInterval(() => { if (!document.hidden) void load(); }, HOME_REFRESH_MS);
        window.addEventListener("focus", load);
        return () => {
            controller?.abort();
            window.clearInterval(refresh);
            window.removeEventListener("focus", load);
        };
    }, [apiFetch]);

    if (!articles.length) return null;

    return (
        <section aria-label={copy.title} className="mb-6">
            {articles.length === 1
                ? <div className="food-blog-banner"><BannerLink article={articles[0]} /></div>
                : <BannerCarousel key={articles.map(article => article.id).join(",")} articles={articles} label={copy.title} />}
            <Link to="/food-blog" className="mt-1 ml-auto flex w-fit min-h-11 items-center gap-1 rounded px-1 text-sm font-semibold text-[#9A341E] underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-offset-2">
                {copy.viewAll}<ArrowRight size={15} aria-hidden="true" />
            </Link>
        </section>
    );
}
