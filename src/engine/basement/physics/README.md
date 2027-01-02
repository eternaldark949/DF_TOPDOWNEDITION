# Basement physics

A standalone, dependency-free 2D engine, developed separately before DF_TOPDOWNEDITION is migrated. This folder is the shareable package: implementation, API documentation, executable examples, tests and benchmarks.

**Version 0.3.0 — native migration capabilities.** Every game element is one `gameEntity` whose kind and parts are data, registered by construction. Directory-owned asset libraries supply definitions. The complete native runtime is now bundled into the playable game and owns the apartment scene. Other scenes retain legacy ownership. See the apartment cutover (game checkout: `docs/migration/cutovers/APARTMENT-CUTOVER.md`) and [implementation status and limits](docs/status.md).

```js
import { physicsSystem } from './index.mjs';

const physics = new physicsSystem();
const character = physics.createEntity({
    kind: 'character',
    name: 'Walker',
    position: [100, 100],
    collision_shape: { shape_type: 'circle', radius: 12 },
    movement: { max_speed: 150 }
});

character.motor.setMovement([1, 0]);
physics.updateState(); // one fixed step; normally called by the Lobby
console.log(character.body.getState());
```

Methods/classes use lower camel case; properties and packet keywords use snake_case. All positions are centres. Units are world units, seconds, kilograms and radians. Gameplay defines objects and sends intentions; the engine owns spatial membership and physical outcomes.

Rigs and keyframe animation are included in `physics.rigs`: lightweight joint hierarchies, clip blending, named anchors and native body attachments share the existing fixed step. See the [rig and animation API](docs/api-reference.md#rigs-and-animation). The controller's `getCycle(layer = 'base')` gives the active repeating clip ID and phase after any fade, or null.

## Documentation

- [Architecture and ownership](docs/architecture.md)
- [API reference and keywords](docs/api-reference.md)
- [Official entities and Directory assets](docs/entities.md)
- [Behavior, units, events and persistence](docs/behavior.md)
- [Practical examples](docs/examples.md)
- [Navigation: paths, roads and profiles](docs/navigation.md)
- [Game migration guide](docs/migration.md)
- [Implemented, proposed and deprecated APIs](docs/status.md)
- [Verification record](docs/verification.md)
- [Changelog](CHANGELOG.md)

## Run locally

Requires a current browser, or Node 20+ for CLI examples/tests. No install/build step or external package is required.

```sh
node --test src/engine/basement/physics/tests/*.test.mjs
node src/engine/basement/physics/examples/headless.mjs
node src/engine/basement/physics/benchmarks/spatial.mjs
node src/engine/basement/physics/benchmarks/navigation.mjs
node src/engine/basement/physics/benchmarks/grid.mjs
```

From this directory, `python3 -m http.server 8080` serves the [browser sandbox](examples/index.html) at `http://localhost:8080/examples/`. Serve modules over HTTP rather than opening the HTML through `file://`.

For another project, copy this entire directory and import `index.mjs`. The runtime uses standard ECMAScript modules and has no references to this game, its assets, DOM, audio, global configuration or rendering APIs. The examples and Node tests have their own explicit environment dependencies.

Inside a copied package directory, run `node --test tests/*.test.mjs`, `node examples/headless.mjs` and `node benchmarks/spatial.mjs`.

[Incremental spatial performance](docs/spatial-performance.md) covers pose/shape caching, entering/leaving cell updates, candidate invalidation, diagnostics and reproducible local benchmarks.

### Cruising

`physics.navigation.roads.cruiseRoute(start, {profile, recent, random})` takes a
`snapToLane` hit and returns a connected trip with points, lane spans and length
for `agents.driveRoute`, or null if no through route is available. Recent lane
ids lower the priority of a turn. Supply a unit-interval random source for tests.

### Vehicle brake state

After physics, `vehicle.motor.braking` reports whether the last motor step applied the brake or handbrake, including path-following controls. It starts false. Path followers hold the brake while the target speed is within 0.5 world units per second of zero and release it when the route permits acceleration.
