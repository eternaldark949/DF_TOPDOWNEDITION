# Read first

Before any planning, coding, moving files or reviewing in this repository, read
[READ-FIRST/ENGINE-ARCHITECTURE.md](READ-FIRST/ENGINE-ARCHITECTURE.md) in full.

It defines the engine levels (LV0 Basement, LV1 Lobby, LV2 Directory, LV3 Penthouse), the game on
top of them, the dependency rule, who updates what, the g7 code style, where a new file goes, and
the known mismatches in the code today. It wins over every other document. Only ETERNAL changes it.

Then read [READ-FIRST/ENGINE-API.md](READ-FIRST/ENGINE-API.md) in full. It is the API every system is built
to: general systems, everything else data and true/false switches. Follow it whatever the classic code in
`reference/classic/` does; that code is read only for how things looked and felt.

# How to work here

- **Say what you decided on your own.** When you report a change, list each choice you made yourself and why,
  most of all anything made up rather than converted from classic code (a number, a rule, a position).
- **Fix classic where it looks wrong.** Keep classic's look and feel, but when it gets something wrong (its
  glow drew over cars standing on it), do it right and say so.
- **Look before you report.** Show pictures of anything that draws, by day and by night where light is
  involved, and measure what a change costs per step. Good looks and good performance are both the goal.
- **Ask the spatial grid.** What is near, ahead, over or inside something is a grid query; never keep a list
  of your own for one feature.
- **Data and docs in the same commit.** A new call updates `src/engine/API.md` and its folder's README; a new
  data field updates `src/game/data/README.md`.
- **Map loading and the city's speed.** Before changing how a map loads, streams or draws, read
  [docs/map-loading-vs-classic.md](docs/map-loading-vs-classic.md): how classic did it, why its city ran fast, and
  what the one-path loader costs. Add what you learn there.
- **Before you push**, merge the branch's latest and run only the checks that touch what you changed. GitHub does
  the one complete run (`.github/workflows/build.yml`), so nothing is run twice.
- **`DFAB Preview.html` is built, never committed** (it is in `.gitignore`): every PR that held it conflicted with every
  other. Build it with `node tools/build-preview.mjs` (a second) to play or send it; the browser tests build their own.
  GitHub puts the latest one in the `preview` release after each merge (`.github/workflows/preview.yml`). A branch that
  still has it: merge the latest 180 and `git rm --cached "DFAB Preview.html"`.

# Two rules learned the hard way

- **A change for a kind reaches every member of it.** Before changing cars, lamps, enemies, maps or screens, list
  every record of that kind in all of `src/game/data` (cars: every template extending `traffic:car`, her
  `lady_blackmark` included), not only the ones a map happens to use. Put what they share on the kind's base
  record, so one edit reaches all of them, and keep a data test that every member extends the base
  (`src/game/mechanics/tests/cars.test.mjs` does this for cars). Nothing gets made its own way outside its system.
- **Green before done.** Never merge until every check on GitHub is green, and never hand over work as finished
  while one is red or still running. A check that fails only on GitHub is still yours: read its log and fix it.
