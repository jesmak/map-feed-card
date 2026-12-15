import { describe, expect, it } from "vitest";

import { compactFeeds, feedFields, MapFeedCardEditor, partsOf } from "../src/editor";
import type { HomeAssistant } from "../src/hass";
import { feedState, shipFeature, trainFeature } from "./support/fakes";

describe("a feed's options in the editor", () => {
    it("offers delays only for what can be late, and no age limit for sightings", () => {
        expect(feedFields("train", false, {})).toEqual(["color_by", "max_age_minutes", "labels", "glide", "frame"]);
        expect(feedFields("transit", false, { color_by: "delay" })).toEqual([
            "color_by",
            "late_minutes",
            "very_late_minutes",
            "max_age_minutes",
            "labels",
            "glide",
            "frame",
        ]);
        expect(feedFields("ship", false, {})).toEqual(["max_age_minutes", "labels", "glide", "frame"]);
        expect(feedFields("air", false, {})).toEqual(["max_age_minutes", "labels", "glide", "frame"]);
        expect(feedFields("road", false, {})).toEqual(["max_age_minutes", "labels", "frame"]);
        expect(feedFields("nature", false, {})).toEqual(["labels", "frame"]);
        expect(feedFields("sea", false, {})).toEqual(["labels", "frame"]);
        expect(feedFields("weather", false, {})).toEqual(["labels", "frame"]);
    });

    it("offers a place in the list only when the card has a list, or one is set anyway", () => {
        expect(feedFields("air", false, {}, true)).toEqual(["max_age_minutes", "labels", "glide", "frame", "in_list"]);
        expect(feedFields("air", false, {})).not.toContain("in_list");
        expect(feedFields("air", false, { in_list: false })).toContain("in_list");
        // The default, left in the entry by the form, is no reason to show it.
        expect(feedFields("air", false, { in_list: true })).not.toContain("in_list");
    });

    it("offers a name for the feed's toggle only when the card has toggles, or one is set anyway", () => {
        expect(feedFields("air", false, {}, false, true).slice(0, 2)).toEqual(["name", "hidden"]);
        expect(feedFields("air", false, {})).not.toContain("name");
        expect(feedFields("air", false, {})).not.toContain("hidden");
        expect(feedFields("air", false, { hidden: true })).toContain("hidden");
        // The default, left in the entry by the form, is no reason to show it.
        expect(feedFields("air", false, { hidden: false })).not.toContain("hidden");
        expect(feedFields("air", false, { name: "Planes" })).toContain("name");
    });

    it("offers everything to a feed that doesn't say what it is", () => {
        expect(feedFields(null, true, { color_by: "delay", show_area: true })).toEqual([
            "color_by",
            "late_minutes",
            "very_late_minutes",
            "max_age_minutes",
            "labels",
            "glide",
            "show_area",
            "area_color",
            "frame",
        ]);
        expect(feedFields("other", false, {})).toEqual(["color_by", "max_age_minutes", "labels", "glide", "frame"]);
    });

    it("offers the area only to a feed that has one, and its colour once it is shown", () => {
        expect(feedFields("nature", true, {})).toEqual(["labels", "show_area", "frame"]);
        expect(feedFields("nature", true, { show_area: true })).toEqual(["labels", "show_area", "area_color", "frame"]);
    });

    it("still shows an option that doesn't make sense for the feed but is set, so it can be cleared", () => {
        expect(feedFields("nature", false, { color_by: "delay", max_age_minutes: 30 })).toEqual([
            "color_by",
            "late_minutes",
            "very_late_minutes",
            "max_age_minutes",
            "labels",
            "frame",
        ]);
        expect(feedFields("ship", false, { late_minutes: 5 })).toEqual(["max_age_minutes", "late_minutes", "labels", "glide", "frame"]);
        expect(feedFields("ship", false, { color_by: "kind", show_area: false })).toEqual(["max_age_minutes", "labels", "glide", "frame"]);
        expect(feedFields("road", false, { glide: true })).toEqual(["max_age_minutes", "labels", "glide", "frame"]);
        expect(feedFields("road", false, { glide: false })).toEqual(["max_age_minutes", "labels", "frame"]);
    });
});

describe("a feed's options in the configuration", () => {
    it("leaves out gliding switched off, which is the default, and keeps it switched on", () => {
        expect(compactFeeds([{ entity: "sensor.aircraft", glide: false }])).toEqual(["sensor.aircraft"]);
        expect(compactFeeds([{ entity: "sensor.aircraft", glide: true }])).toEqual([{ entity: "sensor.aircraft", glide: true }]);
        // Framing is on unless turned off.
        expect(compactFeeds([{ entity: "sensor.airspace", frame: "area" }])).toEqual(["sensor.airspace"]);
        expect(compactFeeds([{ entity: "sensor.airspace", frame: "off" }])).toEqual([{ entity: "sensor.airspace", frame: "off" }]);
    });
});

