# Map feed card

Home Assistant dashboard card that draws map feeds, such as trains, ships, buses, aircraft, road works and birds, on Home
Assistant's own map, with the selected item's details beside it.

[![GitHub Release][releases-shield]][releases] [![GitHub Release Date][release-date-shield]][releases] [![Downloads][downloads-shield]][releases] [![Marketplace][marketplace-shield]][marketplace] [![License][license-shield]](LICENSE)

<p>
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/trains-light.png#gh-light-mode-only" width="400" alt="Trains on a map coloured by their delay, a late train's details opened in the list below it">
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/trains-dark.png#gh-dark-mode-only" width="400" alt="Trains on a map coloured by their delay, a late train's details opened in the list below it">
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/birds-light.png#gh-light-mode-only" width="400" alt="Bird sightings on a map with a legend, a notable place's species with pictures and tags in the list below it">
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/birds-dark.png#gh-dark-mode-only" width="400" alt="Bird sightings on a map with a legend, a notable place's species with pictures and tags in the list below it">
</p>

## What is it?

A custom card for things that have a position and change, such as the trains on a stretch of track, the ships near a
harbour, the aircraft overhead, the buses of a line, road works and road cameras, or the places where birds were seen this week. Each one is a marker
on the map, coloured by its kind or by how late it is. Tap one, and its details open in a sheet over the bottom of the
card, so the card keeps its size, or over the map's side when the card is wide. They show its status, its details as a table or a list of pictures, notices,
pictures and a link to the source.

The map is Home Assistant's own, the same vector map its map card draws, with the same styles and the same light and
dark looks. It needs no map service or key of its own.

The card reads sensors in the [map feed format](docs/map-feed-format.md), so it works with any integration that
writes it:

