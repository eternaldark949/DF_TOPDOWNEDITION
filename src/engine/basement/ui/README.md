# uiSystem: screens as data

One overlay over the game for every screen: the main menu, the pause menu and its pages, the HUD, dialogue, the phone. A screen is a **context**: a record of items, a layout and transitions. Screens open along a stack, the menu actions move focus and press items, and items read live values. Nothing in the engine is named after a screen; what a screen does is in its data.

The engine makes one and hands it out as `engine.ui` (also `engine.basement.ui`). The Lobby runs it every poll in the input phase, paused or not, since it is how a pause ends.

## Quick start

```js
const ui = engine.ui;
ui.define({
    name: 'pause', modal: true, pauses_game: true, controls: 'menu', open_with: 'pause', focus: 'resume',
    transition: { in: { kind: 'fade', seconds: .3 }, out: { kind: 'fade', seconds: .2 } },
    items: [
        { id: 'title', type: 'label', text: 'Paused' },
        { id: 'resume', type: 'button', text: 'Resume', on_click: { close: 'pause' } },
        { id: 'music', type: 'toggle', text: 'Music', value: '{options.music}' },
        { id: 'quit', type: 'button', text: 'Quit', on_click: { event: 'quit' } }
    ]
});
engine.basement.controls.bind('pause', 'Escape', 'gamepadStart');   // the gameplay action that opens it
ui.setValue('options', { music: true });
ui.on('set', ({ path, value }) => { if (path === 'options.music') music.mute(!value); });
ui.on('quit', () => engine.loadLevel('title'));
```

That is a working pause menu: Escape opens it and pauses the game, arrows or the d-pad move focus, Enter or A presses, left and right flip the toggle, Escape or B goes back and the game runs again. The mouse hovers and clicks the same items.

From the Directory, screens are `screen` resources in a library and fonts are `font` resources:

```js
import { screensOf, screenStylesOf, fontsOf, filmGrainOf } from './engine/directory/index.mjs';
ui.define(screensOf(registry));
ui.addStyles(screenStylesOf(registry));   // CSS that several screens share
await ui.addFonts(fontsOf(registry));
ui.setGrain(filmGrainOf(registry));   // the game's film grain, if its data has one
```

## A screen

| Field | What it does |
| --- | --- |
| `name` | Lower case words joined by `_`; a page is `parent.page` (`pause.settings`) |
| `items` | The items, drawn in order |
| `layout` | `{ kind: list \| grid \| free, direction: column \| row, spacing: px \| "auto", align, justify, columns, wrap }`. `auto` spacing spreads the items evenly. `free` places each item by its `position` |
| `focus` | The item in focus on entry (else the first that can take it) |
| `transition` | `{ in: { kind: fade \| slide \| none, seconds, from }, out: {…} }`; `from` is the side a slide comes from |
| `pauses_game` | Pauses the game while open (reason `ui:<name>`) |
| `controls` | The input context to use while it is on top, such as `menu` |
| `modal` | Takes the menu actions and blocks clicks to what is beneath; Back closes it |
| `closes_on_back` | `false` keeps a modal screen open on Back (a main menu) |
| `open_with` | A gameplay action that opens it (`pause`) |
| `style`, `class`, `css` | Its look: CSS properties, class names, and CSS rules (text or a list) added to the page once |
| `layer` | Higher layers draw over lower ones, whatever order they opened in; a modal screen opened from a modal screen draws at least at its opener's layer, so a page opened from the title (Load, Settings) is never hidden under it |

## An item

