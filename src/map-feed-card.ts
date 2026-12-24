/**
 * A dashboard card that draws map feeds (docs/map-feed-format.md) on Home Assistant's own map, with the selected
 * item's details in a sheet from the card's bottom, in a panel over the side of a wide map, or unfolded in the list.
 */
import { LitElement, css, html, nothing, unsafeCSS } from "lit";
import type { PropertyValues, TemplateResult } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import { classMap } from "lit/directives/class-map.js";
import maplibreCss from "maplibre-gl/dist/maplibre-gl.css?raw";

import { DetailLoader, feedText, hasMore, renderDetails, tagOf, type DetailsInput } from "./details";
import "./editor";
import {
    boundsOf,
    readFeed,
    sameItem,
    areaOutline,
    hasDetails,
    isMapFeed,
    kindFamily,
    shapePositions,
    type FeedImage,
    type FeedItem,
    type FeedList,
    type FeedPoint,
    type FeedShape,
    type LngLat,
    type LegendEntry,
} from "./feed";
import { entityName, type HomeAssistant } from "./hass";
import { countText, rowOf, sortOptions, sortRows, startingSort, type Row, type SortOption } from "./list";
import {
    filledHeights,
    gridRows,
    heightStyle,
    listHeight,
    rowsHeight,
    validHeight,
    validListRows,
    validRows,
    wholeRows,
    type SizeConfig,
} from "./list-size";
import { browserLanguage, translate } from "./localize/localize";
import { idsInfo, lookHeader, lookMessage, lookPills, lookScroll, markBar, nothingToShow, problem } from "./look";
import { ScrollFade, fadeStyles } from "./fade";
import { FeedMap, type Covered, type DrawnArea, type DrawnPoint, type DrawnShape, type MapContent } from "./map";
import { ensureToken, MapError } from "./map-tiles";
import { readThemeColors } from "./map-theme";
import { DEFAULT_MAP_LIST_ROWS, invalid, parseOptions, type CardOptions, type FeedOptions, type MapView } from "./options";
import { areaColor, canBeLate, DELAY_COLORS, delayClass, escapeHtml, pointColor, shapeColor, textOn } from "./style";
import { whenNearView } from "./visibility";

/** Replaced at build time with the version in package.json. */
declare const __CARD_VERSION__: string;

type CardConfig = SizeConfig & { hide_scrollbar?: boolean };

/** How often the ages in the details are redrawn, between the feeds' own updates. */
const TICK_MS = 30_000;

/** How long a row's details take to unfold or fold away, Home Assistant's own duration as in the styles. */
const UNFOLD_MS = 250;

/** How long a tapped row waits for its detail action's rows, so it unfolds once with all of them, before it opens without. */
const ROWS_WAIT_MS = 500;

/** How long after a row was opened content that grows is still fitted into view. */
const FIT_GROWTH_MS = 3000;

/** From this width the list goes beside the map, and without one the details over the map's side. */
const WIDE_PX = 640;
/** Under this width the card's padding is 12 px. */
const NARROW_PX = 400;

let measurer: CanvasRenderingContext2D | null | undefined;

/** A text's width on one line in the given font, without laying anything out. 0 where there is no canvas to measure on. */
function textWidth(text: string, font: string): number {
    measurer ??= document.createElement("canvas").getContext("2d");
    if (!measurer) return 0;
    measurer.font = font;
    return measurer.measureText(text).width;
}

/** The count pill's padding at its sides, and a pixel for a text measured on a canvas. */
const COUNT_PADDING_PX = 17;
/** The legend's padding at its sides, which its width includes. */
const LEGEND_PADDING_PX = 5;
/** How far what is over the map keeps from its edges, as in the styles. */
const MAP_EDGE_PX = 10;
/** How much of the map the details' sheet leaves clear above it, for the item it shows. */
const SHEET_CLEAR_PX = 96;
/** The header with its padding. With the card's border and a map of whole rows less 10 px, it takes one row. */
const HEADER_PX = 60;
/** The card's border, above and below. */
const BORDER_PX = 2;
/** Held to a height, the least the map keeps, so the details' sheet still has room over it. */
const MAP_MIN_PX = 180;
/** Held to a height with the list below the map, the least the list keeps: two rows, and some of the next. */
const LIST_MIN_PX = 120;
/** How far the list ends from the card's bottom. With a row's own 6 px, its last text is 16 px from it, the card's padding. */
const LIST_END_PX = 10;
/**
 * The least room a list under the map needs for an item's details to unfold in it, under their row: an aircraft's with
 * its picture are about 360 px, with the row besides. In a shorter list they open in the sheet instead.
 */
const DETAILS_IN_LIST_MIN_PX = 400;

/** MDI's information-outline, for MapLibre's button, which takes no element of the card's own. */
const INFO_ICON = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M11,9H13V7H11M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M11,17H13V11H11V17Z'/%3E%3C/svg%3E")`;

console.info(
    `%c  MAP-FEED-CARD \n%c  ${__CARD_VERSION__}    `,
    "color: orange; font-weight: bold; background: black",
    "color: white; font-weight: bold; background: dimgray",
);

const registry = window as unknown as { customCards?: Array<Record<string, unknown>> };
registry.customCards = registry.customCards ?? [];
registry.customCards.push({
    type: "map-feed-card",
    name: translate(browserLanguage(), "common.name"),
    description: translate(browserLanguage(), "common.description"),
    documentationURL: "https://github.com/jesmak/map-feed-card",
    preview: true,
});

/** Why a feed can't be drawn. */
type FeedFault = Exclude<ReturnType<typeof readFeed>["status"], "ok">;

/** Each fault's icon in a message about some of the feeds, the same as in one that takes the whole card. */
const FAULT_ICONS: Record<FeedFault, string> = {
    missing: "mdi:help-circle-outline",
    not_a_feed: "mdi:help-circle-outline",
    unsupported_version: "mdi:help-circle-outline",
    unavailable: "mdi:cloud-off-outline",
};

interface ViewItem {
    item: FeedItem;
    point: FeedPoint | null;
    color: string;
    feed: FeedOptions;
    list: FeedList;
}

/** Everything the card draws from its feeds at one moment. */
interface View {
    content: MapContent;
    /** Every item by its key, points and shapes alike, with what its details need. */
    items: Map<string, ViewItem>;
    /** Each feed's list settings, in the card's feed order. */
    lists: FeedList[];
    legend: LegendEntry[];
    /** The feeds shown that can't be drawn, by what is wrong with them. */
    faults: Map<FeedFault, string[]>;
    /** None of the card's feeds can be drawn, or it has none, so it says only that. */
    blocked: boolean;
    /** What the map shows when it first opens. */
    extent: LngLat[];
    /** A feed's items are in the extent by `frame: items`, which zooms in less far. */
    framedByItems: boolean;
}

/** Home's surroundings, a region rather than streets, while nothing frames the map and it has no start view. */
const HOME_ZOOM = 9;

/** A card with neither a title nor an icon has no header, and the list's order is then over the map. */
function hasHeader(options: CardOptions): boolean {
    return options.title !== "" || options.icon !== "";
}

/** The map's own height. On whole rows with the card's border, the header adds exactly one row, with a few pixels for the map. */
function mapHeight(options: CardOptions): number {
    return options.mapHeight ?? rowsHeight(options.mapRows) - BORDER_PX;
}

/** The least rows a card can be held to, counted with the list below the map, as the same rows hold it on a phone too. */
function minimumRows(options: CardOptions): number {
    const height = BORDER_PX + (hasHeader(options) ? HEADER_PX : 0) + MAP_MIN_PX + (options.list ? LIST_MIN_PX : 0);
    return Math.ceil((height + 8) / 64);
}

/** How much the list's content still grows, or shrinks, before its folds have slid. */
function slideLeft(rows: HTMLElement): number {
    return [...rows.querySelectorAll<HTMLElement>(".unfold")].reduce((sum, fold) => {
        const open = fold.parentElement?.classList.contains("open") ?? false;
        return sum + (open ? (fold.querySelector<HTMLElement>(".unfold-body")?.offsetHeight ?? 0) : 0) - fold.offsetHeight;
    }, 0);
}

/** Whether any row's details are still unfolding or folding away. */
function folding(root: ParentNode): boolean {
    return [...root.querySelectorAll(".unfold")].some((fold) => (fold.getAnimations?.().length ?? 0) > 0);
}

@customElement("map-feed-card")
export class MapFeedCard extends LitElement {
    @property({ attribute: false }) public hass?: HomeAssistant;
    /** "grid" in a sections view, where the rows set in its layout tab hold the card to a height. */
    @property({ attribute: false }) public layout?: string;
    @state() private options?: CardOptions;
    /** The configuration as written, for the height's and the scroll indicator's options. */
    private config: CardConfig = {};
    @state() private selected: string | null = null;
    /** Without a list, details open folded, and once unfolded stay so from item to item until they are closed. */
    @state() private folded = true;
    /** The row whose details are unfolded in the list: the selected one, once its details are there. */
    private unfolded: string | null = null;
    private waitTimer?: ReturnType<typeof setTimeout>;
    /** The selected row has waited long enough for its details. */
    private waited = false;
    @state() private featured: FeedImage | null = null;
    @state() private mapError: MapError["reason"] | "" = "";
    @state() private wide = false;
    private frame?: number;
    /**
     * The feeds hidden with their toggles, by entity id, starting from those the configuration hides. Kept only until
     * the page is loaded again, so a wall tablet can't keep one hidden for good.
     */
    @state() private hiddenFeeds: ReadonlySet<string> = new Set();
    /** The list's order as chosen on the card; undefined until someone chooses. */
    @state() private sortKey?: string | null;
    /** The rows whose details are folding away; several, when rows are tapped one after another. */
    @state() private closing: ReadonlySet<string> = new Set();
    /** The list under the map is too short for details to unfold in it, so they open in the sheet instead. */
    @state() private compact = false;
    /** The header has no room for the count beside the whole title, which has the first claim. */
    @state() private crowded = false;
    @state() private narrow = false;
    /** A row's details are unfolding or folding away. */
    @state() private sliding = false;
    private slideTimer?: ReturnType<typeof setTimeout>;
    private followFrame?: number;
    /** The theme's map colours, and the theme they were read for. */
    private theme?: { key: string; colors: Record<string, string> | null };
    /** When the selection changed, so content that grows soon after is fitted, but not once the list has been scrolled away. */
    private selectedAt = 0;
    @query(".map") private mapElement?: HTMLElement;

