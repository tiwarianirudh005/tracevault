import { useEffect, useRef, useState } from 'react';

function prefersReducedMotion() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return false;
    }
    try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
        return false;
    }
}

/**
 * Lightweight IntersectionObserver reveal hook safe for Jira Custom UI iframes.
 * Uses a low threshold (0.05) and a short fallback timer (600ms) so elements
 * never remain stuck at opacity: 0 if the host iframe manages scrolling externally.
 */
export function useScrollReveal({
    threshold = 0.05,
    rootMargin = '0px 0px -12px 0px',
    fallbackMs = 600,
} = {}) {
    const ref = useRef(null);
    const [isVisible, setIsVisible] = useState(() => (
        prefersReducedMotion() || typeof IntersectionObserver === 'undefined'
    ));

    useEffect(() => {
        if (isVisible) {
            return undefined;
        }

        const node = ref.current;
        if (!node || typeof IntersectionObserver === 'undefined') {
            setIsVisible(true);
            return undefined;
        }

        let cancelled = false;
        const reveal = () => {
            if (!cancelled) {
                setIsVisible(true);
            }
        };

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting || entry.intersectionRatio > 0)) {
                    observer.disconnect();
                    reveal();
                }
            },
            { threshold, rootMargin }
        );

        observer.observe(node);

        // Jira iframe safety net: ensure elements always become visible even
        // if scroll events are handled outside the iframe viewport.
        const timer = window.setTimeout(() => {
            observer.disconnect();
            reveal();
        }, fallbackMs);

        return () => {
            cancelled = true;
            observer.disconnect();
            window.clearTimeout(timer);
        };
    }, [isVisible, threshold, rootMargin, fallbackMs]);

    return { ref, isVisible };
}

export default useScrollReveal;
