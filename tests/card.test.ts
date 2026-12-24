import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeAssistant } from "../src/hass";
import { aircraftFeature, cameraFeature, feedState, roadworkLine, shipFeature, trainFeature } from "./support/fakes";

// happy-dom has no WebGL, and the tile proxy is Home Assistant's; the card is tested without its map.
const drawn = vi.hoisted(() => ({
    updates: [] as Array<Record<string, unknown>>,
    /** How many times the card has asked the map for its style. */
    styled: 0,
    fits: 0,
    bounds: null as unknown,
    byItems: false,
    moved: false,
    reveals: [] as Array<[unknown, number]>,
    besides: [] as number[],
    shapeReveals: [] as Array<[unknown, number]>,
    /** Fits and reveals in the order the card asked for them. */
    order: [] as string[],
}));
vi.mock("../src/map", () => ({
    FeedMap: class {
        async init() {}
        async setStyle() {
            drawn.styled += 1;
        }
        update(content: Record<string, unknown>) {
            drawn.updates.push(content);
        }
        get moved() {
            return drawn.moved;
        }
        fit(bounds: unknown, byItems: boolean) {
            drawn.order.push("fit");
            drawn.fits += 1;
            drawn.bounds = bounds;
            drawn.byItems = byItems;
        }
        reveal(position: unknown, covered: number, beside: number) {
            drawn.besides.push(beside);
            drawn.order.push("reveal");
            drawn.reveals.push([position, covered]);
        }
        revealShape(bounds: unknown, covered: number) {
            drawn.shapeReveals.push([bounds, covered]);
        }
        resize() {}
        tapped() {
            drawn.order.push("tapped");
        }
        destroy() {}
    },
}));
vi.mock("../src/map-tiles", () => ({ ensureToken: async () => {} }));
// In view at once, unless a test keeps the card waiting.
const near = vi.hoisted(() => ({ waiting: false, show: () => {} }));
vi.mock("../src/visibility", () => ({
    whenNearView: (_: Element, onNear: () => void) => {
        near.show = onNear;
        if (!near.waiting) onNear();
        return () => {};
    },
}));

const { MapFeedCard } = await import("../src/map-feed-card");

function hass(states: Record<string, ReturnType<typeof feedState>>): HomeAssistant {
    return {
        states,
        entities: { "sensor.trains": { platform: "digitraffic_live" } },
        connection: { sendMessagePromise: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() },
        themes: { darkMode: true },
        locale: { language: "en" },
        callService: vi.fn(async () => ({ response: { details: [{ label: "Cars", value: "7" }] } })),
    };
}

async function mount(config: Record<string, unknown>, states: Record<string, ReturnType<typeof feedState>>) {
    const card = document.createElement("map-feed-card") as InstanceType<typeof MapFeedCard>;
    card.setConfig({ type: "custom:map-feed-card", ...config });
    card.hass = hass(states);
    document.body.append(card);
    await card.updateComplete;
    // The map starts after the first render, and draws on the next.
    await new Promise((resolve) => setTimeout(resolve));
    await card.updateComplete;
    return card;
}

function shadowText(card: HTMLElement): string {
    // A drawn arrow reads as the character it stands for.
    const root = card.shadowRoot!.querySelector("ha-card")!.cloneNode(true) as HTMLElement;
    root.querySelectorAll("svg.to").forEach((arrow) => arrow.replaceWith("→"));
    return root.textContent!.replace(/\s+/g, " ");
}

afterEach(() => {
    document.body.innerHTML = "";
    drawn.updates = [];
    drawn.fits = 0;
    drawn.bounds = null;
    drawn.moved = false;
});