describe("the editor's feeds", () => {
    async function editor(entities: unknown[], parent: ParentNode = document.body, extra: Record<string, unknown> = {}) {
        const element = document.createElement("map-feed-card-editor") as MapFeedCardEditor;
        element.hass = {
            states: {
                "sensor.trains": feedState("sensor.trains", [trainFeature()], { feed_type: "train" }),
                "sensor.ships": feedState("sensor.ships", [shipFeature()], { feed_type: "ship" }),
            },
        } as unknown as HomeAssistant;
        element.setConfig({ type: "custom:map-feed-card", entities, ...extra });
        parent.append(element);
        await element.updateComplete;
        const configs: Array<Record<string, unknown>> = [];
        element.addEventListener("config-changed", (event) => configs.push((event as CustomEvent).detail.config));
        type Form = HTMLElement & { data: Record<string, unknown>; schema: Array<{ name: string }> };
        /** The form that has a field, as the editor has several. */
        const form = (field: string) =>
            [...element.shadowRoot!.querySelectorAll<Form>("ha-form")].find((one) => one.schema.some(({ name }) => name === field))!;
        const change = async (field: string, value: unknown) => {
            const one = form(field);
            one.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { ...one.data, [field]: value } } }));
            await element.updateComplete;
        };
        const buttons = (label: string) => [...element.shadowRoot!.querySelectorAll<HTMLElement>(`[title="${label}"]`)];
        return { form, change, buttons, configs, element };
    }

    it("writes its preview's view as the view the map starts in, when its button is pressed", async () => {
        // As in the edit dialog: the editor in a shadow tree of its own, its preview in the dialog's, around it.
        const host = document.createElement("div");
        document.body.append(host);
        const dialog = host.attachShadow({ mode: "open" });
        const pane = document.createElement("div");
        const previewPane = document.createElement("div");
        dialog.append(pane, previewPane);
        const { configs, element } = await editor(["sensor.trains"], pane.attachShadow({ mode: "open" }));
        const button = element.shadowRoot!.querySelector("ha-button[appearance=plain]:last-of-type") as HTMLElement;
        // No preview yet, or one whose map couldn't be drawn.
        button.click();
        const card = Object.assign(document.createElement("map-feed-card"), { mapView: null as unknown });
        previewPane.attachShadow({ mode: "open" }).append(card);
        button.click();
        expect(configs).toEqual([]);
        card.mapView = { center: [28.19, 61.05], zoom: 7.5 };
        // The dashboard's own card, outside the dialog, isn't the preview.
        document.body.append(Object.assign(document.createElement("map-feed-card"), { mapView: { center: [0, 0], zoom: 1 } }));
        button.click();
        expect(configs).toEqual([
            { type: "custom:map-feed-card", entities: ["sensor.trains"], latitude: 61.05, longitude: 28.19, zoom: 7.5 },
        ]);
        // A feed added but not picked yet stays out of this too.
        element["setFeeds"]([{ entity: "sensor.trains" }, { entity: "" }]);
        button.click();
        expect(configs.at(-1)).toMatchObject({ entities: ["sensor.trains"], zoom: 7.5 });
    });

    it("offers the toggles only with more than one feed, or to turn them back on", () => {
        expect(partsOf({}, 1)).toEqual(["legend", "list"]);
        expect(partsOf({}, 2)).toEqual(["toggles", "legend", "list"]);
        expect(partsOf({ toggles: false }, 1)).toContain("toggles");
    });

    it("writes the parts to show as options of their own, a default left out", async () => {
        const { change, configs } = await editor(["sensor.trains", "sensor.ships"]);
        await change("shown", ["legend", "list"]);
        expect(configs.at(-1)).toEqual({
            type: "custom:map-feed-card",
            entities: ["sensor.trains", "sensor.ships"],
            toggles: false,
            list: true,
        });
        await change("shown", ["toggles", "legend"]);
        expect(configs.at(-1)).toEqual({ type: "custom:map-feed-card", entities: ["sensor.trains", "sensor.ships"] });
    });

    it("writes a feed's options back to that feed", async () => {
        const { change, configs, element } = await editor(["sensor.trains", { entity: "sensor.ships", max_age_minutes: 10 }]);
        element["open"] = 0;
        await element.updateComplete;
        await change("color_by", "delay");
        expect(configs.at(-1)!.entities).toEqual([
            { entity: "sensor.trains", color_by: "delay" },
            { entity: "sensor.ships", max_age_minutes: 10 },
        ]);
    });

    it("keeps each feed's options with it when a feed is moved", async () => {
        const { buttons, configs } = await editor(["sensor.trains", { entity: "sensor.ships", max_age_minutes: 10 }]);
        buttons("Move down")[0]!.click();
        expect(configs.at(-1)!.entities).toEqual([{ entity: "sensor.ships", max_age_minutes: 10 }, "sensor.trains"]);
    });

    it("leaves a feed added but not picked yet out of the configuration, and keeps its row", async () => {
        const { configs, element } = await editor(["sensor.trains"]);
        element["setFeeds"]([{ entity: "sensor.trains" }, { entity: "" }]);
        await element.updateComplete;
        expect(configs.at(-1)!.entities).toEqual(["sensor.trains"]);
        expect(element["feeds"]()).toHaveLength(2);
    });

    it("offers the map's rows only where they set its height", async () => {
        const offered = async (extra: Record<string, unknown>) =>
            (await editor(["sensor.trains"], document.body, extra)).form("map_rows") !== undefined;
        expect(await offered({})).toBe(true);
        expect(await offered({ grid_options: { rows: 6 } })).toBe(false);
        expect(await offered({ list: true, grid_options: { rows: 8 } })).toBe(true);
        expect(await offered({ map_height: 420 })).toBe(false);
    });
});