    private map?: FeedMap;
    private mapStarting = false;
    /** The card has been nearly in view since it came to the page, so its map may start. */
    private seen = false;
    private stopWaiting?: () => void;
    private fitted = false;
    /** The configuration's start view has changed, and the map, when nothing frames it, is to go there. */
    private startChanged = false;

    /** Where the card's map is now, for the editor's button that saves its preview's view. */
    public get mapView(): MapView | null {
        return this.map?.view ?? null;
    }
    private view?: View;
    private readonly loader = new DetailLoader();
    private ticker?: ReturnType<typeof setInterval>;
    /** Set by the tick when a feed has max_age_minutes, so the view is built again to drop what has aged out. */
    private ageing = false;
    private resizer?: ResizeObserver;
    /** Set when something is selected, so the list scrolls its row into view once it is drawn. */
    private followSelected = false;
    /**
     * Set when anything may have moved the selected item out of view or under the details' sheet: a tap, the item
     * moving, the sheet or the card changing size, the map starting or framing itself. The map then shows the item,
     * unless someone has moved it since the tap.
     */
    private revealSelected = false;
    /** Where the selected item was when the map was last asked to show it, so its moving asks again. */
    private shownAt = "";
    /** The details' sheet whose size is followed, so the item is kept clear of it as the sheet changes size. */
    private sheetElement?: HTMLElement;
    private sheetResizer?: ResizeObserver;
    public static getConfigElement(): HTMLElement {
        return document.createElement("map-feed-card-editor");
    }

    /** Offers the first map feed there is when the card is added from the picker. */
    public static getStubConfig(hass?: HomeAssistant): Record<string, unknown> {
        const feed = Object.values(hass?.states ?? {}).find((entity) => isMapFeed(entity));
        return { entities: feed ? [feed.entity_id] : [] };
    }

    public setConfig(config: Record<string, unknown>): void {
        const options = parseOptions(config);
        const own = config as CardConfig;
        const least = minimumRows(options);
        if (!validRows(own, least)) throw invalid("rows", { min: least });
        if (!validHeight(own, least)) throw invalid("height", { min: rowsHeight(least) });
        if (!validListRows(own)) throw invalid("list_rows");
        // A quoted "false" would otherwise be ignored without a word.
        if (own.hide_scrollbar != null && typeof own.hide_scrollbar !== "boolean") throw invalid("hide_scrollbar");
        this.config = { ...own, list_rows: own.list_rows ?? DEFAULT_MAP_LIST_ROWS };
        const previous = this.options;
        this.options = options;
        if (previous && previous.feeds.map((feed) => feed.entity).join() !== options.feeds.map((feed) => feed.entity).join()) {
            this.fitted = false;
        }
        if (previous && JSON.stringify(previous.start) !== JSON.stringify(options.start)) this.startChanged = true;
        // The feeds start as the configuration says, and start over when it says otherwise, as in the editor's preview.
        const startHidden = (feeds: FeedOptions[]) => feeds.filter((feed) => feed.hidden).map((feed) => feed.entity);
        if (!previous || startHidden(previous.feeds).join() !== startHidden(options.feeds).join()) {
            this.hiddenFeeds = new Set(startHidden(options.feeds));
        }
        this.styleMap();
    }

    public getCardSize(): number {
        const list = this.options?.list ? listHeight(this.config) : 0;
        return Math.ceil(((this.options ? this.ownHeight() : 0) + list) / 50);
    }

    /** With no rows or height of its own the card follows its content, which the layout tab calls automatic. */
    public getGridOptions(): Record<string, unknown> {
        const rows = gridRows(this.config);
        return {
            columns: "full",
            min_columns: 6,
            min_rows: this.options ? minimumRows(this.options) : 1,
            ...(rows === undefined ? {} : { rows }),
        };
    }

    /** What the card needs without a list below the map: its border, its header and the map. */
    private ownHeight(): number {
        return BORDER_PX + (hasHeader(this.options!) ? HEADER_PX : 0) + mapHeight(this.options!);
    }

    private heightStyle(): string {
        return heightStyle(this.config, this.layout);
    }

    constructor() {
        super();
        // Fades the edges of what scrolls, the list and the details over the map.
        new ScrollFade(
            this,
            () => this.renderRoot.querySelectorAll<HTMLElement>(".look-scroll"),
            () => this.config.hide_scrollbar === true,
        );
    }

    public connectedCallback(): void {
        super.connectedCallback();
        // Ages are drawn in the details, and in every row of the list, so they are redrawn between the feeds' updates.
        // An item past its feed's max_age_minutes leaves the map then too, however quiet the feed.
        this.ticker = setInterval(() => {
            this.ageing = this.options?.feeds.some((feed) => feed.maxAgeMinutes !== null) ?? false;
            if (this.ageing || this.selected || this.options?.list) this.requestUpdate();
            // A map style that couldn't be loaded is asked for again, however quiet the feeds.
            this.styleMap();
        }, TICK_MS);
        this.resizer = new ResizeObserver(([entry]) => {
            const width = entry?.contentRect.width ?? 0;
            this.wide = width >= WIDE_PX;
            this.narrow = width > 0 && width < NARROW_PX;
            // The map follows its own size (map.ts). A new size, or the details moving between the sheet and the panel, can hide the selected item.
            if (this.selected) {
                this.revealSelected = true;
                this.requestUpdate();
            }
            this.fitLegend();
            this.fitHeader();
            this.fillRowsSoon();
        });
        this.resizer.observe(this);
        this.stopWaiting = whenNearView(this, () => {
            this.seen = true;
            this.requestUpdate();
        });
        // A card moved on the page, as the dashboard's edit mode does, lost its map; shouldUpdate would wait for a feed to change.
        this.mapError = "";
        this.requestUpdate();
    }

    /** A card leaves the page when the dashboard changes view; its map is drawn again when it comes back. */
    public disconnectedCallback(): void {
        super.disconnectedCallback();
        clearInterval(this.ticker);
        cancelAnimationFrame(this.frame ?? 0);
        clearTimeout(this.slideTimer);
        clearTimeout(this.waitTimer);
        cancelAnimationFrame(this.followFrame ?? 0);
        // A row caught halfway is done when the card comes back.
        this.sliding = false;
        this.closing = new Set();
        this.waited = true;
        this.resizer?.disconnect();
        this.stopWaiting?.();
        this.seen = false;
        this.sheetResizer?.disconnect();
        this.sheetElement = undefined;
        this.map?.destroy();
        this.map = undefined;
        this.fitted = false;
    }

    protected shouldUpdate(changed: PropertyValues): boolean {
        const previous = changed.get("hass") as HomeAssistant | undefined;
        if (!previous || changed.size > 1 || !changed.has("hass") || !this.options) return true;
        // Home Assistant hands the card every state change in the house; only its own feeds, the language and the theme matter.
        return (
            previous.locale !== this.hass?.locale ||
            previous.language !== this.hass?.language ||
            previous.themes?.darkMode !== this.hass?.themes?.darkMode ||
            // Another theme can paint the map in other colours (map-theme.ts).
            previous.themes?.theme !== this.hass?.themes?.theme ||
            previous.selectedTheme !== this.hass?.selectedTheme ||
            this.options.feeds.some(({ entity }) => previous.states[entity] !== this.hass?.states[entity])
        );
    }

    protected willUpdate(changed: PropertyValues): void {
        if (this.ageing || changed.has("hass") || changed.has("options") || changed.has("hiddenFeeds")) {
            this.view = this.buildView();
        }
        this.ageing = false;
        // A selected item that has left the feed has nothing left to show.
        if (this.selected && !this.view?.items.has(this.selected)) {
            this.selected = null;
            this.featured = null;
            this.folded = true;
        }
        const point = this.selected ? this.view?.items.get(this.selected)?.point : undefined;
        if (point?.detailAction && this.hass) {
            this.loader.load(point, this.hass, this.view!.items.get(this.selected!)!.feed.entity, () => {
                this.requestUpdate();
                this.followSoon();
            });
        }
        if (this.unfolded !== this.selected && (this.waited || !point || this.loader.get(point)?.status !== "loading")) this.unfold();
    }

    /** Unfolds the selected row, and folds away the one before it in the same motion, which keeps its details until then. */
    private unfold(): void {
        clearTimeout(this.waitTimer);
        if (this.unfolded) this.closing = new Set([...this.closing, this.unfolded]);
        this.unfolded = this.selected;
        this.followSelected = this.selected !== null;
        this.slide();
    }