describe("map-feed-card", () => {
    it("offers the first map feed from the card picker", () => {
        const states = {
            "light.kitchen": { entity_id: "light.kitchen", state: "on", attributes: {} },
            "sensor.trains": feedState("sensor.trains", []),
        };
        expect(MapFeedCard.getStubConfig(hass(states))).toEqual({ entities: ["sensor.trains"] });
    });

    /** What the card says in place of everything else, and the IDs behind its button. */
    const blocked = (card: HTMLElement) => {
        const message = card.shadowRoot!.querySelector(".blocked .look-message");
        return (
            message && {
                icon: message.querySelector("ha-icon")!.getAttribute("icon"),
                text: message.querySelector(".look-message-words")!.textContent,
                ids: [...message.querySelectorAll(".look-ids div")].map((id) => id.textContent),
            }
        );
    };

    it("asks for feeds when it has none, as its picker stub without a map feed, and starts no map", async () => {
        const stub = MapFeedCard.getStubConfig(hass({}));
        expect(stub).toEqual({ entities: [] });
        const card = await mount({ ...stub, title: "Ships", list: true }, {});
        expect(blocked(card)).toEqual({ icon: "mdi:cog-outline", text: "Add the map feeds in the card's settings", ids: [] });
        expect(card.shadowRoot!.querySelector(".look-title")!.textContent).toBe("Ships");
        for (const part of [".count", ".controls", ".list", ".map-top", ".map-bottom"])
            expect(card.shadowRoot!.querySelector(part), part).toBeNull();
        expect(drawn.updates).toHaveLength(0);
    });

    it("says only what is wrong when none of its feeds can be drawn, and comes back with one that can", async () => {
        const trains = feedState("sensor.trains", [trainFeature()]);
        const plain = { entity_id: "sensor.plain", state: "3", attributes: {} };
        const card = await mount({ entities: ["sensor.gone", "sensor.plain", "sensor.trains"] }, { "sensor.plain": plain });
        expect(blocked(card)).toEqual({
            icon: "mdi:help-circle-outline",
            text: "2 sensors not found",
            ids: ["sensor.gone", "sensor.trains"],
        });
        // The covered map's controls take no keyboard focus.
        const map = card.shadowRoot!.querySelector(".map")!;
        expect(map.hasAttribute("inert")).toBe(true);
        card.hass = hass({ "sensor.trains": trains });
        await card.updateComplete;
        expect(blocked(card)).toBeNull();
        expect(map.hasAttribute("inert")).toBe(false);
        card.setConfig({ type: "custom:map-feed-card", entities: ["sensor.trains"] });
        card.hass = hass({ "sensor.trains": { ...trains, state: "unavailable" } });
        await card.updateComplete;
        expect(blocked(card)).toEqual({
            icon: "mdi:cloud-off-outline",
            text: "The map feed is not available right now",
            ids: ["sensor.trains"],
        });
    });

    it("keeps its toggles while a hidden feed could be shown", async () => {
        const states = { "sensor.trains": feedState("sensor.trains", [trainFeature()]) };
        const card = await mount({ entities: ["sensor.gone", { entity: "sensor.trains", hidden: true }] }, states);
        expect(blocked(card)).toBeNull();
        expect(card.shadowRoot!.querySelectorAll(".toggle")).toHaveLength(2);
        const neither = await mount({ entities: ["sensor.gone", { entity: "sensor.away", hidden: true }] }, states);
        expect(blocked(neither)?.text).toBe("Sensor not found");
    });

    it("starts its map only once it is nearly in view", async () => {
        near.waiting = true;
        try {
            const card = await mount({ entities: ["sensor.trains"] }, { "sensor.trains": feedState("sensor.trains", [trainFeature()]) });
            expect(drawn.updates).toHaveLength(0);
            near.show();
            await card.updateComplete;
            await new Promise((resolve) => setTimeout(resolve));
            await card.updateComplete;
            expect(drawn.updates.length).toBeGreaterThan(0);
        } finally {
            near.waiting = false;
        }
    });

    it("draws the feed's points, fits the map to them once, and explains its colours", async () => {
        const card = await mount(
            { entities: [{ entity: "sensor.trains", color_by: "delay" }] },
            { "sensor.trains": feedState("sensor.trains", [trainFeature()]) },
        );
        const content = drawn.updates.at(-1)!;
        expect(content.points).toHaveLength(1);
        expect((content.points as Array<{ key: string; color: string }>)[0]).toMatchObject({
            key: "sensor.trains|train:2026-09-14/8",
            color: "#c62828",
        });
        expect(drawn.fits).toBe(1);
        // The delay legend is the card's own, with the feed's thresholds.
        const legend = [...card.shadowRoot!.querySelectorAll(".legend span")].map((entry) => entry.textContent);
        expect(legend).toEqual(["on time", "3+ min", "10+ min"]);
    });

    it("shows the selected item's details and loads its detail action from its own integration", async () => {
        const states = { "sensor.trains": feedState("sensor.trains", [trainFeature()]) };
        const card = await mount({ entities: ["sensor.trains"] }, states);
        (card as unknown as { select(key: string): void }).select("sensor.trains|train:2026-09-14/8");
        card["fold"](false);
        await card.updateComplete;
        await new Promise((resolve) => setTimeout(resolve));
        await card.updateComplete;
        const text = shadowText(card);
        expect(text).toContain("Joensuu → Helsinki");
        expect(text).toContain("11 min late");
        expect(text).toContain("Juna on myöhässä ratatöiden vuoksi.");
        expect(text).toContain("Cars");
        expect(card.hass!.callService).toHaveBeenCalledWith(
            "digitraffic_live",
            "get_train_composition",
            expect.anything(),
            undefined,
            false,
            true,
        );
    });

    it("doesn't call a detail action of an integration the feed doesn't come from", async () => {
        const states = { "sensor.trains": feedState("sensor.trains", [trainFeature()]) };
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const card = document.createElement("map-feed-card") as InstanceType<typeof MapFeedCard>;
        card.setConfig({ type: "custom:map-feed-card", entities: ["sensor.trains"] });
        card.hass = { ...hass(states), entities: { "sensor.trains": { platform: "template" } } };
        document.body.append(card);
        await card.updateComplete;
        (card as unknown as { select(key: string): void }).select("sensor.trains|train:2026-09-14/8");
        await card.updateComplete;
        await new Promise((resolve) => setTimeout(resolve));
        await card.updateComplete;
        expect(card.hass!.callService).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("not calling digitraffic_live.get_train_composition"));
        expect(shadowText(card)).toContain("Joensuu → Helsinki");
        warn.mockRestore();
    });

    it("drops an item past its max age on the tick, with no change to the feed", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        try {
            const updated = new Date(Date.now() - 9 * 60_000).toISOString();
            const states = { "sensor.ships": feedState("sensor.ships", [shipFeature({ updated })]) };
            const card = await mount({ entities: [{ entity: "sensor.ships", max_age_minutes: 10 }] }, states);
            expect((drawn.updates.at(-1)!.points as unknown[]).length).toBe(1);
            vi.advanceTimersByTime(90_000);
            await card.updateComplete;
            expect((drawn.updates.at(-1)!.points as unknown[]).length).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it("asks for the map's style on the tick even when nothing is drawn again", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        try {
            await mount({ entities: ["sensor.ships"] }, { "sensor.ships": feedState("sensor.ships", [shipFeature()]) });
            const before = { styled: drawn.styled, updates: drawn.updates.length };
            vi.advanceTimersByTime(30_000);
            expect({ styled: drawn.styled, updates: drawn.updates.length }).toEqual({ ...before, styled: before.styled + 1 });
        } finally {
            vi.useRealTimers();
        }
    });

    it("colours by delay only what can be late, and explains both colourings", async () => {
        const legend = [{ color: "#2e7d32", label: "Harbour" }];
        const both = await mount(
            { entities: [{ entity: "sensor.mixed", color_by: "delay" }] },
            { "sensor.mixed": feedState("sensor.mixed", [trainFeature(), shipFeature()], { legend }) },
        );
        const colours = (drawn.updates.at(-1)!.points as Array<{ color: string }>).map((point) => point.color);
        expect(colours).toEqual(["#c62828", "#ef6c00"]);
        const labels = [...both.shadowRoot!.querySelectorAll(".legend span")].map((entry) => entry.textContent!.trim());
        expect(labels).toEqual(["on time", "3+ min", "10+ min", "Harbour"]);

        document.body.innerHTML = "";
        const trains = await mount(
            { entities: [{ entity: "sensor.mixed", color_by: "delay" }] },
            { "sensor.mixed": feedState("sensor.mixed", [trainFeature()], { legend }) },
        );
        expect(trains.shadowRoot!.querySelector(".legend")!.textContent).not.toContain("Harbour");
    });

    it("explains its kind colours when the map has more than one kind and the feed no legend", async () => {
        const mixed = await mount(
            { entities: ["sensor.mixed"] },
            { "sensor.mixed": feedState("sensor.mixed", [trainFeature(), shipFeature(), shipFeature({ color: "#123456" })]) },
        );
        const labels = [...mixed.shadowRoot!.querySelectorAll(".legend span")].map((entry) => entry.textContent!.trim());
        expect(labels).toEqual(["Long-distance train", "Pilot boat"]);

        document.body.innerHTML = "";
        const ships = await mount({ entities: ["sensor.ships"] }, { "sensor.ships": feedState("sensor.ships", [shipFeature()]) });
        expect(ships.shadowRoot!.querySelector(".legend")).toBeNull();
    });

    it("offers a choice of order only when the feeds offer more than one", async () => {
        const key = (name: string) => ({ key: name, label: name, property: name });
        const one = await mount(
            { list: true, entities: ["sensor.buses"] },
            { "sensor.buses": feedState("sensor.buses", [trainFeature()], { list: { sort: [key("line")] } }) },
        );
        expect(one.shadowRoot!.querySelector(".sort")).toBeNull();

        document.body.innerHTML = "";
        const two = await mount(
            { list: true, entities: ["sensor.trains"] },
            { "sensor.trains": feedState("sensor.trains", [trainFeature()], { list: { sort: [key("delay"), key("number")] } }) },
        );
        expect(two.shadowRoot!.querySelectorAll(".sort option")).toHaveLength(2);
    });

    it("hands the map a feed's attribution as text, never as markup", async () => {
        await mount(
            { entities: ["sensor.trains"] },
            { "sensor.trains": feedState("sensor.trains", [trainFeature()], { attribution: '<img src="http://tracker.example/p.gif">' }) },
        );
        const [attribution] = drawn.updates.at(-1)!.attributions as string[];
        expect(attribution).not.toContain("<");
        expect(attribution).toMatch(/^&#60;img/);
    });

    it("links a feed's attribution to its page, with both escaped", async () => {
        await mount(
            { entities: ["sensor.aircraft"] },
            {
                "sensor.aircraft": feedState("sensor.aircraft", [aircraftFeature()], {
                    attribution: "adsb.fi <b>",
                    attribution_url: 'https://adsb.fi/?a="x"',
                }),
            },
        );
        const [attribution] = drawn.updates.at(-1)!.attributions as string[];
        expect(attribution).toBe(
            '<a href="https://adsb.fi/?a=&#34;x&#34;" target="_blank" rel="noopener noreferrer">adsb.fi &#60;b&#62;</a>',
        );
    });

    it("opens a linked picture's page instead of showing it large", async () => {
        const card = await mount(
            { entities: ["sensor.aircraft"] },
            { "sensor.aircraft": feedState("sensor.aircraft", [aircraftFeature()]) },
        );
        (card as unknown as { select(key: string): void }).select("sensor.aircraft|aircraft:4ca8e1");
        card["fold"](false);
        await card.updateComplete;
        const link = card.shadowRoot!.querySelector<HTMLAnchorElement>("a.picture")!;
        expect(link.getAttribute("href")).toBe("https://example.org/photos/a320");
        expect(link.target).toBe("_blank");
        expect(link.querySelector("img")!.getAttribute("src")).toBe("https://example.org/photos/a320.jpg");
        expect(card.shadowRoot!.querySelector("button.picture")).toBeNull();
    });

    it.each<[string, boolean, Record<string, unknown>, string | undefined, boolean, number | null]>([
        [
            "glides a moving item, from the time its position was measured",
            true,
            { updated: "2026-09-14T21:09:41Z" },
            "2026-09-14T21:10:03Z",
            true,
            Date.parse("2026-09-14T21:09:41Z"),
        ],
        [
            "takes the time its feed last changed when the item has none",
            true,
            { updated: undefined },
            "2026-09-14T21:10:03Z",
            true,
            Date.parse("2026-09-14T21:10:03Z"),
        ],
        ["knows no time when neither has one", true, { updated: undefined }, undefined, true, null],
        ["doesn't glide a stationary item", true, { stationary: true }, "2026-09-14T21:10:03Z", false, Date.parse("2026-09-14T21:10:05Z")],
        ["doesn't glide when its feed doesn't", false, {}, "2026-09-14T21:10:03Z", false, Date.parse("2026-09-14T21:10:05Z")],
    ])("%s", async (_, glide, properties, lastUpdated, glides, reportedMs) => {
        const state = {
            ...feedState("sensor.ships", [shipFeature({ updated: "2026-09-14T21:10:05Z", ...properties })]),
            last_updated: lastUpdated,
        };
        await mount({ entities: [{ entity: "sensor.ships", glide }] }, { "sensor.ships": state });
        const [point] = drawn.updates.at(-1)!.points as Array<{ glide: boolean; reportedMs: number | null }>;
        expect(point.glide).toBe(glides);
        expect(point.reportedMs).toBe(reportedMs);
    });

    it("times each feed's items by when their own feed last changed", async () => {
        const state = (entity: string, lastUpdated: string) => ({
            ...feedState(entity, [shipFeature({ name: entity, updated: undefined })]),
            last_updated: lastUpdated,
        });
        await mount(
            {
                entities: [
                    { entity: "sensor.ships", glide: true },
                    { entity: "sensor.boats", glide: true },
                ],
            },
            {
                "sensor.ships": state("sensor.ships", "2026-09-14T21:10:03Z"),
                "sensor.boats": state("sensor.boats", "2026-09-14T21:10:09Z"),
            },
        );
        const points = drawn.updates.at(-1)!.points as Array<{ key: string; reportedMs: number | null }>;
        expect(points.map(({ key, reportedMs }) => [key.split("|")[0], reportedMs])).toEqual([
            ["sensor.ships", Date.parse("2026-09-14T21:10:03Z")],
            ["sensor.boats", Date.parse("2026-09-14T21:10:09Z")],
        ]);
    });

    it("counts one item in the singular", async () => {
        const card = await mount(
            { title: "Aircraft", entities: ["sensor.aircraft"] },
            {
                "sensor.aircraft": feedState("sensor.aircraft", [aircraftFeature()], {
                    list: { count: "ilma-alusta", count_one: "ilma-alus" },
                }),
            },
        );
        expect(card.shadowRoot!.querySelector(".count")!.textContent).toBe("1 ilma-alus");
    });

    it("frames a feed of lines by its lines, and offers only those that have something to show", async () => {
        const route = roadworkLine({ point: undefined, kind: "road.maintenance_track" });
        const named = { ...roadworkLine({ point: undefined, name: "Road 6" }), id: "road:6" };
        const card = await mount(
            { list: true, entities: ["sensor.routes"] },
            { "sensor.routes": feedState("sensor.routes", [route, named]) },
        );
        expect(drawn.fits).toBe(1);
        expect(drawn.updates.at(-1)!.shapes).toHaveLength(2);
        expect([...card.shadowRoot!.querySelectorAll(".row-title")].map((title) => title.textContent)).toEqual(["Road 6"]);
    });

    it("keeps a feed out of the list, shows its item's details over the map, and gives a shared legend entry once", async () => {
        const area = (id: string, name: string, dashed: boolean) => ({
            type: "Feature",
            id,
            geometry: {
                type: "Polygon",
                coordinates: [
                    [
                        [27.2, 60.6],
                        [27.3, 60.6],
                        [27.3, 60.7],
                        [27.2, 60.6],
                    ],
                ],
            },
            properties: { name, kind: "air.area", color: "#d4603f", dashed, details: [{ label: "Height", value: "SFC – 1900 ft" }] },
        });
        const restricted = { color: "#d4603f", label: "Restricted area" };
        const card = await mount(
            // A feed that can't be drawn, so the list has a problem to show.
            { title: "Airspace", list: true, entities: ["sensor.notams", { entity: "sensor.standing", in_list: false }, "sensor.gone"] },
            {
                "sensor.notams": feedState("sensor.notams", [area("area:EFR1", "Exercise", false)], {
                    legend: [restricted],
                    list: { sort: [{ key: "distance", label: "Distance", property: "distance_km" }] },
                }),
                "sensor.standing": feedState("sensor.standing", [area("area:EFR2", "Range", true)], {
                    // The same colour and label dashed is an entry of its own.
                    legend: [restricted, { ...restricted, dashed: true }],
                    list: { sort: [{ key: "code", label: "Code", property: "code" }] },
                }),
            },
        );
        expect([...card.shadowRoot!.querySelectorAll(".row-title")].map((title) => title.textContent)).toEqual(["Exercise"]);
        // Neither counted nor offering its order.
        expect(card.shadowRoot!.querySelector(".count")!.textContent).toBe("1 item");
        expect(card.shadowRoot!.querySelector(".sort")).toBeNull();
        expect((drawn.updates.at(-1)!.shapes as Array<{ shape: { dashed: boolean } }>).map(({ shape }) => shape.dashed)).toEqual([
            false,
            true,
        ]);
        const legend = [...card.shadowRoot!.querySelectorAll(".legend span")];
        expect(legend.map((entry) => [entry.textContent!.trim(), entry.querySelector("i.dashed") !== null])).toEqual([
            ["Restricted area", false],
            ["Restricted area", true],
        ]);

        expect(card.shadowRoot!.querySelector(".sheet")).toBeNull();
        (card as unknown as { select(key: string): void }).select("sensor.standing|area:EFR2");
        await card.updateComplete;
        const sheet = card.shadowRoot!.querySelector(".sheet")!;
        expect(sheet.textContent).toContain("SFC – 1900 ft");
        // The list shows the problem, and the sheet doesn't repeat it.
        expect(card.shadowRoot!.querySelector(".rows .fault")).not.toBeNull();
        expect(sheet.querySelector(".fault")).toBeNull();
        (card as unknown as { select(key: string): void }).select("sensor.notams|area:EFR1");
        await card.updateComplete;
        expect(card.shadowRoot!.querySelector(".sheet")).toBeNull();
    });

    it("explains a cancelled train's grey in the delay legend", async () => {
        const card = await mount(
            { entities: [{ entity: "sensor.trains", color_by: "delay" }] },
            { "sensor.trains": feedState("sensor.trains", [trainFeature({ cancelled: true })]) },
        );
        const labels = [...card.shadowRoot!.querySelectorAll(".legend span")].map((entry) => entry.textContent!.trim());
        expect(labels).toContain("cancelled");
        expect(labels).not.toContain("no delay information");
    });

    describe("the feeds' toggles", () => {
        const toggles = (card: HTMLElement) => [...card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".toggle")];
        const tap = async (card: InstanceType<typeof MapFeedCard>, index: number) => {
            toggles(card)[index]!.click();
            await card.updateComplete;
        };
        const states = () => ({
            "sensor.trains": feedState("sensor.trains", [trainFeature()], {
                friendly_name: "Trains near home",
                list: { sort: [{ key: "delay", label: "Delay", property: "delay_minutes" }] },
            }),
            "sensor.ships": feedState("sensor.ships", [shipFeature()], {
                legend: [{ color: "#2e7d32", label: "Harbour" }],
                list: { sort: [{ key: "speed", label: "Speed", property: "speed" }] },
            }),
        });

        it("are none with a single feed, or when turned off", async () => {
            expect(toggles(await mount({ entities: ["sensor.trains"] }, states()))).toHaveLength(0);
            expect(toggles(await mount({ entities: ["sensor.trains", "sensor.ships"], toggles: false }, states()))).toHaveLength(0);
        });

        it("name each feed by its own name, or by its sensor's", async () => {
            const card = await mount({ entities: ["sensor.trains", { entity: "sensor.ships", name: "Ships" }] }, states());
            expect(toggles(card).map((toggle) => toggle.textContent!.trim())).toEqual(["Trains near home", "Ships"]);
            expect(toggles(card).map((toggle) => toggle.getAttribute("aria-pressed"))).toEqual(["true", "true"]);
        });

        it("hide a feed from the map, the list and the legend with a tap, and show it again", async () => {
            const card = await mount({ list: true, entities: ["sensor.trains", "sensor.ships"] }, states());
            const keys = () => (drawn.updates.at(-1)!.points as Array<{ key: string }>).map(({ key }) => key.split("|")[0]);
            expect(keys()).toEqual(["sensor.trains", "sensor.ships"]);
            const fits = drawn.fits;
            await tap(card, 1);
            expect(keys()).toEqual(["sensor.trains"]);
            expect(card.shadowRoot!.querySelectorAll(".item")).toHaveLength(1);
            expect(card.shadowRoot!.querySelector(".legend")?.textContent ?? "").not.toContain("Harbour");
            expect(toggles(card)[1]!.getAttribute("aria-pressed")).toBe("false");
            // Only one order is left, so there is nothing to choose.
            expect(card.shadowRoot!.querySelector(".sort")).toBeNull();
            await tap(card, 1);
            expect(keys()).toEqual(["sensor.trains", "sensor.ships"]);
            expect(card.shadowRoot!.querySelector(".legend")!.textContent).toContain("Harbour");
            // The map stays where it is.
            expect(drawn.fits).toBe(fits);
        });

        it("drop the selection with the feed it came from, and keep its order for when it is shown again", async () => {
            const card = await mount({ list: true, entities: ["sensor.trains", "sensor.ships"] }, states());
            (card as unknown as { select(key: string): void }).select("sensor.ships|ship:230113940");
            card["sortKey"] = "speed";
            await card.updateComplete;
            await tap(card, 1);
            expect(card["selected"]).toBeNull();
            expect(card.shadowRoot!.querySelector(".sort")).toBeNull();
            await tap(card, 1);
            expect(card.shadowRoot!.querySelector<HTMLSelectElement>(".sort select")!.value).toBe("speed");
        });

        it("say so when every feed is hidden", async () => {
            const card = await mount({ list: true, entities: ["sensor.trains", "sensor.ships"] }, states());
            await tap(card, 0);
            await tap(card, 1);
            expect(card.shadowRoot!.querySelector(".list .look-message-words")!.textContent).toBe("Every feed is hidden");
        });

        it("start with a feed hidden as configured, and start over when the configuration changes it", async () => {
            const card = await mount({ entities: ["sensor.trains", { entity: "sensor.ships", hidden: true }] }, states());
            const keys = () => (drawn.updates.at(-1)!.points as Array<{ key: string }>).map(({ key }) => key.split("|")[0]);
            expect(keys()).toEqual(["sensor.trains"]);
            expect(toggles(card).map((toggle) => toggle.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
            // A tap shows it, and a change elsewhere in the configuration leaves the taps as they are.
            await tap(card, 1);
            card.setConfig({
                type: "custom:map-feed-card",
                title: "Map",
                entities: ["sensor.trains", { entity: "sensor.ships", hidden: true }],
            });
            await card.updateComplete;
            expect(keys()).toEqual(["sensor.trains", "sensor.ships"]);
            card.setConfig({ type: "custom:map-feed-card", entities: [{ entity: "sensor.trains", hidden: true }, "sensor.ships"] });
            await card.updateComplete;
            expect(keys()).toEqual(["sensor.ships"]);
        });

        it("show a feed configured hidden when the card has no toggles to show it with", async () => {
            const card = await mount({ toggles: false, entities: ["sensor.trains", { entity: "sensor.ships", hidden: true }] }, states());
            expect((drawn.updates.at(-1)!.points as unknown[]).length).toBe(2);
            expect(toggles(card)).toHaveLength(0);
        });

        it("hide a feed's problem with it", async () => {
            const card = await mount({ entities: ["sensor.trains", "sensor.gone"] }, states());
            expect(shadowText(card)).toContain("sensor.gone");
            await tap(card, 1);
            expect(card.shadowRoot!.querySelector(".map-bottom")?.textContent ?? "").not.toContain("sensor.gone");
        });
    });

    describe("an item two feeds have", () => {
        const updated = new Date().toISOString();
        const roadwork = (overrides: Record<string, unknown> = {}) => ({
            type: "Feature",
            id: "roadwork:1",
            // Beside its line, so the framing shows that both are in it.
            geometry: { type: "Point", coordinates: [27.19, 60.59] },
            properties: { name: "Road 26, Hamina", kind: "road.roadwork", updated, subtitle: "One lane closed", ...overrides },
        });
        const states = (second: Record<string, unknown> = {}) => ({
            "sensor.north": feedState("sensor.north", [roadwork(), roadworkLine()]),
            "sensor.south": feedState("sensor.south", [roadwork(second), roadworkLine()]),
        });
        const keys = (what: "points" | "shapes") => (drawn.updates.at(-1)![what] as Array<{ key: string }>).map(({ key }) => key);
        const titles = (card: HTMLElement) => [...card.shadowRoot!.querySelectorAll(".row-title")].map((title) => title.textContent);

        it("is drawn, listed and counted once, with its line", async () => {
            const card = await mount({ title: "Roads", list: true, entities: ["sensor.north", "sensor.south"] }, states());
            expect(keys("points")).toEqual(["sensor.north|roadwork:1"]);
            expect(keys("shapes")).toEqual(["sensor.north|roadwork:1/line"]);
            expect(titles(card)).toEqual(["Road 26, Hamina"]);
            expect(card.shadowRoot!.querySelector(".count")!.textContent).toBe("1 item");
        });

        it("is drawn for each when the feeds tell different things of it, each with its own line", async () => {
            const card = await mount(
                { list: true, entities: ["sensor.north", "sensor.south"] },
                states({ subtitle: "Closed from Monday" }),
            );
            expect(titles(card)).toHaveLength(2);
            expect(drawn.updates.at(-1)!.shapes).toMatchObject([
                { selects: "sensor.north|roadwork:1" },
                { selects: "sensor.south|roadwork:1" },
            ]);
        });

        it("stays when the feed it was drawn from is hidden", async () => {
            const card = await mount({ list: true, entities: ["sensor.north", "sensor.south"] }, states());
            card.shadowRoot!.querySelector<HTMLButtonElement>(".toggle")!.click();
            await card.updateComplete;
            expect(keys("points")).toEqual(["sensor.south|roadwork:1"]);
            expect(titles(card)).toHaveLength(1);
        });

        it("is in the list when only the later feed is", async () => {
            const card = await mount({ list: true, entities: [{ entity: "sensor.north", in_list: false }, "sensor.south"] }, states());
            expect(titles(card)).toEqual(["Road 26, Hamina"]);
        });

        it("frames the map for the later feed when the first is left out of the framing", async () => {
            await mount({ entities: [{ entity: "sensor.north", frame: "off" }, "sensor.south"] }, states());
            expect(drawn.bounds).toEqual([
                [27.19, 60.59],
                [27.26, 60.66],
            ]);
        });
    });

    it("draws its map again when it is moved, though its feeds haven't changed", async () => {
        const card = await mount({ entities: ["sensor.trains"] }, { "sensor.trains": feedState("sensor.trains", [trainFeature()]) });
        const before = drawn.updates.length;
        // The dashboard's edit mode moves its cards, which disconnects and connects them again.
        document.body.append(document.createElement("div"));
        document.body.lastElementChild!.append(card);
        await card.updateComplete;
        await new Promise((resolve) => setTimeout(resolve));
        await card.updateComplete;
        expect(drawn.updates.length).toBeGreaterThan(before);
        expect(drawn.fits).toBe(2);
    });

    describe("a feed left out of the framing", () => {
        const area = (id: string, list: Record<string, unknown> = {}) => ({
            type: "Feature",
            id,
            geometry: {
                type: "MultiPolygon",
                coordinates: [
                    [
                        [
                            [20, 60],
                            [30, 60],
                            [30, 70],
                            [20, 70],
                            [20, 60],
                        ],
                    ],
                ],
            },
            properties: { name: "Korpivaara", kind: "air.area", details: [{ label: "Heights", value: "SFC – FL 95" }], list },
        });

        it("frames the map to the other feeds only", async () => {
            await mount(
                { entities: ["sensor.ships", { entity: "sensor.airspace", frame: false }] },
                {
                    "sensor.ships": feedState("sensor.ships", [shipFeature()]),
                    "sensor.airspace": feedState("sensor.airspace", [area("area:EFD910")]),
                },
            );
            expect(drawn.fits).toBe(1);
            expect(drawn.bounds).toEqual([
                [27.17012, 60.53044],
                [27.17012, 60.53044],
            ]);
            // Still drawn.
            expect(drawn.updates.at(-1)!.shapes).toHaveLength(1);
        });

        it("leaves what is drawn only for a selected point out of the framing", async () => {
            const trail = roadworkLine({ point: "ship:230113940", selected_only: true });
            await mount({ entities: ["sensor.ships"] }, { "sensor.ships": feedState("sensor.ships", [shipFeature(), trail]) });
            expect(drawn.bounds).toEqual([
                [27.17012, 60.53044],
                [27.17012, 60.53044],
            ]);
            expect(drawn.updates.at(-1)!.shapes).toHaveLength(1);
        });

        it("drops a fit still waiting for something to frame once the map has been moved", async () => {
            const states = (ships: unknown[]) => ({
                "sensor.ships": feedState("sensor.ships", ships),
                "sensor.airspace": feedState("sensor.airspace", [area("area:EFD910")]),
            });
            const entities = ["sensor.ships", { entity: "sensor.airspace", frame: false }];
            const waiting = await mount({ entities }, states([]));
            expect(drawn.fits).toBe(0);
            // Not moved: the first ship frames the map.
            waiting.hass = hass(states([shipFeature()]));
            await waiting.updateComplete;
            expect(drawn.fits).toBe(1);

            waiting.remove();
            drawn.fits = 0;
            const moved = await mount({ entities }, states([]));
            drawn.moved = true;
            moved.hass = hass(states([shipFeature()]));
            await moved.updateComplete;
            expect(drawn.fits).toBe(0);
        });

        describe("a feed with an area", () => {
            const bbox = { bbox: [60.4, 27.0, 60.7, 27.5] };
            const areaBounds = [
                [27.0, 60.4],
                [27.5, 60.7],
            ];
            const ships = (features: unknown[]) => ({ "sensor.ships": feedState("sensor.ships", features, { area: bbox }) });

            it("frames the map to the area by default", async () => {
                await mount({ entities: ["sensor.ships"] }, ships([shipFeature()]));
                expect(drawn.bounds).toEqual(areaBounds);
                expect(drawn.byItems).toBe(false);
            });

            it("frames the map to its items with frame: items, zoomed in less far", async () => {
                await mount({ entities: [{ entity: "sensor.ships", frame: "items" }] }, ships([shipFeature()]));
                expect(drawn.bounds).toEqual([
                    [27.17012, 60.53044],
                    [27.17012, 60.53044],
                ]);
                expect(drawn.byItems).toBe(true);
            });

            it("frames the map to the area with frame: items while the feed is empty", async () => {
                await mount({ entities: [{ entity: "sensor.ships", frame: "items" }] }, ships([]));
                expect(drawn.bounds).toEqual(areaBounds);
                expect(drawn.byItems).toBe(false);
            });
        });

        it("frames the map to every feed's part together, capped as by items when one feed frames by its items", async () => {
            const farShip = { ...shipFeature(), id: "ship:230000002", geometry: { type: "Point", coordinates: [27.9, 61.2] } };
            await mount(
                {
                    entities: [
                        { entity: "sensor.ferries", frame: "area" },
                        { entity: "sensor.ships", frame: "items" },
                        { entity: "sensor.airspace", frame: "off" },
                    ],
                },
                {
                    "sensor.ferries": feedState("sensor.ferries", [], { area: { bbox: [60.4, 27.0, 60.7, 27.5] } }),
                    "sensor.ships": feedState("sensor.ships", [farShip], { area: { bbox: [60.0, 26.0, 62.0, 29.0] } }),
                    "sensor.airspace": feedState("sensor.airspace", [area("area:EFD910")]),
                },
            );
            expect(drawn.bounds).toEqual([
                [27.0, 60.4],
                [27.9, 61.2],
            ]);
            expect(drawn.byItems).toBe(true);
        });

        it("leaves the map where it opens when every feed is left out", async () => {
            await mount(
                { entities: [{ entity: "sensor.airspace", frame: false }] },
                { "sensor.airspace": feedState("sensor.airspace", [area("area:EFD910")]) },
            );
            expect(drawn.fits).toBe(0);
        });
    });

    describe("a list row's tag", () => {
        const area = (id: string, list: Record<string, unknown> = {}) => ({
            type: "Feature",
            id,
            geometry: {
                type: "MultiPolygon",
                coordinates: [
                    [
                        [
                            [20, 60],
                            [30, 60],
                            [30, 70],
                            [20, 70],
                            [20, 60],
                        ],
                    ],
                ],
            },
            properties: { name: "Korpivaara", kind: "air.area", details: [{ label: "Heights", value: "SFC – FL 95" }], list },
        });

        it("shows a list row's tag at the row's end", async () => {
            const card = await mount(
                { entities: ["sensor.airspace"], list: true },
                {
                    "sensor.airspace": feedState("sensor.airspace", [
                        area("area:EFR1880", { title: "Restricted area EFR1880", tag: { text: "NEW", tone: "warning" } }),
                        {
                            ...area("area:EFD910", { title: "Korpivaara", tag: { text: "TODAY", tone: "item" } }),
                            properties: {
                                ...area("x").properties,
                                color: "#8f9aab",
                                list: { title: "Korpivaara", tag: { text: "TODAY", tone: "item" } },
                            },
                        },
                    ]),
                },
            );
            const row = card.shadowRoot!.querySelector(".row")!;
            expect(row.querySelector(".row-title")!.textContent).toBe("Restricted area EFR1880");
            // At the row's end with its value, so it takes no room from the title.
            expect(row.querySelector(".row-side > .tag.warning")!.textContent).toBe("NEW");
            // The item tone takes the item's own colour.
            const own = card.shadowRoot!.querySelector<HTMLElement>(".row .tag.item")!;
            expect(own.textContent).toBe("TODAY");
            expect(own.getAttribute("style")).toContain("background:#8f9aab");
        });
    });
});

describe("redrawing for a new hass", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = "";
    });

    // Home Assistant hands the card every change in the house. Its own sensors, the language and the locale (the time
    // format and time zone with it) are what change what the card shows.
    it.each<[string, (state: HomeAssistant) => HomeAssistant, number]>([
        [
            "another entity's change",
            (state) => ({
                ...state,
                states: {
                    ...state.states,
                    "sensor.elsewhere": { entity_id: "sensor.elsewhere", state: "2", last_changed: "", attributes: {} },
                },
            }),
            0,
        ],
        ["a new language", (state) => ({ ...state, locale: { ...state.locale!, language: "fi" }, language: "fi" }), 1],
        ["a new locale alone", (state) => ({ ...state, locale: { ...state.locale! } }), 1],
        ["a new language in the older field alone", (state) => ({ ...state, language: "sv" }), 1],
    ])("redraws as it should for %s", async (_name, change, renders) => {
        const element = await mount({ entities: ["sensor.trains"] }, { "sensor.trains": feedState("sensor.trains", [trainFeature()]) });
        const render = vi.spyOn(element as unknown as { render(): unknown }, "render");
        element.hass = change(element.hass!);
        await element.updateComplete;
        expect(render).toHaveBeenCalledTimes(renders);
    });
});

