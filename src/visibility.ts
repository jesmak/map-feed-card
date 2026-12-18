/**
 * When a card is in view, or nearly. Starting a map blocks the page for a moment, so one further down the dashboard, in
 * a closed section or behind a condition starts only when it is about to be seen.
 */

// How far outside the window a card counts as nearly in view, so its map is there when it scrolls in.
const NEAR_VIEW = "200px";
/**
 * How long a card has to stay there. A sections view places its cards before those above them have their height, so
 * every card is at the top of the window for a moment as the page loads.
 */
export const SETTLE_MS = 200;

/** Calls `onNear` once, when `element` has settled in view or nearly, and returns what stops the waiting. */
export function whenNearView(element: Element, onNear: () => void): () => void {
    let settling: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
        (entries) => {
            clearTimeout(settling);
            // The newest is last.
            if (!entries[entries.length - 1].isIntersecting) return;
            settling = setTimeout(() => {
                observer.disconnect();
                onNear();
            }, SETTLE_MS);
        },
        { rootMargin: NEAR_VIEW },
    );
    observer.observe(element);
    return () => {
        clearTimeout(settling);
        observer.disconnect();
    };
}
