# Basement agents: street life

Cars and people on foot are one thing here: an **agent** on one street network (`streetNetwork`, in
[`maps/`](../maps/README.md)), whose lanes say which profiles may use them. Each profile is data; every agent runs the same
loop each step: sense (its lane ahead, the light it meets, the crosswalk), decide (go, wait, start a new trip) and move.

- A **car** hands its trip to the world's traffic controller (`physics.traffic`) as a route along the lanes. The route's
  stops are the lights it meets (only the light for the way it turns, and the light of the turn it starts on when its
  trip begins at the line) and the crosswalks it crosses. The controller makes it
  follow the car ahead on its own lanes. At a light it goes in on the green, close behind the car ahead (the turns of one green
  cross only where the network says one gives way to another, its stop's `box`; a left turn from a one-lane way in may
  also go in a gap on the straight-on green, its stop's `gap`), and only when the road past has room and the crosswalk
  just past is clear, so nobody blocks the box. It drives at its profile's `speed`
  or each lane's `speed_limit`, whichever is lower, slowing ahead of a slower lane or turn.
- **Merging.** Side by side on a green, a car changing lanes over the junction falls in behind the one that keeps its own lane,
  easing off as it drives, and waits at its line only when it must; after 2 seconds there it goes ahead of the next that can
  still stop. A car let into a turn counts as on it from then, so two on turns that cross never both set off; one kept at its
  line 3 seconds on its own green goes before the next on the turns that cross its own; and a left turn in a gap waits for a
  car standing at its line to go over its way as well as for one coming.
- **New cars** are made with room for whoever is coming to stop behind them, and spares wait off the map apart.
- **Right turns.** A car takes a right turn round the kerb as its own size and steering allow (`fitCorners`, `CORNERS`): on the
  network's arc where that clears the corner, else on a tighter one, and where its wheels do not turn far enough for that
  it keeps out toward the far side of its lane first and comes back after, as a driver does. Beside a lane going its way
  it may go a little over the line; beside oncoming traffic it keeps inside it. The lengths of its spans follow.
- **Calling in.** A car whose trip goes past a lot with a way through (a driveway's `through`, the network's `visits`) turns in
  now and then (`chance`), or is made for it out of sight once nobody has called for `every` seconds. It stands at its stop a while and drives on with a new trip (`visits: false` on a profile: never). It books its
  place before it sets off, and only when its way there keeps within `gone` of the focus. Before the pavement, in and out, it
  waits for anyone on the strip it drives over or about to be; coming out it also waits for a gap of 4 seconds in the lane. Kept
  waiting 5 seconds, it asks to be let in: the first car on the lane that can still stop easily holds back, for 9 seconds of
  open space at most, then the lane goes on 8 seconds before another asks (`LET_IN` in the traffic controller).
- **Turn signals.** A car's way is read for its turns (`routeTurns`: where it bends more than `indicate.angle` degrees
  within `indicate.within` units), and from `indicate.ahead` units before each turn to its end the car has `turning_left`
  or `turning_right` set, which its look's layers' `shown_when` read (with a blinking `pulse`, a sweeping signal).
