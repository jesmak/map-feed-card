/**
 * The card's visual editor: the header, the feeds, each opening its own options under it, then what the card shows. The
 * rows or height a card is held to where there is no layout tab, the map's height in pixels and hiding the scrollbar are
 * set in YAML only.
 */
import { LitElement, css, html, nothing } from "lit";
import type { TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";

import {
    dropdown,
    editorHelperStyle,
    editorList,
    editorListStyle,
    editorTools,
    helperOf,
    listRowsField,
    shownField,
    Typing,
    typedOnly,
    type ItemRow,
} from "./editor-parts";
import { isMapFeed, readFeed, type FeedType } from "./feed";
import { entityName, type HomeAssistant } from "./hass";
import { heightStyle } from "./list-size";
import { browserLanguage, translate } from "./localize/localize";
import { sortOptions } from "./list";
import {
    DEFAULT_DELAY_THRESHOLDS,
    DEFAULT_MAP_LIST_ROWS,
    DEFAULT_MAP_ROWS,
    FRAMES,
    MAP_STYLES,
    MAX_MAP_ROWS,
    MAX_START_ZOOM,
    MIN_MAP_ROWS,
    parseFrame,
    type MapView,
} from "./options";

interface SchemaEntry {
    name: string;
}

type FeedEntry = Record<string, unknown> & { entity?: string };

/** Shown in the form but left out of the configuration. */
const CARD_DEFAULTS: Record<string, unknown> = {
    map_style: "default",
    map_rows: DEFAULT_MAP_ROWS,
    legend: true,
    toggles: true,
    list: false,
    list_rows: DEFAULT_MAP_LIST_ROWS,
};
const FEED_DEFAULTS: Record<string, unknown> = {
    color_by: "kind",
    late_minutes: DEFAULT_DELAY_THRESHOLDS[0],
    very_late_minutes: DEFAULT_DELAY_THRESHOLDS[1],
    show_area: false,
    labels: false,
    glide: false,
    frame: "area",
    in_list: true,
    hidden: false,
};

const MINUTES = { number: { min: 0, max: 1440, step: 1, mode: "box", unit_of_measurement: "min" } };

/**
 * A feed's options that make sense for it: delays only for what can be late, an age limit for what has positions,
 * gliding for what moves, the area only when the feed has one, a place in the list only when the card has one, a name
 * for its toggle and its starting state only when the card has toggles. A feed that doesn't say its type gets them all, since it could be
 * anything.
 * Thresholds and the area's colour appear once the option they belong to is on. An option that doesn't make sense but
 * is set anyway, such as one left from the feed the entry had before, still shows, so it can be cleared.
 */
export function feedFields(
    type: FeedType | null,
    hasArea: boolean,
    options: Record<string, unknown>,
    list = false,
    toggles = false,
): string[] {
    const set = (name: string) =>
        options[name] !== undefined && options[name] !== null && options[name] !== "" && options[name] !== FEED_DEFAULTS[name];
    const late = type === null || type === "train" || type === "transit" || type === "other";
    const colorBy = late || set("color_by");
    const area = hasArea || set("show_area");
    const fields = [
        ...(toggles || set("name") ? ["name"] : []),
        ...(toggles || set("hidden") ? ["hidden"] : []),
        ...(colorBy ? ["color_by"] : []),
        ...(colorBy && options.color_by === "delay" ? ["late_minutes", "very_late_minutes"] : []),
        ...((type !== "sea" && type !== "weather" && type !== "nature") || set("max_age_minutes") ? ["max_age_minutes"] : []),
        "labels",
        ...((type !== "road" && type !== "sea" && type !== "weather" && type !== "nature") || set("glide") ? ["glide"] : []),
        ...(area ? ["show_area"] : []),
        ...((area && options.show_area === true) || set("area_color") ? ["area_color"] : []),
        "frame",
        ...(list || set("in_list") ? ["in_list"] : []),
    ];
    // Thresholds set without delay colouring do nothing, but are shown, so they can be cleared.
    for (const name of ["late_minutes", "very_late_minutes"])
        if (set(name) && !fields.includes(name)) fields.splice(fields.indexOf("labels"), 0, name);
    return fields;
}

function feedSchema(fields: string[], feeds: string[], text: (key: string) => string) {
    const selectors: Record<string, unknown> = {
        name: { text: {} },
        hidden: { boolean: {} },
        late_minutes: MINUTES,
        very_late_minutes: MINUTES,
        // The card refuses 0, which would hide everything.
        max_age_minutes: { number: { ...MINUTES.number, min: 1 } },
        labels: { boolean: {} },
        glide: { boolean: {} },
        show_area: { boolean: {} },
        area_color: { text: {} },
        in_list: { boolean: {} },
    };
    const dropdowns: Record<string, readonly string[]> = { color_by: ["kind", "delay"], frame: FRAMES };
    return [
        { name: "entity", required: true, selector: { entity: { include_entities: feeds } } },
        ...fields.map((name) => (dropdowns[name] ? dropdown(name, dropdowns[name], text) : { name, selector: selectors[name] })),
    ];
}

/** The parts of the card to tick. One feed has no toggles to show, but ones turned off anyway can still be turned on again. */
export function partsOf(config: Record<string, unknown>, feeds: number): string[] {
    return [...(feeds > 1 || config.toggles === false ? ["toggles"] : []), "legend", "list"];
}

function cardSchema(hass: HomeAssistant, config: Record<string, unknown>, entities: string[], text: (key: string) => string) {
    const held = heightStyle(config, "grid") !== "";
    const list = config.list === true;
    return [
        dropdown("map_style", MAP_STYLES, text),
        // Held to a height, the map takes the room there is, unless the list is under it.
        ...((held && !list) || config.map_height != null
            ? []
            : [{ name: "map_rows", selector: { number: { min: MIN_MAP_ROWS, max: MAX_MAP_ROWS, step: 1, mode: "box" } } }]),
        shownField(partsOf(config, entities.length), (part) => text(`editor.shown_${part}`)),
        ...(list ? sortField(hass, entities, config.sort) : []),
        ...(list ? listRowsField(held) : []),
    ];
}

const START_SCHEMA = [
    {
        type: "grid",
        name: "",
        column_min_width: "100px",
        schema: [
            { name: "latitude", selector: { number: { min: -90, max: 90, step: 0.0001, mode: "box" } } },
            { name: "longitude", selector: { number: { min: -180, max: 180, step: 0.0001, mode: "box" } } },
            { name: "zoom", selector: { number: { min: 0, max: MAX_START_ZOOM, step: 0.1, mode: "box" } } },
        ],
    },
];

const HEADER_SCHEMA = [
    { name: "title", selector: { text: {} } },
    { name: "icon", selector: { icon: {} } },
];

/** The orders the chosen feeds offer, read from the feeds themselves; nothing to choose when they offer none. */
function sortField(hass: HomeAssistant, entities: string[], sort: unknown) {
    const lists = entities.flatMap((entity) => {
        const result = readFeed(hass.states[entity]);
        return result.status === "ok" ? [result.feed.list] : [];
    });
    const options = sortOptions(lists).map(({ key, label }) => ({ value: key, label }));
    // One order is no choice: the list is sorted by it all the same. One set anyway, perhaps for a feed no longer on
    // the card, is still shown, so it can be cleared.
    const set = typeof sort === "string" && sort !== "";
    if (options.length < 2 && !set) return [];
    if (set && !options.some((option) => option.value === sort)) options.push({ value: sort, label: sort });
    return [{ name: "sort", selector: { select: { mode: "dropdown", options } } }];
}

/** A feed with nothing but its sensor is written as the plain entity id, so the configuration stays short. */
export function compactFeeds(entries: FeedEntry[]): Array<string | FeedEntry> {
    return entries
        .filter((entry) => entry.entity)
        .map((entry) => {
            const compact = withoutDefaults(entry, FEED_DEFAULTS);
            return Object.keys(compact).length === 1 ? entry.entity! : compact;
        });
}

function withoutDefaults(config: Record<string, unknown>, defaults: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(
        Object.entries(config).filter(([key, value]) => value !== undefined && value !== null && value !== "" && defaults[key] !== value),
    );
}

/** The first element of a tag in a tree, looking into its shadow trees too. */
function findDeep(root: ParentNode, tag: string): Element | null {
    for (const element of root.querySelectorAll("*")) {
        if (element.localName === tag) return element;
        const inside = element.shadowRoot && findDeep(element.shadowRoot, tag);
        if (inside) return inside;
    }
    return null;
}

@customElement("map-feed-card-editor")
export class MapFeedCardEditor extends LitElement {
    @property({ attribute: false }) public hass?: HomeAssistant;
    @state() private config: Record<string, unknown> = { type: "custom:map-feed-card", entities: [] };
    /** The feed whose options are open, one at a time. */
    @state() private open?: number;
    private typing = new Typing(this, () => this.send());

    public setConfig(config: Record<string, unknown>): void {
        this.config = { ...config };
    }

    /** Every feed as an object, as a plain entity id is one with nothing but its entity. */
    private feeds(): FeedEntry[] {
        return (Array.isArray(this.config.entities) ? this.config.entities : []).map((entry: unknown) =>
            typeof entry === "string" ? { entity: entry } : { ...(entry as FeedEntry) },
        );
    }

    protected render(): TemplateResult | typeof nothing {
        if (!this.hass) return nothing;
        const entities = this.feeds().map((feed) => String(feed.entity ?? ""));
        const shown = partsOf(this.config, entities.length).filter((part) => this.config[part] ?? CARD_DEFAULTS[part]);
        const form = (schema: unknown[]) =>
            html`<ha-form
                .hass=${this.hass}
                .data=${{ ...CARD_DEFAULTS, ...this.config, shown }}
                .schema=${schema}
                .computeLabel=${this.label}
                .computeHelper=${this.helper}
                @value-changed=${this.cardChanged}
            ></ha-form>`;
        return html`
            ${form(HEADER_SCHEMA)} ${this.feedList()}
            <div class="editor-helper">${this.text("editor.entities_helper")}</div>
            ${form(cardSchema(this.hass, this.config, entities, (key) => this.text(key)))}
            <div class="editor-helper start">${this.text("editor.start_helper")}</div>
            ${form(START_SCHEMA)}
            <ha-button appearance="plain" @click=${this.usePreviewView}>${this.text("editor.use_preview_view")}</ha-button>
        `;
    }

    private feedList(): TemplateResult {
        const feeds = this.feeds();
        const row = (feed: FeedEntry, index: number): ItemRow => {
            const open = this.open === index;
            const state = this.hass!.states[String(feed.entity ?? "")];
            return {
                icon: (state?.attributes.icon as string | undefined) || "mdi:map-marker-outline",
                title: feed.name ? String(feed.name) : entityName(this.hass, state) || feed.entity || this.text("editor.feed_new"),
                sub: feed.entity,
                open,
                toggle: () => (this.open = open ? undefined : index),
                tools: editorTools(
                    index,
                    feeds.length,
                    { up: this.text("editor.move_up"), down: this.text("editor.move_down"), remove: this.text("editor.remove") },
                    (by) => this.moveFeed(index, by),
                    () => {
                        this.open = undefined;
                        this.setFeeds(feeds.filter((_, i) => i !== index));
                    },
                ),
                form: () => this.feedForm(feed, index, feeds.length),
            };
        };
        return editorList(
            feeds.map(row),
            { heading: this.text("editor.entities"), none: this.text("editor.entities_none"), add: this.text("editor.feed_add") },
            () => {
                this.open = feeds.length;
                this.setFeeds([...feeds, { entity: "" }]);
            },
        );
    }

    private feedForm(feed: FeedEntry, index: number, count: number): TemplateResult {
        const result = readFeed(this.hass!.states[String(feed.entity ?? "")]);
        const read = result.status === "ok" ? result.feed : null;
        const toggles = count > 1 && this.config.toggles !== false;
        // A frame of true or false is shown as the value it means, and written as that once the feed is edited.
        const data = { ...FEED_DEFAULTS, ...feed, ...(typeof feed.frame === "boolean" ? { frame: parseFrame(feed.frame) } : {}) };
        const fields = feedFields(read?.type ?? null, read?.area != null, data, this.config.list === true, toggles);
        const offered = Object.values(this.hass!.states)
            .filter((entity) => isMapFeed(entity))
            .map((entity) => entity!.entity_id);
        return html`<ha-form
            .hass=${this.hass}
            .data=${data}
            .schema=${feedSchema(fields, offered, (key) => this.text(key))}
            .computeLabel=${this.label}
            .computeHelper=${this.helper}
            @value-changed=${(event: CustomEvent<{ value: FeedEntry }>) => {
                event.stopPropagation();
                const value = event.detail.value;
                const next = this.feeds();
                next[index] = value;
                this.setFeeds(next, typedOnly(value, data, ["name", "area_color"]));
            }}
        ></ha-form>`;
    }

    private moveFeed(index: number, by: number): void {
        const feeds = this.feeds();
        const target = index + by;
        if (target < 0 || target >= feeds.length) return;
        [feeds[index], feeds[target]] = [feeds[target]!, feeds[index]!];
        if (this.open !== undefined) this.open = this.open === index ? target : this.open === target ? index : this.open;
        this.setFeeds(feeds);
    }

    private setFeeds(feeds: FeedEntry[], typed = false): void {
        this.config = { ...this.config, entities: feeds };
        this.typing.changed(typed);
    }

    private readonly cardChanged = (event: CustomEvent<{ value: Record<string, unknown> }>): void => {
        event.stopPropagation();
        const { shown, ...value } = event.detail.value;
        const before = this.config;
        const offered = partsOf(before, this.feeds().length);
        const parts = Object.fromEntries(offered.map((part) => [part, (shown as string[] | undefined)?.includes(part) ?? false]));
        this.config = withoutDefaults({ ...value, ...parts }, CARD_DEFAULTS);
        this.typing.changed(typedOnly(this.config, before, ["title"]));
    };

    /** A feed added but not picked yet has its row here, and is left out of the configuration. */
    private send(): void {
        const config = { ...this.config, entities: compactFeeds(this.feeds()) };
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
    }

    /** Writes where the preview's map is now as the view the map starts in. */
    private usePreviewView(): void {
        const view = this.previewCard()?.mapView;
        if (!view) return;
        this.config = { ...this.config, longitude: view.center[0], latitude: view.center[1], zoom: view.zoom };
        this.typing.changed(false);
    }

    /**
     * The card the dialog draws as this editor's preview: the nearest map-feed-card around the editor, looked for in
     * each shadow tree it is in, from the innermost out. In edit mode the dashboard has the card too, further out.
     */
    private previewCard(): { mapView?: MapView | null } | null {
        for (let root = this.getRootNode(); root instanceof ShadowRoot; root = root.host.getRootNode()) {
            const card = findDeep(root, "map-feed-card");
            if (card) return card as { mapView?: MapView | null };
        }
        return null;
    }

    static styles = [
        editorListStyle,
        editorHelperStyle,
        css`
            .start {
                margin: 24px 0 8px;
            }
        `,
    ];

    private readonly label = (entry: SchemaEntry): string => this.text(`editor.${entry.name}`);

    private readonly helper = (entry: SchemaEntry): string | undefined => helperOf((key) => this.text(key), entry.name);

    private text(key: string): string {
        return translate(this.hass?.locale?.language ?? this.hass?.language ?? browserLanguage(), key);
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "map-feed-card-editor": MapFeedCardEditor;
    }
}