    protected render(): TemplateResult | typeof nothing {
        if (!this.options || !this.hass) return nothing;
        const view = this.view;
        const selected = this.selected ? view?.items.get(this.selected) : undefined;
        const blocked = view?.blocked === true;
        const list = this.options.list && !blocked;
        const header = hasHeader(this.options);
        // A selected item's details are unfolded in a list with room for them. Otherwise they are over the card, or over
        // the side of a wide map.
        const unfolds = list && !this.compact && selected?.feed.inList;
        const over = selected && !unfolds ? selected : undefined;
        return html`
            <ha-card
                class=${classMap({
                    wide: this.wide,
                    narrow: this.narrow,
                    "with-list": list,
                    dark: this.dark(),
                    held: !!this.heightStyle(),
                    "look-sliding": this.sliding,
                })}
                style="--map-height:${mapHeight(this.options)}px;--sheet-clear:${(header ? HEADER_PX : 0) + SHEET_CLEAR_PX}px;${this.heightStyle()}"
                @keydown=${(event: KeyboardEvent) => over && event.key === "Escape" && this.select(null)}
            >
                ${header ? this.header(view) : nothing}
                <div class="body">
                    <div class="map-wrap">
                        <div class="map" ?inert=${blocked}></div>
                        ${
                            blocked
                                ? html`<div class="map-text blocked">${this.blockedMessage(view)}</div>`
                                : html`${this.map || this.mapError ? nothing : html`<div class="map-text">${this.text("common.map_loading")}</div>`}
                                  ${this.mapTop()} ${this.controls(view, header)} ${this.mapBottom(view)}
                                  ${this.mapError ? html`<div class="map-text">${this.mapProblem(this.mapError)}</div>` : nothing}`
                        }
                        ${over && this.wide ? this.sheet(over, "side") : nothing}
                    </div>
                    ${list ? this.renderList(view) : nothing}
                </div>
                ${over && !this.wide ? this.sheet(over, "sheet") : nothing}
            </ha-card>
        `;
    }

    /** The title with its icon, how many items there are, and the list's order. */
    private header(view: View | undefined): TemplateResult {
        const { title, icon, list } = this.options!;
        return html`<div class="look-header header">
            ${icon ? html`<span class="look-disc"><ha-icon .icon=${icon}></ha-icon></span>` : nothing}
            <span class="look-title" title=${title}>${title}</span>
            ${this.crowded || view?.blocked ? nothing : html`<span class="count">${this.countText(view)}</span>`}
            ${list && !view?.blocked ? this.order(view) : nothing}
        </div>`;
    }

    /** How many items there are, with a list those of the feeds in it. */
    private countText(view: View | undefined): string {
        const items = [...(view?.items.values() ?? [])].filter((entry) => !this.options!.list || entry.feed.inList);
        return countText(items.length, view?.lists ?? [], (key, values) => this.text(key, values));
    }

    /** The map's buttons, and above them the list's order on a card with no header to hold it. */
    private controls(view: View | undefined, header: boolean): TemplateResult {
        const order = this.options!.list && !header ? this.order(view) : nothing;
        const button = (icon: string, label: string, by: 1 | -1) =>
            html`<button class="round" title=${label} aria-label=${label} @click=${() => this.map?.zoom(by)}>
                <ha-icon icon=${icon}></ha-icon>
            </button>`;
        return html`<div class="controls">
            ${order === nothing ? nothing : html`<div class="plate">${order}</div>`}
            <div class="plate">
                ${button("mdi:plus", this.text("controls.zoom_in"), 1)} ${button("mdi:minus", this.text("controls.zoom_out"), -1)}
            </div>
        </div>`;
    }

    /**
     * The list's order, a round button with a native select over it unseen, so a tap opens the system's own menu and
     * keyboards and screen readers get a real select. Nothing while the feeds offer no choice.
     */
    private order(view: View | undefined): TemplateResult | typeof nothing {
        const { options, key } = this.sorting(view);
        if (options.length < 2) return nothing;
        const label = options.find((option) => option.key === key)?.label ?? "";
        return html`<label class="round sort" title=${`${this.text("list.sort")}: ${label}`}>
            <select
                aria-label=${this.text("list.sort")}
                @change=${(event: Event) => (this.sortKey = (event.target as HTMLSelectElement).value)}
            >
                ${options.map((option) => html`<option value=${option.key} ?selected=${option.key === key}>${option.label}</option>`)}
            </select>
            <ha-icon icon="mdi:sort-variant"></ha-icon>
        </label>`;
    }

    /** The orders the feeds offer, and the one in use. */
    private sorting(view: View | undefined): { options: SortOption[]; key: string | null } {
        const lists = view?.lists ?? [];
        const options = sortOptions(lists);
        // An order chosen from a feed that has since been hidden isn't offered while it is, and comes back with the feed.
        const chosen = this.sortKey !== undefined && options.some((option) => option.key === this.sortKey);
        return { options, key: chosen ? this.sortKey! : startingSort(this.options!.sort, lists) };
    }

    /** That the feeds have nothing in them now, or that every one is hidden. */
    private emptyMessage(): TemplateResult {
        return this.allHidden()
            ? nothingToShow("mdi:eye-off-outline", this.text("toggles.all_hidden"))
            : nothingToShow("mdi:map-marker-off-outline", this.text("common.nothing_to_show"));
    }

    private faultText(fault: FeedFault, count: number): string {
        return this.text(`common.${fault}_${count === 1 ? "one" : "other"}`, { count });
    }

    /** What keeps the card from drawing any of its feeds. With several things wrong, the one most of them have. */
    private blockedMessage(view: View): TemplateResult {
        const [worst] = [...view.faults].sort(([, a], [, b]) => b.length - a.length);
        if (!worst) return problem("setup", this.text("common.no_feeds"));
        const [fault, ids] = worst;
        return problem(fault === "unavailable" ? "unavailable" : "missing", this.faultText(fault, ids.length), { ids });
    }

    /** The map can't be drawn, while the list still works. */
    private mapProblem(reason: MapError["reason"]): TemplateResult {
        return problem(reason === "webgl" ? "missing" : "unavailable", this.text(`map_error.${reason}`));
    }

    /** The feeds that can't be drawn, a line for each thing wrong, with their IDs behind its button. */
    private faults(view: View | undefined): TemplateResult[] {
        return [...(view?.faults ?? [])].map(
            ([fault, ids]) =>
                html`<div class="look-message fault">
                    <ha-icon icon=${FAULT_ICONS[fault]}></ha-icon>
                    <div class="look-message-text">${this.faultText(fault, ids.length)} ${idsInfo(ids)}</div>
                </div>`,
        );
    }

    private allHidden(): boolean {
        return !!this.options?.toggles && this.options.feeds.every((feed) => this.hiddenFeeds.has(feed.entity));
    }

    /** What is wrong with a feed, or that there is nothing to show, and under it the legend, over the map's bottom left corner. */
    private mapBottom(view: View | undefined): TemplateResult | typeof nothing {
        // With the list, it says what is wrong.
        const faults = this.options!.list ? [] : this.faults(view);
        const empty = !this.options!.list && !view?.items.size && !view?.faults.size;
        const legend = this.options!.legend && view?.legend.length;
        if (!faults.length && !empty && !legend) return nothing;
        return html`<div class="map-bottom">
            ${faults.map((fault) => html`<div class="note">${fault}</div>`)}
            ${empty ? html`<div class="note">${this.emptyMessage()}</div>` : nothing} ${legend ? this.legend(view.legend) : nothing}
        </div>`;
    }

    /** The selected item's details from the card's bottom, over the list too, or in a panel over the side of a wide map. */
    private sheet(selected: ViewItem, place: "sheet" | "side"): TemplateResult {
        const input = this.detailsInput(selected);
        const foldable = !this.options!.list && hasMore(input);
        const folded = foldable && this.folded;
        const label = this.text(folded ? "common.unfold_details" : "common.fold_details");
        // The sheet grows up from the card's bottom, the panel down from the map's top.
        const up = folded === (place === "sheet");
        return html`<div class="over ${place}" role="region" aria-label=${selected.item.name}>
            <div class="over-body look-scroll">
                <div class="over-buttons">
                    ${
                        foldable
                            ? html`<button
                                  class="round fold"
                                  title=${label}
                                  aria-label=${label}
                                  aria-expanded=${folded ? "false" : "true"}
                                  @click=${() => this.fold(!folded)}
                              >
                                  <ha-icon icon=${up ? "mdi:chevron-up" : "mdi:chevron-down"}></ha-icon>
                              </button>`
                            : nothing
                    }
                    <button class="round" @click=${() => this.select(null)} aria-label=${this.text("common.close_details")}>
                        <ha-icon icon="mdi:close"></ha-icon>
                    </button>
                </div>
                ${renderDetails({ ...input, folded })}
            </div>
        </div>`;
    }

    private fold(folded: boolean): void {
        this.folded = folded;
        this.featured = null;
    }

    private details(selected: ViewItem, row: Row): TemplateResult {
        return renderDetails({ ...this.detailsInput(selected), row });
    }

    private detailsInput(selected: ViewItem): DetailsInput {
        return {
            item: selected.item,
            point: selected.point,
            color: selected.color,
            thresholds: selected.feed.delayThresholds,
            actionRows: selected.point ? this.loader.get(selected.point) : undefined,
            featured: this.featured,
            onImage: (image) => {
                this.featured = image;
                // The picture opens at the top of the details, so they are scrolled there to show it.
                if (image) this.renderRoot.querySelector(".over-body")?.scrollTo({ top: 0 });
            },
            text: (key, values) => this.text(key, values),
        };
    }

    private renderList(view: View | undefined): TemplateResult {
        const entries = sortRows(
            [...(view?.items ?? [])].filter(([, entry]) => entry.feed.inList).map(([itemKey, entry]) => ({ ...entry, key: itemKey })),
            this.sorting(view).key,
            this.language(),
        );
        return html`<div
            class="list look-scroll"
            @wheel=${{ handleEvent: this.letGo, passive: true }}
            @touchmove=${{ handleEvent: this.letGo, passive: true }}
        >
            <div class="rows">
                ${this.faults(view)} ${entries.length || view?.faults.size ? nothing : this.emptyMessage()}
                ${entries.map((entry) => this.listItem(entry))}
            </div>
        </div>`;
    }

