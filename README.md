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
map, so the card keeps its size, or beside the map when the card is wide. They show its status, its details as a table or a list of pictures, notices,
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

| Name               | Type    | Description                                                                                                                                                                                                                                                                                      | Default                                                                         |
| ------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `type`             | string  | `custom:map-feed-card`                                                                                                                                                                                                                                                                           | required                                                                        |
| `entities`         | list    | Map feed sensors, drawn on the same map, as entity ids or with their options below                                                                                                                                                                                                               | required                                                                        |
| `title`            | string  | Shown at the top of the card                                                                                                                                                                                                                                                                     |                                                                                 |
| `map_style`        | string  | Home Assistant's map style, `default`, `colorful`, `natural`, `muted`, `gray` or `toner`                                                                                                                                                                                                         | `default`                                                                       |
| `map_height`       | number  | The map's height in pixels. When the card is wide, the details beside it are as tall. A card held to a height can give the map more or less, and automatic rows in a sections view up to a row more                                                                                              | `300`                                                                           |
| `legend`           | boolean | Show what the colours mean, over the map                                                                                                                                                                                                                                                         | `true`                                                                          |
| `toggles`          | boolean | Show a button for each feed over the map, which hides the feed from the map, the list and the legend with a tap, and shows it again. Only with more than one feed. A hidden feed is shown again when the page is reloaded                                                                        | `true`                                                                          |
| `list`             | boolean | Show the items as a list beside or below the map, the selected one opened in place                                                                                                                                                                                                               | `false`                                                                         |
| `list_height`      | number  | The list's height in pixels below the map, when the card isn't held to a height. Beside the map, the list is as tall as the map                                                                                                                                                                  | `450`                                                                           |
| `sort`             | string  | The order the list starts in, one of the orders the feeds offer. With more than one, it can be changed on the card                                                                                                                                                                               |                                                                                 |
| `latitude`         | number  | With `longitude` and `zoom`, the view the map opens in when no feed frames it. All three are needed. The editor's button fills them in from where its preview's map is                                                                                                                           | Home Assistant's home                                                           |
| `longitude`        | number  | See `latitude`                                                                                                                                                                                                                                                                                   |                                                                                 |
| `zoom`             | number  | See `latitude`. 0 is the whole world, 18 a street                                                                                                                                                                                                                                                | 9                                                                               |
| `height_mode`      | string  | How tall the card is. `auto` fits its content, `fixed` keeps it at `height`, `max` lets it grow up to `max_height`. A height in grid rows, set in the layout tab of a sections view, is used instead                                                                                             | `fixed` when `height` is set, `max` when only `max_height` is, otherwise `auto` |
| `height`           | number  | The card's height in pixels, for `fixed`                                                                                                                                                                                                                                                         |                                                                                 |
| `max_height`       | number  | The card's greatest height in pixels, for `max`                                                                                                                                                                                                                                                  |                                                                                 |
| `row_step`         | string  | How the card rounds its height on automatic rows in a sections view, with `height_mode` `auto` or `max`. The map takes the room added. `full` rounds up to whole rows, `half` to half rows, which saves space but may leave the cards under it half a row off the rows of the sections beside it | `full`                                                                          |
| `scroll_indicator` | string  | How the list shows that there are more items when it scrolls in a card held to a height. `both` fades the edges where the list runs on and shows a scrollbar, `fade` only fades the edges, `scrollbar` only shows the scrollbar                                                                  | `both`                                                                          |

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

Every option is in the card's visual editor, which offers each feed only the options that make sense for its [type](docs/map-feed-format.md#feed-type), such as no delays for bird sightings,
except `height_mode`, `height` and `max_height`, which are set in YAML. In a sections view the layout tab sets the
card's height. They are for where there is no layout tab, such as a masonry or panel view, or a stack or other card the
card is inside, even in a sections view.

## What it shows