- **Someone on foot** walks the pavements and crossings of a foot route. Each keeps to the right of the way it walks by
  its own amount. At a crossing they queue on the outgoing half of the kerb. The width of the crossing, the
  walker's size and the profile's `gap` determine how many places fit side by side. A walker keeps its place until
  the one ahead opens. Only the front row may start, with a walk light and no car over the crossing (its `outline`). Nobody
  starts during `flash`. Once across, each holds the walkway until clear of the far kerb. A car stops before a
  crosswalk only for those on the stretch of it its way runs over (where its route's middle line is inside the
  crosswalk's `outline` near the stop, widened by the car's half width and 8 units either side) or heading into that
  stretch: the walkway stop carries it as `crosses`. A crosswalk its way never goes into holds it while anyone is on it. Those already past it, or walking away from it, let the car go.
  Queues have at most two rows and skip places blocked by solid props. To leave room for arrivals,
  the first 40 of 60 destination attempts sample along blocks and avoid areas with five or more
  character bodies within two look-ahead distances in the grid. The remaining attempts keep
  endpoints available on short networks. Every 0.75 seconds, staggered across walkers, an agent
  approaching a crowded crossing without a walk signal or failing to progress can choose a new destination along a nearby
  pavement. The route must avoid crossings. Walkers at their signal and those already on a
  crossing keep their places. `getStatistics().diversions` counts successful changes of route.
  A walker turned back from a crossing plans no trip over that crossing for 30 seconds, so it does not walk straight
  back to the same queue, and one with a free place in a queue keeps going to it however crowded the kerb is.
  Every third step each walker checks the spatial grid for people, the player and props. They follow people going
  their way and steer round others within `room`, keeping to the same side while passing; on a crossing no further
  aside than its edge. Where space is tight they wait, with room for a full sidestep to clear a crossing or pass a
  fixed obstacle. One on a crossing, or within 60 of its far end, walks on: whoever stands in its way there steps aside,
  square to its way and just far enough, to a side that is not out on a crossing or into someone else, and waits there
  while others still come by (as classic's walkers shoved their way off a crossing). One with nowhere to step to is
  walked round.
  Each walker has its own pace: a profile's `speed` may be `[slowest, fastest]`, and each walker picks one between
  them. On a crossing it goes `crossing` times as fast.
- **The lights** cycle each junction through its phases (`junctions[].phases`): a way in at a time (straight on, right and
  left together), or two ways in facing each other together, their left turns first and then their straight on and right. An all-red clear comes between them. A green lasts `green` seconds at most (time for a queue of
  about five cars), and ends after `least` once nobody waits on it while somebody waits on another; the next green is
  the next way somebody waits on, so a way nobody waits on is passed over, and while nobody waits on another way the
  green stays. Waiting means a car (an agent, or any other car such as the player's, within `far` of the focus) coming
  up to the light within 400 units, someone on a crossing that walks with it, or someone queued at one that walks
  with it and not with the next green. People cross with the greens: a crossing walks with a phase whose every light sends
  no car straight over it (`walks_with`, from the network), and phases that walk the same crossings
  come one after the other, so those crossings walk through both greens and the clear between. A crossing walks while
  there is time left to get across (its length at the slowest walker's crossing pace, or `flash`, whichever is longer)
  and flashes after. Only a crossing whose greens together leave no such time crosses in the walk, once round, when
  every way in is red; a junction with none has no walk. A car turning across a crossing waits on its green for those in its way;
  after 2 seconds nobody more starts across, until its way over the crossing has been clear for 2 seconds on that car's green, no
  car waits, or 60 seconds have gone by. The clear lasts `clear` seconds and then holds while a car is still in the junction (its `outline`, by
  the spatial grid; up to `2 × hold` seconds more, so a car held there by a queue past it never stops the lights), and up
  to `hold` seconds more while anyone is still on its crossings, so the next green or the walk never starts into them. Junctions start at their own point in the cycle. A light shows `go`, `amber` (the clear after its green) or
  `red`; a crossing's walk light `walk`, `flash` or `wait`.
- **How the lights look.** With `looks` templates and a `place` hook, each junction round the focus gets a head on the
  kerb and a stop bar across the lanes for each way in, and a walk strip along each kerb of its crossings (from the
  network's `signals` and `crossings[].strips`). They are placed for junctions within `far` and taken away past `gone`, and
  their properties follow the lights (`go`, `amber`, `red`; `walk`, `flash`, `wait`, one set at a time), which their
  layers' `shown_when` read. A bar and a strip lie along their own x from the value `left` to `right`.
- **Round the focus.** Agents appear out of sight between `near` and `far` from the focus, and go once they are further
  than `gone`. A new agent's first trip is found before it is made, so none is made only to be taken away for want of a route. (Known: in the city, some random seeds still let a walker stand inside a crosswalk without being on its walkway for a moment, before and after this; the city crossing test runs a seed where it does not.) A trip ends somewhere between `trip[0]` and `trip[1]` away and still round the focus, then the next one starts.
  A car's trip ends part way along a block, and from 500 units before its end it looks for the next, so it drives on
  without stopping. When it finds none it goes wherever the roads lead (`roads.cruiseRoute`). A lane that only leads out
  (off the map's edge, or a dead end) is driven to its end.
- **A car never goes while it can be seen.** One at its way's end with nowhere to go stands and looks again each second,
  and is taken away only once it is 200 units outside `view`. So is one that has stood 15 seconds with its way open (a
  knot that backing off, below, did not undo); `getStatistics().cleared` counts those. With no `view` given, nothing counts as seen.
- **Pinned cars back off.** Two cars that meet across each other's way back off and try again, one at a time: the
  traffic controller does it for every driver (see `trafficController` in the physics API reference).

It knows nothing of the game: the game makes each agent (`spawn`) and takes it away (`remove`), and makes the lights'
looks (`place`).

## API

```js
import { agentSystem, readAgents, routeTurns, fitCorners, cornerArc, AGENTS, AGENT_PROFILE, CORNERS } from './index.mjs';
const agents = new agentSystem(physics, {
    network: streetNetwork(map),                       // lanes into physics.navigation.roads
    profiles: { cars: { network: 'car', count: 12, speed: 170 }, people: { network: 'foot', count: 24, speed: 60 } },
    spawn: (name, profile, { position, rotation }) => entity,   // or {entity, updateState?, remove?, park?, reuse?(pose)}
    remove: handle => {},                              // optional; else handle.remove() or entity.destroy()
    place: (template, { position, rotation, values }) => entity,   // optional: the lights' looks
    signals: { green: 8, least: 2, clear: 1.5, walk: 8, hold: 6, flash: 2 }, indicate: { ahead: 1200, within: 900, angle: 40 }, near: 750, far: 1500, gone: 1900, seed: 1,
    looks: { head: 'traffic:signal_head', bar: 'traffic:stop_bar', strip: 'traffic:walk_strip' }
});
agents.populate({ focus, view });                      // fill up at once (a level arriving)
agents.updateState(seconds, { focus: [x, y], view: [left, top, right, bottom] });
agents.getSignal('X/0');                               // 'go' | 'stop' (what the traffic obeys)
agents.getLight('X/0');                                // 'go' | 'amber' | 'stop' (what it shows)
agents.getWalk('cross4');                              // 'walk' | 'flash' | 'wait'
agents.agents;                                         // [{name, entity, state: 'driving' | 'walking' | 'waiting'}]
agents.getStatistics();                                // {made, reused, gone, released, trips, diversions, no_route, cleared, ms, agents, spares, by_profile}
agents.release(entity);                                // hands one over (a car taken off the street): out of traffic, never removed; its handle, or null
agents.has(entity);                                    // whether it is one of them (a car with someone driving it)
agents.hold(entity, seconds);                          // its car stops where it is that long (someone at its door), at a lot too
agents.visiting;                                       // the cars standing at a lot they called in at: [{visit_id, entity}]
agents.create('people', { position, rotation });       // one of a profile's made for the caller to keep: its spawn handle, or null
agents.join('people', handle, { wait, speed, seconds, from });  // someone on foot becomes one of the street's, where they stand
agents.dispose();                                      // every agent away, the lanes and lights cleared
readAgents(record);                                    // a map's agents record checked (the Directory does, on load)
fitCorners(points, spans, id => lane, { half, radius });  // {points, lengths}: a route's way with its right turns fitted to a car
routeTurns(points, { ahead, within, angle });          // [{from, to, side: 'left' | 'right'}] along a way: where a car signals
```

| Profile field (`AGENT_PROFILE`) | Default | Meaning |
|---|---|---|
| `network` | `'car'` | The lane profile it uses: `car` drives (traffic), anything else walks |
| `count` | 10 | How many round the focus |
| `speed` | 150 | Units a second, or `[slowest, fastest]`: each one made picks its own pace between them |
| `crossing` | 1 | On foot, how many times as fast it goes on a crossing |
| `gap` | 12 | Kept to whatever is ahead in its lane |
| `spacing` | 90 | No two are made closer than this |
| `visits` | `true` | A car: whether it calls in at lots it passes (the network's `visits`) |
| `spread` | 18 | On foot, how far to the right of the way each keeps (up to) |
| `avoid` | true | On foot, steers round people and props ahead (false: walks straight through, as collision allows) |
| `look_ahead` | 48 | How far ahead it looks, in units |
| `room` | 24 | How far either side of the way it may step to get round (a pavement's half width less a body) |
| `template`, `looks` | null | What the game makes it from, for `spawn` |

| Setting (`AGENTS`) | Default | Meaning |
|---|---|---|
| `near`, `far`, `gone` | 750, 1500, 1900 | Where agents appear round the focus, and where they go |
| `trip` | [700, 2400] | How far a trip is, as the crow flies |
| `per_step` | 2 | At most this many appear each step, or each `refill()` (a map level fills the streets once a frame: `updateState(seconds, {refill: false})` each step, then `refill({focus, view})`) |
| `spare` | 2 | Seconds an agent left past `gone` is kept, stopped and out of sight, to be moved ahead as the next of its profile (its handle's `reuse(pose)`, or the body moved and stopped) instead of a new one made and dressed. Driving fast along a street this took making people from about 7% to 2% of the CPU. Spares nobody wants in time are removed as before; 0 turns it off |
| `signals` | `{green: 7, least: 2, clear: 2, walk: 8, hold: 6, flash: 2}` | Seconds each way in is green at most, and at least before it ends for want of anyone waiting on it, the all-red between, the walk once round (for crossings that cannot walk with the greens), how much longer the all-red may wait for people still crossing (for a car still in the junction, twice that), and the walk's end when nobody starts across |
| `indicate` | `{ahead: 1200, within: 900, angle: 40}` | A car's turn signals: a turn is where its way bends more than `angle` degrees within `within` units, and it signals from `ahead` units before it |
| `looks` | `{head: null, bar: null, strip: null}` | Templates for a light's head, its stop bar and a crossing's walk strip, made by `place` (none drawn when null) |
| `seed` | 1 | The random choices (where, which trip) |

The Lobby's `mapLevel` makes one from a map's `agents` record when its `traffic` or `walkers` switch is on (see the
Lobby runtime's README).

## Cost

Measured in the engine preview on the city (Chromium, software canvas, 1280×800), 14 cars and 26 people, the people steering round each other:

| Per 60 Hz step | ms |
|---|---|
| The agents' own loop (sense through the grid, steer, lights and their looks, trips) | about 0.3 (p90 0.5) |
| Physics with them, the people's rigs animated (without them: 0.1) | about 2.8 |
| The light grid after physics at night | about 0.4 |

Drawing them is the renderer's cost, like any other entity. Passing cars' lamps are drawn as live lights and are not
baked into the light grid; a car that stops is baked once.

### Caller-owned cars

Use `driveRoute(entity, route, { speed, gap })` for one trip with the same signal,
lane and crosswalk rules as ambient traffic. The car stays outside the population
pool. Poll `state()` for progress and completion and call `release()` when done,
including on interruption. Manual motor input interrupts a trip.

### Joining the street

`join(name, handle, {wait, speed, seconds, from})` takes someone the caller made (`create`, or any spawn handle) into
the street life where they stand, out in the road too: still for `wait` seconds, then at `speed` for `seconds`, first
straight to the nearest pavement on a way that leads away from the point `from`, round any cars between (asked of the
spatial grid), and then on as anyone else of the profile, gone when far behind. False, and theirs still, when no way leads on.

### Road travel estimates

`agents.travelSeconds(route, { speed, signal_wait })` totals the time to travel
each span at its lane speed limit capped by the supplied vehicle speed in world
units per second. Each signal adds `signal_wait` seconds (default zero).
This is a planning estimate and does not sample live queues.