describe("the details", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        drawn.reveals = [];
        drawn.order = [];
    });

    const trains = { "sensor.trains": feedState("sensor.trains", [trainFeature()]) };
    type Card = InstanceType<typeof MapFeedCard>;
    const first = (card: Card) => [...card["view"]!.items.keys()][0]!;
    const parts = (card: Card) => {
        const root = card.shadowRoot!;
        return {
            sheet: !!root.querySelector("ha-card > .sheet"),
            side: !!root.querySelector(".map-wrap > .side"),
            row: !!root.querySelector(".item.open .unfold-body"),
        };
    };

    it("keeps the open row open until the next one's lookup has answered, or has taken too long", async () => {
        const two = { "sensor.trains": feedState("sensor.trains", [trainFeature(), shipFeature()]) };
        const card = await mount({ entities: ["sensor.trains"], list: true }, two);
        const [train, ship] = [...card["view"]!.items.keys()].sort((a) => (a.includes("train:") ? -1 : 1)) as [string, string];
        const open = () => card.shadowRoot!.querySelector<HTMLElement>(".item.open")?.dataset.key;
        card.hass = { ...card.hass!, callService: vi.fn(() => new Promise(() => {})) };
        card["select"](ship);
        await card.updateComplete;
        expect(open()).toBe(ship);
        card["select"](train);
        await card.updateComplete;
        expect(open()).toBe(ship);
        await new Promise((resolve) => setTimeout(resolve, 800));
        await card.updateComplete;
        expect(open()).toBe(train);
    });

    it("comes back with the tapped row open and the one before it closed, when it left the page halfway", async () => {
        const two = { "sensor.trains": feedState("sensor.trains", [trainFeature(), shipFeature()]) };
        const card = await mount({ entities: ["sensor.trains"], list: true }, two);
        const [train, ship] = [...card["view"]!.items.keys()].sort((a) => (a.includes("train:") ? -1 : 1)) as [string, string];
        const item = (key: string) => card.shadowRoot!.querySelector<HTMLElement>(`.item[data-key="${key}"]`)!;
        card.hass = { ...card.hass!, callService: vi.fn(() => new Promise(() => {})) };
        card["select"](ship);
        await card.updateComplete;
        card["select"](train);
        await card.updateComplete;
        expect(item(train).classList.contains("open")).toBe(false);
        card.remove();
        document.body.append(card);
        await card.updateComplete;
        expect(item(train).classList.contains("open")).toBe(true);
        // Left while the first row folds away, it doesn't keep that row's details.
        card.remove();
        document.body.append(card);
        await card.updateComplete;
        expect(item(ship).querySelector(".unfold-body")).toBeNull();
    });

    it("keeps the closing row's details until its fold has ended, however late that is", async () => {
        const two = { "sensor.trains": feedState("sensor.trains", [shipFeature(), { ...shipFeature(), id: "ship:2" }]) };
        const card = await mount({ entities: ["sensor.trains"], list: true }, two);
        const [one, other] = [...card["view"]!.items.keys()] as [string, string];
        const item = (key: string) => card.shadowRoot!.querySelector<HTMLElement>(`.item[data-key="${key}"]`)!;
        let moving = true;
        card["select"](one);
        await card.updateComplete;
        item(one).querySelector(".unfold")!.getAnimations = () => (moving ? [{} as Animation] : []);
        card["select"](other);
        await new Promise((resolve) => setTimeout(resolve, 600));
        expect(item(one).querySelector(".unfold-body")).not.toBeNull();
        moving = false;
        await new Promise((resolve) => setTimeout(resolve, 600));
        expect(item(one).querySelector(".unfold-body")).toBeNull();
    });

    it("closes the open row when it is tapped again", async () => {
        const card = await mount(
            { entities: ["sensor.trains"], list: true },
            { "sensor.trains": feedState("sensor.trains", [shipFeature()]) },
        );
        const row = () => card.shadowRoot!.querySelector<HTMLElement>(".row")!;
        row().click();
        await card.updateComplete;
        expect(row().getAttribute("aria-expanded")).toBe("true");
        row().click();
        await card.updateComplete;
        expect(row().getAttribute("aria-expanded")).toBe("false");
    });

    it("calls a detail action that failed again only when its item is selected again", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const card = await mount({ entities: ["sensor.trains"], list: true }, trains);
        // It fails a moment later, as a loop of calls that fail at once would never let the test go on.
        const call = vi.fn(() => new Promise((_, reject) => setTimeout(() => reject(new Error("down")), 5)));
        card.hass = { ...card.hass!, callService: call };
        card["select"](first(card));
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(call).toHaveBeenCalledTimes(1);
        card["select"](null);
        card["select"](first(card));
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(call).toHaveBeenCalledTimes(2);
    });

    // Over the card's bottom when narrow and over the map's side when wide, or in the list when there is one.
    it.each<[string, Record<string, unknown>, boolean, boolean, ReturnType<typeof parts>]>([
        ["narrow, nothing selected", {}, false, false, { sheet: false, side: false, row: false }],
        ["narrow, an item selected", {}, false, true, { sheet: true, side: false, row: false }],
        ["wide, nothing selected", {}, true, false, { sheet: false, side: false, row: false }],
        ["wide, an item selected", {}, true, true, { sheet: false, side: true, row: false }],
        ["narrow with a list", { list: true }, false, true, { sheet: false, side: false, row: true }],
        ["wide with a list", { list: true }, true, true, { sheet: false, side: false, row: true }],
        ["narrow with a list too short for them", { list: true, list_rows: 6 }, false, true, { sheet: true, side: false, row: false }],
        ["wide with a list short when narrow", { list: true, list_rows: 2 }, true, true, { sheet: false, side: false, row: true }],
    ])("puts the details where they belong for %s", async (_name, extra, wide, selected, expected) => {
        const card = await mount({ entities: ["sensor.trains"], ...extra }, trains);
        card["wide"] = wide;
        await card.updateComplete;
        vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
        card["measureList"]();
        if (selected) card["select"](first(card));
        await card.updateComplete;
        // The row unfolds once its detail action has answered.
        await new Promise((resolve) => setTimeout(resolve));
        await card.updateComplete;
        expect(parts(card)).toEqual(expected);
    });

    it("doesn't judge the list's room while it is empty, as it is then only as tall as its text", async () => {
        const card = await mount({ entities: ["sensor.trains"], list: true, grid_options: { rows: 12 } }, trains);
        card.layout = "grid";
        vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
        const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(420);
        card["measureList"]();
        card.hass = { ...card.hass!, states: { "sensor.trains": feedState("sensor.trains", []) } };
        await card.updateComplete;
        height.mockReturnValue(40);
        card["measureList"]();
        expect(card["compact"]).toBe(false);
    });

    // Over the map, what is wrong with a feed it can't draw, and that there is nothing to show when there is neither.
    it.each<[string, string[], Record<string, ReturnType<typeof feedState>>, string[]]>([
        ["items to tap", ["sensor.trains"], trains, []],
        ["no items", ["sensor.trains"], { "sensor.trains": feedState("sensor.trains", []) }, ["Nothing to show right now"]],
        ["a feed it can't draw beside items", ["sensor.trains", "sensor.missing"], trains, ["Sensor not found sensor.missing"]],
    ])("says on the map what there is with %s", async (_name, entities, states, texts) => {
        const card = await mount({ entities }, states);
        const notes = card.shadowRoot!.querySelectorAll(".map-bottom .note");
        expect([...notes].map((note) => note.textContent!.replace(/\s+/g, " ").trim())).toEqual(texts);
    });

    it.each<[string, (card: Card) => void]>([
        ["its button", (card) => card.shadowRoot!.querySelector<HTMLButtonElement>(".sheet [aria-label='Close details']")!.click()],
        [
            // The focus stays on what was tapped, under the sheet.
            "Escape from anywhere in the card",
            (card) =>
                card
                    .shadowRoot!.querySelector(".controls button")!
                    .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true })),
        ],
        [
            "its item leaving the feed",
            (card) => {
                const states = { "sensor.trains": feedState("sensor.trains", [{ ...trainFeature(), id: "train:9" }]) };
                card.hass = { ...card.hass!, states };
            },
        ],
    ])("closes the sheet with %s", async (_name, close) => {
        const card = await mount({ entities: ["sensor.trains"] }, trains);
        card["select"](first(card));
        await card.updateComplete;
        expect(parts(card).sheet).toBe(true);
        close(card);
        await card.updateComplete;
        expect(parts(card).sheet).toBe(false);
        expect(drawn.updates.at(-1)?.selected).toBeNull();
    });

    it("opens folded without a list, stays unfolded from item to item, and is folded again after closing", async () => {
        const states = { "sensor.trains": feedState("sensor.trains", [trainFeature(), { ...trainFeature(), id: "train:9" }]) };
        const card = await mount({ entities: ["sensor.trains"] }, states);
        const [one, other] = [...card["view"]!.items.keys()];
        const sheet = async () => {
            await card.updateComplete;
            const root = card.shadowRoot!;
            return [".head", ".status", ".notices"].map((part) => !!root.querySelector(`.sheet ${part}`));
        };
        card["select"](one!);
        expect(await sheet()).toEqual([true, true, false]);
        card.shadowRoot!.querySelector<HTMLButtonElement>(".sheet .fold")!.click();
        expect(await sheet()).toEqual([true, true, true]);
        card["select"](other!);
        expect(await sheet()).toEqual([true, true, true]);
        card["select"](null);
        card["select"](one!);
        expect(await sheet()).toEqual([true, true, false]);
    });

    it("opens folded again after its item has left the feed", async () => {
        const states = (features: unknown[]) => ({ "sensor.trains": feedState("sensor.trains", features) });
        const other = { ...trainFeature(), id: "train:9" };
        const card = await mount({ entities: ["sensor.trains"] }, states([trainFeature(), other]));
        card["select"](first(card));
        card["fold"](false);
        card.hass = hass(states([other]));
        await card.updateComplete;
        card["select"](first(card));
        await card.updateComplete;
        expect(card.shadowRoot!.querySelector(".sheet .head")).not.toBeNull();
        expect(card.shadowRoot!.querySelector(".sheet .notices")).toBeNull();
    });

    it("fade at the edge they run on past, and so does the list", async () => {
        vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(300);
        vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
        for (const list of [false, true]) {
            const card = await mount({ entities: ["sensor.trains"], list }, trains);
            if (!list) card["select"](first(card));
            await card.updateComplete;
            const scroller = card.shadowRoot!.querySelector(list ? ".list" : ".over-body")!;
            expect([...scroller.classList]).toEqual(expect.arrayContaining(["fades", "fade-bottom"]));
            expect(scroller.classList.contains("fade-top")).toBe(false);
        }
    });

    it("has no button to fold details that are only a title and a line", async () => {
        const bare = trainFeature({ notices: [], detail_action: undefined });
        const card = await mount({ entities: ["sensor.trains"] }, { "sensor.trains": feedState("sensor.trains", [bare]) });
        card["select"](first(card));
        await card.updateComplete;
        expect(card.shadowRoot!.querySelector(".sheet .head")).not.toBeNull();
        expect(card.shadowRoot!.querySelector(".sheet .fold")).toBeNull();
    });

    it("starts another item's details from their top, and shows that item clear of the sheet", async () => {
        const states = { "sensor.trains": feedState("sensor.trains", [trainFeature(), { ...trainFeature(), id: "train:9" }]) };
        const card = await mount({ entities: ["sensor.trains"] }, states);
        const [one, other] = [...card["view"]!.items.keys()];
        card["select"](one!);
        await card.updateComplete;
        const scrollTo = vi.spyOn(card.shadowRoot!.querySelector(".sheet .over-body")!, "scrollTo");
        card["select"](other!);
        await card.updateComplete;
        expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
        expect(drawn.reveals).toHaveLength(2);
    });

    it.each<[string, boolean, string]>([
        ["the sheet", false, ".sheet"],
        ["the panel over a wide map", true, ".side"],
    ])("scrolls %s to a picture opened at the top of the details", async (_name, wide, part) => {
        const card = await mount({ entities: ["sensor.cameras"] }, { "sensor.cameras": feedState("sensor.cameras", [cameraFeature()]) });
        card["wide"] = wide;
        card["select"](first(card));
        card["fold"](false);
        await card.updateComplete;
        const details = card.shadowRoot!.querySelector(part)!;
        const scrollTo = vi.spyOn(details.querySelector(".over-body")!, "scrollTo");
        details.querySelector<HTMLButtonElement>("button.picture")!.click();
        await card.updateComplete;
        expect(details.querySelector(".featured")).not.toBeNull();
        expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    });

    it("opens a picture in a list row where it is, with nothing over the card to scroll", async () => {
        const card = await mount(
            { entities: ["sensor.cameras"], list: true },
            { "sensor.cameras": feedState("sensor.cameras", [cameraFeature()]) },
        );
        card["select"](first(card));
        await card.updateComplete;
        const scrollTo = vi.spyOn(HTMLElement.prototype, "scrollTo");
        card.shadowRoot!.querySelector<HTMLButtonElement>(".item.open button.picture")!.click();
        await card.updateComplete;
        expect(card.shadowRoot!.querySelector(".item.open .featured")).not.toBeNull();
        expect(scrollTo).not.toHaveBeenCalledWith({ top: 0 });
    });

    // An item tapped while the map was starting is shown once the map is up, after any framing, which a move would stop.
    it.each<[string, Array<string | Record<string, unknown>>, Record<string, ReturnType<typeof feedState>>, boolean, string[], boolean?]>([
        ["the map is framed to its feeds", ["sensor.trains"], trains, true, ["fit", "reveal"]],
        ["the map is framed to its feeds, with the details in the sheet", ["sensor.trains"], trains, false, ["fit", "reveal"]],
        [
            "the map is framed to its feeds, with the details over a wide map's side",
            ["sensor.trains"],
            trains,
            false,
            ["fit", "reveal"],
            true,
        ],
        ["nothing frames the map", [{ entity: "sensor.trains", frame: false }], trains, true, ["reveal"]],
        ["nothing frames the map, with the details in the sheet", [{ entity: "sensor.trains", frame: false }], trains, false, ["reveal"]],
        [
            "the feeds that frame the map are still empty",
            ["sensor.empty", { entity: "sensor.trains", frame: false }],
            { ...trains, "sensor.empty": feedState("sensor.empty", []) },
            true,
            ["reveal"],
        ],
        [
            "the feeds that frame the map are still empty, with the details in the sheet",
            ["sensor.empty", { entity: "sensor.trains", frame: false }],
            { ...trains, "sensor.empty": feedState("sensor.empty", []) },
            false,
            ["reveal"],
        ],
    ])("shows an item tapped while the map was still starting when %s", async (_name, entities, states, list, order, wide = false) => {
        vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(140);
        const card = document.createElement("map-feed-card") as Card;
        card.setConfig({ type: "custom:map-feed-card", entities, list });
        card.hass = hass(states);
        document.body.append(card);
        card["wide"] = wide;
        await card.updateComplete;
        card["select"](first(card));
        await new Promise((resolve) => setTimeout(resolve));
        await card.updateComplete;
        expect(drawn.order).toEqual(order);
        // In the sheet, the item is shown above it; in the list or the panel, anywhere between the map's top and bottom.
        expect(drawn.reveals.map(([, covered]) => covered)).toEqual([list || wide ? 0 : 140]);
    });

    it("shows the selected item again after framing the map to the feeds a new configuration gives", async () => {
        const card = await mount({ entities: ["sensor.trains"], list: true }, trains);
        card["select"](first(card));
        await card.updateComplete;
        drawn.order = [];
        card.setConfig({ type: "custom:map-feed-card", entities: ["sensor.trains", "sensor.ships"], list: true });
        card.hass = hass({ ...trains, "sensor.ships": feedState("sensor.ships", [shipFeature()]) });
        await card.updateComplete;
        expect(drawn.order).toEqual(["fit", "reveal"]);
    });

    it("shows nothing when the item tapped left its feed before the map was up", async () => {
        const card = document.createElement("map-feed-card") as Card;
        card.setConfig({ type: "custom:map-feed-card", entities: ["sensor.trains"], list: true });
        card.hass = hass(trains);
        document.body.append(card);
        await card.updateComplete;
        card["select"](first(card));
        card.hass = hass({ "sensor.trains": feedState("sensor.trains", [{ ...trainFeature(), id: "train:9" }]) });
        await new Promise((resolve) => setTimeout(resolve));
        await card.updateComplete;
        expect(drawn.order).toEqual(["fit"]);
    });

    it("shows the selected item again when the feeds that frame the map fill later, and the framing moves the map", async () => {
        const states = { ...trains, "sensor.empty": feedState("sensor.empty", []) };
        const card = await mount({ entities: ["sensor.empty", { entity: "sensor.trains", frame: false }], list: true }, states);
        card["select"](first(card));
        await card.updateComplete;
        expect(drawn.order).toEqual(["tapped", "reveal"]);
        card.hass = hass({ ...trains, "sensor.empty": feedState("sensor.empty", [shipFeature()]) });
        await card.updateComplete;
        expect(drawn.order).toEqual(["tapped", "reveal", "fit", "reveal"]);
    });

    describe("as the card and the sheet change size", () => {
        let observed: Map<Element, (entries: unknown[]) => void>;
        let sheetHeight = 120;
        beforeEach(() => {
            observed = new Map();
            sheetHeight = 120;
            vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(320);
            vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => sheetHeight);
            // A resize observer reports a target's size once it is laid out after being observed, and again on every change.
            vi.stubGlobal(
                "ResizeObserver",
                class {
                    constructor(private readonly callback: (entries: unknown[]) => void) {}
                    observe(target: Element) {
                        observed.set(target, this.callback);
                        setTimeout(() => this.callback([{ target, contentRect: { width: 480 } }]));
                    }
                    unobserve(target: Element) {
                        observed.delete(target);
                    }
                    disconnect() {
                        observed.clear();
                    }
                },
            );
        });
        const resize = async (card: Card, target: Element, width = 480) => {
            observed.get(target)!([{ target, contentRect: { width } }]);
            await card.updateComplete;
        };
        const selected = async () => {
            const card = await mount({ entities: ["sensor.trains"] }, trains);
            card["select"](first(card));
            await card.updateComplete;
            await new Promise((resolve) => setTimeout(resolve));
            await card.updateComplete;
            return card;
        };
        const sheet = (card: Card) => card.shadowRoot!.querySelector(".sheet")!;
        // The card asks the map to show the selected item whenever something may have hidden it, measuring the sheet as
        // it is then. The map itself leaves the item alone once someone has moved the map (map.test.ts).
        const covered = () => drawn.reveals.map(([, height]) => height);

        it("shows the item clear of the sheet when tapped, measuring the sheet as drawn", async () => {
            await selected();
            expect(covered().length).toBeGreaterThan(0);
            expect(new Set(covered())).toEqual(new Set([120]));
        });

        it("shows the item clear of the sheet again whenever the sheet changes size, as its pictures load, however late", async () => {
            const card = await selected();
            card["selectedAt"] = Date.now() - 60_000;
            sheetHeight = 200;
            await resize(card, sheet(card));
            expect(covered().at(-1)).toBe(200);
        });

        it("shows the item again when the card changes size, which can frame the map anew", async () => {
            const card = await selected();
            const before = drawn.reveals.length;
            await resize(card, card, 460);
            expect(drawn.reveals.length).toBe(before + 1);
        });

        it("shows the item clear of the sheet when the card narrows and the details move from the map's side into it", async () => {
            const card = await selected();
            await resize(card, card, 700);
            await card.updateComplete;
            expect([card.shadowRoot!.querySelector(".side") !== null, covered().at(-1), drawn.besides.at(-1)]).toEqual([true, 0, 320]);
            await resize(card, card, 480);
            await card.updateComplete;
            expect([card.shadowRoot!.querySelector(".sheet") !== null, covered().at(-1)]).toEqual([true, 120]);
        });

        it("moves nothing when the card changes size with nothing selected", async () => {
            const card = await mount({ entities: ["sensor.trains"] }, trains);
            await resize(card, card, 460);
            expect(drawn.reveals).toHaveLength(0);
        });

        it("tells the map of a tap before showing the item", async () => {
            const card = await mount({ entities: ["sensor.trains"] }, trains);
            drawn.order = [];
            card["select"](first(card));
            await card.updateComplete;
            expect(drawn.order.slice(0, 2)).toEqual(["tapped", "reveal"]);
        });

        it("shows the selected item again when it is tapped again", async () => {
            const card = await mount({ entities: ["sensor.trains"] }, trains);
            card["select"](first(card));
            await card.updateComplete;
            drawn.order = [];
            card["select"](first(card));
            await card.updateComplete;
            expect(drawn.order).toEqual(["tapped", "reveal"]);
            expect(card["selected"]).toBe(first(card));
        });

        it("brings the selected item's row back into view when it is tapped again on the map", async () => {
            const card = await mount({ entities: ["sensor.trains"], list: true }, trains);
            card["select"](first(card));
            await card.updateComplete;
            // The first tap's details finish loading, and follow their row, before the second tap.
            await new Promise((resolve) => setTimeout(resolve));
            await card.updateComplete;
            const followRow = vi.spyOn(card as unknown as { followRow(): void }, "followRow");
            card["select"](first(card));
            await card.updateComplete;
            expect(followRow).toHaveBeenCalledTimes(1);
        });

        // The list is 100 to 400 px down the page. Each step is the row's place in it and its height as drawn then.
        it.each<[string, Array<[number, number]>, number[]]>([
            [
                "stays where it was tapped while a row above it folds away",
                [
                    [250, 50],
                    [180, 80],
                    [130, 110],
                ],
                [250, 250, 250],
            ],
            [
                "moves up only as it would run past the list's end",
                [
                    [320, 50],
                    [320, 100],
                    [320, 200],
                ],
                [320, 300, 200],
            ],
            [
                "goes no further than the list's top when it can't fit",
                [
                    [320, 50],
                    [320, 200],
                    [320, 500],
                ],
                [320, 200, 99],
            ],
            [
                "is slid to from out of view",
                [
                    [900, 50],
                    [900, 50],
                    [900, 50],
                ],
                [900, 350 + 550 / 8, 350],
            ],
        ])("a row opened in the list %s", async (_name, steps, places) => {
            const card = await mount({ entities: ["sensor.trains"], list: true }, trains);
            const list = card.shadowRoot!.querySelector<HTMLElement>(".list")!;
            card["selected"] = first(card);
            let [now, at] = [0, 0];
            let frame: FrameRequestCallback | undefined;
            let scrolled = 0;
            Object.defineProperty(list, "scrollTop", { get: () => scrolled, set: (value: number) => (scrolled = value) });
            const top = () => steps[at]![0] - scrolled;
            vi.spyOn(performance, "now").mockImplementation(() => now);
            vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => ((frame = callback), 1));
            vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
                return (this === list ? { top: 100, bottom: 400 } : { top: top(), height: steps[at]![1] }) as unknown as DOMRect;
            });
            try {
                card["followRow"]();
                const seen = [top()];
                for ([now, at] of [
                    [125, 1],
                    [250, 2],
                ] as const) {
                    frame!(now);
                    seen.push(top());
                }
                expect(seen).toEqual(places);
            } finally {
                vi.unstubAllGlobals();
                vi.restoreAllMocks();
            }
        });

        it.each<[string, [number, number], number]>([
            ["follows it as it moves, clear of the sheet", [27.4, 60.95], 1],
            ["leaves the map alone when it hasn't moved", [27.30011, 60.90204], 0],
        ])("when the selected item's feed updates the map %s", async (_name, coordinates, reveals) => {
            const card = await mount({ entities: ["sensor.trains"] }, trains);
            card["select"](first(card));
            await card.updateComplete;
            drawn.reveals = [];
            const moved = { ...trainFeature({ speed_kmh: 90 }), geometry: { type: "Point", coordinates } };
            card.hass = hass({ "sensor.trains": feedState("sensor.trains", [moved]) });
            await card.updateComplete;
            expect(drawn.reveals).toEqual(reveals ? [[coordinates, 120]] : []);
        });

        it("never follows an item with no point to follow, such as a road work's line", async () => {
            const roads = (overrides: Record<string, unknown>) => ({
                "sensor.roads": feedState("sensor.roads", [
                    roadworkLine({ details: [{ label: "Lanes", value: "One closed" }], ...overrides }),
                ]),
            });
            const card = await mount({ entities: ["sensor.roads"] }, roads({}));
            drawn.shapeReveals = [];
            card["select"](first(card));
            await card.updateComplete;
            // Selected, it is shown by the bounds of all its lines, clear of the sheet.
            const shown = [
                [
                    [
                        [27.2, 60.6],
                        [27.26, 60.66],
                    ],
                    120,
                ],
            ];
            expect(drawn.shapeReveals).toEqual(shown);
            drawn.reveals = [];
            card.hass = hass(roads({ name: "Moved" }));
            await card.updateComplete;
            expect(drawn.reveals).toEqual([]);
            expect(drawn.shapeReveals).toEqual(shown);
        });

        // Coming back, the card's first report of its size shows the item; with nothing to frame and no sheet, nothing else does.
        it.each<[string, Array<string | Record<string, unknown>>, boolean, string[]]>([
            ["a map framed to its feeds", ["sensor.trains"], false, ["fit", "reveal"]],
            ["a map with nothing to frame", [{ entity: "sensor.trains", frame: false }], false, ["reveal"]],
            ["a map with nothing to frame and the details in the list", [{ entity: "sensor.trains", frame: false }], true, ["reveal"]],
            ["a map whose framing feeds are still empty", ["sensor.empty", { entity: "sensor.trains", frame: false }], false, ["reveal"]],
        ])("shows the item again when the card comes back to the page with %s", async (_name, entities, list, first2) => {
            const card = await mount({ entities, list }, { ...trains, "sensor.empty": feedState("sensor.empty", []) });
            card["select"](first(card));
            await card.updateComplete;
            card.remove();
            drawn.order = [];
            document.body.append(card);
            await card.updateComplete;
            await new Promise((resolve) => setTimeout(resolve));
            await card.updateComplete;
            expect(drawn.order.slice(0, first2.length)).toEqual(first2);
            expect(drawn.order.slice(first2.length).every((call) => call === "reveal")).toBe(true);
        });
    });

    it("shows the selected item clear of the sheet, measured once the sheet is drawn", async () => {
        vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(140);
        const card = await mount({ entities: ["sensor.trains"] }, trains);
        card["select"](first(card));
        await card.updateComplete;
        expect(drawn.reveals.map(([, covered]) => covered)).toEqual([140]);
    });

    it("shows the selected item anywhere on the map when the details aren't over it", async () => {
        const card = await mount({ entities: ["sensor.trains"], list: true }, trains);
        card["select"](first(card));
        await card.updateComplete;
        expect(drawn.reveals.map(([, covered]) => covered)).toEqual([0]);
    });

    it("counts only what of the sheet is over the map, not over the list under it", async () => {
        vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
            return this.classList.contains("sheet") ? 280 : this.classList.contains("list") ? 186 : 0;
        });
        const card = await mount({ entities: ["sensor.trains"], list: true, list_rows: 3 }, trains);
        card["compact"] = true;
        card["select"](first(card));
        await card.updateComplete;
        expect(drawn.reveals.at(-1)![1]).toBe(84);
    });
});