| Field | What it does |
| --- | --- |
| `id`, `type` | `type` is `button`, `label`, `list`, `slider`, `toggle`, `image`, `bar`, `sparkline`, `bar_chart`, `panel`, `input`, `pad` or `color` (a swatch that opens the page's colour picker; its value is `#rrggbb`) |
| `text` | What it says; `"{path}"` reads a value live: `"PP: {player.pp}"` |
| `value` | A toggle's, slider's, bar's or input's value. A lone `"{options.volume}"` binds it both ways: changing the item writes the value |
| `position` | `{ anchor: top_left \| top \| top_right \| left \| centre \| right \| bottom_left \| bottom \| bottom_right, offset: [x, y] }`, or leave it to the layout |
| `style`, `class` | Its look. A style value may read `"{…}"` like text does: a list entry's swatch is `"background": "{item.swatch}"`. So may a class: `"pill type-{item.category}"` gives each entry the class of its kind |
| `active` | `true`, `false` or a `"{value}"` read live: the item is on (the chosen tab, the piece being worn), drawn with `is-active` and its `active` state. A toggle without it is on while its value is |
| `states` | Style laid over its own for `inactive`, `active` (on, by `active` or a toggle's value), `focus`, `hover`, `pressed` |
| `animations` | `{ enter, leave, hover, click, focus }`, each `{ name, seconds, delay, stagger, easing }`. Names: fade, slide_left, slide_right, slide_up, slide_down, pop, pulse, press, glow, shake. `stagger` delays each sibling a little more. For a menu's items use `flow` instead |
| `flow` | On a panel or a list: what it holds comes in one after another, in the order it stands, with nothing said on the items: `{ name, seconds, delay, stagger, easing }` (slide_up, .3 s, .035 s apart by default). A panel or list inside with `flow: true` goes on with the same line instead of taking a turn; hidden items take none, and a long line's turns come closer together so its last starts within .6 s; an item's own `enter` still wins. A new item, or a filled list's new entry, gets its turn by itself |
| `on_click`, `on_hover`, `on_focus`, `on_change` | What happens: one verb, or a list run in order (below) |
| `enabled`, `visible`, `focusable` | `true`, `false` or a `"{value}"` read live. Inactive and hidden items are skipped by focus |
| `items`, `layout` | A `panel` or `list` holds items and lays them out |
| `from`, `template`, `empty` | A `list` filled from a list value: one `template` item per entry, which reads `{item.x}` and `{index}`; `empty` is shown when there is none. Entries are `<list id>.<index>`, and an item inside an entry `<list id>.<index>.<its id>`. A new list builds the entries again; an entry changed in place is only read again, so focus stays where it was |
| `min`, `max`, `step` | A slider's range (a bar's too: `max` defaults to 1) |
| `precise` | On a slider with `min` and `max`: the finest value it can be typed to (`0.1`). It gains a − and a + that move it one `step`, and a press on its value types one in place (Enter or leaving it keeps it, Escape does not) |
| `choices` | A slider that steps through values: `[1, 2]` or `[{ value, text }]` |
| `value_text`, `on_text`, `off_text` | How a slider shows its value (`"{value}%"`), and a toggle's words (ON and OFF) |
| `reorder` | On a filled list: the id of an item inside its `template` that an entry is held by. Dragging that handle up or down moves the entry, the others sliding out of its way, and when it is let go somewhere new the list's `on_change` runs with `value` as the entries' ids in their new order (an entry without an `id` gives its index). The game keeps that order and sends the list back in it. A press that moves less than a few pixels stays a click |
| `steady` | `true` on an item at the top of a screen: when one call closes a screen and opens another (`[{ "back": true }, { "open": "pause.team" }]`) and both have a steady item with the same id, it stays where it is, scroll and all, while the rest of the new screen fades in. A sidebar that every page shares holds still while the middle changes |
| `src`, `placeholder` | An image's picture (a `"{value}"` read live, such as a data URL a game draws); an input's hint |

### Verbs

| Action | Does |
| --- | --- |
| `{ "open": "pause.settings", "data": {…} }` | Opens a screen on top, with data it reads as `{data.x}` |
| `{ "back": true }` | Closes the top modal screen |
| `{ "close": "pause" }` | Closes that screen and every screen opened above it |
| `{ "event": "save", "data": {…} }` | Tells the game: `ui.on('save', e => …)`, `e` is `{ screen, item, value, data, entry }` |
| `{ "set": "options.volume", "value": 1 }` | Writes a value (without `value`, the item's own) |
| `{ "focus": "resume" }` | Moves focus |

Strings in `data` and `value` read `"{…}"` too, so a save slot's button can send `{ "event": "load", "data": { "slot": "{item.slot}" } }`.

## Calls

| Call | What it does |
| --- | --- |
| `ui.define(...screens)` | Adds screens from data, each checked (`readScreen`); a name defined again is replaced |
| `ui.open(name, data)` / `ui.close(name)` / `ui.back()` | Moves along the stack. `back()` is false when there is no modal screen to close |
| `ui.stack` / `ui.top` / `ui.isOpen(name)` / `ui.list()` | Reads it |
| `ui.focus(item)` / `ui.press(item)` | Moves focus; presses as a click would |
| `ui.get(item)` | `{ id, type, screen, text, value, enabled, visible, active, focused, hovered, pressed, count }` |
| `ui.set(item, key, value)` | Changes any data field of an open item live (not its id, type or children) |
| `ui.setValue(path, value)` / `ui.getValue(path)` | The store items read and write |
| `ui.provide(name, fn \| object)` | Live game data under a name: `ui.provide('clock', () => engine.time.text())` makes `{clock}` read it each poll. `null` removes it |
| `ui.on(event, fn)` | The game's own events, and `open`, `close`, `focus`, `click`, `change`, `set`. Returns a call that stops |
| `ui.addFonts(...fonts)` | Loads `{ family, src, weight, style }` fonts for the screens' CSS |
| `ui.addStyles(...styles)` | Adds `{ css }` styles (text or a list of rules) that several screens share, once each. They come after every screen's own CSS, so a screen changes a shared rule with a more particular selector |
| `ui.setGrain({ amount, size, fps, tile?, offsets? } \| null)`, `ui.grain` | Film grain over the game, beneath the UI. `amount` is opacity and `size` is CSS pixels per grain pixel. The browser moves the tile `fps` times per second and holds it still under reduced motion. Supply `tile: { src, pixels }` and optional `[x, y]` offsets in tile pixels to use an authored texture. The frame's `grain` effect is the drawn alternative for screenshots and recordings. |
| `ui.updateState()` | The Lobby's call |

## Menu actions and input contexts

The menu actions are `ui_up`, `ui_down`, `ui_left`, `ui_right`, `ui_accept` and `ui_back`. They live in the controls' `menu` input context; when a game gives none, `UI_BINDINGS` is used: arrows and WASD (repeating while held), the d-pad, Enter, Space, E and A to accept, Escape, Backspace, B and Start to go back. A screen with `controls: 'menu'` switches to it while it is on top, and the game's bindings come back when it closes. Up and down move focus (a grid moves by rows; past a grid's top or bottom row, or from anywhere in a `direction: row` list, they step out of the group to what comes before or after it, so a row of tabs over a grid of cards is one press apart), left and right change a focused toggle or slider and otherwise move focus too. Two presses between polls both count, in order.

## Drawing

Given a root element, each open screen is a `div.ui-screen[data-ui="<name>"]` and each item a `.ui-item.ui-<type>[data-ui-item="<id>"]` with the classes `is-focus`, `is-hover`, `is-pressed`, `is-inactive` and `is-active` as they change. Only what changed is written each poll. The root carries `data-ui-open="hud pause pause.settings"` and `data-ui-top`, for CSS across screens (a page hiding the menu beneath it). When an item takes focus, the panels that hold it and scroll (`overflow-y: auto`) scroll just far enough to show it, so keys and the pad reach every row of a panel taller than the screen. Transitions and animations use the Web Animations API. The root is a CSS size container: screens size themselves to it with `cqw` / `cqh` (and `@container` queries), never `vw` / `vh`, because on a phone's browser outside fullscreen the viewport units measure the screen with its bars hidden, and a menu sized by them runs under the bars. On a page with no root given, the engine's own layer is `100dvh` tall, the part the browser leaves visible. Without a root (`new gameEngine({ ui: false })`, or in Node) it keeps the state only, so every rule above can be tested without a page. The engine tints whatever has focus with a `background-color` only, so a button's own gradient or picture stays under it; a screen that paints its buttons gives them their own look for `is-focus`.

## Files and verification

- `ui-system.mjs`: the stack, focus, values, verbs and input.
- `ui-view.mjs`: the page elements, transitions and pointer.
- `reorder.mjs`: a filled list's entries dragged into order by a handle (`reorder`), the others sliding aside.
- `values.mjs`: `readScreen`, the item types, anchors, animations and `UI_BINDINGS`.
- `tests/ui.test.mjs`: `node --test src/engine/basement/ui/tests/*.test.mjs`. `tools/test-preview.mjs` plays the game's screens in a browser.

## Pads

A `pad` is a panel you hold and slide over: while a finger, pen or the mouse holds it, its `value` is where, `[x, y]`
from 0 to 1 across it from its top left (pointer capture keeps it while the finger strays off). Bind it to a writable
path (`"{colour.shade}"`) and its `on_change` runs as it moves. It holds items like a panel (a thumb placed by a style
that reads the value), and a floating panel's drag does not start on it. A colour picker's shade square is one, and
its hue strip another, read along x.

## Floating panels and charts

Give a panel a `drag_handle` naming one of its immediate children. The panel
uses its parent's top left as the origin. Bind its `value` to a writable
path such as `"{windows.inspector}"` to receive `[x, y]` in pixels on release.
Until a value is supplied it starts at its CSS position or `top_left` anchor.
Mouse, pen and touch use pointer capture. Resizing either box clamps the panel
without overwriting its stored position. Keep buttons separate from the handle.

A `sparkline` takes a `value` array of numbers or `{ value, color }` samples,
oldest first. It draws the newest 48 samples from `min` (default 0) to `max`.
A `bar_chart` takes an array of `{ group, label, text, value }` rows. Each
bar shows a fraction from 0 to 1. The optional `text` formats the displayed
amount independently. A row with a nonempty `children` array opens and
closes with its arrow or a click on the summary. Children follow the same
row format. Give live rows unique sibling `id` strings so the disclosure
follows its row through reordering. Without an id it follows the row index.
The chart displays the supplied amounts and takes no menu focus.