    /** Whether the count fits beside the whole title, by their texts' widths, so the answer doesn't depend on which is drawn. */
    private fitHeader(): void {
        const title = this.renderRoot.querySelector<HTMLElement>(".look-title");
        const header = title?.parentElement;
        if (!title || !header?.clientWidth) return;
        const style = getComputedStyle(header);
        const gap = parseFloat(style.columnGap) || 0;
        const others = [...header.children].filter((part) => part !== title && !part.classList.contains("count"));
        const room =
            header.clientWidth -
            (parseFloat(style.paddingLeft) || 0) -
            (parseFloat(style.paddingRight) || 0) -
            others.reduce((sum, part) => sum + (part as HTMLElement).offsetWidth + gap, 0);
        const count = textWidth(this.countText(this.view), `12px ${getComputedStyle(title).fontFamily}`) + COUNT_PADDING_PX + gap;
        this.crowded = textWidth(title.textContent?.trim() ?? "", getComputedStyle(title).font) + count > room;
    }

    /**
     * A row, and under it its details, which unfold when the row is selected and fold away when it no longer is. The
     * row itself stays as it is, so nothing in the list moves but the details. In a compact list the selected row only
     * shows it is selected, as its details are in the sheet.
     */
    private listItem(entry: ViewItem & { key: string }): TemplateResult {
        const picked = entry.key === this.selected;
        const open = entry.key === this.unfolded && !this.compact;
        const shown = open || (!this.compact && this.closing.has(entry.key));
        const row = rowOf(entry.item, entry.point, (key, values) => this.text(key, values));
        return html`<div class="item ${open ? "open" : picked ? "picked" : ""}" data-key=${entry.key} style="--item-color:${entry.color}">
            ${this.row(entry, row, open)}
            <div class="unfold">
                <div class="unfold-inner">
                    ${
                        shown
                            ? html`<div class="unfold-body" @load=${{ handleEvent: () => open && this.followSoon(), capture: true }}>
                                  ${this.details(entry, row)}
                              </div>`
                            : nothing
                    }
                </div>
            </div>
        </div>`;
    }

    private row(entry: ViewItem & { key: string }, row: Row, open: boolean): TemplateResult {
        const valueStyle = row.valueIsDelay ? `color:color-mix(in srgb, ${entry.color} 70%, var(--primary-text-color))` : "";
        return html`<button
            class="row"
            aria-expanded=${this.compact ? nothing : open ? "true" : "false"}
            aria-pressed=${this.compact ? (entry.key === this.selected ? "true" : "false") : nothing}
            @click=${() => this.select(entry.key === this.selected ? null : entry.key)}
        >
            ${
                entry.point?.badge
                    ? html`<span class="chip" style="background:${entry.color};color:${textOn(entry.color)}"
                          >${feedText(entry.point.badge)}</span
                      >`
                    : html`<span class="dot" style="background:${entry.color};opacity:${entry.item.opacity}"></span>`
            }
            <span class="row-text">
                <span class="row-title" title=${row.title}>${feedText(row.title)}</span>
                ${row.text ? html`<span class="row-sub" title=${row.text}>${feedText(row.text)}</span>` : nothing}
            </span>
            ${
                row.tag || row.value
                    ? html`<span class="row-side">
                          ${row.tag ? tagOf(row.tag, entry.color) : nothing}
                          ${row.value ? html`<span class="row-value" style=${valueStyle}>${feedText(row.value)}</span>` : nothing}
                      </span>`
                    : nothing
            }
            <span class="chevron"><ha-icon icon="mdi:chevron-right"></ha-icon></span>
        </button>`;
    }

    protected updated(): void {
        this.fitLegend();
        this.fitHeader();
        this.fillRowsSoon();
        if (this.followSelected) {
            this.followSelected = false;
            this.followRow();
        }
        // A map that failed isn't tried again on every update of a feed, only when the card is connected again.
        if (this.seen && !this.map && !this.mapStarting && !this.mapError && this.mapElement && this.view && !this.view.blocked) {
            void this.startMap();
        }
        this.followSheet();
        if (!this.map || !this.view) return;
        this.styleMap();
        this.map.update({ ...this.view.content, selected: this.selected });
        // A fit waits for something to frame, but not past a move: a feed left out of the framing may be what is being read.
        if (!this.fitted && this.map.moved) this.fitted = true;
        if (!this.fitted) {
            const bounds = boundsOf(this.view.extent);
            if (bounds) {
                this.map.fit(bounds, this.view.framedByItems, () => this.covered());
                this.fitted = true;
                // The framing may have moved the selected item out of view, or under the sheet.
                this.revealSelected = true;
            }
        }
        if (this.startChanged) {
            this.startChanged = false;
            if (this.options!.start && this.view.extent.length === 0) this.map.show(this.options!.start);
        }
        const selected = this.selected ? this.view.items.get(this.selected) : undefined;
        const position = selected?.point;
        const at = position ? `${position.lon},${position.lat}` : "";
        // A selected item that moves, such as a train, is followed.
        if (at !== this.shownAt) this.revealSelected = true;
        // After the framing above, which a move would otherwise stop: a tap while the map was starting waited for the map.
        if (this.revealSelected) {
            this.revealSelected = false;
            this.shownAt = at;
            const [covered, beside] = this.sheetCovers();
            // A line or area of its own has no point, and is shown by its bounds.
            const bounds = selected && !position ? boundsOf(shapePositions(selected.item as FeedShape)) : null;
            if (position) this.map.reveal([position.lon, position.lat], covered, beside);
            else if (bounds) this.map.revealShape(bounds, covered, beside);
        }
    }

    /** How much of the map the details are over, from its bottom and from its side. The sheet starts from the list's bottom. */
    private sheetCovers(): [number, number] {
        const sheet = this.sheetElement;
        if (!sheet) return [0, 0];
        if (this.wide) return [0, sheet.offsetWidth];
        const list = this.renderRoot.querySelector<HTMLElement>(".list");
        return [Math.max(0, sheet.offsetHeight - (list ? list.offsetHeight + LIST_END_PX : 0)), 0];
    }

    private fillRowsSoon(): void {
        cancelAnimationFrame(this.frame ?? 0);
        this.frame = requestAnimationFrame(() => {
            markBar(this, this.renderRoot.querySelector<HTMLElement>(".look-scroll"));
            this.measureList();
            this.fillRows();
        });
    }

    /**
     * Whether the list under the map has room for details to unfold in it. Held to a height, the list's room is its own
     * height, which its rows don't change. Otherwise it grows with its rows up to `list_rows`, which is its room. A list
     * beside the map is as tall as the map, and details always unfold there. A hidden card measures nothing, and
     * neither does a list without rows, which is only as tall as its text.
     */
    private measureList(): void {
        const list = this.renderRoot.querySelector<HTMLElement>(".list");
        if (!list || this.wide) {
            this.compact = false;
            return;
        }
        if (!list.clientWidth || !list.querySelector(".item")) return;
        const room = this.heightStyle() ? list.offsetHeight + LIST_END_PX : listHeight(this.config);
        this.compact = room < DETAILS_IN_LIST_MIN_PX;
    }

    /** A row's details set sliding, until they have slid. */
    private slide(): void {
        this.sliding = true;
        clearTimeout(this.slideTimer);
        // A little after the fold has ended, which is later on a busy page, so the details aren't dropped while they still show.
        this.slideTimer = setTimeout(() => {
            if (folding(this.renderRoot)) {
                this.slide();
                return;
            }
            this.closing = new Set();
            this.sliding = false;
        }, UNFOLD_MS + 100);
    }

    /**
     * Following its content, the card ends on a whole row in a sections view, so the cards under it stay on the rows. What
     * that leaves over goes to a list that scrolls, and otherwise to the map. The height is the one the card comes to once
     * its folds have slid, so the card slides there with them.
     */
    private fillRows(): void {
        const card = this.renderRoot.querySelector<HTMLElement>("ha-card");
        if (!card || !this.options) return;
        const list = card.querySelector<HTMLElement>(".list");
        // Beside the map, the list is as tall as the map.
        const below = list && !this.wide ? list : null;
        const held = this.heightStyle() !== "";
        const most = listHeight(this.config);
        let least = 0;
        let tall = most;
        if (!held && below) {
            if (!below.clientWidth) return;
            const rows = below.querySelector<HTMLElement>(".rows")!;
            const content = rows.offsetHeight + slideLeft(rows) + LIST_END_PX;
            const fill = filledHeights(this.ownHeight(), content, most);
            if (this.layout === "grid") {
                least = fill.card;
                tall = fill.list ?? most;
            }
        } else if (!held && this.layout === "grid") {
            least = wholeRows(this.ownHeight());
        }
        card.style.minHeight = least ? `${least}px` : "";
        if (list) list.style.maxHeight = held || !below ? "" : `${tall - LIST_END_PX}px`;
    }

    /** How far the toggles and the legend over the map reach into it, so a fit keeps the items at its edges clear of them. */
    private covered(): Covered {
        const height = (part: string) => this.renderRoot.querySelector<HTMLElement>(part)?.offsetHeight ?? 0;
        const [top, bottom] = [height(".map-top"), height(".map-bottom")];
        return { top: top && top + MAP_EDGE_PX, bottom: bottom && bottom + MAP_EDGE_PX };
    }