describe("the header", () => {
    const trains = {
        "sensor.trains": feedState("sensor.trains", [trainFeature()], {
            list: { sort: ["delay", "number"].map((key) => ({ key, label: key, property: key })) },
        }),
    };

    it.each<[string, Record<string, unknown>, string[], boolean]>([
        ["a title", { title: "Trains" }, ["look-title", "count"], false],
        ["a title and a list", { title: "Trains", list: true }, ["look-title", "count", "round sort"], false],
        ["an icon alone", { icon: "mdi:train" }, ["look-disc", "look-title", "count"], false],
        ["neither", {}, [], false],
        ["neither and a list, whose order is then over the map", { list: true }, [], true],
    ])("has its parts with %s", async (_name, extra, expected, overMap) => {
        const card = await mount({ entities: ["sensor.trains"], ...extra }, trains);
        expect([...(card.shadowRoot!.querySelector(".header")?.children ?? [])].map((part) => part.className)).toEqual(expected);
        expect(card.shadowRoot!.querySelector(".controls .sort") !== null).toBe(overMap);
    });

    // At 10 px a character the title takes 60 px, and the count 60, its pill 17 and a gap 8. The padding is 16 px a side,
    // and the icon and the order's button each take 32 px and a gap.
    it.each<[string, Record<string, unknown>, number]>([
        ["a title", {}, 177],
        ["an icon too", { icon: "mdi:train" }, 217],
        ["an icon and the order's button too", { icon: "mdi:train", list: true }, 257],
    ])("leaves the count out when it would cut the title, with %s", async (_name, extra, fits) => {
        const card = await mount({ entities: ["sensor.trains"], title: "Trains", ...extra }, trains);
        const context = { font: "", measureText: (text: string) => ({ width: text.length * 10 }) };
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as null);
        vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(32);
        vi.stubGlobal("getComputedStyle", () => ({
            columnGap: "8px",
            paddingLeft: "16px",
            paddingRight: "16px",
            font: "",
            fontFamily: "",
        }));
        const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get");
        const shown = async (pixels: number) => {
            width.mockReturnValue(pixels);
            card["fitHeader"]();
            await card.updateComplete;
            return card.shadowRoot!.querySelector(".count") !== null;
        };
        try {
            expect([await shown(fits - 1), await shown(fits)]).toEqual([false, true]);
        } finally {
            vi.unstubAllGlobals();
            vi.restoreAllMocks();
        }
    });
});

