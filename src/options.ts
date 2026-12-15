/**
 * The card's configuration (README.md#options), checked when it is set. A value that can't be used throws, so
 * Home Assistant shows what is wrong in place of the card instead of a map quietly drawn some other way.
 */
import { number } from "./feed";
import { removedOptions } from "./list-size";
import { browserLanguage, translate } from "./localize/localize";

export const MAP_STYLES = ["default", "colorful", "natural", "muted", "gray", "toner"] as const;
export type MapStyle = (typeof MAP_STYLES)[number];

export type ColorBy = "kind" | "delay";
const COLOR_BY: readonly ColorBy[] = ["kind", "delay"];

/** What frames the map when the card opens: the feed's area, its items, or nothing of this feed. */
export const FRAMES = ["area", "items", "off"] as const;
export type Frame = (typeof FRAMES)[number];

export const DEFAULT_DELAY_THRESHOLDS: [number, number] = [3, 10];
/** The map's height in a sections view's rows, the header's own row not counted. */
export const DEFAULT_MAP_ROWS = 5;
export const MIN_MAP_ROWS = 3;
export const MAX_MAP_ROWS = 12;
/** More than the shared default, as an item's details need some six rows to unfold in the list. */
export const DEFAULT_MAP_LIST_ROWS = 7;
export const MAX_START_ZOOM = 18;

const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;

/** An error for a value that can't be used, in the browser's language: the card has no `hass` yet when it is configured. */
export function invalid(key: string, values: Record<string, string | number> = {}): Error {
    const text = translate(browserLanguage(), `common.invalid_${key}`);
    return new Error(text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? "")));
}

/** How one feed is drawn, set per feed. */
export interface FeedOptions {
    entity: string;
    colorBy: ColorBy;
    /** Minutes late from which an item is [late, very late]. */
    delayThresholds: [number, number];
    /** Items with an older position are hidden; null = show everything the feed has. */
    maxAgeMinutes: number | null;
    showArea: boolean;
    /** null = the theme's own, from style.ts. */
    areaColor: string | null;
    /** Draw each marker's label or name beside it. */
    labels: boolean;
    /** Move markers between updates instead of jumping (glide.ts). */
    glide: boolean;
    /** The map opens framed to this feed, with the others that are. */
    frame: Frame;
    /** Whether the feed's items are rows in the card's list, or only on the map. */
    inList: boolean;
    /** The feed's toggle's text; null = its sensor's name. */
    name: string | null;
    /** The feed starts hidden, to be shown with its toggle; only while the card has toggles. */
    hidden: boolean;
}

/** Where a map is, as [longitude, latitude] and MapLibre's zoom. */
export interface MapView {
    center: [number, number];
    zoom: number;
}

export interface CardOptions {
    /** '' when there is none. */
    title: string;
    icon: string;
    feeds: FeedOptions[];
    mapStyle: MapStyle;
    mapRows: number;
    /** The map's height in pixels, for a dashboard fitted by the pixel; null = `mapRows`. */
    mapHeight: number | null;
    legend: boolean;
    /** A toggle per feed over the map, to hide one with a tap; never with a single feed. */
    toggles: boolean;
    list: boolean;
    /** The sort key the list starts in; null = the first feed's default. */
    sort: string | null;
    /** The view the map opens in when no feed frames it; null = Home Assistant's home. */
    start: MapView | null;
}

export function parseOptions(raw: unknown): CardOptions {
    const config = isRecord(raw) ? raw : {};
    // An empty list is the picker's stub when there is no map feed yet, and the card says so.
    const entries = Array.isArray(config.entities) ? config.entities : undefined;
    if (!entries) {
        throw invalid("entities");
    }
    const removed = [...removedOptions(config), ...("list_height" in config ? ["list_height"] : [])];
    if (removed.length) throw invalid("removed", { options: removed.join(", ") });
    // A feed with nothing but its entity can be written as the plain entity id.
    const feeds = entries.map((entry) => parseFeed(typeof entry === "string" ? { entity: entry } : isRecord(entry) ? entry : {}));
    return {
        title: typeof config.title === "string" || typeof config.title === "number" ? String(config.title).trim() : "",
        icon: typeof config.icon === "string" ? config.icon.trim() : "",
        feeds,
        mapStyle: parseMapStyle(config.map_style),
        mapRows: parseMapRows(config.map_rows),
        mapHeight: parseMapHeight(config.map_height),
        legend: config.legend !== false,
        toggles: config.toggles !== false && feeds.length > 1,
        list: config.list === true,
        sort: typeof config.sort === "string" && config.sort.trim() ? config.sort.trim() : null,
        start: parseStart(config.latitude, config.longitude, config.zoom),
    };
}