    /** Follows the details' sheet's size, which changes as its pictures load, so the item is kept clear of it. */
    private followSheet(): void {
        const sheet = this.renderRoot.querySelector<HTMLElement>(".over") ?? undefined;
        if (sheet === this.sheetElement) return;
        if (this.sheetElement) this.sheetResizer?.unobserve(this.sheetElement);
        this.sheetElement = sheet;
        if (!sheet) return;
        this.sheetResizer ??= new ResizeObserver(() => {
            this.revealSelected = true;
            this.requestUpdate();
        });
        this.sheetResizer.observe(sheet);
    }

    private async startMap(): Promise<void> {
        this.mapStarting = true;
        const { latitude, longitude } = this.hass!.config ?? {};
        const home: MapView | null =
            typeof latitude === "number" && typeof longitude === "number" ? { center: [longitude, latitude], zoom: HOME_ZOOM } : null;
        const locale = {
            "CooperativeGesturesHandler.WindowsHelpText": this.text("gestures.windows"),
            "CooperativeGesturesHandler.MacHelpText": this.text("gestures.mac"),
            "CooperativeGesturesHandler.MobileHelpText": this.text("gestures.mobile"),
            "AttributionControl.ToggleAttribution": this.text("controls.attribution"),
        };
        const map = new FeedMap(
            this.mapElement!,
            this.options!.mapStyle,
            this.dark(),
            this.themeColors(),
            (key) => this.select(key),
            locale,
            this.options!.start ?? home,
        );
        try {
            await ensureToken(this.hass!);
            await map.init();
            if (!this.isConnected) {
                map.destroy();
                return;
            }
            this.map = map;
            this.mapError = "";
            this.requestUpdate();
        } catch (error) {
            map.destroy();
            this.mapError = error instanceof MapError ? error.reason : "style";
            console.error("map-feed-card:", error);
        } finally {
            this.mapStarting = false;
        }
    }

    private styleMap(): void {
        void this.map?.setStyle(this.options!.mapStyle, this.dark(), this.themeColors());
    }

    private select(key: string | null): void {
        if (key === this.selected) {
            // Tapping the selected item again shows it again, wherever the map or the list had been moved to.
            if (key !== null) {
                this.map?.tapped();
                this.revealSelected = true;
                this.followSelected = true;
                this.requestUpdate();
            }
            return;
        }
        clearTimeout(this.waitTimer);
        this.waited = false;
        this.waitTimer = setTimeout(() => {
            this.waited = true;
            this.requestUpdate();
        }, ROWS_WAIT_MS);
        const point = key === null ? undefined : this.view?.items.get(key)?.point;
        if (point) this.loader.retry(point);
        this.selectedAt = Date.now();
        this.selected = key;
        this.featured = null;
        if (key === null) this.folded = true;
        this.revealSelected = key !== null;
        this.map?.tapped();
        this.renderRoot.querySelector(".over-body")?.scrollTo({ top: 0 });
    }

    /**
     * Keeps the selected row in view while it unfolds, as one motion with the fold: the row stays where it was tapped,
     * whatever folds away above it, and moves up only as its growing details would run past the list's bottom, or to the
     * list's top when they can't fit. A row tapped on the map may be out of view, and the list slides to it meanwhile.
     */
    private followRow(): void {
        cancelAnimationFrame(this.followFrame ?? 0);
        const rows = this.renderRoot.querySelector<HTMLElement>(".list");
        const item = this.selected ? rows?.querySelector<HTMLElement>(`.item[data-key="${CSS.escape(this.selected)}"]`) : null;
        if (!rows || !item) return;
        const from = item.getBoundingClientRect().top;
        const goal = (box: DOMRect) => {
            const view = rows.getBoundingClientRect();
            // At the top, the rule above the row is out of view.
            return Math.max(view.top - 1, Math.min(from, view.bottom - box.height));
        };
        const away = from - goal(item.getBoundingClientRect());
        const time = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : UNFOLD_MS;
        const start = performance.now();
        const step = () => {
            const passed = performance.now() - start;
            const left = passed < time ? (1 - passed / time) ** 3 : 0;
            const box = item.getBoundingClientRect();
            const by = box.top - goal(box) - away * left;
            if (Math.abs(by) >= 0.5) rows.scrollTop += by;
            // On a busy page the fold starts late, and it is followed to its end.
            if (passed < time + 100 || folding(item)) this.followFrame = requestAnimationFrame(step);
        };
        step();
    }

    /** A list scrolled by hand is no longer moved for the row opened in it. */
    private readonly letGo = (): void => {
        cancelAnimationFrame(this.followFrame ?? 0);
        this.selectedAt = 0;
    };

    /** Follows the selected row again when its content grows soon after it was opened: rows loaded, a picture in. */
    private followSoon(): void {
        if (Date.now() - this.selectedAt > FIT_GROWTH_MS) return;
        void this.updateComplete.then(() => this.followRow());
    }

    private buildView(): View {
        const view: View = {
            content: { points: [], shapes: [], areas: [], attributions: [], selected: null },
            items: new Map(),
            lists: [],
            legend: [],
            faults: new Map(),
            blocked: false,
            extent: [],
            framedByItems: false,
        };
        const now = Date.now();
        const legends = new Set<string>();
        /** The kinds drawn in their kind's colour, by colour and name, for the card's own legend. */
        const kinds = new Map<string, LegendEntry>();
        const addKind = (item: FeedItem, color: string) => {
            const label = this.kindName(item.kind);
            kinds.set(`${color}|${label}`, { color, label });
        };
        /** The first point and shape drawn with each id, whichever feed they are from. */
        const firstPoints = new Map<string, DrawnPoint>();
        const firstShapes = new Map<string, DrawnShape>();
        const feeds = this.options?.feeds ?? [];
        const hidden: string[] = [];
        for (const feed of feeds) {
            // A hidden feed leaves nothing behind, not even its problems. It is out of the framing too: one that starts
            // hidden doesn't frame the map, and one hidden later doesn't move it, as the map is framed only once.
            if (this.options?.toggles && this.hiddenFeeds.has(feed.entity)) {
                hidden.push(feed.entity);
                continue;
            }
            const result = readFeed(this.hass?.states[feed.entity]);
            if (result.status !== "ok") {
                view.faults.set(result.status, [...(view.faults.get(result.status) ?? []), feed.entity]);
                continue;
            }
            const { points, shapes, area, attribution, attributionUrl, list } = result.feed;
            if (feed.inList) view.lists.push(list);
            const pointKeys = new Map<string, DrawnPoint>();
            const feedChangedMs = Date.parse(this.hass?.states[feed.entity]?.last_updated ?? "");
            const tooOld = (item: FeedItem) =>
                feed.maxAgeMinutes !== null && item.updatedMs !== null && now - item.updatedMs > feed.maxAgeMinutes * 60_000;
            /** What frames this feed when the card opens: its area, or without one everything in it. */
            const extent: LngLat[] = [];
            let byDelay = false;
            let ownColours = false;
            const delays = new Set<string>();
            /** An item an earlier feed has drawn is in the list when either feed is. */
            const listToo = (key: string) => {
                const item = view.items.get(key);
                if (item && feed.inList && !item.feed.inList) view.items.set(key, { ...item, feed, list });
            };
            for (const point of points) {
                if (tooOld(point)) continue;
                extent.push([point.lon, point.lat]);
                const first = firstPoints.get(point.id);
                if (first && sameItem(first.point, point)) {
                    pointKeys.set(point.id, first);
                    listToo(first.key);
                    continue;
                }
                const drawn: DrawnPoint = {
                    key: `${feed.entity}|${point.id}`,
                    point,
                    color: pointColor(point, feed.colorBy, feed.delayThresholds),
                    label: feed.labels ? point.label || point.name : "",
                    glide: feed.glide && !point.stationary,
                    reportedMs: point.updatedMs ?? (Number.isNaN(feedChangedMs) ? null : feedChangedMs),
                };
                if (feed.colorBy === "delay" && canBeLate(point)) {
                    byDelay = true;
                    delays.add(delayClass(point, feed.delayThresholds));
                } else {
                    ownColours = true;
                    if (!result.feed.legend.length && point.color === null) addKind(point, drawn.color);
                }
                if (!first) firstPoints.set(point.id, drawn);
                pointKeys.set(point.id, drawn);
                view.content.points.push(drawn);
                view.items.set(drawn.key, { item: point, point, color: drawn.color, feed, list });
            }
            for (const shape of shapes) {
                const owner = shape.pointId ? pointKeys.get(shape.pointId) : undefined;
                // A shape whose point was hidden by its age goes with it; one of its own, by its own age.
                if (shape.pointId && !owner && points.some((point) => point.id === shape.pointId)) continue;
                if (!owner && tooOld(shape)) continue;
                // What is drawn only while its point is selected, such as a way ahead, can reach across the country.
                if (!shape.selectedOnly) extent.push(...shapePositions(shape));
                const first = firstShapes.get(shape.id);
                if (first && (!owner || first.selects === owner.key) && sameItem(first.shape, shape)) {
                    listToo(first.key);
                    continue;
                }
                const key = `${feed.entity}|${shape.id}`;
                // A shape of its own with nothing to show, such as a nameless maintenance route, is drawn but not offered.
                const selectable = owner !== undefined || hasDetails(shape);
                const drawn: DrawnShape = {
                    key,
                    selects: owner?.key ?? (selectable ? key : ""),
                    shape,
                    color: owner?.color ?? shapeColor(shape),
                    name: shape.name || owner?.point.name || "",
                };
                if (!first) firstShapes.set(shape.id, drawn);
                view.content.shapes.push(drawn);
                if (!owner) {
                    if (selectable) view.items.set(key, { item: shape, point: null, color: drawn.color, feed, list });
                    ownColours = true;
                    if (!result.feed.legend.length && shape.color === null) addKind(shape, drawn.color);
                }
            }
            if (area && feed.showArea)
                view.content.areas.push({ area, color: feed.areaColor ?? areaColor(this.dark()) } satisfies DrawnArea);
            // The feed's area frames the map, or without one everything in the feed does. Framed by its items, a feed
            // with nothing in it falls back to its area. A feed left out of the framing, such as a national one beside
            // a local one, frames nothing.
            if (feed.frame === "items" && extent.length) {
                view.extent.push(...extent);
                view.framedByItems = true;
            } else if (feed.frame !== "off") view.extent.push(...(area ? areaOutline(area) : extent));
            // MapLibre reads an attribution as HTML; a feed's is text, as everything in it is, and its link an https URL.
            if (attribution) {
                view.content.attributions.push(
                    attributionUrl
                        ? `<a href="${escapeHtml(attributionUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(attribution)}</a>`
                        : escapeHtml(attribution),
                );
            }
            // The delay classes explain what is coloured by delay, the feed's legend what keeps the feed's own colours.
            // An entry another feed already gave is left out, as two feeds of one kind share their colours.
            for (const entry of [...(byDelay ? this.delayLegend(feed, delays) : []), ...(ownColours ? result.feed.legend : [])]) {
                const signature = `${entry.color}|${entry.label}|${entry.dashed === true}`;
                if (!legends.has(signature)) {
                    legends.add(signature);
                    view.legend.push(entry);
                }
            }
        }
        // A hidden feed that could be shown keeps the card, and its toggles, in use.
        const broken = [...view.faults.values()].flat().length;
        view.blocked =
            broken + hidden.length === feeds.length &&
            (broken > 0 || !feeds.length) &&
            hidden.every((entity) => readFeed(this.hass?.states[entity]).status !== "ok");
        // One kind needs no explaining; the card's title or the feed's name already says what it is.
        if (kinds.size > 1) view.legend.push(...kinds.values());
        view.content.attributions = [...new Set(view.content.attributions)];
        return view;
    }