describe("the height", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const trains = { "sensor.trains": feedState("sensor.trains", [trainFeature()]) };

    it.each<[string, Record<string, unknown>, number, number]>([
        // The map of five rows, and the header's row; in a masonry view's units of 50 px.
        ["the map alone", {}, 3, 7],
        ["a title", { title: "Trains" }, 4, 8],
        ["a list", { list: true }, 5, 16],
        ["a title and a list", { title: "Trains", list: true }, 6, 17],
        ["a map of its own height", { map_height: 200 }, 3, 5],
    ])("needs its least rows and tells its size with %s", async (_name, extra, minRows, size) => {
        const card = await mount({ entities: ["sensor.trains"], ...extra }, trains);
        expect(card.getGridOptions()).toEqual({ columns: "full", min_columns: 6, min_rows: minRows });
        expect(card.getCardSize()).toBe(size);
    });

    it("refuses the options of 1.x and sizes it can't keep, and says which", () => {
        const set = (config: Record<string, unknown>) => () =>
            (document.createElement("map-feed-card") as InstanceType<typeof MapFeedCard>).setConfig({ entities: ["sensor.x"], ...config });
        expect(set({ height_mode: "fixed", list_height: 400 })).toThrow(/height_mode, list_height/);
        expect(set({ list: true, rows: 4 })).toThrow(/rows.*at least 5/);
        expect(set({ list: true, rows: 5 })).not.toThrow();
        expect(set({ height: 100 })).toThrow(/height.*at least 184/);
        expect(set({ list_rows: 0 })).toThrow(/list_rows/);
        expect(set({ hide_scrollbar: "false" })).toThrow(/hide_scrollbar/);
    });

    // The sizes as laid out. A card is 64k − 8 px tall on k rows, and the header and the border take 62 px.
    const sizes = (rows: number, fold = 0) => {
        const of = (element: HTMLElement) => (element.classList.contains("rows") ? rows : element.classList.contains("unfold") ? fold : 0);
        vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
            return this.classList.contains("unfold-body") ? 100 : of(this);
        });
        vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
    };
    it.each<[string, Record<string, unknown>, string | undefined, number, string, string]>([
        ["a map and no list", {}, "grid", 0, "376px", ""],
        ["a map of its own height", { map_height: 300 }, "grid", 0, "376px", ""],
        ["a list that fits, its rest going to the map", { list: true }, "grid", 50, "440px", "438px"],
        ["a list that scrolls, which takes the rest itself", { list: true }, "grid", 900, "824px", "442px"],
        ["a list outside a sections view, as tall as its rows up to its greatest", { list: true }, undefined, 60, "", "438px"],
        ["its rows from the layout tab, which hold it", { list: true, grid_options: { rows: 8 } }, "grid", 900, "", ""],
    ])("ends on a whole row with %s", async (_name, extra, layout, rows, least, most) => {
        sizes(rows);
        const card = await mount({ entities: ["sensor.trains"], title: "Trains", ...extra }, trains);
        card.layout = layout;
        await card.updateComplete;
        card["fillRows"]();
        expect(card.shadowRoot!.querySelector<HTMLElement>("ha-card")!.style.minHeight).toBe(least);
        expect(card.shadowRoot!.querySelector<HTMLElement>(".list")?.style.maxHeight ?? "").toBe(most);
    });

    it("lets go of the list's greatest height when the card widens and the list goes beside the map", async () => {
        sizes(900);
        const card = await mount({ entities: ["sensor.trains"], list: true, map_height: 600 }, trains);
        card["fillRows"]();
        const list = card.shadowRoot!.querySelector<HTMLElement>(".list")!;
        expect(list.style.maxHeight).toBe("438px");
        card["wide"] = true;
        await card.updateComplete;
        card["fillRows"]();
        expect(list.style.maxHeight).toBe("");
    });

    it("goes to the height its open row comes to while the row still slides", async () => {
        sizes(50, 30);
        const card = await mount({ entities: ["sensor.trains"], title: "Trains", list: true }, trains);
        card.layout = "grid";
        card["select"]([...card["view"]!.items.keys()][0]!);
        await card.updateComplete;
        await new Promise((resolve) => setTimeout(resolve));
        await card.updateComplete;
        card["fillRows"]();
        // 372 px above the list, its 50 px now and 10 px under it, and the 70 px the details still grow: 502 px is on eight rows.
        expect(card.shadowRoot!.querySelector<HTMLElement>("ha-card")!.style.minHeight).toBe("504px");
    });
});