- [Digitraffic Live](https://github.com/jesmak/digitraffic_live): trains, ships, road works, road conditions,
  weather stations and road cameras in Finland.
- [Digitransit Live](https://github.com/jesmak/digitransit_live): buses, trams and metros in Finland.
- [Birds Nearby](https://github.com/jesmak/birds_nearby): recent bird sightings near home, from eBird.
- [ADS-B Live](https://github.com/jesmak/adsb_live): aircraft from your own ADS-B receiver, and from adsb.fi.
- [Finnish Airspace](https://github.com/jesmak/finnish_airspace) for the airspace restrictions in force in Finland.
- [FMI Open Data](https://github.com/jesmak/fmi) for the areas in Finland with a weather warning, coloured by level.

Integrations that write the format carry the GitHub topic
[`map-feed-card-source`](https://github.com/topics/map-feed-card-source), so that's where to look for more. If you
make one, give its repository the topic too. A template entity can write the format as well.

## Installation

### With the Marketplace

1. Open Settings › Marketplace and search for Map feed card
2. Open it and choose Install
3. Refresh your browser

### Manual

1. Take `dist/map-feed-card.js` from the source code of the [latest release][releases] and copy it to the
   `config/www` folder of your Home Assistant installation
2. In Home Assistant settings, open dashboards, click the three dots at the top right and open resources
3. Add a new resource with the path `/local/map-feed-card.js` and type JavaScript
4. Refresh your browser

The card needs Home Assistant 2026.9.3 or newer. Home Assistant serves the map tiles it draws since 2026.9.

## Options

| Name        | Type    | Description                                                                                                                                                                                                                               | Default               |
| ----------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `type`      | string  | `custom:map-feed-card`                                                                                                                                                                                                                    | required              |
| `entities`  | list    | Map feed sensors, drawn on the same map, as entity ids or with their options below                                                                                                                                                        | required              |
| `title`     | string  | Shown in the card's header. With neither a title nor an icon the card has no header                                                                                                                                                       |                       |
| `icon`      | string  | An icon before the title, such as `mdi:train`                                                                                                                                                                                             |                       |
| `map_style` | string  | Home Assistant's map style, `default`, `colorful`, `natural`, `muted`, `gray` or `toner`                                                                                                                                                  | `default`             |
| `map_rows`  | number  | The map's height in rows of a sections view, from 3 to 12. The header takes one row more ([Sizes](#sizes))                                                                                                                                | `5`                   |
| `legend`    | boolean | Show what the colours mean, over the map                                                                                                                                                                                                  | `true`                |
| `toggles`   | boolean | Show a button for each feed over the map, which hides the feed from the map, the list and the legend with a tap, and shows it again. Only with more than one feed. A feed hidden with its button is shown again when the page is reloaded | `true`                |
| `list`      | boolean | Show the items as a list beside or below the map, the selected one opened in place                                                                                                                                                        | `false`               |
| `list_rows` | number  | The greatest height of a list below the map, in rows of a sections view, 1 or more, while the card's height follows its content. A longer list scrolls. Beside the map, the list is as tall as the map                                    | `7`                   |
| `sort`      | string  | The order the list starts in, one of the orders the feeds offer. With more than one, it can be changed on the card                                                                                                                        |                       |
| `latitude`  | number  | With `longitude` and `zoom`, the view the map opens in when no feed frames it. All three are needed. The editor's button fills them in from where its preview's map is                                                                    | Home Assistant's home |
| `longitude` | number  | See `latitude`                                                                                                                                                                                                                            |                       |
| `zoom`      | number  | See `latitude`. 0 is the whole world, 18 a street                                                                                                                                                                                         | 9                     |

These are set in YAML only:

| Name             | Type    | Description                                                                                                                                                                        | Default |
| ---------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `map_height`     | number  | The map's height in pixels, 100 or more, for a dashboard fitted by the pixel. Used instead of `map_rows`                                                                           |         |
| `rows`           | number  | Holds the card to this many rows of a sections view where there is no layout tab to do it, such as a masonry or panel view or a stack. Rows set in the layout tab are used instead |         |
| `height`         | number  | Holds the card to this many pixels instead. `rows` is used instead when both are set                                                                                               |         |
| `hide_scrollbar` | boolean | Hides the scrollbar of the list and the details. They still fade at the edge where they run on                                                                                     | `false` |

Each feed in `entities` can have options of its own:

| Name                | Type    | Description                                                                                                                                                                                      | Default  |
| ------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `entity`            | string  | The map feed sensor                                                                                                                                                                              | required |
| `name`              | string  | The feed's name on its toggle, in place of the sensor's                                                                                                                                          |          |
| `hidden`            | boolean | Start with the feed hidden, to be shown with its toggle. It is hidden again when the page is reloaded, and doesn't frame the map when the card opens. Without `toggles` the feed is always shown | `false`  |
| `color_by`          | string  | `kind` colours by what the item is, `delay` trains and public transport by how late they are                                                                                                     | `kind`   |
| `late_minutes`      | number  | With `color_by: delay`, minutes late from which an item is yellow                                                                                                                                | `3`      |
| `very_late_minutes` | number  | With `color_by: delay`, minutes late from which an item is red                                                                                                                                   | `10`     |
| `max_age_minutes`   | number  | Hide items whose position is older than this                                                                                                                                                     |          |
| `show_area`         | boolean | Draw the area the feed covers, as a dashed outline                                                                                                                                               | `false`  |
| `area_color`        | string  | The area's colour, as a hex colour. By default a blue that suits the theme                                                                                                                       |          |
| `labels`            | boolean | Show each item's name beside its marker                                                                                                                                                          | `false`  |
| `glide`             | boolean | Move the markers smoothly between updates instead of jumping, an update behind                                                                                                                   | `false`  |
| `frame`             | string  | Frame the map to the feed's `area` or `items` (its area while empty) when the card opens. `off` for a feed far wider than the others                                                             | `area`   |
| `in_list`           | boolean | With `list`, show the feed's items in it. When off, they are only on the map, and a tapped one shows its details over the map                                                                    | `true`   |

All the others are in the card's visual editor, which offers each feed only the options that make sense for its
[type](docs/map-feed-format.md#feed-type), such as no delays for bird sightings.

## What it shows

**The header** has the title, how many items there are and, with a list, a button for the list's order. The title gets
the room first, and the number is left out when it would cut the title short. A card with neither a title nor an icon
has no header, and the button for the order is then over the map.

**The map** shows each item where it is. Something with a known heading has an arrow pointing where it is going, and
an item with a short label, such as a train's number, shows it in the marker. Road works, road cameras and birds have
symbols of their own, and an aircraft is the silhouette of its kind, such as a light aircraft, an airliner or a
helicopter, turned the way it flies. Lines and areas, such as a road under construction or the stretch a snow plough has cleared, are
drawn in their item's colour, and tapping one selects it. Selecting one that is out of view, or too small to make out, moves the map
to it. A line or area with [`dashed: true`](docs/map-feed-format.md#lines-and-polygons)
in the feed is drawn as a thin dashed outline under the others, for what stays in the background, such as an airspace
area that is always in force. An item that two feeds have, such as a road work where their areas overlap, is shown once, as
the first of them has it. When the feeds tell different things of it, both are shown. A line whose feed gives
[a colour or an opacity for each position](docs/map-feed-format.md#lines-and-polygons) is drawn blending from one to
the next, such as an aircraft's trail in the colours of the altitudes it flew at, fading out at its end. The
[way ahead](docs/map-feed-format.md#lines-and-polygons) of an item, such as a train's coming stops, is a dashed line with a dot at each
stop, shown while the item is selected. A feed can have other lines shown only then too, such as the trails of trains on the same track. Pointing at a line or an area shows its name, and with
`labels` every marker has its name beside it. With `glide`, a moving marker travels in a straight line from its
previous position to the new one, taking as long as the source took between them, so it shows where the item was an
update ago. A trail drawn behind it ends at the marker. It suits aircraft best, which fly straight between updates, and trains well enough, while a bus turning
corners cuts across them. Stationary items and anything after a gap of over two minutes still jump, as does
everything when the system asks for reduced motion. When the card opens, the map shows the feeds' areas, or everything in
them when they have none, leaving out any feed with `frame: off`. With every feed left out, it opens at `latitude`, `longitude` and `zoom`, or
around Home Assistant's home without them. A feed with `frame: items` is shown by what is in it instead
of its area, zoomed in a little less far than an area would be, so a single ship still shows the shore around it. The map follows the theme, light or dark, and takes the map colours a theme sets with `--ha-color-map-*` variables, as Home Assistant's own map does. Its corner credits each feed's source, with a link when the feed gives one.
The mouse wheel zooms the map only with Ctrl held (⌘ on a Mac), and on a touch screen the map moves with two fingers,
so the wheel and a one-finger swipe over the map scroll the page. A hint over the map says so when they are tried.

<p>
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/road-traffic-light.png#gh-light-mode-only" width="830" alt="Road works, an announcement and a snow plough on a map, with the road works' stretch drawn as a line and a legend of their kinds">
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/road-traffic-dark.png#gh-dark-mode-only" width="830" alt="Road works, an announcement and a snow plough on a map, with the road works' stretch drawn as a line and a legend of their kinds">
</p>

**The details** of the item tapped open in a sheet from the bottom of the card, or in a panel over the map's side when
the card is at least 640 pixels wide. The sheet is as tall as they are, leaving at least 96 pixels of the map clear above it, or half of a small
card, and scrolls when they run past that, fading at the edge where they run on. The map keeps the item in view clear of them, following it as it moves,
until the map is moved by hand. Tapping the item again shows it again. The × closes them, as do Escape and tapping the
map. On a card without a list they open folded, with only the title and the line under it. The arrow beside the × unfolds and
folds the rest, and unfolded details stay so from item to item until they are closed. The
title is the item's name, or a train's route when its marker already shows its number. Under it, something that moves
has a status line with its delay, its speed and how old its position is, coloured by the delay. Then come the item's
details, drawn by their shape. Rows with a picture, such as the species seen at a place, are a list with the pictures,
and rows without one a table. A row can carry a tag, such as an endangered species' status. Notices are highlighted
below them. Tapping a picture shows it large, or opens its page when the feed links it there, as a photo's terms may
ask.

**The list**, with `list: true`, shows every item as a row: a title, a line under it and a value, such as a delay or
a distance. It is below the map, or beside it when the card is at least 640 pixels wide. A feed can say what the list
can be sorted by, such as delay and number for trains, and the order is chosen on the card when there is more than one.
Tapping a row unfolds its details beneath it and brings its marker into view, and tapping it again folds them away.
Tapping a marker opens its row. A feed with `in_list: false` stays out of the list and its number of items, and its
items show their details over the card when tapped.

A list below the map that is shorter than 400 pixels, as in a card held to a few rows or with `list_rows` under 7, has
no room for details to unfold in it. There, they open in the sheet, over the list and a part of the map. Beside the map,
details always unfold in the list.

<p>
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/list-wide-light.png#gh-light-mode-only" width="830" alt="Bird sightings with the list beside the map, the nearest place opened to its species">
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/list-wide-dark.png#gh-dark-mode-only" width="830" alt="Bird sightings with the list beside the map, the nearest place opened to its species">
</p>

**The legend** over the map explains the colours. It shows the delay classes with `color_by: delay`, the feed's own
colours when it explains them, and otherwise the kinds on the map when there is more than one. With `color_by: delay`, only trains, public transport and anything the feed gives a delay or
marks cancelled are coloured by their delay. Everything else, such as birds or road works, keeps its own colour.

**A feed that can't be drawn**, such as one whose sensor is missing or unavailable, is told of over the map, or at the
top of the list, with the sensor's entity ID behind an info button. When none of the card's feeds can be drawn, the
card says only that.

The map is loaded once the card is nearly in view, so a card further down the dashboard doesn't slow the page's
opening.

## Sizes

The card needs 6 of a section's 12 columns and takes the full width by default.

Its height follows its content unless it is held to one. The map is `map_rows` rows tall, and the header takes one row
more. A list below the map grows with its items up to `list_rows` rows and then scrolls. In a sections view the card
ends on a whole row, so the cards under it stay on the rows. A list that scrolls takes what that leaves over, and
otherwise the map does.

The card is held to a height by rows set in the layout tab of a sections view, or by `rows` or `height` where there is
no layout tab. Without a list the map takes what the header leaves. With a list below it, the map keeps its own height
and the list takes the rest. A list with nothing in it takes only the room its text needs, and the map has the rest.
When there isn't room for both, the list gives way first, down to 120 pixels, and then the map, down to 180. The least
the card can be held to depends on its parts:

| The card has                 | Least rows | Least `height` |
| ---------------------------- | ---------- | -------------- |
| The map                      | 3          | 184            |
| A header and the map         | 4          | 248            |
| The map and a list           | 5          | 312            |
| A header, the map and a list | 6          | 376            |

## Upgrading from 1.x

A card with `height_mode`, `max_height`, `row_step`, `scroll_indicator` or `list_height` shows an error that names them
until they are removed.

- **`list_height`** becomes `list_rows`, the list's greatest height in rows of 64 pixels. The default is 7 rows, about
  the 450 pixels it was.
- **`height_mode: max` with `max_height`** has nothing in its place. `map_rows` and `list_rows` limit the card's height
  instead.
- **`height_mode: fixed` with `height`** keeps its `height` once `height_mode` is removed, from [the least the card
  takes](#sizes) up.
- **`row_step`** has nothing in its place. The card ends on whole rows.
- **`scroll_indicator: fade`** becomes `hide_scrollbar: true`. The other two values have nothing in their place, as the
  list always fades its edge and shows its scrollbar.

`map_height` still works, and `map_rows` sets the same in whole rows. The title is now always at the top of the card,
and a wide card without a list gives the map its whole width until an item is tapped.

## Examples

Trains coloured by their delay, hiding any whose position is more than five minutes old:

```yaml
type: custom:map-feed-card
entities:
  - entity: sensor.trains_example_town
    color_by: delay
    max_age_minutes: 5
```

Ships and road works on one map, with the ships' area outlined:

```yaml
type: custom:map-feed-card
title: Harbour
map_rows: 6
entities:
  - entity: sensor.ships_near_the_harbour
    show_area: true
  - sensor.road_works_example_town
```

Bird sightings as a list beside the map, nearest first, with each place's name on the map:

```yaml
type: custom:map-feed-card
title: Birds
list: true
sort: distance
entities:
  - entity: sensor.birds_near_example_town
    labels: true
```

## Data

The items come from the sensors the card is given. The card itself fetches only the map, from Home Assistant, which
fetches it from [VersaTiles](https://versatiles.org/) and [OpenStreetMap](https://www.openstreetmap.org/copyright).

The [map feed format](docs/map-feed-format.md) describes the sensor the card reads, with its attributes, each item's
properties, how the card shows them, and the rules for sources. An integration that writes it gets the card for free,
and the format is meant to stay stable. New optional properties are added without changing its version.

## Translating

The card's texts are in `src/localize/languages/`, one JSON file per language, named by its language code, such as
`en.json` and `fi.json`. To add a language, copy `en.json` to the new language's code, such as `sv.json`, and translate
the values. A file may name a region, such as `pt-br.json`. It is used for `pt-BR`, falling back to a file for the
language alone (`pt.json`), and then to English. Nothing else needs changing. The card finds the file by itself and uses
it when Home Assistant is set to that language. A text left out falls back to English. Names, details and notices come
from the integrations, in the language they were set up with.

## Development

Requires Node 22.13 or newer.

```
npm install
npm run check
```

`npm run check` typechecks, lints, checks formatting, runs the tests and builds `dist/map-feed-card.js`, which is the
file the Marketplace installs and is committed to the repository. MapLibre is bundled with the card, its worker included, so the
card stays one file.

| Path                      | What it contains                                       |
| ------------------------- | ------------------------------------------------------ |
| `src/map-feed-card.ts`    | The card itself                                        |
| `src/editor.ts`           | The visual editor                                      |
| `src/options.ts`          | The card's options, checked when they are set          |
| `src/feed.ts`             | Reading the feeds                                      |
| `src/map.ts`              | The map, its markers, lines and areas                  |
| `src/glide.ts`            | Gliding markers between updates                        |
| `src/map-tiles.ts`        | Home Assistant's map tiles and styles                  |
| `src/map-theme.ts`        | Home Assistant's map colours and themes                |
| `src/list.ts`             | The list's rows and orders                             |
| `src/details.ts`          | An item's details, in the sheet, the panel or the list |
| `src/list-size.ts`        | The card's and its list's heights, and their options   |
| `src/visibility.ts`       | Waiting until the card is nearly in view               |
| `src/look.ts`             | The header, the pills, the scrollbar and the messages  |
| `src/editor-parts.ts`     | The editor's list of feeds and its shared fields       |
| `src/hass.ts`             | The parts of Home Assistant's objects the card uses    |
| `src/style.ts`            | Colours and markers                                    |
| `src/localize/languages/` | The card's texts, one JSON file per language           |
| `docs/map-feed-format.md` | The format the card reads                              |
| `tests/`                  | Tests, run with vitest                                 |

## Contributing

Pull requests are welcome. Open them against the `dev` branch, where the work for the next release is collected.
`main` holds the latest release and moves only when a new one is made, so this README always describes the released
version.

## Support

Hey dude! Help me out for a couple of :beers: or a :coffee:!

<a href="https://www.buymeacoffee.com/jesmak"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-black.png" height="40" alt="Buy me a coffee"></a>

## Thanks

The map is drawn with [MapLibre GL JS](https://maplibre.org/) (BSD 3-Clause, see
[LICENSE-maplibre-gl](LICENSE-maplibre-gl)), and its styles are built with
[VersaTiles style](https://github.com/versatiles-org/versatiles-style) (MIT, see
[LICENSE-versatiles-style](LICENSE-versatiles-style)), both bundled with the card. Home Assistant's map colours and
the table of its themes' map colours come from the [Home Assistant frontend](https://github.com/home-assistant/frontend)
(Apache 2.0, see [LICENSE-home-assistant-frontend](LICENSE-home-assistant-frontend)), so the card's map looks like
Home Assistant's own.

## License

MIT, see [LICENSE](LICENSE).

[releases-shield]: https://img.shields.io/github/release/jesmak/map-feed-card.svg?style=for-the-badge
[release-date-shield]: https://img.shields.io/github/release-date/jesmak/map-feed-card?style=for-the-badge
[releases]: https://github.com/jesmak/map-feed-card/releases
[downloads-shield]: https://img.shields.io/github/downloads/jesmak/map-feed-card/total.svg?style=for-the-badge
[marketplace-shield]: https://img.shields.io/badge/Marketplace-Default-green.svg?style=for-the-badge
[marketplace]: https://my.home-assistant.io/redirect/marketplace_repository/?owner=jesmak&repository=map-feed-card&category=plugin
[license-shield]: https://img.shields.io/github/license/jesmak/map-feed-card.svg?style=for-the-badge