function parseFeed(options: Record<string, unknown>): FeedOptions {
    const entity = typeof options.entity === "string" ? options.entity.trim() : "";
    if (!ENTITY_ID.test(entity)) {
        throw invalid("entity", { value: String(options.entity ?? "") });
    }
    return {
        entity,
        colorBy: parseColorBy(options.color_by),
        delayThresholds: parseDelayThresholds(options.late_minutes, options.very_late_minutes),
        maxAgeMinutes: parseMaxAge(options.max_age_minutes),
        showArea: options.show_area === true,
        areaColor: parseAreaColor(options.area_color),
        labels: options.labels === true,
        glide: options.glide === true,
        frame: parseFrame(options.frame),
        inList: options.in_list !== false,
        name: typeof options.name === "string" && options.name.trim() ? options.name.trim() : null,
        hidden: options.hidden === true,
    };
}

/** All three or no view: one or two of them are an editor's form half filled in, and are left unused. */
function parseStart(latitudeValue: unknown, longitudeValue: unknown, zoomValue: unknown): MapView | null {
    const set = (value: unknown) => value !== undefined && value !== null && value !== "";
    if (![latitudeValue, longitudeValue, zoomValue].every(set)) return null;
    const [latitude, longitude, zoom] = [number(latitudeValue), number(longitudeValue), number(zoomValue)];
    if (latitude === null || Math.abs(latitude) > 90) throw invalid("latitude");
    if (longitude === null || Math.abs(longitude) > 180) throw invalid("longitude");
    if (zoom === null || zoom < 0 || zoom > MAX_START_ZOOM) throw invalid("zoom", { max: MAX_START_ZOOM });
    return { center: [longitude, latitude], zoom };
}

function parseMapStyle(value: unknown): MapStyle {
    if (value === undefined) return "default";
    if ((MAP_STYLES as readonly unknown[]).includes(value)) return value as MapStyle;
    throw invalid("map_style", { values: MAP_STYLES.join(", ") });
}

/** `true` and `false` are what the option took before it had a third value. */
export function parseFrame(value: unknown): Frame {
    if (value === undefined || value === true) return "area";
    if (value === false) return "off";
    if ((FRAMES as readonly unknown[]).includes(value)) return value as Frame;
    throw invalid("frame", { values: FRAMES.join(", ") });
}

function parseMapRows(value: unknown): number {
    if (value === undefined || value === null) return DEFAULT_MAP_ROWS;
    if (typeof value === "number" && Number.isInteger(value) && value >= MIN_MAP_ROWS && value <= MAX_MAP_ROWS) return value;
    throw invalid("map_rows", { min: MIN_MAP_ROWS, max: MAX_MAP_ROWS });
}

function parseMapHeight(value: unknown): number | null {
    if (value === undefined || value === null) return null;
    const height = number(value);
    if (height !== null && height >= 100) return height;
    throw invalid("map_height");
}

function parseColorBy(value: unknown): ColorBy {
    if (value === undefined) return "kind";
    if ((COLOR_BY as readonly unknown[]).includes(value)) return value as ColorBy;
    throw invalid("color_by", { values: COLOR_BY.join(", ") });
}

function parseDelayThresholds(lateValue: unknown, veryLateValue: unknown): [number, number] {
    const late = lateValue === undefined ? DEFAULT_DELAY_THRESHOLDS[0] : number(lateValue);
    const veryLate = veryLateValue === undefined ? DEFAULT_DELAY_THRESHOLDS[1] : number(veryLateValue);
    if (late !== null && veryLate !== null && late >= 0 && late < veryLate) return [late, veryLate];
    throw invalid("delay");
}

function parseMaxAge(value: unknown): number | null {
    if (value === undefined || value === null) return null;
    const minutes = number(value);
    if (minutes !== null && minutes > 0) return minutes;
    throw invalid("max_age");
}

/** Hex only: the colour is drawn by MapLibre, which can't read CSS variables. */
function parseAreaColor(value: unknown): string | null {
    if (value === undefined) return null;
    if (typeof value === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim())) return value.trim();
    throw invalid("area_color");
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