**The map** shows each item where it is. Something with a known heading has an arrow pointing where it is going, and
an item with a short label, such as a train's number, shows it in the marker. Road works, road cameras and birds have
symbols of their own, and an aircraft is the silhouette of its kind, such as a light aircraft, an airliner or a
helicopter, turned the way it flies. Lines and areas, such as a road under construction or the stretch a snow plough has cleared, are
drawn in their item's colour, and tapping one selects it. Selecting one that is out of view, or too small to make out, moves the map
to it. A line or area with [`dashed: true`](docs/map-feed-format.md#lines-and-polygons)
in the feed is drawn as a thin dashed outline under the others, for what stays in the background, such as an airspace
area that is always in force. A line whose feed gives
[a colour or an opacity for each position](docs/map-feed-format.md#lines-and-polygons) is drawn blending from one to
the next, such as an aircraft's trail in the colours of the altitudes it flew at, fading out at its end. Pointing at a line or an area shows its name, and with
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

**The details** of the item tapped open in a sheet over the bottom of the map, or in the panel beside it when the card
is wide. The sheet is as tall as they are, leaving at least 96 pixels of the map clear above it, or half of a smaller
map, and scrolls when they run past that. The map keeps the item in view above the sheet, following it as it moves,
until the map is moved by hand. Tapping the item again shows it again. Its × closes it, as does tapping the map. The
title is the item's name, or a train's route when its marker already shows its number. Under it, something that moves
has a status line with its delay, its speed and how old its position is, coloured by the delay. Then come the item's
details, drawn by their shape. Rows with a picture, such as the species seen at a place, are a list with the pictures,
and rows without one a table. A row can carry a tag, such as an endangered species' status. Notices are highlighted
below them. Tapping a picture shows it large, or opens its page when the feed links it there, as a photo's terms may
ask.

**The list**, with `list: true`, shows every item as a row: a title, a line under it and a value, such as a delay or
a distance. A feed can say what the list can be sorted by, such as delay and number for trains, and the order is chosen on the card when there is more than one. When the list's header has no room for its title and the order's name side by side, the order is a round button with only an icon. Tapping a row unfolds its details beneath it and brings its marker into view, and tapping it again folds them away. Tapping a marker opens its row. Above the list is the number of items, with the sensor's name when the card shows one feed. A feed with `in_list: false` stays out of the list, and its items show their details over the map when tapped.

A list below the map that is shorter than 400 pixels, as in a card held to a few rows, has no room for details to
unfold in it. There, tapping a row or a marker only selects the item and brings it into view, and a button on the
selected row opens its details over the whole card, closed with × or Escape. Beside the map the list is as tall as the
card, and details always unfold in it.

<p>
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/list-wide-light.png#gh-light-mode-only" width="830" alt="Bird sightings with the list beside the map, the nearest place opened to its species">
<img src="https://raw.githubusercontent.com/jesmak/map-feed-card/main/docs/images/list-wide-dark.png#gh-dark-mode-only" width="830" alt="Bird sightings with the list beside the map, the nearest place opened to its species">
</p>

**The legend** over the map explains the colours. It shows the delay classes with `color_by: delay`, the feed's own
colours when it explains them, and otherwise the kinds on the map when there is more than one. With `color_by: delay`, only trains, public transport and anything the feed gives a delay or
marks cancelled are coloured by their delay. Everything else, such as birds or road works, keeps its own colour.

When the card is at least 640 pixels wide, the details or the list sit beside the map instead of over or below it.

Held to a height, by `height_mode` or by rows in a sections view, the card keeps its title, and without the list the
map takes what is left, never less than 200 pixels. With the list below the map, the map starts from `map_height` and
the list takes what is left, keeping its header and scrolling the rows below it. Growing up to `max_height`, the list
is as tall as without a height mode, up to `list_height`, until the card reaches that height. When there isn't room for both, the
list gives way first, down to its header and room for a few rows, and then the map, down to 200 pixels. When the card
is wide, the map and what is beside it fill the height together. The title and the list's header keep to one line, cut short with an ellipsis
when they are longer, so this holds at any width. A lower height is raised to what the card keeps, which is also the
least a sections view gives the card.

On automatic rows in a sections view, a card not held to a height ends on a whole row, so the cards under it stay on the
rows. The map grows by what that takes, less than a row, beside the list too. With `max_height`, the card grows the same
way, up to that height rounded down to its rows, so it stays on the rows when it reaches it too.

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
map_height: 400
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
| `src/height.ts`           | The card's height mode and its grid rows               |
| `src/rows.ts`             | Rounding the height on automatic rows to whole or half |
| `src/hass.ts`             | The parts of Home Assistant's objects the card uses    |
| `src/fade.ts`             | The fade at a scrolling part's edges                   |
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

[![coffee](https://www.buymeacoffee.com/assets/img/custom_images/black_img.png)](https://www.buymeacoffee.com/jesmak)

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
