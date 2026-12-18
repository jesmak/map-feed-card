import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SETTLE_MS, whenNearView } from "../src/visibility";

/** The browser's IntersectionObserver, with what it sees reported by the test. */
class FakeObserver {
    static last: FakeObserver;
    disconnected = false;
    constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {
        FakeObserver.last = this;
    }
    observe() {}
    disconnect() {
        this.disconnected = true;
    }
    report(...seen: boolean[]) {
        this.callback(seen.map((isIntersecting) => ({ isIntersecting })));
    }
}

describe("whenNearView", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal("IntersectionObserver", FakeObserver);
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it("calls once, when the element has stayed in view", () => {
        const onNear = vi.fn();
        whenNearView(document.createElement("div"), onNear);
        FakeObserver.last.report(false);
        vi.advanceTimersByTime(SETTLE_MS);
        expect(onNear).not.toHaveBeenCalled();

        FakeObserver.last.report(true);
        expect(onNear).not.toHaveBeenCalled();
        vi.advanceTimersByTime(SETTLE_MS);
        expect(onNear).toHaveBeenCalledTimes(1);
        expect(FakeObserver.last.disconnected).toBe(true);
    });

    it("doesn't count a card at the top only until those above it have their height", () => {
        const onNear = vi.fn();
        whenNearView(document.createElement("div"), onNear);
        FakeObserver.last.report(true);
        vi.advanceTimersByTime(SETTLE_MS / 2);
        FakeObserver.last.report(false);
        vi.advanceTimersByTime(SETTLE_MS);
        FakeObserver.last.report(true, false);
        vi.advanceTimersByTime(SETTLE_MS);
        expect(onNear).not.toHaveBeenCalled();
    });

    it("never calls once stopped", () => {
        const onNear = vi.fn();
        const stop = whenNearView(document.createElement("div"), onNear);
        FakeObserver.last.report(true);
        stop();
        vi.advanceTimersByTime(SETTLE_MS);
        expect(onNear).not.toHaveBeenCalled();
        expect(FakeObserver.last.disconnected).toBe(true);
    });
});