    /**
     * The card's own legend for colour by delay, with the feed's thresholds: the delay classes, and the two greys only
     * when the map has something cancelled or without a delay.
     */
    private delayLegend(feed: FeedOptions, shown: ReadonlySet<string>): LegendEntry[] {
        const [late, veryLate] = feed.delayThresholds;
        return [
            { color: DELAY_COLORS.on_time, label: this.text("legend.on_time") },
            { color: DELAY_COLORS.late, label: this.text("legend.late", { n: late }) },
            { color: DELAY_COLORS.very_late, label: this.text("legend.late", { n: veryLate }) },
            ...(shown.has("cancelled") ? [{ color: DELAY_COLORS.cancelled, label: this.text("legend.cancelled") }] : []),
            ...(shown.has("unknown") ? [{ color: DELAY_COLORS.unknown, label: this.text("legend.unknown") }] : []),
        ];
    }

    /** The feeds' toggles, over the map's top left corner. */
    private mapTop(): TemplateResult | typeof nothing {
        return this.options!.toggles ? html`<div class="map-top">${this.toggles()}</div>` : nothing;
    }

    private toggles(): TemplateResult {
        return html`<div class="look-pills toggles" role="group" aria-label=${this.text("toggles.label")}>
            ${this.options!.feeds.map((feed) => {
                const shown = !this.hiddenFeeds.has(feed.entity);
                const name = feed.name ?? (entityName(this.hass, this.hass?.states[feed.entity]) || feed.entity);
                // A long name is cut short on a narrow map; the tooltip has it in full.
                return html`<button
                    class=${classMap({ "look-pill": true, toggle: true, on: shown })}
                    aria-pressed=${shown ? "true" : "false"}
                    title=${`${name}\n${this.text(shown ? "toggles.hide" : "toggles.show")}`}
                    @click=${() => this.toggleFeed(feed.entity)}
                >
                    ${name}
                </button>`;
            })}
        </div>`;
    }

    private toggleFeed(entity: string): void {
        const hidden = new Set(this.hiddenFeeds);
        if (!hidden.delete(entity)) hidden.add(entity);
        this.hiddenFeeds = hidden;
        // The legend under the toggles changes, and is narrowed to its lines again.
        void this.updateComplete.then(() => this.fitLegend());
    }

    private legend(entries: LegendEntry[]): TemplateResult {
        return html`<div class="legend">
            ${entries.map((entry) =>
                entry.dashed
                    ? html`<span><i class="dashed" style="border-color:${entry.color}"></i>${entry.label}</span>`
                    : html`<span><i style="background:${entry.color}"></i>${entry.label}</span>`,
            )}
        </div>`;
    }

    /**
     * A legend that wraps would keep all the width it may take, with space left over after its lines. It is narrowed to
     * its widest line, which keeps every line as it is: what didn't fit on a line before fits no better now.
     */
    private fitLegend(): void {
        const legend = this.renderRoot.querySelector<HTMLElement>(".legend");
        if (!legend) return;
        legend.style.width = "";
        const lines = new Map<number, { left: number; right: number }>();
        for (const entry of legend.children) {
            const box = entry.getBoundingClientRect();
            const line = lines.get(Math.round(box.top));
            lines.set(Math.round(box.top), {
                left: Math.min(line?.left ?? box.left, box.left),
                right: Math.max(line?.right ?? box.right, box.right),
            });
        }
        if (lines.size < 2) return;
        const widest = Math.max(...[...lines.values()].map((line) => line.right - line.left));
        legend.style.width = `${Math.ceil(widest) + 2 * LEGEND_PADDING_PX}px`;
    }

    /** Read inside the card's shadow root: a probe in the card's own light DOM isn't rendered, so the browser computes nothing for it. */
    private themeColors(): Record<string, string> | null {
        // Read again only when the theme changes: reading takes a probe in the page per colour.
        const theme = `${this.hass?.themes?.theme}|${this.hass?.selectedTheme?.theme}|${this.dark()}`;
        if (theme === this.theme?.key) return this.theme.colors;
        const card = this.renderRoot?.querySelector?.("ha-card");
        if (!(card instanceof HTMLElement)) return null;
        this.theme = { key: theme, colors: readThemeColors(card) };
        return this.theme.colors;
    }

    private dark(): boolean {
        return this.hass?.themes?.darkMode === true;
    }

    /** The kind's name in the card's language, or its family's for a kind the card doesn't know. */
    private kindName(kind: string): string {
        const key = `kinds.${kind.replaceAll(".", "_")}`;
        const name = this.text(key);
        return name !== key ? name : this.text(`kinds.family_${kindFamily(kind)}`);
    }

    private language(): string {
        return this.hass?.locale?.language ?? this.hass?.language ?? browserLanguage();
    }

    private text(key: string, values: Record<string, string | number> = {}): string {
        return translate(this.language(), key).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
    }

    static styles = [
        unsafeCSS(maplibreCss),
        lookHeader,
        lookScroll,
        fadeStyles,
        lookPills,
        lookMessage,
        css`
            /* As tall as a sections view's grid rows make its cell, which a card held by them fills. */
            :host {
                display: block;
                height: 100%;
            }
            ha-card {
                /* ha-card's own transition covers every property, so every change in the card's size would animate. */
                transition: none;
                position: relative;
                height: 100%;
                box-sizing: border-box;
                overflow: hidden;
                display: flex;
                flex-direction: column;
                --look-pad: 16px;
                --plate: color-mix(in srgb, var(--card-background-color, #fff) 85%, transparent);
                --tint: color-mix(in srgb, var(--secondary-text-color) 12%, transparent);
                --silhouette-edge: #1c1c1c;
            }
            ha-card.dark {
                --silhouette-edge: #e8e8e8;
            }
            ha-card.narrow {
                --look-pad: 12px;
            }
            /* The scrollbar is 1 px out of the padding's middle, so it stays off a row's lit area. */
            .narrow .list {
                --look-before-bar: 5px;
            }
            ha-card.look-sliding {
                transition: min-height var(--ha-animation-duration-normal, 250ms) ease;
            }
            .header {
                padding: 16px var(--look-pad) 12px;
            }
            .count {
                flex: none;
                padding: 0 8px;
                border-radius: 999px;
                font-size: 12px;
                line-height: 18px;
                white-space: nowrap;
                color: var(--secondary-text-color);
                background: var(--tint);
            }

            /* The map has its own height and takes what a whole row leaves over, the list under it is as tall as its rows up
               to its greatest height, and both are as tall side by side. */
            .body {
                display: flex;
                flex-direction: column;
                flex: 1 0 auto;
                min-height: 0;
            }
            .map-wrap {
                position: relative;
                flex: 1 0 var(--map-height);
                min-height: 0;
                min-width: 0;
                overflow: hidden;
            }
            .list {
                flex: none;
                min-width: 0;
                /* The rows' lit areas and focus rings reach 6 px past their texts, and the scroller clips them. */
                margin-inline-start: calc(var(--look-pad) - 6px);
                padding-inline-start: 6px;
                margin-inline-end: calc(var(--look-pad) - var(--look-before-bar) - var(--look-bar, 0px));
                margin-bottom: ${LIST_END_PX}px;
            }
            /* The card moves the list itself then, and the browser would too. */
            .look-sliding .list {
                overflow-anchor: none;
            }
            .rows {
                display: flow-root;
                padding-top: 4px;
            }
            /* The bar spans the rows' texts: under the rows' 4 px and a row's own 6 px, and a row's 6 px short of the end. */
            .list::-webkit-scrollbar-track {
                margin-block: 10px 6px;
            }
            .wide .body {
                flex: 1 0 var(--map-height);
                flex-direction: row;
            }
            .wide .map-wrap {
                flex: 3 1 0;
            }
            /* Beside the map, the first row starts level with the map's top. Without a header that is the card's top, and the
               list is as far from it as from the card's bottom. */
            .wide .list {
                flex: 2 1 0;
                min-height: 0;
                margin-top: ${LIST_END_PX}px;
            }
            .wide .look-header ~ .body > .list {
                margin-top: 0;
            }
            .wide .rows {
                padding-top: 0;
            }
            .wide .list::-webkit-scrollbar-track {
                margin-top: 6px;
            }
            /* Held to a height, the map takes what is left. With the list under it the list does, and gives way first, down
               to its least, and only then the map. */
            .held .body {
                flex: 1 1 0;
            }
            .held:not(.wide) .map-wrap {
                flex: 1 1 var(--map-height);
            }
            .held.with-list:not(.wide) .map-wrap {
                flex: 0 1 var(--map-height);
                min-height: ${MAP_MIN_PX}px;
            }
            .held.with-list:not(.wide) .list {
                flex: 1 1 0;
                min-height: ${LIST_MIN_PX - LIST_END_PX}px;
            }
            /* A list with no rows takes only what its text needs, and the map the rest. */
            .held.with-list:not(.wide, :has(.item)) .map-wrap {
                flex: 1 0 ${MAP_MIN_PX}px;
            }
            .held.with-list:not(.wide, :has(.item)) .list {
                flex: 0 1 auto;
                min-height: 0;
            }

            /* over the map */
            .map {
                position: absolute;
                inset: 0;
            }
            .map-text {
                position: absolute;
                inset: 0;
                display: grid;
                place-items: center;
                padding: 16px;
                text-align: center;
                font-size: 13px;
                color: var(--secondary-text-color);
                background: var(--card-background-color);
            }
            /* Over a map drawn before its feeds were gone, MapLibre's own controls included. */
            .map-text.blocked {
                z-index: 3;
            }
            .map-top,
            .map-bottom {
                position: absolute;
                left: ${MAP_EDGE_PX}px;
                /* Clear of the buttons at the map's right. */
                max-width: calc(100% - 62px);
                display: flex;
                flex-direction: column;
                align-items: flex-start;
                gap: 6px;
                /* The map is dragged through the gaps. */
                pointer-events: none;
            }
            .map-top {
                top: ${MAP_EDGE_PX}px;
            }
            .map-bottom {
                bottom: ${MAP_EDGE_PX}px;
            }
            .toggles {
                max-width: 100%;
            }
            /* On a plate, as the map is behind them. */
            .toggle {
                max-width: 100%;
                overflow: hidden;
                text-overflow: ellipsis;
                background: var(--plate);
                pointer-events: auto;
            }
            .toggle.on {
                background: color-mix(in srgb, var(--primary-color) 12%, var(--plate));
            }
            .legend,
            .note {
                box-sizing: border-box;
                max-width: 100%;
                padding: 0 ${LEGEND_PADDING_PX}px;
                border-radius: 3px;
                font-size: 11px;
                line-height: 18px;
                color: var(--secondary-text-color);
                background: var(--plate);
            }
            .legend {
                display: flex;
                flex-wrap: wrap;
                gap: 0 10px;
            }
            .legend span {
                display: flex;
                align-items: center;
                gap: 4px;
            }
            .legend i {
                flex: none;
                width: 8px;
                height: 8px;
                border-radius: 50%;
            }
            .legend i.dashed {
                box-sizing: border-box;
                width: 13px;
                border: 1.5px dashed;
                border-radius: 2px;
            }
            .note {
                padding: 4px 8px;
                pointer-events: auto;
            }
            .controls {
                position: absolute;
                top: ${MAP_EDGE_PX}px;
                right: ${MAP_EDGE_PX}px;
                display: flex;
                flex-direction: column;
                gap: 8px;
            }
            .plate {
                border-radius: 16px;
                background: var(--plate);
            }
            .round {
                position: relative;
                flex: none;
                display: grid;
                place-items: center;
                box-sizing: border-box;
                width: 32px;
                height: 32px;
                padding: 0;
                border: 0;
                border-radius: 50%;
                background: none;
                color: var(--secondary-text-color);
                line-height: 0;
                cursor: pointer;
                --mdc-icon-size: 20px;
            }
            .round ha-icon,
            .chevron ha-icon {
                display: flex;
            }
            .round:focus-visible,
            .sort:has(:focus-visible) {
                outline: 2px solid var(--primary-color);
                outline-offset: 1px;
            }
            .sort select {
                position: absolute;
                inset: 0;
                width: 100%;
                height: 100%;
                opacity: 0;
                cursor: pointer;
                font: inherit;
            }
            .sort select option {
                color: var(--primary-text-color);
                background: var(--card-background-color);
            }
            .sort ha-icon {
                pointer-events: none;
            }
            /* MapLibre's button for the sources is white whatever the theme, so it is drawn as the card's own. */
            .maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib.maplibregl-compact {
                min-height: 32px;
                margin: 0 ${MAP_EDGE_PX}px ${MAP_EDGE_PX}px;
                padding: 7px 38px 7px 12px;
                box-sizing: border-box;
                border-radius: 16px;
                font: 11px/18px var(--ha-font-family-body, Roboto, sans-serif);
                color: var(--secondary-text-color);
                background: var(--plate);
            }
            .maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show) {
                width: 32px;
                padding: 0;
            }
            /* Opened, it can reach over the legend. */
            .maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib.maplibregl-compact-show {
                background: var(--card-background-color);
            }
            .maplibregl-ctrl-attrib a {
                color: inherit;
            }
            .maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib .maplibregl-ctrl-attrib-button,
            .maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib.maplibregl-compact-show .maplibregl-ctrl-attrib-button {
                width: 32px;
                height: 32px;
                border-radius: 50%;
                background: none;
            }
            .maplibregl-ctrl-attrib-button::before {
                content: "";
                position: absolute;
                inset: 6px;
                background: var(--secondary-text-color);
                mask: ${unsafeCSS(INFO_ICON)} center / 20px no-repeat;
            }

            /* An arrow in a feed's text, centred on the capitals, whose middle is 0.36em above the baseline. */
            .to {
                width: 0.8em;
                height: 0.8em;
                margin: 0 0.1em;
                vertical-align: -0.04em;
                fill: currentColor;
            }
            .to.start {
                margin-inline-start: 0;
            }

            /* the list */
            .item + .item {
                border-top: 1px solid var(--divider-color);
            }
            .row {
                position: relative;
                display: flex;
                align-items: center;
                gap: 10px;
                box-sizing: border-box;
                width: 100%;
                min-height: 48px;
                padding: 6px 0;
                border: 0;
                background: none;
                color: var(--primary-text-color);
                font: inherit;
                text-align: start;
                cursor: pointer;
            }
            .row::after {
                content: "";
                position: absolute;
                inset: 2px -4px;
                border-radius: 8px;
                pointer-events: none;
            }
            .item.picked .row::after {
                background: color-mix(in srgb, var(--item-color) 18%, transparent);
            }
            .row:focus-visible {
                outline: 2px solid var(--primary-color);
                outline-offset: 4px;
                border-radius: 4px;
                clip-path: inset(0 -6px);
            }
            /* The scrollbar is closer to the rows there, and the focus ring ends before it. */
            .narrow .row:focus-visible {
                outline-offset: 3px;
                clip-path: inset(0 -5px);
            }
            .row .chip {
                flex: none;
                min-width: 34px;
                box-sizing: border-box;
                text-align: center;
            }
            .row-text {
                flex: 1 1 0;
                /* On the narrowest card a long value is cut before the title is down to its first letters. */
                min-width: 30%;
                display: flex;
                flex-direction: column;
            }
            .row-title {
                font-size: 14px;
                line-height: 20px;
            }
            .row-sub {
                font-size: 12px;
                line-height: 16px;
                color: var(--secondary-text-color);
            }
            .row-title,
            .row-sub {
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            /* Opened, a row shows its texts whole, as a phone has no tooltips. */
            .item.open :is(.row-title, .row-sub) {
                white-space: normal;
                overflow-wrap: anywhere;
            }
            /* The tag over the value, at the row's end, so a tag takes no room from the title. */
            .row-side {
                flex: 0 1 auto;
                min-width: 0;
                max-width: 45%;
                display: flex;
                flex-direction: column;
                align-items: flex-end;
                gap: 2px;
            }
            .row-value {
                max-width: 100%;
                font-size: 13px;
                line-height: 18px;
                color: var(--secondary-text-color);
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            /* The arrow is narrower than its icon, so a box that clips it ends it where the row's texts do. */
            .chevron {
                flex: none;
                display: flex;
                justify-content: flex-end;
                width: 15px;
                overflow: hidden;
                line-height: 0;
                color: var(--secondary-text-color);
                --mdc-icon-size: 20px;
            }
            .chevron ha-icon {
                flex: none;
                margin-inline-end: -5px;
                transition: transform var(--ha-animation-duration-normal, 250ms) ease;
            }
            .item.open .chevron ha-icon {
                transform: rotate(90deg);
            }
            .unfold {
                display: grid;
                grid-template-rows: 0fr;
                transition: grid-template-rows var(--ha-animation-duration-normal, 250ms) ease;
            }
            .item.open .unfold {
                grid-template-rows: 1fr;
            }
            .unfold-inner {
                overflow: hidden;
                min-height: 0;
            }
            .unfold-body {
                padding-bottom: 12px;
            }
            .unfold-body > :first-child {
                margin-top: 0;
            }
            .loading {
                font-size: 13px;
                color: var(--secondary-text-color);
            }
            /* The button stays beside a text that takes two lines. */
            .fault .look-message-text {
                display: flex;
                align-items: center;
                gap: 4px;
            }
            .rows > .look-message {
                padding-block: 8px;
            }

            /* the details over the card, or over the side of a wide map */
            .over {
                position: absolute;
                z-index: 4;
                box-sizing: border-box;
                display: flex;
                padding: 8px var(--look-pad) 16px;
                background: var(--card-background-color, #fff);
            }
            /* Inside the card's padding, so the bar ends with the details and clear of the corners. The close button and the
               pictures' focus rings reach 4 px past the details, and the scroller clips them. */
            .over-body {
                flex: 1 1 0;
                min-width: 0;
                padding-block-start: 4px;
                margin-inline-start: -4px;
                padding-inline-start: 4px;
            }
            .over-body::-webkit-scrollbar-track {
                margin-block-start: 4px;
            }
            .sheet {
                inset: auto 0 0;
                /* At least half of a small card, so its details still have room. */
                max-height: max(calc(100% - var(--sheet-clear)), 50%);
                border-top: 1px solid var(--divider-color);
                border-radius: 12px 12px 0 0;
                box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.35);
            }
            .side {
                top: ${MAP_EDGE_PX}px;
                max-height: calc(100% - ${2 * MAP_EDGE_PX}px);
                right: ${MAP_EDGE_PX}px;
                width: min(320px, 50%);
                border: 1px solid var(--divider-color);
                border-radius: 12px;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
            }
            .over-buttons {
                display: flex;
                float: inline-end;
                margin: -4px -6px 0 8px;
            }
            @media (hover: hover) {
                .round:hover {
                    color: var(--primary-text-color);
                    background: var(--tint);
                }
                .item:not(.picked) .row:hover::after {
                    background: var(--tint);
                }
                .row:hover .chevron {
                    color: var(--primary-text-color);
                }
                .maplibregl-ctrl-attrib-button:hover::before {
                    background: var(--primary-text-color);
                }
                .thumb:hover,
                button.picture:hover img {
                    filter: brightness(1.1);
                }
                .link:hover {
                    text-decoration: underline;
                }
            }
            :is(.thumb, .picture, .link):focus-visible {
                outline: 2px solid var(--primary-color);
                outline-offset: 1px;
            }
            @media (prefers-reduced-motion: reduce) {
                ha-card.look-sliding,
                .unfold,
                .chevron ha-icon {
                    transition: none;
                }
            }

            /* markers */
            .feed-marker {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 3px;
                padding: 0;
                border: 1.5px solid rgba(255, 255, 255, 0.8);
                box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
                cursor: pointer;
                font: 700 12px/1 var(--ha-font-family-body, Roboto, sans-serif);
                white-space: nowrap;
            }
            .feed-marker.disc {
                width: 22px;
                height: 22px;
                border-radius: 50%;
            }
            .feed-marker.badge {
                height: 22px;
                padding: 0 7px 0 6px;
                border-radius: 11px;
            }
            /* Larger by its size, never by scale: scale would also multiply the translate MapLibre places it with. */
            .feed-marker.selected {
                border: 2.5px solid #fff;
                box-shadow:
                    0 0 0 2px rgba(0, 0, 0, 0.35),
                    0 2px 8px rgba(0, 0, 0, 0.55);
            }
            .feed-marker.disc.selected {
                width: 28px;
                height: 28px;
            }
            .feed-marker.badge.selected {
                height: 28px;
                padding: 0 9px 0 8px;
                border-radius: 14px;
                font-size: 14px;
            }
            .feed-marker.plain.selected {
                width: 18px;
                height: 18px;
            }
            /* An aircraft: its silhouette alone, edged dark on a light map and light on a dark one. */
            .feed-marker.silhouette {
                width: 28px;
                height: 28px;
                border: none;
                box-shadow: none;
                background: none;
                filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.4));
            }
            .feed-marker.silhouette.selected {
                width: 34px;
                height: 34px;
                border: none;
                box-shadow: none;
                filter: drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 1.5px #fff) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.6));
            }
            .feed-marker svg.silhouette {
                width: 100%;
                height: 100%;
                overflow: visible;
                fill: currentColor;
                stroke: var(--silhouette-edge);
                stroke-width: 4.3;
                stroke-linejoin: round;
                paint-order: stroke;
            }
            .feed-marker .glyph {
                width: 12px;
                height: 12px;
            }
            .feed-marker .arrow {
                width: 13px;
                height: 13px;
            }
            .marker-label {
                position: absolute;
                left: calc(100% + 4px);
                top: 50%;
                transform: translateY(-50%);
                padding: 1px 5px;
                border-radius: 4px;
                font: 500 11px/1.4 var(--ha-font-family-body, Roboto, sans-serif);
                color: var(--primary-text-color);
                background: color-mix(in srgb, var(--card-background-color) 85%, transparent);
                white-space: nowrap;
                pointer-events: none;
            }
            .feed-tooltip .maplibregl-popup-content {
                padding: 6px 8px;
                border: 1px solid var(--divider-color);
                border-radius: 8px;
                font: 11px/15px var(--ha-font-family-body, Roboto, sans-serif);
                color: var(--primary-text-color);
                background: var(--card-background-color);
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
            }
            .feed-tooltip .maplibregl-popup-tip {
                display: none;
            }
            .feed-marker.plain {
                width: 14px;
                height: 14px;
            }

            /* details */
            .head {
                display: flex;
                align-items: center;
                gap: 10px;
            }
            .head h2 {
                margin: 0;
                flex: 1 1 auto;
                min-width: 0;
                font-size: 16px;
                font-weight: 600;
                line-height: 24px;
                overflow-wrap: anywhere;
            }
            .chip {
                font-weight: 700;
                font-size: 12px;
                line-height: 18px;
                border-radius: 6px;
                padding: 1px 6px;
                white-space: nowrap;
            }
            .dot {
                width: 10px;
                height: 10px;
                border-radius: 50%;
                flex: none;
            }
            .age {
                font-size: 12px;
                color: var(--secondary-text-color);
                white-space: nowrap;
            }
            .status,
            .subtitle {
                margin-top: 3px;
                font-size: 13px;
                color: var(--secondary-text-color);
            }
            .media {
                list-style: none;
                margin: 8px 0 0;
                padding: 0;
            }
            .media li {
                display: flex;
                align-items: center;
                gap: 12px;
                padding: 7px 0;
                border-bottom: 1px solid var(--divider-color);
            }
            .media .thumb {
                width: 44px;
                height: 44px;
                flex: none;
                padding: 0;
                border: none;
                border-radius: 8px;
                overflow: hidden;
                cursor: zoom-in;
                background: var(--secondary-background-color);
            }
            .media img {
                width: 100%;
                height: 100%;
                object-fit: cover;
                display: block;
            }
            .media .text {
                display: flex;
                flex-direction: column;
                flex: 1 1 auto;
                min-width: 0;
            }
            .media .label {
                font-size: 14px;
            }
            .media .value {
                font-size: 13px;
                color: var(--secondary-text-color);
            }
            .table {
                display: grid;
                grid-template-columns: auto minmax(0, 1fr);
                gap: 6px 16px;
                margin: 8px 0 0;
                font-size: 13px;
                line-height: 18px;
            }
            .table dt {
                color: var(--secondary-text-color);
            }
            .table dd {
                margin: 0;
                overflow-wrap: anywhere;
            }
            .tag {
                font-size: 11px;
                font-weight: 700;
                border-radius: 6px;
                /* A tag is written in capitals, which have nothing under the baseline, so the room under it is less. */
                line-height: 13px;
                padding: 4px 7px 3px;
                flex: none;
                white-space: nowrap;
            }
            .tag.warning {
                color: #1c1c1c;
                background: color-mix(in srgb, var(--warning-color, #ffa600) 75%, #fff);
            }
            .tag.info {
                color: #fff;
                background: var(--info-color, #039be5);
            }
            .tag.neutral {
                color: var(--primary-text-color);
                /* A theme's secondary background can be the card's own colour, so the tag is tinted by the text instead. */
                background: color-mix(in srgb, var(--primary-text-color) 14%, transparent);
            }
            .notices {
                margin-top: 12px;
                padding: 8px 12px;
                border-radius: 10px;
                font-size: 14px;
                background: color-mix(in srgb, var(--warning-color, #ffa600) 15%, transparent);
            }
            .notices p {
                margin: 0;
            }
            .notices p + p {
                margin-top: 6px;
            }
            .images {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
                gap: 8px;
                margin-top: 12px;
            }
            figure {
                margin: 0;
            }
            .picture {
                display: block;
                width: 100%;
                padding: 0;
                border: none;
                background: none;
                cursor: zoom-in;
            }
            .picture img {
                width: 100%;
                border-radius: 8px;
                display: block;
            }
            .featured {
                margin-bottom: 12px;
            }
            .featured .picture {
                cursor: zoom-out;
            }
            .picture.linked {
                cursor: pointer;
            }
            .featured {
                position: relative;
            }
            .featured .close {
                position: absolute;
                top: 6px;
                inset-inline-end: 6px;
                width: 28px;
                height: 28px;
                padding: 0;
                border: none;
                border-radius: 50%;
                font: 400 20px/28px var(--ha-font-family-body, Roboto, sans-serif);
                color: #fff;
                background: rgba(0, 0, 0, 0.55);
                cursor: pointer;
            }
            figcaption {
                margin-top: 4px;
                font-size: 12px;
                color: var(--secondary-text-color);
            }
            .footer {
                margin-top: 12px;
                font-size: 12px;
                color: var(--secondary-text-color);
            }
            .link {
                display: inline-block;
                margin-top: 12px;
                font-size: 14px;
                color: var(--primary-color);
                text-decoration: none;
            }
        `,
    ];
}

declare global {
    interface HTMLElementTagNameMap {
        "map-feed-card": MapFeedCard;
    }
}
