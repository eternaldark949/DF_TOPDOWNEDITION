# Game data

Dimensions Freelancer's content, as data the engine reads. Nothing here runs: every file is a Directory
library, registered at boot, and found by its qualified id (`library:local`). See
[READ-FIRST/ENGINE-ARCHITECTURE.md](../../../READ-FIRST/ENGINE-ARCHITECTURE.md), section 2, *The game*.

## One base per kind

What several records share is written once, never copied (her Lady Blackmark missed the headlights every other car
got because it was a copy). A record of the same kind as another `extends` it: a car type extends `traffic:car`, a
street lamp type `city:street_lamp_post`, the Hunter Alpha, the Demoness and Lilitu the `hunter` (her mirror the
Demoness) and the Gatling Gunner the `ganger`. A piece several records hold inside a list or a nested field is a
`part` resource that each `use`s, with its own fields over it (see the Directory README): the lamps' `street_light`,
`street_bulb` and colours (`lamp_amber`, `lamp_rose`, `lamp_violet`, and the landmarks' block colours `lamp_pink`, `lamp_cyan`, `lamp_blue`, `lamp_orange`, `lamp_red`); the four shops' `shop_upper_floor`,
`shop_window`, `shop_door`, `shop_sign` and `shop_bands`; the garments' shared parts (the hairs' `hair_scalp`, the
tops' shoulders, upper arms, forearms and torso layer, the skirts', gowns' and trousers' pelvis, thighs and shins, the
skirts' cloth and hem, the shoes' feet); two landmarks' colours shared with their grounds; the tables' service and
couches' sheen; the save screens' card label; the city's street rows (`sdc:street_row_pick`, the buildings a row may pick, was copied into all 216 rows) and each street building's looks (`arcade_looks`, `bakery_looks`, ...). Code never asks a record's name what it is: it reads a field
(`boss_when_last`, `no_execute`, `body`, `body_scale`, `tags`, `light_group`, `player:start`'s `map`).
`tests/one-base.test.mjs` holds it: no block of 240 bytes or more in two records, no id twice in a library, one
record written whole per enemy brain, every lamp's light a part, and no record id, map id or id prefix compared in
`src/game/mechanics` or `tools/preview`.

| Folder | What it holds |
|---|---|
| `maps/` | One library per map, named for it (`apt_949.json` is library `apt_949`). Its `map` resource is the whole map: size, setting, spawn, floors (drawing steps in map space), `wall_look` (with `facade`, the trim along every full-height wall, and `panels`, the windows (each with `drops`, the rain on its glass) and pictures that `wall_panels` hang), walls, `wall_panels` (the apartment's: its eight classic windows on full-height walls, lit at night, and four paintings, each under a brass picture lamp that lights it and the wall round it at night: its `lit_steps`); its `night.wall_light` (0.6) lets its lamps light the walls and doors that face them, its `views` (windows onto other maps, see the Basement views README: the veranda looks out onto the city's own Hotel Dr. below the Silver Queen, `sdc`'s stretch `[0, 2600, 5800, 1800]` seen from `[2900, 2700]` over the junction with West Ave, turned 180 degrees and drawn at 0.3 above the railing, sliding by 0.35 with the camera both ways, with the city's own cars driving it, so whatever the city's data or assets show there, it shows too), rooms, doors (each hinged or sliding door with the classic's `color` for its leaves: drawn with the engine's door look), exits (`triggers` with `role: 'transition'` and `data.target`; `data.arrive`, `[x, y]` or `[x, y, angle]`, is where she lands on the target when it has no exit back, as the Gauntlet's arenas to the city), placements, `height_view` (how high the camera's eye stands and how far walls lean: every interior `{eye: 600, lean: 1}`, the city `{eye: 3000, lean: 1}`, high enough that real heights still read from above, fixed so a building keeps its proportions at every zoom; a hero landmark leans harder by its `look.lean`), `audio` (its sound, see `readMapAudio` in the Basement's audio: `reverb`, per-room `rooms: {<room>: {reverb, floor}}`, the `floor` underfoot and `floors` areas, the `footsteps` table, `doors: {<door type>: {open, shut}}`, the sounds its sliding doors make (every map with sliding doors names them), and `music`: classic's tracks by map, by area in the city, and by the room their speakers are in), plus the game's own fields (`label`, `landmarks`, `windows` (classic's, on the maps whose windows are not yet `wall_panels`), `camera_bounds` (the camera's edge lock: by default the camera stays over the map's size; `{left, top, right, bottom}`, any of them, moves those edges, as the apartment's `top: -394` lets it look out over the veranda, and `false` takes the lock off that map; the settings' Camera Edge Lock takes it off every map), ...). Anything only that map uses (its textures, materials, rugs) sits in the same file. |
| `libraries/` | Libraries any map may use. `surfaces.json`: the plaster every map's walls are drawn in, and surfaces shared by maps: polished stone slabs (`stone_slabs`, recoloured by `stone`, `alt` and `seam`, sized by the pattern's `scale`) with obsidian and champagne flecks laid over them, honed marble (`marble_slabs`, by `tone`), herringbone parquet (`herringbone`, by `base` and `dark`) two-colour tiles (`checker`), and four laid patterns, each recoloured by its values and with a material that lays it: fan-arc cobbles (`cobble_fans`, material `fan_cobbles`), ring cobbles whose circles meet in eyes (`cobble_rings`, `ring_cobbles`), interlocking zigzag pavers (`zigzag_pavers`, `zigzag_paving`) with a red and slate-purple mix of them (`zigzag_pavers_mixed`, `zigzag_paving_mixed`) and a basketweave of them in red and purple squares, every edge a zigzag that locks into its neighbour (`zigzag_weave`, `zigzag_basketweave`) and long-plank herringbone (`plank_herringbone`, `herringbone_floor`, turned 45 degrees). `landmarks.json`: the city's landmarks, each one building entity (`engine:building`) made of components, a layer per storey band, its walls dressed by a `facade` (windows, spandrels, piers, bands) and its roofs as drawing steps. `silver_queen`: the Art Deco apartment block in pale silver stone (the tower, two wings and the glazed pavilion between them, the setback with its roof lawn and pool, the crown with its hexagon skylight, the SILVER QUEEN marquee, cypresses, urns and lantern piers), with `silver_queen_forecourt`, its plaza, steps, lawns and beds, placed with it at the classic's corner; its heights are the classic's design units, stood up by the template's `scale` [1, 1, 2], and it leans as the classic's hero did (`look.lean` 1.5); its look values recolour it, and `lit` and `lobby_lit` are the share of windows lit. The classic's tiered landmarks follow, generated by `landmark_kit.py` (kept with the project's tools) from the classic's plans and wall paint, their walls written as the Silver Queen's: bays and storeys with a window in each, a share of them lit (look values `lit`, `shop_lit`, `lobby_lit`, `frost_lit`, `facet_lit`), and only true one-offs (a door, a sign, a showroom) drawn as a panel in one bay of one face; each comes with `<id>_grounds`, the pavement dressing laid under it (`look.layer` -60), and leans as the classic's heroes did (`lean` 1.5): `cozy_cafe` (the brick corner house, its shop windows warm under two striped awnings, "Cozy Cafe" on the signboard, the hip roof with its chimney and skylights, the roof terrace's parasols and string lights), `torque_auto` (the graphite steel hall with its roll-up doors in hazard frames and glass entry, the sawtooth roof's north lights burning amber, the Torque board; the showroom wing with Lady behind its glass and her billboard) and `dr_yins` (the teal ward's ribbon windows over cyan LED lines, the glass lobby under DR. YIN'S CLINIC and its canopy, the cross on the roof; the frosted treatment wing, the pharmacy, the healing garden on its roof; frosted pylons). Moon City (`moon_city` and `moon_city_grounds`) is ETERNAL's design after their picture of the club, seen from above, and mirrored on the carpet's line. A round entrance (3.6 m radius, 12.8 m tall, a pink window two floors high over the glass doors) stands out of a square hall (21.2 m a side, four floors); a canopy at 80 % of its circumference, its top two floors up, carries the name inside a burning gold ring that passes through the two gold strips by the doors. Above the name is the canopy's jewel (`canopy_moon`): a gold crescent, its outline traced from ETERNAL's picture, with dark craters and lit cracks, a pink moon rising in its hollow, and star glints on its tips that fade in and out (layers with a `pulse`, apart from the still gold), under one soft gold light. The hall's front, sides and back have columns of six gold bars (one each side of the canopy, two square to each other on every corner), gold strips, and pink windows in the gaps, an arched one over a square one. The windows swell (`window_party` and `entrance_party`: layers with a `pulse` on clear walls, material `clear_wall`, laid over the hall's and the entrance's) and single panes of them glimmer in the dance floor's four colours (`moon_city_nightclub`'s `club_tile` lights: violet, lavender, rose, gold), each colour on its own period. The entrance's roof is a ring round a glass `skylight`, and under the glass hangs `moon_chandelier`, the same crescent in gold and amber points on two heights, some of them twinkling; the roof doors are in the plant rooms' street sides. Its roof lies inset in a border of five gold bars, with a deep pink light and gold pinpricks along it, a glowing purple-blue pool in the shape of the picture's crescent (its glints `pulse`), a round deck that completes the moon, four loungers, and plant rooms, coolers, ducts and two masts with red lights in mirrored blocks. In front, polished slabs end at a kerb with a gold line; below it a valet lane with two black Sovereigns, rope posts, and a valet stand each side with a valet (cast `valet_west`, `valet_east`), joined to Clinic Way by the city's `driveways`. The compound collision shape is the hall, the round entrance, the posts and the stands. The entrance and red carpet stay on the original axis. Its door mat leads to `moon_city_nightclub`. `double_nights` and `double_nights_grounds` are the Double Nights Hotel on Hotel Dr. (new, after ETERNAL's picture; "same sky, different stories"): eight floors, a round front (radius 320) whose side walls open 22° toward the back; `canopy_one` and `canopy_another` with their names on top, either side of the tall lobby window; planted iron balconies on every other floor; on the roof one night sky, plum on the One Night side and blue on the other, with the hotel's double crescent, two full moons planted in gold, violet and ruby flowers, a stained-glass skylight and amber lamps along the rim. The grounds are a wet black forecourt with the name in brass and a garden each side, its flower beds crescents. Small lights (flowers, bulbs, panes) have an `emits` strength of 0: they shine, and one bed or lamp among them lights what is round it. The ground floor has `cover: false`, or it lays the night over its own windows. A door under each canopy (`double_nights_one_door`, `double_nights_door`) leads to `hotel_lobby`, whose way out is always under Another Night, where cabs stop too; two `driveways` join the forecourt to Hotel Dr., in on the east and out on the west, past two black Sovereigns facing the way out; a doorman stands on the outer side of each (cast `doorman_one` in dark plum, `doorman_another` in midnight blue). `enni_cole` (with `enni_cole_grounds`), generated by `enni_cole.py`, and `neural_systems` (with `neural_systems_grounds`), generated by `neural_systems.py` (kept with them), are drawn the same way, at real size and mirrored on one axis, after the classic's two department stores and the plan pictures ETERNAL approved. `enni_cole`, beside Moon City on its street, its lot 45 by 37.5 m: the rose ashlar podium (38 by 25 m, 11.2 m, two storeys: a display window with gowns on stands under an upper window in every bay, bronze spandrels with a gilt grille, rose pilasters each with a pink uplight at its foot, an "Enni Cole" script panel near each end of the front), the glass storey set back 1.1 m on it to 18 m (black steel, amber light, mannequins), its roof a charcoal deck in a rose parapet with a pink neon line and bulbs round it and the gilded glass lantern over the atrium in its middle; the entrance pavilion out of the front's middle (15.6 m, the tall arch with its fanlight and glass doors, the name in script over it, sconces), the curved-glass showroom on it to 21 m (gold ribs fanning over its glass roof, the name across it), and the marquee laid flat on a canopy over the doors 5 m up; its grounds rose stone to the pavement, four steps, four cypresses in brass planters, the uplights' pink pools. Its door mat leads to `enni_cole_interior`. `neural_systems`, beside Dr. Yin's, its lot 30 by 36 m: the atrium at the back (26 by 13 m, pale stone vitrines 5.6 m tall with mannequins and crystals, lit after dark, sapphire glass cut into facets over them to 16.6 m, a share lit ice blue, the coping's blue lamp line, a blue neon line round its roof and the great crystal on it in three cuts, the top one glowing); the salon on the street (18 by 12 m, 10.6 m, the vitrines either side of the portal with its glass doors and the seal, NEURAL SYSTEMS on the fascia, NEURAL and SYSTEMS over the crystal inlay on its roof); a glass canopy over the portal with the sign laid flat on it; its grounds pale stone to the pavement, a dark walk with the seal set in it, two reflecting pools (`reflect`), four crystal lamps. Its door mat leads to `neural_sys_interior`. Each carries a `camera_out`. Each landmark's `data.map_mark` names its map icon (`map_ui:mark_<type>`: the Silver Queen home bases, Cozy Cafe restaurants, Torque Auto workshops, Dr. Yin's clinics, Neural Systems corporate, Moon City nightlife). Heights are the classic city's, in world units. A landmark's `data.camera_out` (`{zoom, reach, fade}`, landmark-view.mjs) draws the camera back near it so it and its sign fit a phone: within `reach` world units of its middle the player's zoom is kept at `zoom`, easing back to whole over the next `fade` (the Silver Queen 0.55 within 1500, fading over 1000; Moon City 0.6 within 1300, over 900). `sounds.json`: the game's sound, all data (`sound`, `reverb` and `footsteps` resources, played by the Basement's audio service): classic's sound effects (`shoot`, `explode`, `thunder`, `knock`, `ui`, `crit`, `flit`, `crunch`), its foley (`slash`, `cut`, `clink`), its door sounds (`door_creak`, `door_latch`, `door_thud`, `door_tink`, `door_whoosh`), the sliding doors' (`slide_<style>_open` and `slide_<style>_shut`, new in 180: `glass` for the apartment's veranda, `soft` for the hotel suite, `heavy` for the nightclub's suites, `spirit` for the House of Death; and four for Darklands, waiting for its maps: `puppet` for the Den of Dark Puppets, made to ring in `reverb_stone`, `malledost` for the Malledost mansion, in `reverb_hall`, `suburb` for the gated suburb's houses, in `reverb_room`, and `maker` for the Dark Maker's door, in `reverb_void`; each lands .35 s in, as the leaves do, and the Darklands ones go on sounding after it), its footsteps as each floor's own sound (`floor_hard`, `floor_marble`, `floor_wood`, `floor_metal`, `floor_carpet`, `floor_grass`, `floor_water`) and each shoe's (`shoe_heels`, `shoe_boots`, `shoe_sneakers`, `shoe_loafers`) joined in the `footsteps` table (carpet lets .35 of a shoe through, grass .5, a puddle none), and classic's rooms as reverb (`reverb_street`, `reverb_open`, `reverb_room`, `reverb_bathroom`, `reverb_hall`, `reverb_stone`, `reverb_cabin`, `reverb_void`, `reverb_valley`). `weather.json`: weather as particle systems (`particle_system`, physics moves them, their `look` draws them): `rain`, streaks (40 born a second per 100 x 100, about 9 in the air) falling from 240 to 400 high (5 to 8 m) at 1300 to 1700 a second, so they land in 0.15 to 0.3 s as classic's did, slanting down-right with the wind (`wind` [110, 110], classic's north-westerly), that take the colour of lights they pass and land in `rain_splash`, small rings that grow and fade; `tyre_spray`, drops a moving car's rear tyres throw back and up on a wet road (spray.mjs), thin lit streaks that land in `tyre_spray_splash` rings, both drawn at look layer -10 so they pass under the cars, and `wet_tyres` (`tyre_spray`), when and how much: from a wetness of .15 (rain now or its puddles), more from 120 to full at 900 a second, 70 drops a second from each rear tyre, up to 1.6 times that in heavier rain, each carrying .45 of the car's speed; and `snow`, flakes born 180 to 260 high that drift down over 3 to 6 s and shrink as they fall. Both heights are set for the city's camera (`height_view` eye 3000): born that high under it they lean out from the middle of the screen as they fall, as classic's rain spread 6 to 15% from the centre; lower under a higher eye they stop leaning and read as pinpricks (`tests/weather.test.mjs` checks every map with weather). What rain sounds like is its `sound` on `city_weather` (new in 180, quieter than classic's rain): `sounds:rain_bed` held, its level drifting by up to 22% and its brightness by 45% every 2.5 to 7 s, with `sounds:rain_tick` (a drop on a hard floor, 7 a second) and `sounds:rain_drip` (a drop in water, 1.6 a second) round her. What the weather leaves, as it lasts (`cover` on `city_weather`'s states): snow settles over 150 s of play at the normal intensity and goes over 240 s once it stops, puddles gather over 120 s and dry over 300 s. Its `weather_cover` resources: `snow_ground` (a dusting, `snow_dust`; drifts, `snow_drift`, that join up; then a whole white, `snow_full`, under which the lawn is not drawn), taken by the city's lawns, meadows, blooms, moss, loam and hedges; `snow_paving` (the dusting, then drifts that never quite join, for paths people walk), taken by its pavers, block paving, crossings, gravel, kerbs, pool rims and lots; `snow_tops` (laid over every walled part standing over a metre: roofs, ledges, trees, car roofs; its whole white `snow_full_tops` 0.9 opaque so a roof's lines still show); and `puddles` (small pools, `puddle_small`, then wide ones among them, `puddle_wide`), taken by asphalt, pavers, block paving, crossings and lots. Roads take no snow: traffic keeps them dark and wet. Their textures are `snow_dust_tile`, `snow_drift_tile`, `snow_full_tile`, `puddle_small_tile` and `puddle_wide_tile`. `time.json`: the world's clock (`world_clock`, `city_clock`), after the Python timeSystem and sky in `docs/engine-reference/`: a game minute every five seconds of play, starting at 23:00, its phases (`deep_night`, `dawn`, `morning`, `day`, `dusk`, `evening`, `night`) with how dark each is and its sky and sun colours; maps with `switches.day_night` (`sdc`) lay their night from it. `city.json`: the city's ground, for `sdc` and any street map: lot ground (`lot`), wet asphalt with cracks, oil stains, repairs and a wet sheen (`asphalt`) and its markings (`wheel_path`, `lane_dash`, `centre_line`, `road_edge`, `road_name`, and `paint_wear` laid over them to chip and fade the paint), pavers and kerbs (`pavers`, `pavers_mossy`, `kerb`, `kerb_face`, `kerb_lit`; a kerb is a floor step with a `thickness`), worn crossing stripes (`crossing_tile`, laid across a road by the pattern's `rotation`), lawns (`lawn`, `park_lawn`), block grounds (`loam`, `moss`, bloom clusters scattered over a lawn (`blooms_blood`, `_pink`, `_violet`, `_gold`, `_moon`), `paving_ivory`, `_slate`, `_rose`, `_terracotta`, `meadow_blood`, `_pink`, `_violet`, `_gold`, `_moon`, `hedge`), parks (`gravel`, `gravel_edge`, `park_hedge`, `pool_rim`, `pool_water`), and flat street furniture as objects (`manhole`, `kerb_drain`, `rain_pool`, `puddle_pink`, `puddle_cyan`, `puddle_gold`, `skid_marks`, `oil_stain`), and street lamps in four kinds, each amber, rose and violet (`street_lamp`, `street_lamp_crook`, `street_lamp_lantern`, `street_lamp_globe`, with `_rose` and `_violet`: see `sdc` below). Each material names its `surface.footstep`. |
| `libraries/` (grades) | `grades.json`: the game's look. `base` (`kind: effects`, `default: true`) is laid over every map but the city (`sdc`, `grade: false`, which has its own by day and night), after ETERNAL's reference pictures: an S-curve that sinks the blacks, more colour, a little crimson in the hue and a warm tint, a bloom only what is bright gives off, warm, and a soft violet-black vignette; the film grain stays the page's. A map's `grade` tunes it by type (`"grade": {"grade": {"exposure": 0.35}, "bloom": false}`) and still follows any change to the base; `false` switches it off. Tuned so far: `hotel_hallway`, `hotel_room`, `keepers_parlor`, `ollo_interior` and `van_interior` brighter, `apt_949`, `enni_cole_upper` and `ethereal_plane` held back (pale floors burned out), `moon_city_nightclub` a stronger bloom for its floor. |
| `libraries/` (cafe) | `cafe.json`: the Cozy Cafe's furniture, classic's own pieces at real heights, written by `tools/cozy-cafe.mjs` (run it, never edit the file): `chair` and `chair_sage` (bentwood), `round_table`, `booth_table`, `low_table` and `side_table` (laid with cups, a candle, a pastry, a bud vase; the round ones are varied by turning them), `booth`, `armchair`, and `window_bench_6` and `window_bench_3` (that many places long). Its counter and hearth: `counter` (till, tip jar, pastry case), `counter_side`, `back_bar` (the espresso machine, steaming, the grinder, the mugs on the wall) and `fireplace` (its fire two sets of flames on `pulse`). Its kitchen: `stove`, `sink`, `prep_table`, `jar_shelf` (the fridge is `kitchen:kitchen_fridge`). Round the room: `bookshelf`, `record_player` with the turning `record` and the `tone_arm` over it (entities of their own, at the record's spot), `plant` and `fern`, the chalkboard `easel`, and `string_lights_170`, `_250` and `_360` (that long, hung at a wall's foot, their bulbs over everything). The storeroom: `crate` (its `label` is a look value; `crate_cocoa`) and `flour_sacks`. Its windows are the map's `wall_panels`, their sky and the city's lights changing with the clock. What lies on a table shares two layers, so a laid table draws as cheaply as a bare one. |
| `libraries/` (apartment) | `apartment.json`: Apartment 949's furniture, classic's own pieces at real heights, written by `tools/silver-queen-flat.mjs` (run it, never edit the file). Lounge: `armchair`, `coffee_table`, `side_table` (with its lamp), `bookshelf`, `media_console`, `glass_fireplace`, `dining_set` (six seats), `piano_bench`, `plant`, `plant_tall`, `plant_small`; bar: `bar_stool`; bedroom: `bed_bench`, `chaise`, `wardrobe`, `vanity`, `vanity_stool`; bathroom: `bathtub`, `bath_vanity`, `towel_rail`; veranda: `lounger`, `bistro_set`, `telescope`, `planter`, `festoon` (the string lights along the railing, on the veranda's switch), `fire_bowl`. The piano and the shower are the House of Death's (`house:piano`, `house:shower`). |
| `libraries/` (house) | `house.json`: the House of Death's furniture, classic's own pieces at real heights, written by `tools/house-of-death.mjs` (run it, never edit the file): `candelabra`, `study_table` and `feast_table` (laid for ten), `chair`, `pew` and `pew_short` (they face north), `organ`, `altar`, `bookcase` and `bookcase_short`, `plinth` and `plinth_long`, `piano`, `column`, `fountain`, `statue`, `bust`, `coffin`, `reliquary` and `reliquary_ember`, the `offering_bowl` (`data.loot`, searched once a day), and in the house's own stone and wood `coffee_table`, `planter`, `dressing_table` and `shower`. What turns is an entity of its own, placed at the same spot: `crystal` over the altar, `hologram` over a plinth. Its portraits are the map's `wall_panels`. |
| `libraries/` (palace) | `palace.json`: the Demoness Palace's furniture, classic's own pieces at real heights, written by `tools/demoness-palace.mjs` (run it, never edit the file): `throne`, `pool`, `pillar`, `brazier`, `tribute` (`data.loot`, searched once a day), `fountain`, rose beds by size (`roses` 240 by 65, `roses_long`, `roses_short`, `roses_west`, `roses_east`), `bench` and `bench_short`, `altar`, `statue`, `embers`, `mirror`, `vanity`, `wardrobe`, `cage`; and what classic painted flat on the floor, standing: `sconce` (its wall runs along y at x = -8, the room towards +x), `ember_lamp` (set in the carpet's margins, walked over), `lantern` and `corner_stone`. What turns is an entity of its own, placed at the same spot: `petals` on the pool, `pillar_band`, the fountain's `jets`, `crystal` over the altar. |
| `libraries/` (hotel) | `hotel.json`: the Double Nights' furnishings above the lobby, new, for every floor and room to come. The hall's `runner` (a texture with the double moons woven in), `guest_door` and `suite_door` (scenery: a door's class is its look's `leaf`, `trim`, `line` and `plate`), `sconce`, `console` (`vase`, `bloom`), `moon_palm`, `service_cart`, `housekeeping_cart` (`towel`), `luggage_cart`, `room_tray`; `do_not_disturb` (a violet double-moon lamp by a door), and what a guest room has: `city_window` (Moon City by night), `crescent_rug`, `closet`, `minibar`, `moon_tub`, `vanity`. The `guest_room` door kind is a scenery door's opening twin; the `penthouse` door kind, oxblood and gold, opened as a lift's is, with the lit `threshold` behind it (the suite and the hall each have a side of it). The robots are cast records (`hotel_bellhop_unit`, `hotel_concierge_unit`, `hotel_silver_unit`, `hotel_gold_unit`, `hotel_rose_unit`) in the `wardrobe:android_head` every bald android wears (`metal`, `metal_light`, `metal_dark`, `glow` its eyes, `mark` the double moons on its crown: the metal's own shade for a robot of another house); a crowd's staff takes one by `cast`. The lobby's own pieces are classic's (`dn_*`), built up in layers by `tools/double-nights-lobby.mjs` (change them there): `rift_fountain`, `reception_desk`, `wingback`, `cocktail_table`, `float_chair` and `float_chaise` (they hang 12 off the floor over a gold light that breathes), and `lost_luggage` (`tags: ["lost_property"]`, searched once a day for classic's 25 to 80 PP). Its `chandelier` hangs over the crescents (look layer 11, 141 to 193 up, no body): openwork, so whoever is under it is seen, its lights swelling by `pulse`; the pool under it is the map's `lamp_0` and `soft_1`. A `portal` (a well of light in the floor, no body) and its three rings of arcs, `portal_ring_inner`, `_middle` and `_outer`, kinematic entities that turn by their `angular_velocity` at classic's speeds, lie at the spots `portal_west` and `portal_east`. `rift` turns the same way in `rift_fountain`'s glass column. `departures_board` stands over the check-in wall (its face just above the wall, which would hide it): nine places, three rows, moving up one every 6 s, each line and each flip of scrambled letters a layer with its own `pulse` window (change its places in the tool). `lift_dial` is the dial over each lift door, `lift_needle_a` to `_d` the lifts' needles: each ticks round its own floors, half a floor a tick, a `pulse` window each. `motto` is the hotel's motto as a hologram before the check-in wall. `hotel_lobby` places them where classic did (`furn_*`), with `furniture:velvet_settee`, `lamps:floor_lamp` and `moon_palm` for its sofas, lamps and palms; its guests sit in the lounges, on the floating seats and the chaises (the crowd's `seat` pool), and stand about when every seat is taken. |
| `libraries/` (lifts) | `lifts.json`: the Double Nights' lifts, new (classic only faded). `door` is the `elevator` door kind (black leaves lined in gold, `opens` when `asked`, 0.7 s); `car` the lit floor behind it, dark till its door parts (placed `with_door`, its look reads `$door_open`); `pocket_head` the wall over the hollow each leaf slides into. `boarding` is her pace: `front` and `inside` (how far before and past the door she stands), `walk_speed`, `open_share` (how far open before she steps in), `settle` (seconds inside before the doors shut on her, then the fade), `linger` (seconds the doors she gets off by stand open before they shut behind her), `stuck_seconds` and `give_up_seconds` (blocked, she leaves anyway). An exit names its lifts in `data.through` (`["door_0", "door_1"]`); the nearest one opens. The lobby has four and the ninth floor two, their sounds `elevator_open` and `elevator_shut`. |
| `libraries/` (the player) | `items.json` (library `items`): what she can carry, from the classic GAME_DB's items: money (`personics`, `scrap`, no stack limit), the seven weapons of classic's default loadout (`slot: weapon`), and the vending drinks (`bubble_tea`, `jean_soda`, `stellar_lemonade`, a stack of 9 each, with their classic price and the `status` each gives). Classic's two crafted weapons (`golden_child`, `golden_retribution`) and its five attachments (category `attachment`, each in a slot of its own, with an `attachment` block read by `src/game/mechanics/gear.mjs`: the Laser Sight's `laser` `{reach 300, color, width, alpha}`, the Mirror Blade's `mirror_blade`, the Bloodthirsty Muzzle's `gun_damage` 1.75, the Crimson Edge's `blade_damage` 1.5 and `bleed_stacks` 5, Vampiric Fists' `lifesteal` 0.15, `haymaker_lifesteal` 0.3 and `haymaker_bleed` `{dps 5, seconds 3}`), made at the workbench. `status.json` (library `status`): the drinks' effects (`neon_rush`, `jean_charm`, `stellar_rush`) with classic's labels, colours and modifiers (property names in snake_case: `speed`, `flit_distance`, `flit_cooldown`, `detection_range`) and `ends`, the words shown when one ends; `seconds` are world-clock seconds, classic's in-game minutes × 60. Stellar Lemonade's shield and halved health are classic hooks still to port with combat. `player.json` (library `player`): `start`, a `player_start` record (`map`, where a new game wakes: her apartment, `apt_949`; `scene`, the scene a new game plays once she is there, `scenes:new_game`; `health`, `max_health`, `items: [[id, count]]`, `equipped: {slot: id}`), classic's new game: full health, 100 PP and the loadout, nothing equipped. `downed`, a `player_downed` record read by `src/game/mechanics/downed.mjs` (classic's respawnPlayer): her death plays `fall` 1.2 s of her falling, `fade` 1 s to black with OFFLINE held `hold` 1.6 s, then she wakes at `map`'s `respawn` (`medbay_sw`, Dr. Yin's clinic, beside the recovery bed) whole, her stims refilled and her drinks' effects gone, under a warm amber with ONLINE for `online` 2.4 s that clears over `clear` 1.6 s; the HUD's `downed` veil (OFF in glowing red, ON in glowing blue, LINE in white) takes each stage as its class. `moves`, a `player_moves` record read by `src/game/mechanics/moves.mjs`: `sneak` (classic's sneak.js: `speed` 0.55 of her pace, `step_noise` 0.35, `visibility` 0.75), `flit` (`cost` 40, classic's; `capacity` 120 attunement refilling at `recharge` 20 a second (a flit back in 2 s), `distance` 120 px, `minimum` 24, `dodge` 0.25 s out of reach, heard within `noise` 160: made up, as classic's vitals defaults were not kept) and `booster` (classic's: `count` 4, `heal` 50). Read by `src/game/mechanics/player-state.mjs` and `game-flow.mjs`. `screens.json` holds the menus and HUD; besides the main menu, pause and its pages it has `main.story` (classic's story list), `pause.story` (the menu's Story/Missions page: the story's mission with its intel, the jobs on with Map and Abandon, who hands work out and the side content, from the UI values `story_page` and `contracts.page`), `job.offer` (a bounty's or a salvage job's offer card, `contracts.offer`), the HUD's `contract_job` readout (`contracts.hud`) and `pause.save` (New Save and every save to write over, from the UI value `saves.write_slots`; each row of it and of `pause.saves` is a `pick` button and a `delete` button). Ids are kept in saves: never rename one. |
| `libraries/` (the player) | `resonance.json` (library `resonance`): classic's progression.json, read by `src/game/mechanics/resonance.mjs`: `rules` (`resonance_rules`: `cap`, `level_cost`, `death_loss`, `respec_cost`, `post_cap_per_pp`, `screen` (the tuning screen), `kill` (the reward and its style multipliers), `trees`), three `resonance_tree` records (`flit`, `frame`, `arms`: `name`, `color`, `blurb`, `nodes`: `{id, name, unlock_level?, waiting?, ranks: [{text, effect}]}`) and one status effect per node rank (`<node>_<rank>`) with that rank's whole bonus. A node with `waiting` shows why and cannot be raised (Steady: her guns have no spread; Low Signature: gunshots are not heard by enemies yet); the next node in its tree opens without it. My calls: a kill pays half its max health (15 to 240; classic paid by enemy type), Afterimage is a noise at the flit's start, Grounded lowers the shove of hits (`poise`), Heavy Hands raises blunt damage only. `augments.json` (library `augments`): Dr. Yin's clinic, classic's AUGMENT_CATALOG (game-db/items.json): `clinic` (`kind: augment_clinic`, `max_equipped` 3, the nine on sale) and each `augment` (`name`, `desc`, `price` in PP, `slot`, `icon`, and its `effect`, the `<id>_fitted` status effect with no end held while fitted), read by `src/game/mechanics/augments.mjs`. Classic's numbers: Subdermal Mesh `armor` +0.2, Reflex Sync `fire_cooldown` ×0.8 (classic's code; its text said 25%), Phase Wire `flit_cooldown` ×0.7 and `flit_distance` ×1.3, Nanite Weave `regen` ×2, Vital Link `boosters` +2 and `crew_aura` ×1.75. Made up or changed where classic had no working effect here: Adrenal Surge (classic never read it) `car_top_speed` ×1.2 and `car_acceleration` ×1.15, as its text said; Neural Lock `aim_assist` 0.26 rad, a shot bent up to 15° toward the hostile nearest its line within classic's 350 px and 60° cone (classic steered rounds in flight); Echo Pulse `radar` 600, hostiles within 600 px as red dots on the mini map (classic drew a sweep overlay); Salvage Net `search_reach` ×2 (the new game has searches, not classic's walk-over pickups). `items.json` (library `items`): what she can carry, from the classic GAME_DB's items: money (`personics`, `scrap`, no stack limit), the seven weapons of classic's default loadout (`slot: weapon`), and the vending drinks (`bubble_tea`, `jean_soda`, `stellar_lemonade`, a stack of 9 each, with their classic price and the `status` each gives). Classic's two crafted weapons (`golden_child`, `golden_retribution`) and its five attachments (category `attachment`, each in a slot of its own, with an `attachment` block read by `src/game/mechanics/gear.mjs`: the Laser Sight's `laser` `{reach 300, color, width, alpha}`, the Mirror Blade's `mirror_blade`, the Bloodthirsty Muzzle's `gun_damage` 1.75, the Crimson Edge's `blade_damage` 1.5 and `bleed_stacks` 5, Vampiric Fists' `lifesteal` 0.15, `haymaker_lifesteal` 0.3 and `haymaker_bleed` `{dps 5, seconds 3}`), made at the workbench. `status.json` (library `status`): the drinks' effects (`neon_rush`, `jean_charm`, `stellar_rush`) with classic's labels, colours and modifiers (property names in snake_case: `speed`, `flit_distance`, `flit_cooldown`, `detection_range`) and `ends`, the words shown when one ends; `seconds` are world-clock seconds, classic's in-game minutes × 60. Stellar Lemonade's shield and halved health are classic hooks still to port with combat. `player.json` (library `player`): `start`, a `player_start` record (`map`, where a new game wakes: her apartment, `apt_949`; `scene`, the scene a new game plays once she is there, `scenes:new_game`; `health`, `max_health`, `items: [[id, count]]`, `equipped: {slot: id}`, `grants: [[id, count]]` (given on load to a save that lacks them: her gatling, added after saves existed), `max_attachments` (2, classic's: how many attachments she wears at once), `regen`: classic's ambient health regen, `amount` 5 HP every `every` 1 s once `after` 10 s have passed since she was last hit, REGEN_RATE, REGEN_INTERVAL and REGEN_DELAY_FRAMES in classic's config.js; her status effects' `regen` property changes the amount), classic's new game: full health, 100 PP and the loadout, nothing equipped. `moves`, a `player_moves` record read by `src/game/mechanics/moves.mjs`: `sneak` (classic's sneak.js: `speed` 0.55 of her pace, `step_noise` 0.35, `visibility` 0.75), `sprint` (`speed` 5 times her walk, 350 px/s, twice her full-stick jog of 175; `step_noise` 1.6: both made up, classic had no sprint), `flit` (`cost` 40, classic's; `follow_up` 0.6 s, the window in which Double Step's `flit_follow_up` halves a second flit's cost, classic's; `capacity` 120 attunement refilling at `recharge` 20 a second (a flit back in 2 s), `distance` 120 px, `minimum` 24, `dodge` 0.25 s out of reach, heard within `noise` 160: made up, as classic's vitals defaults were not kept) and `booster` (classic's: `count` 4, `heal` 50). Read by `src/game/mechanics/player-state.mjs` and `game-flow.mjs`. `screens.json` holds the menus and HUD; besides the main menu, pause and its pages it has `main.story` (classic's story list), `pause.story` (the menu's Story/Missions page: the story's mission with its intel, the jobs on with Map and Abandon, who hands work out and the side content, from the UI values `story_page` and `contracts.page`), `job.offer` (a bounty's or a salvage job's offer card, `contracts.offer`), the HUD's `contract_job` readout (`contracts.hud`) and `pause.save` (New Save and every save to write over, from the UI value `saves.write_slots`; each row of it and of `pause.saves` is a `pick` button and a `delete` button). Ids are kept in saves: never rename one. |
| `libraries/` (the player) | `player.json`'s `stealth` (`kind: stealth`, read by `src/game/mechanics/stealth.mjs`, classic's calculatePlayerVisibility): how well she is seen where she stands, worked out at most every `every` 0.1 s: one less the dark (the map's night tint's alpha at the strength it is laid, thinned where its rooms thin it) times `dark` 1.3, plus each light on her, as much as it lifts the dark there, times `lamp` 0.8 (point lights: lamps, a shot's flash, a round going by), `beam` 0.9 (headlights) or `area` 0.6 (strips), and the light grid's glow (lit windows, neon, glowing machines) times `glow` 0.6, held between 0 and 1. A light's own `shows` (a street lamp's 1.9, on `city:street_light`, 1 when left out) scales its share: the city's night grade draws a lamp's pool wider than it lifts the dark. A light with no shadow outline counts only with nothing solid between at `chest` 40 high, up to where it stands on the ground; what carries it (a lamp's post) does not block it within `mount` 50 of there. Under `hidden_below` 0.3 (with her crouch's scale) she is hidden: the HIDDEN meter shows on the HUD (the word, a bar and n%, in a dotted violet pill in Feminine), out of sight to eyes without night vision. |
| `tests/` | `maps.test.mjs`: every classic map has its file, every file validates, every map builds, and the apartment draws. `audio.test.mjs`: every sound, reverb and footstep table reads, every map's audio names a reverb, floors the table knows, its own rooms and tracks that are in `assets/audio`, and every classic track plays somewhere. `wardrobe.test.mjs`: every classic cosmetic is in the catalog with its name and price, each does one thing, and every ready one dresses the preview walker and draws. `screens.test.mjs`: no screen CSS sizes to the viewport (`vw`, `vh`): screens use `cqw` / `cqh` of the UI root, so a menu fits a phone's browser with its bars showing. |

## Loading a map

```js
const registry = createEngineRegistry({ libraries: [...shared, ...maps] });
const map = new mapInstance(physics, mapDefinition(registry, 'apt_949:map'), {
    door_kinds: doorKindsOf(registry),
    make_object: (record, at, overrides) => objectPacket(registry, record, at, overrides)
});
```

## Where each map stands

All 21 classic maps are here, generated once from `reference/classic/game-db/places.json`. From now on the files
are the source; edit them, not the classic data.

`hotel_hallway` is ours, not classic's: the Double Nights' ninth floor, between the lobby's lifts and the penthouse (classic went
straight up to the suite). A hall 2000 by 900 in three rooms: the lifts, the hall with ten numbered doors, plainer at the lift end
and grander toward the penthouse, and the penthouse landing. Room 905 opens on `hotel_room`, 900 by 800, a crescent-class guest room with a bath; the other doors are scenery yet. A new map of ours is named in `OURS` (`tests/maps.test.mjs`).

`silver_queen_lobby` is ours too, 1000 by 900: the Silver Queen's lobby, in its front's Art Deco (`libraries/silver_queen.json` is what stands
in it: the desk, planters, the lounge's table and rug). Anyone may walk in; two lifts of the hotel's kind go up to 949 for whoever has it.
`ashgrove_lobby` is ours as well, 1240 by 880, written with its furnishings (`libraries/ashgrove.json`) by `tools/ashgrove-lobby.mjs` (run
`tools/ashgrove.mjs`): oak chevrons and panels under brick, a hearth beneath the building's lion, the lion again in the floor, leather settees,
the leasing desk (Rowan) with the plans of homes to let behind it, mailboxes and two lifts to `ashgrove_unit`.

`ashgrove_unit` is the flat up there, 1360 by 980, by `tools/ashgrove-unit.mjs` (the same run): a home like 949 (`home`), turned about as it is, its
carved bay at the top over the city's own Foundry Rd (a view, `covered` where the bay's floor stands over it). Built in: window seats, hearth,
bookcases, radiators, wardrobe, a green kitchen of 949's fittings, bath. The sky in its windows, the lobby's and 949's follows the clock
(`wall_look.values` and `night_values`). The rest is bare floor for what she brings. Not hers at the start.
A door may lead two ways: a transition's `data.also` is `{target, label, arrive?, unit?}`, offered beside its own (E and X, or two buttons),
and `unit` on either names the home it is for (`home:residences`, mechanics/residences.mjs). So the street door offers the lobby to all and
Home to her, and her own door the lobby or the street. A way marked for a unit she has not is told, and refused, even before that unit's map exists. Someone behind a counter has a cast `talk_reach` of their own.

- Floor art done, as textures, materials, floor steps (grouped, so a room's inlays are one entity) and rug objects:
  `apt_949`, `hotel_suite`, `hotel_lobby`, `church_boss`, `medbay_sw`, `moon_city_nightclub`, `cozy_cafe_interior`,
  `house_of_death`, `enni_cole_interior`, `enni_cole_upper`, `demoness_palace`, `neural_sys_interior`, `auto_shop`,
  `biggs_arena`, `keepers_hill`, `keepers_parlor`, `van_interior`. `ethereal_plane` had no classic floor art and has a new
  one: pearl and blush, mist, a bloom of translucent petals, drifting petals and sparkle, pearl walls. The apartment's bar cart is placed
  (`examples:bar_cart`, the engine's example library, until the game's furniture catalog exists). What moves (the
  hill's clouds and flowers, the road under the van, glows) is not floor art and is still to be built.
- Moon City's walls take its lamps' light at night (`night.wall_light` 0.6, as the apartment's): the stress test for lamps on walls, with its 224 lights.
- Moon City's light show (`moon_city_nightclub`'s lights `club_*`, written by `club_show.py`, kept with the project's tools):
  classic's club lights as animated map lights on the music's beat. The dance floor's 110 tiles (`club_tile_<i>_<j>`) are
  `show` lights round the floor's middle, a new pattern every 8 beats (ripple, wave, checker, pinwheel) in classic's
  violet, lavender, rose and gold, coloured light lying on the floor under the dancers (`ground: -100`, the floors' layer), each a square of one colour (`round` 0, flat `glow_stops`) so it is one plain fill a frame; `club_floor_kick` lets the floor through the dark on each kick and
  `club_floor_wash` washes it in the bar's colour; three `sweep` beams from the rig (`club_beam_<b>`, `length` 620), 36
  mirror-ball specks orbiting the ball (`club_speck_<i>`, dark outside the hall), twelve stage LEDs stepping a colour each
  beat, and an uplight on the kick round each pole. The floor's painted tiles are dark glass now (the show lights them),
  and the club's night has classic's bloom. A map light's `animation` fields are in the map builder's `declaredLight`.
- Street lamps (`city:street_lamp*`): each lamp's pool is classic's: its cut a hot middle falling off fast
  (`LAMP_POOL_HOLE`), its colour the lamp's hot white at the middle, its glass colour out to a quarter of the reach and gone
  by two thirds, at .42, so the dark comes back between lamps. A glow stop may name a look value (`"$lamp_glass"`) and
  give its alpha third (`[0.1, "$lamp_glass", 0.85]`). The city's night (`sdc`) blooms bright sources after grading (threshold 0.4, strength 1.8, radius 12).
  Cars use paired headlight and rear lamp parts. The rear lamps have glow but zero light intensity to avoid revealing a stealth target.
  Their `reflect` weight and the headlight lamp's weight drive the wet ground streaks in `tools/preview/wet-lamps.mjs`.
  They follow tyre spray wetness and night amount. The beam and underglow do not cast duplicate streaks.
- Lamp-lit interiors: every interior the classic lit with lamps or soft lights (all but `ethereal_plane`) has `switches.lighting`,
  its classic dark as its `night` (the classic's tint at its ambient darkness: `22, 10, 48` at .95 unless the map set its own,
  so `demoness_palace` is a deep wine at .88 and `neural_sys_interior` a navy at .5) and the classic's lamps and soft lights as
  its `lights`: each lamp (`lamp_<i>`) a pool from 10 out to its reach stopped by the walls (`shadows: 'static'`), its colour
  added at .08 through white, colour, colour, nothing; each soft light (`soft_<i>`) a shadowless point or rounded strip that
  lifts the dark by its intensity and adds its colour at .22 of it; candles and flickering lights say `animation: flicker`,
  which the engine animates (a few percent at its rate, each light in its own phase). Rooms with a `fill` (the apartment's) keep no darker than it, and outdoor rooms
  (the veranda, the suite's balcony) follow the clock's dark. Written by `port_classic_lights.py` (kept with the project's
  tools) from the classic layouts as they stood before the cut. Still to port: the classic's per-map glow passes
  (chandeliers, candle flames, the palace's sconces' glass), which come with each map's furniture and
  glowing art (the House of Death's and the Demoness Palace's rooms are lit through, `fill` .5, until their switches are off).
- Glowing art (`emits`, lit by the light grid): `moon_city_nightclub` has its dance floor's lit tiles in violet and pink,
  its five spotlight rings and a string of warm and pink bulbs along the bar's front, with `switches.light_grid` on at
  16-unit cells. The other maps' signs, lit windows, the ethereal plane's petals and the city's neon are still to be marked;
  the city's signs and windows come with its buildings.
- `sdc` (Southern Dimensions City) carries its layout as data, exported once from the classic city's seeded generator and grown
  2.5 times about its origin by `sdc_scale.py` (kept with the project's tools) so it is at real size against people: 33000
  across (660 m), lanes 3 m, a block about 58 m, pavements 2 m on an ordinary street (three people abreast) and 3.75 m downtown: along the three-lane boulevards (Crimson Blvd, Gridlock Ln, Southern Pkwy, Velvet and Meridian Ave), round the central blocks between Velvet and Meridian, and round a landmark's block (the blocks grow to meet a narrow pavement, the crossings at its ends 2.5 m wide, laid by `narrow_pavements.py` kept with the project's tools); small things laid on the ground (manholes, drains,
  puddles) move with it but keep their size, and its walkers' and cars' distances (`agents`: `near`, `far`, `gone`, `trip`,
  the counts, a car's `gap` and `spacing` and speed, a walker's `spread`) grew with it, then were drawn in so street life
  stays round the player (`near` 900, `far` 1900, `gone` 3200, a trip 700 to 4500 long, 50 people and 24 moving cars).
  Each walker goes at its own pace between 64 and 80 a second, about the player's 70, and 1.5 times that on a crossing
  (`speed` [64, 80], `crossing` 1.5), as classic's walkers went 3.2 to 4 px a tick against the player's 3.5 and half
  again on a crossing; the range round the player's pace is ours.
  Its ordinary two-lane-a-side streets park at the kerb (a road's `parking: true`, its `lanes` then 1 a side, laid once by
  `parking.mjs` kept with the project's tools): the kerb lane's dashes become a solid `road_edge` line with a tick between
  each 6 m bay, bays stop 5 m short of a junction and skip the landmarks' frontages, and about six bays in ten hold a
  parked sedan, SUV or sports car (placements of the traffic templates in the `agents` profiles' paints, facing the
  traffic beside them); the boulevards keep every lane moving. Her own car is one more car placement, the last
  (`traffic:lady_blackmark`, `authored_id` and `data.car_id` `blackmark`, `data.permanent`: a tool that lays the bays
  again keeps it). `streets`
  (each road's outline, lanes, lane width and `stops`, its centre line with the normal at each point, and its
  `speed_limit` by the kind of street: the three-lane boulevards 640 a second (about 46 km/h), the two-lane cuts and
  diagonals 480 (35 km/h), the parked side streets 400 (29 km/h) and the narrow bends 300 (22 km/h), with `turn_speed`
  200 (14 km/h) through a turn; the junctions), `blocks`
  (blocks, parks, the graveyard), `pavements`, `crosswalks` and the park `pools`. Its floor is drawn from `city.json` the classic
  way: each block's grounds (moss over loam, scattered blooms and flower meadows where the block's noise runs high, running-bond
  courts and a paved apron round each building, rain pools, a kerbside hedge), the parks (hedge border, gravel walk round a moon
  pool, beds, benches, the name at the north gate), roads with their markings and names, junctions, crossings, pavements and a
  raised kerb wherever a pavement meets a road. Its street lamps are `city.json`'s, four kinds, each in the city's three lamp colours (`<kind>` amber, `<kind>_rose`, `<kind>_violet`; a new colour is a template that `extends` the kind with its own look values `lamp`, `lamp_glass` and `lamp_hot`): `street_lamp` (with `street_lamp_rose`, `street_lamp_violet`), the classic's twin hex lanterns on a scrolled crossarm over an iron post on a fluted foot with its brass ring, lanterns at 5.1 m, the post 5.6 m, each head 50 cm across (the crook's too, as the square lantern's is); `street_lamp_crook`, the classic's shepherd's crook, one lantern hung 1 m out over the kerb from a straight arm (its local +y turned toward the road), 4.7 m up; `street_lamp_lantern`, one square lantern under a pyramid roof on a fluted post, after ETERNAL's lamp render, its glass 4 to 4.7 m; and `street_lamp_globe`, a glass globe on a plain post, after ETERNAL's photo of the street from above, 4.4 m up. Each lantern's glass is its one glowing step (`emits`, so the light grid, the reflections and the night's shines read it), drawn live at night under its frame (ribs, cap, roof, finial) in a still layer in the glass's plane; each lamp carries one still point light for its pool on the pavement (reach 575) and, on each lantern, a light too small to light anything that carries its `glare` star (the star alone, `fog: 0`). Few layers, as each is a packet a frame: the foot and the walled shaft (`cover: false`, too thin to hold the night back over its pool), the arm (its bar `emits` at the least strength, so the night is cut out over it and it reads as iron against its pool), the glass and its frame. They stand on both pavements of every straight road, 50 out from the kerb (28 on a 2 m pavement, at its edge out of the walkers' way) every 1250 (25 m) or so, clear of the junctions, and a twin off each corner of every square junction, as the classic laid them. Colours as the classic's: violet on both pavements of the avenues (West, East, Velvet, Meridian and Skyline Ave) and round their junctions, as the classic's West Ave burns; on the other streets amber on the north or west pavement and rose on the other; and round each landmark's block its colour, as the classic's setLandmarkLampColors and setBlockLampColors burned them (`<kind>_pink`, `_cyan`, `_blue`, `_orange`, `_red`, each extending its kind, recoloured in place by the project tools' `lamp_block_colours.py`): the Silver Queen's violet, Moon City's hot pink (#ff00aa), Dr. Yin's cyan and Neural Systems' blue (their shared block split halfway between them), Biggs Park's orange and the scrapyard's red. Kinds: the avenues and the corners keep the twin; a pavement along a park takes the crook (the classic's park lamp); every other stretch of street between two junctions takes the lantern, the globe or the twin in turn, so neighbouring blocks differ and one stretch reads as one (706 placements, written by the street lamp generator kept with the project's tools). `switches.light_grid` is on. Its day (`day.effects`) is sunlight: exposure .7 stops, contrast .77 (which lifts the asphalt's blacks), saturation 1.26, a warm
  tint and a golden bloom, going out as the night comes in. Its night, after ETERNAL's renders, is a violet dark (`rgba(26,7,40,.7)`; the alpha is
  what stealth reads, so a recolour keeps it at .7), a violet grade on the dark alone (`night.grade`: hue .14, tint .3), then on the whole picture ETERNAL's own recipe, which paints no red but takes green away: a magenta filter (`tint` `#ee8cee` .55, tint up and temperature down in one), so what is grey goes violet and amber light slides to orange and red; contrast 1.46 and saturation 1.42, which hold the red of a lamp's edge and drop its green and blue, and sink the shadows; exposure .46 to bring what is lit back up; then a `rolloff` (lift .52, core .24) so the hottest light pales, and a neutral `soft` bloom. So red shows only where something is red or warmly lit. (The `shadows` effect sinks the darks too, but cost nearly a tenth more of a frame here than contrast does.) Then a vignette and the lamps' glare stars. `switches.day_night` lays that night from the world's clock (`time:city_clock`) and `switches.weather` takes the world's weather (`weather:city_weather`: rain at the start, or snow or clear, at an intensity), falling over the camera's view. `switches.traffic` and `switches.walkers` bring its streets to life from its `agents` record: sedans, SUVs and sports cars (`traffic:sedan`, `traffic:suv`, `traffic:sports`, in the classic brands' paints) and people on foot (the engine's humanoid, dressed from the map's `street_wardrobe`: one of twenty outfits, a head of hair and a skin from `cosmetics:catalog`, with a hat for three in ten, sunglasses or jewellery for about a third and patterned tights for one in eight; the street outfits picked more often than the evening ones), the junctions' lights cycling one way in at a time (`signals`: a green up to 8 seconds, time for about five cars, ending after 2 once nobody waits on it, and passing over ways nobody waits on), people crossing with the greens that send no car over their crossing. Its first entrance is the Silver Queen's (`silver_queen_door`, to `apt_949`), on the forecourt's carpet under the marquee, where The game's look is off here (`grade: false`): the city has its own by day and night.
  "Silver Queen" lies in violet neon script on the marquee's roof as the classic laid it. The landmarks from `landmark_kit.py` stand on their blocks at the classic's corners (the Cozy Cafe and Torque Auto on Crimson Blvd, Dr. Yin's and Neural Systems on Commerce Blvd), each with its door mat into its interior (`cozy_cafe_door` to `cozy_cafe_interior`, `torque_auto_door` to `auto_shop`, `dr_yins_door` to `medbay_sw`, `neural_systems_door` to `neural_sys_interior`) on the walkable approach. Every map with exits shows them as
  the classic's glowing mats with their labels (`markers: {transition: {label: true}}`), pulsing, and a deeper purple while someone stands on one. Its other
  buildings, trees and props are next. Its `driveways` (see the maps README) are the Double Nights' and Moon City's valet lane's two, off Clinic Way: in at the east end, out at the west, since that side of the street drives west. The way in at each has a `through`, so passing cars call in at the door now and then, and one is sent when nobody has for a minute. Its streets are lined as the classic's were (`rows`): the hand-laid parade on Hotel Dr.,
  then every street front of every ordinary block filled from `street.json` by the classic's weights and a seed per side
  (627 buildings). A row leaves out any building whose footprint would stand on a road, a junction, a pavement or a
  crossing, curved and diagonal ones too (`rowPlacements` asks the map's streets), where the classic stood 27 on them. The
  landmarks keep their heights and grow 2.5 times across with their blocks (template `scale` [2.5, 2.5, 1]; the Silver
  Queen [2.5, 2.5, 2]), their door mats staying on their doorsteps. The landmark blocks, the parks and the reserved block are left for their own buildings.
- No classic floor painter, so flat colours for now: `ollo_test`, `ollo_interior`.
- Furniture for every map but the apartment is next. The scene-only maps (`keepers_hill`, `keepers_parlor`,
  `van_interior`) have no walls, as in the classic game.
- `libraries/foliage.json`: the city's trees, generated by `foliage_kit.py` (kept with the project's tools). Each tree is a
  trunk low (a `kind: part`, `trunk_<height>_<radius>`, with a root flare on its own flat layer) and its canopy in scalloped
  layers high up, so it leans like a roof; the canopy material `canopy` takes `weather:snow_tops`. Kinds: `oak`, `plane`,
  `willow` (a curtain of strands with walls down to 1.4 m), `pine`, `bush`, and glowing ones whose crowns `emits` light
  (`glow_oak_`, `glow_plane_`, `glow_willow_` and `glow_street_plane_` + `pink`, `gold`, `orange`, `auburn`, `lavender`).
  Street trees (`street_plane`, `street_oak`, `glow_street_plane`) are 0.55 of a park tree, one flat canopy layer with no
  walls and a bare trunk, to keep them cheap. `tree_pit` and `tree_pit_long` are fenced pits in the pavement (charcoal
  soil, mulch, ivy, a low rail), flat at look layer -60. The city's trees are map placements (`maps/sdc.json`), planted by
  `plant_city.py` (kept with the project's tools): street trees every 380 along straight pavements, clear of doors (150),
  lamps (100), junctions and crossings, more of them glowing near the club; parks as classic's parkLayout. Trees glow
  through the night only as placements: the light grid bakes placements, not objects made at runtime.
- `libraries/street.json`: the city's generic shops (arcade, bakery, florist, boutique, lounge) and apartment houses
  (brownstone, deco, terrace, loft), the classic's street variants, generated by `street_kit.py` (kept with the project's
  tools) from components, facades, sloped layers and look values; their tones, awnings and names are the rows' `looks`.
  Their look `lean` is 1.6, as the classic leaned its street buildings harder than the city so their fronts read from the road.
  The apartment houses' `data.delivery_door` (`[x, y]` in the building's own frame, before its front door on the pavement)
  makes each a drop-off for Amber Delivery (`jobs.json`); no shop has one.
- `libraries/landmarks.json` (Biggs): Biggs Amusement Park on Ashgrove St (block_12_8), after classic's, at the city's 2.5 times its size:
  `biggs_park` is the striped big top under its star lantern, the entrance with the marquee lying on its roof (its bulbs chase
  on two `pulse` layers), two ticket booths and the carnival lamps; `biggs_park_grounds` its paving and carpet, over the whole lot;
  `biggs_wheel` the Ferris wheel behind it. The door `biggs_park_door` leads into `biggs_arena`. The wheel is a `machine`
  (`data.machine`: `{skeleton, clips, clip, reach}`, run by `src/game/mechanics/machines.mjs`): its `biggs_wheel_rig` is one axle
  joint whose `pitch` turns, the rim and spokes joints riding it, and a joint a gondola that turns back as far, so it hangs level.
  An angle goes the short way between two keys, so a whole turn is keyed in quarters. A long bone is cut into short ones, each
  at its own height, so it leans true. Ours: the canvas rises to its lantern (classic's was flat), the walls are of a height people
  fit under, and the axle stands at 740 (classic 600), so the lowest gondola clears the ground.
- `libraries/cozy-cup.json`: the Cozy Cafe's roof sign, a coffee cup tucked up in bed with CC on its blanket, from ETERNAL's
  drawing, written by `tools/cozy-cup.mjs` (run it after a change there; never edit the file by hand). The outlines are the
  sketch's own, traced in its pixels; the cup lies on its side, so its round is built of six layers, the blanket's hem and the
  drawing's pencil lines climbing over it. `sign` stands at the cafe's own spot on the map, its heights starting at the roof (349).
  It glows, or the city's night grade would turn it crimson, and so its layers set `cover` false: cutting each out of
  the night cost more than drawing them. It is scenery: nothing collides with it.
- `libraries/jjs.json`: JJ's, the lemonade and coffee bar on Crimson Blvd (block_2_6, between the Cozy Cafe and Torque Auto),
  ours, written by `tools/jjs.mjs` (run it after a change there; never edit the file by hand). Classic only had its billboard, whose
  gold, orange and auburn these are. `building` is one storey under a roof meant to be read from above: five stripes run in, round a
  glowing lemon slice with a four-pointed star and out again, framing the name, drawn as strokes; an awning with bulbs that run round
  its edge, and three tables under lemon slices. What glows is kept in layers of its own, apart from the still art, and the stripes
  glow because the city's night grade turns unlit amber crimson. `grounds` is its terrace, placed at the same spot. No door yet: it
  gets one with its interior.
- `libraries/ashgrove.json`: the Ashgrove, the mansion block on Foundry Rd (block_14_8), after classic's, written by
  `tools/ashgrove.mjs` (run it after a change there; never edit the file by hand). `building` is a seven-floor pale brick
  tower between two four-floor wings under slate attics, a carved teal bay out of its front, oriels, roof terraces under
  festoon lights; `grounds` its flagstones, hedges and green lamps, placed at the same spot. Real floors of 3 m: classic's
  note counts 14 and 8 but its art draws 7 and 4, and at 14 the crown would be off a phone's screen. Its look `lean` is 2, as
  classic leaned it harder than the street. Ours: the cupola set back so the bay shows, the lion laid large in the bay's roof
  (the carved one on its wall is a sliver from above), and the canopy with the name. Its `camera_out` is .6: at .5 the wider
  view, not the building, cost a third more at night. A row of houses fills the block
  behind it on Ashgrove St, as classic's did.
- `libraries/suburb.json`: the houses of Darklands' gated suburb, after classic's draft `SuburbHouse`, written by
  `tools/suburb-houses.mjs` (run it after a change there; never edit the file by hand) and waiting for their map. `house`
  (garage on the east) and `house_west` stand at real size: 12 by 8.4 m with two 2.8 m storeys, the ridge 9.2 m up, a front
  door 2.1 m high, a 6 by 6.6 m garage and a porch 2.5 m deep she can walk onto between its posts. Clapboard on brick, white
  trim, black shutters, and (new) a steep gable with a pointed window over the door, a pointed fanlight and iron finials. Each stands on its lot,
  `house_lot` or `house_lot_west`, 22 by 23.6 m, placed at the same spot and turn: grass gone long, the cracked drive, the walk,
  the porch's boards. `house_looks` are eight houses in classic's four paints (ash, sage, blue, cream): look values name
  the windows by where they hang (`[x, y]` in the house's frame) as `lit_low`, `lit_up`, `tv_up` (a television's blue),
  `boarded_low` and `boarded_up`, with `attic_lit`, `fanlight` and `porch_light` 0 to 1. Look `lean` is 1.6, as the city's houses.
  `porch_house` is ETERNAL's own house, after their 3D model: a brick storey under a plaster one, a long near-black roof, a
  porch round the front and both sides (lattice band, slim posts on a brick wall, a brick pediment), a red door, wide windows
  blazing below and one cold white one above. `porch_house_tower` (an eight-sided corner tower, the porch wrapping one side)
  and `porch_house_narrow` (its gable to the street, a tall attic window) are new shapes from the same parts, and `barn` is the
  red one from the same scene. `porch_paint` holds four paints (theirs, plum, pale, soot). The porch roof hides the lit front
  from above, so their `lights` throw it out: a warm pool on the grass before each window in `wide_lit` as built (`window_light`),
  the door's red (`door_light`), the cold window's on the porch roof (`cold_light`), each 0 to 1 in the look, as are `door_lit`,
  `tower_low`, `tower_up`, `tower_top` and `attic_lit`; darken a house by its windows' lists and its lights together. Each stands
  on its `<id>_lot`, 25.6 by 26.8 m, a grass rise drawn in light (the ground is flat). `ember_night` is Darklands' night, which a
  map takes as `"night": {"use": "suburb:ember_night"}` with `city:street_lamp_lantern_orange` lamps.
- `libraries/jobs.json`: work she is paid for. `amber` (`kind: delivery_job`, checked by `readDeliveryJob` and read by
  `src/game/mechanics/deliveries.mjs`) is Amber Delivery, after classic's deliveries and its driver app: `map` (where the doors are),
  `giver` (who hands the jobs out, Barista Ren), `near_metres` (the least distance to a drop-off), `pay` (`base` 70 + `per_metre`
  0.14, give or take `spread` 25 PP), `express_pay` 1.5, `eta` (road travel including `signal_wait` 6 seconds per light,
  multiplied by `standard_buffer` 1.4 or `express_buffer` 1.15, plus `standard_seconds` 40 or `express_seconds` 30
  for pickup and handoff. Without a route, estimate travel at `metres_per_second` 6 over direct distance), `tip` (`share` 0.3 of the pay, down to `slowest` 0.2 when late and `care_least` 0.25 of it for a wrecked box,
  `spread` 0.15, `premium` 1.5: classic's), `box` (a crash at `from_speed` and over costs `least` + `per_speed` a unit/s over it,
  at most `most`; a warning below `warn_below`, the resident remarks below `rattle_below`), `meet` (the resident appears within
  `appear`, comes to meet her within `approach` up to `reach` from the door, takes the box within `hand`; the car hint within
  `hint`; gone `leave_after` s after), `unlock_after` 5 runs for the app, `orders` 3 on its board kept `board_seconds` 150,
  `ping_seconds` [90, 200] between pings online, `text_seconds` 60 for Ren's texted job, `premium` (`cost` 1200 PP, `orders`
  4), and `lines` (what Ren and the residents say: `offer`, `again`, `app`, `busy`, `thanks`, `late`, `rattle`). Distances in
  `meet` and `box` are world units; times are seconds of play.
  `bounty` and `salvage` (`kind: contract`, checked by `readContract` and read by `src/game/mechanics/missions.mjs`) are
  classic's bounties and Anavia's salvage ops: `name`, `giver` (a cast id: the Bartender, Anavia), `brand` and `icon` (the card and
  the HUD), `title` (with `{name}`, one of `names`: classic's marks and op names), `map`, `near_metres` 150 (the least distance to
  the spot), `offset` (world units out from the door the spot stands: 60, 80), `appear` 1100 (how near she comes before the
  targets come in), `unlock` (null, or `{flag, at_least, notice}`: salvage waits for `missions.bounties` 5 and says classic's
  "ANAVIA HAS NOTICED YOUR WORK. VISIT HER."), `counts` (the flag a finished job adds to), `targets` (`[{enemy, count, health,
  weapons, ring, spread, named}]`: ranges `[least, most]`; `ring` the distance from the spot, `spread` the angle each side of the
  door's way out, so they stand on the street side; `named` puts the job's name on it), `crate` (null, or `{object, reach}`: salvage's is
  `pickups:salvage_crate`, classic's black crate with a gold rim and SCRAP across it, picked up within 45),
  `pay` (`money` and `scrap` ranges), `lines` (`offer`, `busy`, `locked`, `taken`, `done`, and with a crate `cleared` and
  `collected`) and `steps` (the HUD's line for `travel`, `fight` and `crate`, reading `{name}`, `{address}`, `{left}`). Classic's
  numbers: a bounty's mark 200 health, 200 to 399 PP and 15 to 25 scrap, its gun one of five; a salvage job's 3 to 5 guards of
  120 to 179 health, 50 to 100 PP and 30 to 50 scrap. Made up: `near_metres`, `offset`, `appear`, the rings and spreads, and the
  Bartender's two extra offer lines.
  Each job record's `banner` is its name on the mission banner, classic's words: `Hunt: {name}`, `Salvage: {name}` and
  Amber's `Deliver to: {address}`. `banner` (`kind: mission_banner`, checked by `readMissionBanner` and read by
  `src/game/mechanics/mission-banners.mjs`) is classic's band across the top of the screen: `seconds` 5 on screen (classic's),
  `gap` 0.35 before the next comes in after one goes out (mine), `return_delay` 0.8 before a job's banner shows in progress back
  on its map (classic's), and `states`, the word under the name for `new`, `progress`, `completed` and `failed`. The state is
  also the band's class: its colours are the HUD's CSS in `screens.json` (the `mission_banner` item).
- `libraries/story.json` (library `story`): the story's parts as the pause menu's Story/Missions page lists them
  (`kind: story_part`, checked by `readStoryPart`, read by `missions.mjs`): `part`, `name`, `chapters: [{name, missions:
  [{name, desc, location, location_desc, target, time, side: [{name, desc}]}]}]`, from classic's game-db/story.json parts.
  Display only: the steps a mission runs through are still classic's. The Sanctum's `desc` is mine; classic had none.
  They and the landmarks stand at real size against people (50 units a metre, a person 1.75 m): the generators draw them at
  the classic's sizes and `stand_up.py` (kept with them) stands each up so a storey is 3 m (150; the classic's 13 design
  units), widening its facade's bays, windows and doors so they keep a window's and a door's proportions (a door about 1 m
  by 2.1 to 2.6 m), and their footprints grown 2.5 times with the city (a shop 625 by 500, an apartment house 750 by 625). Shops stand 9 to 12 m, apartment rows 17 to 20 m, the arcades
  23 m, the Silver Queen 45 m. What stands on a pavement or a forecourt (planters, urns, cypresses, bistro tables, tyres,
  hedges) rises to its own real height instead, and the street lamps' posts stand 5.6 m with their lanterns at 5.1 m.
  So that real heights still read from above, the city's `height_view.eye` is 3000 (60 m up) instead of 700.
- `libraries/wardrobe.json`: what people wear, as `garment` resources the humanoid puts on with `wear`, and the preview
  walker (`preview_walker`, the engine's humanoid on this library's `humanoid_skeleton`, which adds the ponytail's joints) and
  its combat clips, among them the poses the hands reach a carried weapon in (`reach_hip_r`, `reach_back`, `reach_hip_l`,
  `reach_belt`, each found by putting the hand on the spot the weapon rides at) the knuckles' `knuckle_guard`, the unarmed `unarmed_guard` (shoulders turned 0.4 with the boxer's hips, the head back against them; the unarmed combo's punches start and end in it), and `die_back`, a body going down (classic's `die` pose, made up for the 3D rig: a jolt back from the hit, the knees go and it lies on its back in 0.65 s, arms flung out past its head, head lolled, about 83 long and nothing above 9 high; the preview's enemies fall through it, facing the killing hit, their gun dropped beside the right hand) and the Gatling Gunner's `gatling_hold` and `gatling_aim` (both hands: the right on the grip at the right hip, the left over the top of the gun 13 px ahead, the shoulders turned 0.3, leaning 1.5 px in to aim); the stances the legs stand in (`stance_boxing`, a light bounce on the balls of the feet, `stance_pistol`, `stance_rifle`, `stance_sniper`, `stance_blade`, `stance_braced`, a heavy weapon's wide stance on bent knees: the pelvis and legs only, each foot fitted to where it stands); each strike's lower body, played added over the legs with it (`<strike>_hips`: the hips turning 0.6 of the torso's turn, the weight shifting half as far as the torso, the foot on the side the hips turn toward the front pivoting with them, and the heavy slashes lunging onto the lead foot); `shot_kick`, a shot's push back through the torso and hips; and `carry_sway`, a gun's swing as she walks with it at the ready (not aiming or shooting): the torso turning ±0.09 rad with her steps and bobbing on each footfall, the head turning back so it keeps facing ahead, added over the hold on the walk's clock, full at 110 px/s and less as she slows. Garments built so far are the Street Sorcerer's, the Glam Goddess's and classic's tops and bottoms (below), the Sorcerer's split by slot: `sleeved_crop` (top: torso, shoulders,
  arms), `pencil_skirt` (bottom: pelvis, thighs, bare shins), `heels` (shoes: feet) and `hair_ponytail` (hair: the head and a
  six-segment tail on a physical chain). Each slot's colours have one set of names, so any top reads `$top` and `$top_seam`,
  any bottom `$bottom` and `$bottom_seam`, shoes `$shoes` and `$shoes_sheen`, hair `$hair`, `$hair_sheen` and `$hair_tie`.
  Bare skin a garment shows (arms, shins, the head) is edged with the body's `$outline` at `$outline_width`, like the body's own parts.
  `ruffle_top` (top) is the first garment drawn from a new design rather than classic: an off-shoulder top with a ruffled
  band over the bust (each lobe covered in its own space, `$bust_x`/`$bust_y` scaled by `$bust_forward`/`$bust_radius`), a
  frill round the torso and puffed sleeves, the shoulders and arms bare. `ruffle_gown` (bottom) goes under it: a floor-length
  gown seen from above as its hem on the floor (beaded like the top's frill, `$bottom_shade` with faint folds), the bell
  halfway up and the hips on top (the hem 12 cm deep, so it stands over the shoes and covers them), the thighs and shins inside it in the gown's fabric so a stride pushes the skirt out, and a
  sweep train: a `cloth` of 16 points (4 across, 4 back, the front row anchored under the back of the hem, threads `slack`,
  `settle` 5, `collide`, so it piles against walls) drawn through the cloth with `mesh` steps (its fill, its beaded edge and two folds). It reads `$bottom`,
  `$bottom_shade` and `$bottom_seam`.
  The tops are classic's nine, built by `tops_kit.py` (kept with the project's tools) from how classic drew each, all the
  same seven parts (torso, shoulder caps, upper arms, forearms): `sports_bra` (the Sorcerer's crop with bare arms),
  `tshirt` (short sleeves: the caps and upper arms in the top), `crop_top` (a band with a skin opening low on the back),
  `halter` (after ETERNAL's sketch rather than classic's ring: a panel over each cup crossing to the far side of the neck, the left over the right, joined by a band behind the neck, the back and sides bare), `off_shoulder` (strapless), `slip` (straps, its two thin straps over the
  shoulders), `corset` (a band laced at the back in `$top_trim`), `track_jacket` (long sleeves striped in `$top_trim`, a
  ring collar) and `coat` (the padded torso, `$top_inner` showing at the neck, lapels, a turned-up collar behind the head,
  padded caps and a hem of two `cloth` panels from the hips, `coat_hem`, 32 points in 8 strands of 4, split at the back
  vent, drawn with `mesh`). A top that bares the shoulders keeps the body's own skin parts for its arms. Each reads the
  body's banded or padded torso (`$torso_straps`, `$torso_band`, `$torso_strapless`, `$torso_padded`) and draws its bust
  as a darker disc over each lobe (`$bust_x`, `$bust_y`, `$bust_radius`; nothing on a body without one). Where classic
  drew a piece a shade darker than the top, it is the top's colour under a thin black wash.
  The bottoms are classic's eleven more, built by `bottoms_kit.py` (kept with the project's tools), each the pelvis,
  thighs and shins: `pants`, `leggings` (a sheen down each leg), `joggers` (a `$bottom_trim` stripe down each thigh, dark
  cuffs at the ankles) and `cargo` (a pocket on each thigh) in the bottom's colour to the ankle; `skirt`, `slip_skirt`
  and `ball_gown`, circle skirts: a `cloth` hem of 16 strands round the hips (radius 10.5, the ball gown's 16, each strand
  3 px out) and a valley point between each two, so the hem is fluted, shaded in bands from the hips (darkest at the hem, as
  classic's gradient), with folds, the hips (`$pelvis_skirt`) over it; `long_skirt`, `mermaid`
  and `slit_gown`, a `cloth` hem of 8 strands from one front side round the back to the other, the gown filled in from
  the hips (`$pelvis_gown`) out to it in one piece that moves with the hem (so it never pulls away from the body) and darker toward the hem, open at the front where the legs step through; and `pleated_skirt`, 16 pleats on a `cloth` hem (every other one deep, and in `$bottom_stripe` where a
  cosmetic gives it), beaded with `$bottom_trim` round the hem and a dark waistband. The skirts leave the legs bare,
  the trousers and the ball gown cover them, the shins darker than the thighs as classic drew them; the long gowns
  draw their fabric over them (`$thigh_gown`, `$calf_gown`), one shade, wide from the middle of the hips down to the
  ankle, so a stride draws a fold of the gown out ahead and behind with no gap to the body. A skirt's cloth drags less
  and springs back harder than the gown's train (`damping` 1.5, `settle` 20), so it swings and bells out but stays round
  the hips.
  Batch three, by `shoes_kit.py` (kept with the project's tools), the shoes, legwear and thigh bands. A shoe (slot `shoes`)
  is the foot: classic's foot outline fitted onto the engine's smaller foot and grown out a little, in `$shoes` under a black
  wash of classic's darkening: `sneakers` (a white sole round it, `$shoes_sole`, and a lace line), `loafers` and `shoes`
  (classic's old name for them: a glint at the toe), `boots` (a shaft from the ankle 0.45 of the way up the shin) and
  `thigh_heels` (a pointed pump, a shaft up the whole shin and the lower 0.6 of the thigh, `grow` 0.3 past the leg, a darker
  welt round its top). The thigh heels' finish is look values (written by the cosmetics kit from classic's `finishes`):
  `$shoes_shade`, `$shoes_welt` and `$shoes_pump` (black washes), `$shoes_shine` (the pump's glint), `$shoes_gloss` (a soft
  highlight along each shaft), velvet's nap (`$shoes_nap_dark`, `$shoes_nap_light`, `$shoes_nap_deep`, a gradient across
  the shaft) and stardust's flecks (`$shoes_fleck`, `$shoes_fleck_blue`, the texture `boot_flecks`), each clear where the
  finish has none. Legwear (slot `legwear`) is `hose_<style>`: tights to the toes, or stockings (`hose_stripe`,
  `hose_pointelle`) from 0.2 of the way down the thigh under a welt or a scrunched cuff; its knit is painted inside the leg
  (a group `clip`ped to the leg grown 0.15): a sheer `$hose` darker toward the edges, and its pattern in bands across
  the leg or a texture repeated along it (`hose_net_*`, `hose_argyle_*`, `hose_pointelle_*`, `hose_heart_lace_*`,
  `hose_heart_net_*`, `hose_deco_*`, one for the thigh and one for the calf, recoloured by `$hose`, `$hose_accent`,
  `$hose_accent2` and, through the pointelle's eyelets, `$skin`). `thigh_bands` (slot `leg_bands`) is a band round each
  thigh above the knee, `$bands` edged in `$bands_trim`. They stack over the legs by height: the skin's legs (top 4 cm at
  the thigh, 2 cm at the shin), legwear 0.1 cm over, every bottom's covered legs 0.2 cm over (so trousers hide the
  legwear), a boot 0.3 cm and the bands 0.4 cm.
  The wigs (slot `hair`), generated by `hair_kit.py` (kept with the project's tools) from classic's hair: `hair_afro`,
  `hair_curls`, `hair_long`, `hair_demon_dancer`, `hair_short` and `hair_braids`, each the head (skin and ears, as the
  ponytail's) with its crown over it, a part of its own (`crown`, as the ponytail's and the body's own hair, so a raised hood hides it) (`$hair` under classic's finish: a little darker toward its edge, strands swept back
  or out from a part, a sheen band toward the face) and a `cloth` named `hair` riding the head joint. The hair is drawn as
  one piece: what hangs below the crown shares one opaque paint fixed to the head, `$hair_deep` in the crown's shadow
  just past its edge and back to `$hair` a few units on, and a bouncy style's lobes and crown share one paint darkening
  toward the cloud's edge, so nothing shows a seam where it overlaps. Long hair falls back about as wide as the head
  (classic fanned it out, 0.35 of its roots' spread; here 0.15). Long hair, the
  demon dancer's tendrils and the braids are strands of it (a root anchored, the rest falling down her back,
  `fall` [-900, 0], held only loosely to their rest shape: an eighth of classic's settle), drawn under the crown (component `hair`) as tapered strokes with fibres beside each lock; the tendrils
  `wiggle`; the braids' plaits ride between two vertices. Where a tendril or a braid leaves the head, a tuft in `$hair` (a wedge riding its root and the next
  vertex or two, with a few hair lines) runs over the crown's edge so the lock grows out of it. The afro's lobes, the curls' ring and the short cut's back
  ruffles each ride a vertex of their own, so they bounce; their lobes are textured with `hair_coil` (22 coils scattered over 12 units,
  so no grid shows) and `hair_fiber` (`$dark`, `$mid`). A wig's finish reads `$hair_dark`, `$hair_shade`, `$hair_deep`,
  `$hair_mid`, `$hair_lift` and `$hair_shine`, the shades classic took from its colour (see the cosmetics below).
  Batch five, by `accessories_kit.py` (kept with the project's tools): the hats (slot `hat`, a part `hat` on the head
  over the crown and under nothing): `wide_brim` (`$hat`, its crown `$hat_crown`, edged `$hat_edge`; 0.62 of classic's size
  and centred, so her shoulders and stride show, with two `$hat_ribbon` tails and a `$hat_feather` feather in its band, a
  cloth named `hat` on the head that trails, falls back and swings out on turns; the feather's quill is tied to a brace so
  it bends and springs back), `beret` (slouched to her left), `cap` (its brim under a
  black wash, a seam and a `$hat_trim` button), `beanie` (ribbed, a folded band in `$hat_trim` at the front), `hood_up`
  (its back, `hood_back`, under the head, and the hood round the face over it; it `hides` the `crown`, so short hair is
  hidden and long hair spills out below, as classic), `headband` (a band over the brow, knotted behind) and `tiara` (gold
  spikes round the brow, a `$hat_trim` stone). The jewelry, each in a slot of its own so all four are worn together:
  `hoops` (`earrings`, under the head, seen edge-on from above), `sunglasses` (`glasses`, over the hair, under a hat),
  `necklace` (`necklace`, on the torso round where the head sits, its drop at the front) and `bangles` (`wrists`, two
  bands round each forearm near the hand, the far half shaded). Their stones and glints (the tiara's stone, the drop, a
  glint on each hoop and bangle, the lenses' shine) `emit` a small glow, so they shine through the night. The Demoness's own
  pieces: `demoness_horns` (slot `horns`: two long blades arcing out past the shoulders and back, `$horns_tip` silver),
  `demoness_hair` (slicked back into one braid, a `cloth` of 25 points on the head: eight rows of three and the tip, a `$silver`
  blade), `demoness_coat` (slot `top`: a sleeved leather coat with a tall `$collar`, trimmed in `$piping`), `demoness_tails` (slot
  `train`: the coat's four pointed tails, a `cloth` of 28 points, the outer two in `$lining`) and `demoness_wings` (slot `wings`, on the
  torso under the body: small, ragged and folded, always shown); the hunters' `ember_eyes` (slot `eyes`: two ember dots at the front of the
  head, each in a soft halo, glowing `#ff5a28`). Lilitu's own
  pieces: `lilitu_gown` (slot `top`: a strapless bodice, collar, shoulders and back bare, `$gold` chains over them), `lilitu_horns` (classic's
  `brow_horns` and a gold-banded pair curving out past the shoulders), `lilitu_hair` (parted, six loose locks, a `cloth` of 78
  points on the head: each lock two rows of points and its tip, drawn as one `curve` through them), `lilitu_train` (slot `train`: two pointed
  blades split below the back, a `cloth` of 22 points, `$train` edged in `$train_edge`) and `lilitu_wings` (classic's wings, drawn only while
  the body's `wings_out` is set, at its look's `wings_spread`: three panels a side, the leading edge at `wings_turn` and those behind it at
  `wings_mid` and `wings_rear`, which trail it). `crimson_train`
  (slot `train`): classic's five chains dragging from the back of the hips, a `cloth` of 25 points (each chain 4 segments
  where classic had 6, so it costs about 0.4 ms a step; it `collide`s, so it piles against walls), drawn through it in
  `$train` under classic's washes, with a seam down the second and fourth chain, over the skirt's waist as classic laid it.
  A garment is named for its classic type (a wig is `hair_<type>`, hosiery `hose_<style>`). Garments draw on the body's
  numbers (`$torso`, `$pelvis`, the torso outline already shaped by the bust, the bust's `$bust_x`, `$bust_y`, `$bust_radius`, `$deltoid`, limb radii such as `$thigh` with `$thigh_belly`, and `$foot` to size shoes), so
  they fit any body. The preview walker is `engine:body_female` (its template's `body` asset).
- `libraries/weapons.json`, penetrating rounds (`src/game/mechanics/penetration.mjs`, classic's collision-system.js
  `penetrating`): Sara's and the SR-86's data have `penetrating` `{count 12, door_loss 0.5}`: a round goes on through up
  to 12 walls, doors and bodies, each struck once, and a door takes half of what it has left (classic's `p.damage *=
  0.5`); a wall or a body takes nothing. Classic's had no limit but its range.
- `libraries/weapons.json`, the gatlings' molten barrels (`src/game/mechanics/barrel-heat.mjs`, classic's
  gatling-gunner.js drawHeat and _drawBarrels): the `gatling_gunner` drawing's six barrels sit round a cylinder (radius 8)
  at the look values `barrel_y_<n>` and its other `barrel_*` values (drawn back to front, the near ones lit brighter), so
  they turn as classic's did; over them an orange glow, three strips over each barrel (classic's deep red, orange and
  white-hot gradients with their glints, added) and a white-hot tip, their alphas `heat_<n>_<stage>`, `heat_glow`,
  `heat_radius` and `heat_tip` (all from `gunValues(heat, turn)`; cold and unturned in `gatling_body`, the template all three gatlings extend: it holds all they share, each its own `label`, `damage` and what sets it apart; the wardens' extends the Gunner's). All have `barrel_spin` `{speed 19.2, spin_up 43.2, spin_down 14.4}` (classic's `_barrelSpeed`: 0.32 rad a frame,
  up 0.012 and down 0.004 a frame): the Gunner's and the wardens' wind up as they line up a shot and spin while they fire, hers while the
  trigger is held, all running down slowly after (classic's personas' stood still). The Gunner's and the wardens' have `barrel_heat`
  `{rise 1.11, cool 0.42}` a second (classic's 0.0185 and 0.007 a frame): it heats while it fires and cools after, in hand
  and on the floor once it falls (classic drew no heat on the dead: my call). Her own `gatling` (item `items:gatling`, in the
  catalog, her loadout and, by the player start's `grants`, every older save) is the same gun, faster (`fire_interval` 0.08,
  `damage` 7: made up) with `overheat` `{per_shot 0.03, cool 0.45, delay 0.25, resume 0}`: each shot adds 3%, it cools at 45% a
  second once 0.25 s have passed since the last; full, it is overheated and will not fire until it has cooled to 0 (made up;
  classic's player had no gatling). It must wind up before it fires (`src/game/mechanics/wind-up.mjs`, made up): `wind_up`
  `{ready 0.6, slow 0.35, ramp_in 0.1, ramp_out 0.3, settle 0.15}`: from still it fires once its barrels reach `ready` of their
  full speed (0.27 s of the game), time slowed to `slow` meanwhile (the scope's), eased in and out over `ramp_in` and `ramp_out`
  real seconds; still turning that fast from the last burst it fires at once. Meanwhile she braces in `brace_clip`
  `gatling_windup` (added over the aim: weight back, shoulders shaking with the barrels), out of it over `settle` s. Its barrels whine as they turn (made up): `barrel_whine` `{hum "sounds:gatling_whine", low 0.2, firing 0.85}`,
  a hum whose pitch climbs from `low` of its root to all of it with the barrels' speed, louder and brighter as it goes, at `firing` of its level under the shots, and falls as they run down. The HUD's `overheat` bar shows it while it is in hand.
- `libraries/weapons.json`: the classic's twelve weapons, each a `drawing` and a template (`weapons:<id>`) whose `data` has
  its label, fire interval, muzzle, effect, trail and hold (its family), `stability` (its kind in the `stability` record of the same library: `kinds` each `{per_use, free, delay, recover, sway, power}`, the share a shot or swing takes, how much may go before it tells, seconds before it comes back and how much a second, radians astray and the damage multiplier with none left; `fists` the kind bare hands are; the numbers are made up; an `overheat` gun has none; a pair of blades, `maiden_kukris`, tires a hand at a time), `lifesteal` (the share of a blade's cut she heals), `bane` `{nature: times}` (how much harder it strikes an enemy of that `nature`, a field of the enemy records: hunters and all who extend them are `demon`), `two_hands: true` when it takes both of hers (the long guns, the gatlings, Blood Pact: the HUD's `equip_hands` panel joins its two slots for it), and how the engine's `carrier` handles it: `hold_clip` (the clip it is held in drawn, over the joints the clip moves: `pistol_hold`, `rifle_hold`, `sniper_hold`, the Gatling Gunner's `gatling_hold`, the blades' `slash_guard` and `heavy_slash_guard`, the knuckles' `knuckle_guard`, a boxing guard: body turned, left fist forward at chin height, right fist at the chin), `aim_clip` (the guns: the clip it is aimed in), `hold_fade` and `aim_fade` (the snipers: 0.2 s into the hold, 0.25 s into the aim; 0.12 s when left out), `sway` (true for the guns: carried at the ready while walking it swings with the steps), `strike_ease` (the knuckles: 0.06 s, a punch easing in from the guard and back), `combo` (optional: the punches thrown in turn, each `{clip, hand, trail}`, `hand` `l` or `r` for the fist the trail follows and `trail` `hook` for the wider one, starting over after `combo_reset` s without one; the knuckles throw the unarmed jab, jab, cross, hook and uppercut), `stance` (the clip its legs stand in while it is in hand, through the humanoid's `stand`: `stance_pistol` for the pistols, Golden Child and the EMP Blaster, `stance_braced` for the Gatling Gunner, `stance_rifle`, `stance_sniper`, `stance_blade` for the kukri and Blood Pact, `stance_boxing` for the knuckles), `kick` (optional, px: how far a shot rocks the body back, the `shot_kick` clip at `kick / 3` of its weight; the rifle 1.2, the SR-86 2.2, the Sara 2.6, the Gatling Gunner 0.6, none for the pistols), and `holster`: where it is carried, a place in `carry`
  (`kind: carry`; a place's `second` is the place her second weapon rides in when the one in hand has its own; which also names the strikes' lower-body suffix `_hips`, the `shot_kick` clip, full at 3 px (every gun kicks, as classic's did: a gun's `kick`, the FP-X 1.4, Golden Child and the EMP Blaster 0.8, Anavia's pistol and the gangers' 0.6, the rifle 1.2, the snipers 2.2 and 2.6, the Gatlings 0.6; a gun's optional `push` overrides the shove its rounds carry, see `knockback`), and the walk's `carry_sway`, full at 110 px/s, fading over 0.2 s and off for 0.3 s after a shot). Each place (`hip_r`: the pistols, Golden Child and the EMP Blaster in a holster on the right hip;
  `back`: the rifle, the snipers, the Gatling Gunner and Blood Pact slung across the back, drawn over the right shoulder;
  `hip_l`: the kukri sheathed on the side of the left hip, its blade straight back, drawn across the body; `belt`: the knuckles, one at each hip)
  gives `hands` (which hand takes each piece, `r` or `l`), `spots` (one per hand: `attach` options on the person, a rig
  anchor, `at`, `rotation` and `elevation`), `reach` (the clip the hands reach it in) and `reach_time` and `draw_time` in
  seconds (reaching it; bringing it up into its hold, and letting the arms go back to the walk when it is put away).
  How each one hurts, from classic's gear stats (`reference/classic/game-db/items.json`): `damage` (what a round or a strike
  takes off, through the engine's damage system: the FP-X 35, the Anavia 8, the rifle 12, the Sara 100, the SR-86 65, Golden
  Child 18, the ganger's pistol 10 (classic's `kinds.ganger.gun`), the kukri 28, Blood Pact 45, the knuckles 16; the Gatling
  Gunner 8 and the EMP Blaster 8 are made up, classic gave them none), and for the melee weapons `damage_kind` (`cut` for the
  blades, `blunt` for the knuckles), `reach` (px from her edge) and `arc` (radians ahead: the kukri 38 and 1.5, Blood Pact 76
  and 2.1, the knuckles 30 and 1.2), `wound` (`{kind, dps, seconds}` a hit leaves: the kukri bleeds 6 a second for 3 s,
  Blood Pact 8), `crit_chance` (Blood Pact 0.2; without one, the hit feedback's 0.1; a crit doubles the hit), and `haymaker_every` and `haymaker` (the
  knuckles: every third punch lands 2.5 times as hard), and the knuckles' `knuckles` block (read by
  `src/game/mechanics/knuckles.mjs`, classic's knuckles.js KNUCKLES): a haymaker shoves `haymaker_push` 3 times as hard,
  staggers for `stagger` 0.5 s (`boss_stagger` 0.3 on a boss, then not again for `boss_resist` 1.5 s), and a body it drives
  into a wall or a prop within `slam_seconds` 0.45 takes `slam` 0.5 of the hit again; a punch steps her in up to
  `step_max` 16 px (classic's blade STEP_MAX) toward someone within `step_reach` 46 px ahead. Rounds carry the damage of
  the gun that fired them, and a gun's `wound` too: Golden Child's orbs (`wound` `{kind: burn, dps 48, seconds 2, stack 4}`
  and `sticks`, classic's sticky orbs: `dotDamage` 8 every sixth of a second for 12 ticks, up to `maxOrbs` 4) burn on
  what they hit, a stack an orb, each drawn stuck where it struck (src/game/mechanics/gear.mjs).
  `bane` `{nature: times}`: how much harder a weapon lands on one of that `nature` (an enemy record's): the maiden's kukris
  on a `demon`, Blood Pact on an `angel` (no enemy is one yet).
- `luminary` (kind `torch`, read by `src/game/mechanics/torch.mjs`, every field told there): the Luminary Torch
  (ETERNAL's design; its numbers made up here). `carry` and `beam` are light records, `fuel` shares of it a second, `eyes` what
  the beam does to a demon looking into it, `boss` how a boss only winces. Its item (`items:luminary_torch`) goes in the
  `support` slot. An enemy's `glare` is how many times as long that kind stands it (an alpha's 2.5); a template whose data says
  `kindles` (the palace's brazier) refills it while lit, and can be set flaring (`combat:flare`, read by flares.mjs). What
  light does to a demon's face is `combat:eye_scorch` (scorch.mjs). Lilitu's `duel` `snuff_every`, `snuff_tell` and `snuff_reach` are
  her putting the torch out, in her second phase only.
- Hot Coffee (`items:hot_coffee`, `status:adrenaline`) stacks to five cups, each `speed` × 1.1, `fire_cooldown` × 0.94 (her
  shots and swings come faster), `strain` × 1.25 (how fast her hands tire) and `slide` + 0.07 s (how far her steps lag, drift.mjs); a placement's `station: "coffee"` sells it (the Cozy Cafe's side counter).
  A stacking status with a `full` line is refused, and the item kept, once it is at `max_stacks`.
- A status's `choices` (`[{id, status, text}]`) are what she picks from as she uses its item (the `mix` screen): the picked one's
  `status` runs beside it until it ends. Bubble Fever's are `bubble_trail` and `bubble_shield`, whose numbers are `combat:bubble_fever`
  (bubble-fever.mjs tells every field). Its `pearls` turn every round of hers into `weapons:pearl`: the `projectile`, colours and trail
  they take, and `bounces`, the walls one comes off (not a round that goes through things or sticks).
- `libraries/enemies.json`: the enemies (`kind: enemy`, read by `src/game/mechanics/enemies.mjs`), after classic's
  `game-db/enemies.json` kinds and its ganger code; `bounty_mark` and `salvage_guard` (a bounty's mark, health 200 and vision 450, and a salvage job's
  guard, 150 and 350, classic's; each job rolls its own health) extend `ganger`. `ganger`: brain `gunner`, team `hostile`, `health` 40, `hit_grace`
  1/3 s (classic's 20 invincible frames), `radius` 15, `weapon` `weapons:pistol_ganger` (optional `poise`, 0 to 1, the share of a shove it stands against: the Gatling Gunner and the Demoness 0.8, the wardens 0.9, the drones 0.5; an elite mark's `poise`, armored 0.8, raises it); `vision` (`range` 320, `fov` π/2.5,
  `personal_space` 50 where it senses her unless she comes from behind, `touch` 32 where a bump gives her away); `speeds`
  (px/s: `wander` 21, `search` 63, `chase` 105, `back_off` 63, classic's 0.5, 1.5, 2.5 and 1.5 px a frame scaled to the
  walker's pace); `ranges` (`close_in` 150 it closes to, `back_off` 80 it backs away inside, `arrive` 40, `wander` 200
  round its post); `gun` (`interval` 0.75 s between shots plus up to `jitter` 0.33 s, `spread` 0.15 rad, `telegraph` 0.15 s
  of aim line before each shot, `suppress_interval` 0.25 s firing at the last place seen); `suspicion` (per second:
  `close` 300 up close, `sight` 150 at most in plain sight, `drain` 30, `search_drain` 6 while searching, `give_up` 60 once
  it has looked; seconds: `hold` 2 before it drains, `bump_hold` 3 after a bump or a noise, `suppress` 1.5 of suppressing,
  `look` 0.75 looking round, `listen` 0.7 stopped and turned to a noise before it goes to look: made up, 0.9 for the Gatling Gunner, 0.25 for the hunters); `relight` (read by `src/game/mechanics/relight.mjs`: it notices lights she puts out within `range` 320 once they have been off `notice` 1 s, goes to
  the switch, takes `work` 0.5 s over it, and after a dropped errand nobody tries for `retry` 4 s; made up, classic had none. Left out, or null, the dark is nothing to it: the hunters have night eyes); `looks` (humanoid look values, one picked at random: the gang's hot pink over maroon, on one of classic's nine crowd skins); `dress` (what it wears, read by `src/game/mechanics/enemy-wear.mjs`: classic's ROLE_LOOKS.ganger, a man or a woman of a random build and 0.94 to 1.06 her height, in a pink `tshirt`, `track_jacket` or `coat` over maroon `pants`, `cargo` or `joggers` with pink trim, black `boots` or `sneakers`; hair on 85% (short, afro, braids, a ponytail, curls, long on women), black or pink; a pink `cap` or `beanie` on a quarter, `sunglasses` on a quarter, gold `hoops` or a `necklace` on a quarter; classic's dreadlocks wait for a garment; the Gatling Gunner's `dress` is null, classic's plain look); `blood` (a kind in `combat:marks`, `red`).
  `gatling_gunner` (classic's `kinds.gatling_gunner`): health 200, radius 20, `hit_grace` 1/6 s, `steady` (melee does not
  break its aim), `weapon` `weapons:gatling_gunner`, `gun.burst` 10 shots 0.1 s apart (classic's 6 frames) after a 0.2 s
  telegraph, then `interval` 3.5 s to reload (210 frames); `boss_when_last` (the last one standing is a boss to the
  finisher, classic's GatlingGunner boss mode); speeds 0.8 of the ganger's (classic's 2 against 2.5), and a
  420 sight, closing to 260, both made up as classic's gunner always knew where she was. `elites` (`kind:
  enemy_elites`, classic's `elites`): `marks` `armored` (`resist` bleed and burn 0.5), `swift` (`speed` 1.3) and
  `warded` (`ward` 0.6 of its health), each with its `label` and `color`, and `ward_arc` 1.05 rad either side of its front.
  `drone` (brain `drone`, read by `src/game/mechanics/drones.mjs`; classic's `drone` and `drone_kinds`): health 110, radius 20,
  `no_execute` (classic never let her take one), `body` `drone` (the game draws a hovering shell, not a humanoid),
  `hit_grace` 0.25 s (15 frames), `blood` `oil`, `weapon` `weapons:drone_bolt` (a violet bolt of 10, outside the catalog: no
  one carries it). `drone.shell`: the share of a hit it takes, `armor` 0.3 on the shell, `open` 0.7 in the second after a
  dive, `blade` 0.6 for a cut, blunt or pierce, `eye` 1.8 within `eye_radius` 10 (+5) of its eye `eye_forward` 15 ahead.
  `drone.flight`: `descent` 0.9 s and `rise` 0.6 s, `lost` 5 s out of sight before it rises, landing on anyone within
  `land_radius` 48 for `land_hit` 10 (`land_push` 40), coming down `drop_near` 130 to `drop_far` 220 from her, hanging `lift`
  7 px over its shadow. `drone.speeds` (px/s): `keep` 84 holding its distance, `strafe` 170 sliding round for a line (both
  made up from classic's 0.2 and 0.4 px/frame² pushes against 0.9 drag, scaled like the walkers). `drone.bolt`: `every` 2.2
  s (0.8–1.2 of it), `tell` 0.25 s, within `range` 500. `drone.lance`: `every` 4.5 s, `range` 330, `tell` 0.65 s locking for
  the last `lock` 0.15, a dive at `speed` 630 (classic's 15 px/frame scaled) for `distance` 400, `hit` 18 and a burn of
  `burn_dps` 6 for `burn_seconds` 2.5, `push` 40, then `recover` 1 s open. `drone.grapple`: `every` 6.5 s, `range` 320,
  `tell` 0.5 s, the tether flying at `speed` 630 and catching within `catch` 18 for `hit` 6, then holding `seconds` 2.4,
  hauling her at `pull` 120 px/s (made up) while she is beyond `hold` 64, `tick_damage` 4 every `tick` 0.5 s. `drone.beam`:
  `every` 5.5 s, `range` 640, `charge` 1.2 s locking for the last `lock` 0.2, shown for `fire` 0.3 s, `hit` 22 within
  `width` 15 of its line, through walls, and a burn of `burn_dps` 4 for `burn_seconds` 1.5. `variants`: each drone kind's
  `move` (`lance`, `grapple` or `beam`), the distance it `keep`s (lancer 230, grappler 210, seer 330) and whether it fires
  `bolts` (not the seer); a spawn names one or gets one at random.
  `warden` (brain `warden`, read by `src/game/mechanics/wardens.mjs`; classic's `warden`, `wardens` and the boss mode of
  its GatlingGunner): health 1500, radius 30 (twice hers), `body_scale` 2 (drawn twice her size), `hit_grace` 1/6 s, `steady`, `boss`, `blood` `oil`, `weapon`
  `weapons:warden_gatling` (the Gatling Gunner's gun in classic's #ffaa00, 7 a round: classic's 10 killed her in 5 s once they hit). `warden.gun`: `burst` 10 rounds `gap`
  0.1 s apart, `reload` 2.8 s (classic's 2), `telegraph` 0.5 s, `spread` 0.15 rad, `extend` 4 rounds more (at most `extend_times`, 0: classic's 2
  left no moment without fire, and with these the three are all quiet for about a second every three) when its burst ends while the others reload, `cover_fire` 0.5 s at her cover after she slips behind it, `stagger` 2/3 s
  between the squad's first bursts after a `wake_hold` 1 s. `warden.enrage` when one falls: the gap 1/60 s shorter
  (`gap_less`, down to `gap_min` 0.05), the reload `reload_times` 0.8 (down to `reload_min` 1.8 s; classic's 0.75 and 1), `burst_more` 3.
  `warden.clips` names what their bodies play for a move (`wardrobe:warden_tells`: `tell_<move>` as it winds up, `tell_<move>_go` after).
  `warden.squad`: a triangle `range` 280 round her turning `spin` 0.5 rad/s, `separation` 90, and after `flank_after` 2 s
  with none of them seeing her one goes to a spot `flank_near` 140 to `flank_far` 420 from where she was. `warden.solo`:
  the last one backs off inside `near` 180, closes beyond `far` 300 and strafes between, turning about `flip` 0.6 times a
  second. `warden.speeds` (px/s, classic's px a frame scaled like the walkers): `formation` 63, `solo` 84, `flank` 101.
  `variants`: `vesper`, `matins`, `compline`, each with its `name`, colours (`accent`, `trim`, `mantle`, `eye`), its `look` (humanoid look values over the record's `looks`; `eye_flare`, `lit`, `carried` (the thurible on Vesper's back), and `halo_turn` on the one with a halo, are moved by `src/game/mechanics/warden-regalia.mjs`), its `dress` (as an enemy record's own, and over it), its
  `move` and the `hazard` it lays, `every` s between moves, a `wind` s wind-up and the `range` it will use it in: Vesper's
  `censer` every 7 s (0.5 s, within 640, at her or where she hid in the last 4 s), Matins' `hymn` every 6 s (0.6 s),
  Compline's `hook` every 8 s (0.7 s, within 420, its gun quiet while it winds).
  `also` is a list of further moves, each with the same fields and the seconds before its `first`; two are never nearer than 4 s apart, and its gun rests its `reload` after one that took both hands (not the hook).
  Matins' `response` (Call and Response, new: 17 s apart, 1 s wound up, within 500, its gun quiet) lays `combat:response`.
  Compline's `penance` (Penance, new: 14 s apart, 1 s wound up, within 360) lays `combat:penance`, the side it starts from picked at random; it
  stands for `stand` 1.8 s to do it, facing the middle of the sweep, its gun quiet.
  Vesper's `ash` (Ash Wednesday, new: 15 s apart, 0.8 s wound up, within 560) swings the censer off its back on its chain, its gun
  quiet, and lays `combat:ash_wall` round where she stands or was last seen, the way out to one side of her.
  `warden.last_rites` (new): the last of the squad stands for `stand` 1.8 s, its fire held, while the others' light comes to it, then
  makes the moves they had `also` too: their hits and burns `power` 0.6 as strong, `every_times` 1.5 as far apart, the first `first` 3 s
  after, the next `apart` 6 s later. A save keeps who has `fallen`.
  They wear classic's `_drawWarden` (gatling-gunner.js) made into garments: `warden_plate` (slot `top`: black iron, `$trim` filigree,
  pauldrons in three lames edged in `$accent`), a cape of cloth (slot `train`, the `mantle_cloth` weave; it does not collide, which cost
  30 ms a frame for the three): Vesper's `warden_mantle`, three points like a flame, Matins' `warden_cope`, wide and round, Compline's
  `warden_shroud`, long and torn (the three hems made up: classic's were one shape), a hood with a slit that glows (slot `hat`):
  `warden_hood` with a long peak, `warden_cowl` with a short one; and its own: `matins_halo` (slot `horns`), `vesper_censer` (a thurible
  on its back, where classic's was a drum on the gun) and `compline_chains` (crossed on the chest, the hook on its back; slot `necklace`).
  The hunters (brain `hunter`, read by `src/game/mechanics/hunters.mjs`; classic's `kinds.hunter`, `kinds.demoness` and
  `duel`): each has the ganger's fields with `vision.night` 0.55 (night vision: shadow does not hide her, and her
  visibility counts as at least that) and a `hunter` block: `dashes` in a row (`chain_gap` 0.37 s apart), then
  `dash_every` s (0.8–1.2 of it; the first after `dash_first` 1.5 s, up to 2.33 times that), at her from `dash_near` 150 to
  `dash_far` 420 away, landing `dash_short` 70 short of her, trying again after `retry` 0.5 s when the way is blocked;
  hit, a `sidestep` of 90 at `sidestep_chance` 0.5 once its dash is `sidestep_ready` (0.67 s cooled), resting
  `sidestep_rest` 2 s; a dash is a `noise` heard 220 round; a `claw` within `claw_reach` (plus its radius) every
  `claw_every` 0.75 s. `hunter`: health 70, `vision.range` 520, speeds 1.12 of the ganger's (classic's 2.8 and its 2.4
  hunt speed), one dash every 3.83 s, a claw of 14 within 44, dressed as classic's Hunter.makeLook (main's
  src/entities/hunters.js): a man or a woman, athletic or slim, 0.98 to 1.04 her height, on one of four dark skins, in a
  near-black `coat` with a crimson lining, `leggings`, `boots` and its `hood_up`, its `ember_eyes` burning (classic's
  palace-art.js drew them over the dark, night vision's tell), bleeding `ink`. `hunter_alpha`: health
  133 (1.9 times), chase 126, two dashes every 3 s, a claw of 18, broad and 1.08 tall in a crimson coat and hood. The
  Demoness (`demoness`) keeps the crimson skin and curvy body 1.14 tall of classic's Demoness.look(), dressed as the huntress who leads them (made
  with ETERNAL, not classic's, so she and Lilitu are told apart at a glance): `demoness_hair`, `demoness_horns`, `demoness_coat`, a black
  `long_skirt`, `demoness_tails`, black `heels`, `demoness_wings` and the ember eyes, trimmed in silver; gold is Lilitu's alone. `lilitu` has a look of her own (made with ETERNAL, not
  classic's), on the same skin and body: `lilitu_hair`, `lilitu_horns`, `lilitu_gown`, `long_skirt`, `lilitu_train`, `heels`, the
  ember eyes, and `lilitu_wings`, folded out of sight until she attacks: her `wings` (`src/game/mechanics/wings.mjs`) are `open`,
  `hold` and `close` seconds, `folded` and a pose for each great move in `poses` (`gale` as it winds up, `gale_go` as it lands), each
  `[size, swing]` (radians back; below 0 out to the sides, then forward) and, if it is not `open`, the seconds it takes; `leads` says how long
  before a move lands they beat (`gale` 0.11 s: wings first, then her body and arms, `tell_gale` as long as `duel.gale_tell` and `tell_gale_go`). Her `tells` (made with ETERNAL: `src/game/mechanics/tells.mjs`)
  wind up her `dash` 0.3 s, `claw` 0.22 s and `whip` 0.46 s, aimed where 949 stood as they began, `claw_spread` 0.95 rad either side and
  `whip_width` 44 across; one move at a time with `rest` 0.4 s between, a thin pale mark for each and her arm drawn back
  (`wardrobe:hunter_tells`); She is `unarmed`: no pistol, only her
  ember bolts; `noise_shot` 90 keeps their sound rings small. Her `whip` is a cat o' nine tails (`cat`: 9 `tails` that `rest` 44 long and
  `spread` 0.17 rad at full reach, `whip.far`: `src/game/mechanics/cat-whip.mjs`), coiled at her left hip (`lilitu_whip`, slot `whip`, drawn while
  the body's `whip_on_hip` is set, and its grip in her left hand while it is not) until it winds up; the blow rolls up through her, hips, shoulders,
  arm, wrist and then the tails (`tell_whip`, as long as `tells.whip`, and `tell_whip_go`); her talons (`lilitu_claws`, slot `claws`) lengthen while `claws_out` is; her claw rolls
  from her shoulders to them (`tell_claw`, as long as `tells.claw`, and `tell_claw_go`, which a Shadow Step's claw plays too). A dash (`tell_dash`, as long as `tells.dash`, and `tell_dash_go`) or Shadow Step thins her out, runs across as strands of
  her hair, and forms her again. What the two share is on `lilitu_form`, which `lilitu` and `lilitu_mirror` extend. A Blood Mirror looks just like her but for the eyes, which are dead (classic: only she has her eyes).
  `demoness` (the gauntlet's Demoness, health 1000 as classic's base): 640 sight, chase 126, search 121.8, two dashes
  every 2.5 s, a claw of 22 within 50, a 0.5 s telegraph, `boss` (a haymaker staggers it less; it cannot be executed), `no_execute`, and a `whip` (`damage` 18 at `near` 55 to
  `far` 120 with a clear line, every 1.25 s, the first after 1 s; lost, she dashes to what she heard `search_near` 160 to
  `search_far` 460 away). Her whip is a `lash` (made with ETERNAL: `src/game/mechanics/braid-lash.mjs`): her bladed
  braid winds up `wind` 0.5 s, is flung once right round her in `sweep` 0.5 s, cutting between `inner` 62 (closer in it goes over, and a flit
  goes through it) and `whip.far`, and swings on past her, back and to rest for `rest` 0.9 s while she stands open; `whip.every` counts from
  the end of that. The swing runs down through her: arms, shoulders, hips, head, then the braid (`tell_lash`, `tell_lash_sweep` and
  `tell_lash_rest` in `wardrobe:hunter_tells`, `_r` and `_l` for the way she turns, each as long as its part). It hangs `length` 54 long,
  and her hair's own braid is not drawn while the body's `braid_out` is set. `lilitu_form` has none (`lash: null`). `lilitu` (her duel, a `boss`; health 3000, classic's SOLO_HP before the waves add to it): the
  Demoness and a `duel`: phases at `p2` 0.66 and `p3` 0.33 of her health; `sigil` (`combat:sigil`) `sigils` 1, 2, 3
  each `sigil_every` 4.5, 3.8, 3.2 s by phase, round where she saw her or heard her in the last `heard` 6 s, within
  `sigil_reach` 700, spread `sigil_spread` 95; `bolt_weapon` `weapons:ember_bolt` (12 a bolt, #ff5a1a) in a fan of
  `bolt_fan` 3 `bolt_spread` 0.17 rad apart every `bolt_every` 2.8 s after a `bolt_tell` 0.35 s, from `bolt_near` 140
  to `bolt_far` 560; the Shadow Step every `step_every` 7 s after a `step_tell` 0.4 s, to `step_behind` 46 behind her,
  from `step_near` 90 to `step_far` 520, with a claw of `step_claw` 1.2 times; the Wing Gale every `gale_every` 8 s
  after a `gale_tell` 0.5 s, `gale_reach` 170 and `gale_spread` 0.75 rad either side, `gale_hit` 12, throwing her at
  `gale_push` 420 px/s for a quarter second (made up for classic's shove of 140) and breaking her guard for
  `guard_break` 1.2 s; the Blood Mirror every `mirror_every` 16 s, decoys `mirror_spread` 80 to either side
  (`mirror`, `enemies:lilitu_mirror`); the `rite` (`combat:rite`) every `rite_every` 20 s in phase III, with dashes every
  `dash_every_3` 1.58 s, the whip twice (`whip_twice` 0.16 s apart) and bolts and steps `quicker_3` 0.75 as far
  apart; `first` says when each is first due. `lilitu_mirror`: one hit (health 1), her claw 6 and whip 5, gone after
  `expires` 9 s. 
- `libraries/weapons.json`, what a shot shows (read by `src/game/mechanics/gunfire.mjs`, after classic's muzzle flashes and spent
  brass): `gunfire` (`kind: gunfire`): a flash's light reaches `light_reach` 272 times its gun's `effect_scale` (classic's
  flash radius, 170 times the scale, times 1.6). The `flash` template carries that light (`lights`, its `radius`, `fade` and
  `color` read from its look) and `fades` (it dims and shrinks over its `lifetime` 0.05 s, classic's three ticks). The
  `round` template carries a soft light in its colour (radius 50, classic's glow round a shot in flight). A gun's `noise` is
  how far its shot is heard (classic's NOISE: pistols 700, the rifle and the Gatling guns 800, the snipers 950); a gun
  that throws brass names its `casing` (a particle system: `casing_<gun>`, in classic's brass colour for that gun, with
  its `_flecks` system for the two finer flecks it scatters as it lands) and `casing_back` (how far behind the muzzle
  its port is: 8, the snipers 30). A casing flies out to the right and back for about 0.43 s, lands about 16 px off
  (classic's flight, tuned by simulation), and lies there 25 s glinting (`twinkle`, `glint`, lit by the lamps it lies
  under), fading in its last tenth; at most 60 of a gun's, the oldest giving way (`full: oldest`).
- `libraries/combat.json`: `marks` (`kind: combat_marks`, read by `src/game/mechanics/marks.mjs`), how fighting marks the
  world, after classic's combat-fx and DecalSystem: marks last `seconds` 30 and fade from `fade_start` 0.7 of that;
  in night vision blood glows (`glow`, made up: classic's went grey): every mark of it has a twin over it in `color`
  "255, 255, 255", crisp and blurred by `soft` 2 at `soft_alpha` 0.55, faded in with night vision, and the spray flies
  in `spray` #ffffff;
  `blood` kinds as classic's BLOOD_KINDS, each `{drop, decal, sheen?}` in "r, g, b" (`red`, `ink`, `oil`, and `wine`,
  Stella's); `splash` (a hit's pool lands `distance` 6 to 12 along the hit, `size` 2.5 plus `per_damage` 0.1 of the damage
  up to 4 more, `droplets` 2 to 4 trailing within `spread` 0.6 rad, a second splatter at `splatter_chance` 0.4); `drip`
  (a bleed's drop, within `spread` 8, `size` 1.6 to 3); `slash` (a blade's cut, made up as classic sprayed every hit alike: 1 to 3 long thin tapered streaks laid across the hit along the swing, `length` 18 plus `per_damage` 0.35 of the damage up to 34, `width` 2 to 3.2, `gap` 4.5 apart, `offset` 4 to 9 past the body, and 3 to 6 `castoff` drops flung on past them within `castoff_reach` 10 to 26); `impact` (a blow's mark, made up: a pool of `size` 3 plus `per_damage` 0.06 of the damage up to 4.5 and 5 to 8 `spikes` thrown out 5 to 13 long, `forward` 0.6 longer away from the hit); `spray` (blood through the air along every hit, classic's spawnSpray: `count` 4 plus `per_damage` 0.25 of the damage up to 14, `melee` 1.6 times that for a cut or a blow, from the `system` `combat:blood_spray` in the blood's `drop` colour); `flash` (a melee hit's flash on the body for a moment, made up: a bright line across it for a `cut`, a ring for a `blunt` blow); `trail` (the blood trail, classic's, which was hers alone and is now every humanoid's in view (anyone with a rig and health; a drone leaves none), each in its own blood: under `below` half its health a drop every `every` 14 units it moves, spaced along the way, and every `still_every` 3 s standing, under `badly` a fifth every `badly_every` 6 units and `badly_still_every` 1 s, `size` 1.8 to 3, lasting `seconds` 12; classic dropped one by chance every tick at 50 and 20 health, made up here as distances and shares of her health so it reads the same at any frame rate and any max health, and lasts less so it does not crowd out the hits' marks); `hole` (a round's pock at a wall's foot, made up as classic had
  none: `radius` 1.8 in `color` with a chipped `rim`, `debris` 4 chips within `debris_spread` 8 in `debris_color`,
  lasting `seconds` 20), and `dust` (`{system, count}`: 16 of `combat:impact_dust`, charcoal motes thrown back out of
  the wall the way the round came, growing and fading in 0.6 to 1.2 s, classic's createImpactDust). Characters say
  their kind by their `blood` property. `sound_rings` (`kind: sound_rings`, read by `src/game/mechanics/noise.mjs`,
  classic's noise ripples): a ring grows over `seconds` 0.5 from `start` 12 to its reach, easing out, its band
  `thickness` 11 narrowing by `taper` 0.82, its edge rippling `jag` 0.7 of that, drawn with `points` 72; a sound within
  `gap` 0.18 s of its source's newest ring swells it by `boost_add` 0.25 up to `boost_most` 0.6; `per_source` 2 rings
  a source, `hers_most` 12 and `theirs_most` 6 in all; an enemy's shot carries `enemy_shot` 800 and rings for her at
  most `theirs_reach` 260 across. `hers` and `theirs` give each side's `color` (lavender, ember), its band's alpha
  `band`, its rim's share `rim`, its line width `line` and the simple ring's alpha `simple` (the band's alphas are
  made up higher than classic's 0.04 and 0.09, which tinted a band that also bent the picture under it; that bend
  is not drawn). `steps` is how far her steps carry by her shoes (`heels` 90, `boots` 70, soft shoes 45, classic's)
  and `step_shoe` the shoes she wears when she says none. `walls` 0.4 (made up) is the share of any noise's reach that
  gets through a wall or a shut door to an enemy; an open door lets through as much more as it is open.
  `knockback` (`kind: knockback`, read by `src/game/mechanics/knockback.mjs`): every round carries a shove (`push`, an
  impulse) of `per_damage` 240 times its damage, unless its gun names its own `push`; the engine knocks a character by it
  over its mass (a person's 15) less its `poise`, easing off as classic's knockback did (0.9 a tick). So a ganger's round
  slides her back about 24, her FP-X a ganger about 90 and a sniper's shot one about 250 (classic's, from damage times 0.3,
  was 30 to 300). Made up: the one number for every gun (classic had three formulas, by who was hit). Its `corpse` block
  is the fallen (enemies.mjs): they lie `lie` 12 s, fade over `fade` 1.5 s, at most `most` 24 at once (the oldest goes),
  as classic's corpses; the killing hit's knock slides them back. A humanoid falls through `die_back`, below.
  `hit_feedback` (`kind: hit_feedback`, read by `src/game/mechanics/hit-feedback.mjs`, classic's combat-fx and the effects
  system's `number`): `numbers` rise `rise` 30 a second and drift `drift` 14, `above` 16 over the target, living `life`
  0.85 s (`crit_life` 1.1); hits within `gather` 0.15 s add up and pop bigger for `pop` 0.12 s, bleed and burn ticks within
  `dot_gather` 0.6 s; sizes `[size, pop]` 11/4, a crit's 15/9, a tick's 8/1, plus a fifth of the damage up to 5; `colors`
  as classic's (foe white, her `#ff5a6a`, crew amber, crit gold `#ffd23a`, bleed `#ff3a5c`, burn amber, black outlines).
  `bars`: a foe's (`team` hostile, under `max_health` 5000) shows `show` 3 s after its last hit, fading the last `fade`
  0.6 s, `width` 28 by `height` 3.5, `above` 30 (a boss's 56 by 4.5, its name over it), green over half, yellow over a
  quarter, red under, on `#333333`. `flinch`: the `flinch_left` and `flinch_right` clips (wardrobe's combat clips: the torso
  twists 0.32 and the hips 0.12 away from the blow, knocked back 1.6, over 0.18 s, classic's hit flinch) on rig layer
  `hit_flinch`. `crit`: her shots, her punches and her blades crit at `chance` 0.1 (a weapon's own `crit_chance` first) for `multiplier` 2, as classic's
  did, and a crit throws `count` 10 of `sparks` (`crit_sparks`, gold streaks out of the hit).
  `impact_feedback` (`kind: impact_feedback`, read by `src/game/mechanics/impact-feedback.mjs`, classic's triggerShake
  sizes in px): one strength drives the camera's shake and the controller's or phone's vibration, a full one `amplitude`
  20 px (classic's biggest), for `min_seconds` 0.2 to `max_seconds` 0.58 as it grows (classic's 0.9 a frame decay). Her
  gun shakes as it fires by its own `shake` (weapons.json: classic's recoil, FP-X 10, Sara 20, RB-98 4, Anavia's pistol 3,
  SR-86 15, Golden Child 6), `fire` 5 for a gun with none. Every round that lands shakes by who fired it (`landing`: hers
  4, a hostile's 8) or its own `landing_shake` (the snipers' 15), times 1 − its distance over `landing_reach` 800, as
  classic's onHit did. A blow on her that is not a round is `hurt` 8, a crit near her `crit` 3 fading the same way, a
  hazard's burst `burst` 12 within `burst_reach` 600. The strongest pulse plays.
  The boss hazards, from classic's `GAME_DB.enemies.hazards` (`kind: hazard`, read by `src/game/mechanics/hazards.mjs`,
  each with a `color`): `sigil` (Lilitu's Ember Sigil: radius 58, arms in 1 s, hits 16 and burns 6 a second for 2 s,
  then `fire` at 46), `fire` (46 for 1.6 s, burning 8 a second), `censer` (Vesper's thurible, `thrown`, lands in 0.9 s
  with 12 on whoever is under it, then `censer_fire`, 62 for 4 s at 9 a second, and `smoke`, 96 for 6 s that
  `blocks_sight`), `hymn` (Matins' pulse, a `ring` out to 760 in 1.1 s through walls, `band` 22, hitting 10 and revealing
  for 2.5 s), `rite` (Lilitu's Infernal Rite, `outside` a circle shrinking from 430 to 140 over 8 s after a 1 s warning,
  burning 14 a second), `hook` (Compline's chain, shape `hook`: it flies out at `speed` 714 px/s, classic's 17 a frame
  scaled, past cover but not walls for `range` 430, catches whoever comes within `radius` 20 for `hit` 8, and drags them
  to its owner at `pull` 330 px/s for up to `hold` 0.6 s or until within `stop` 80; a flit breaks it; `seconds` 3 is the
  longest its chain is ever out), `ash_wall` (Ash Wednesday, shape `wall`, new: a circle of fire at `radius` 150, `band` 16 either side,
  outlined for `warn` 0.55 s, then drawn round in `sweep` 0.9 s but for a `gap` of 0.8 rad, standing till `seconds` 6; 10 to whoever first
  touches it and a burn of 9 a second; a flit goes through), `response` (Call and
  Response, a `ring` that comes back, new: out to 520 in 1 s, its edge marked; it turns there for `turn` 0.45 s, touching no one, and is
  home in `back` 1.1 s in `color_back`; 10 each way, `band` 20, revealing for 1.5 s; past its edge she is safe), `penance`
  (Penance, shape `sweep`, new: Compline's chain, `radius` 400 long, swung through `arc` 2.5 rad round it in 1.8 s, its far end trailing;
  14 to whoever its links pass over, `band` 13 either side, once each; a flit clears it, a wall stops it short, and it drops with its owner).
  `execution` (`kind: execution`, read by `src/game/mechanics/executions.mjs`, classic's executions.js): she can take
  someone unaware within `reach` 56 (`blade_reach` 66 with a blade) when she is at its back (within `behind` 1.22 rad of
  straight behind) and quiet (sneaking, or under `quiet_speed` 96.6 px/s, classic's 2.3 a frame, with her visibility
  under `quiet_visibility` 0.75); she steps to `step` 24 (`blade_step` 30) behind it over `step_seconds` 0.14, strikes
  at `strike` 0.16 (it falls forward, `fall_push` 210, classic's 5 a frame) and is done at `done` 0.45; a kill gives
  her `heal` 0.15 of her health back, and it is heard within `noise` 70 (`blade_noise` 55).
  `finisher` (`kind: finisher`, read by `src/game/mechanics/finisher.mjs`, classic's finisher.js FINISHER): time slows to
  `slow` 0.25 (`subtle_slow` 0.5), eased in over `ramp_in` 0.15 s and out over `ramp_out` 0.6 s (real seconds), for a beat
  of `body` 1.1 s on the body (`subtle_body` 0.5) closing in to `zoom_body` 1.6 and one of `stella` 1.1 s on her
  (`subtle_stella` 0.8) to `zoom_stella` 1.8; not again for `cooldown` 20 s; cut short (back in `cut_out` 0.25 s) when she
  fires or, after `cut_after` 0.2 s, flits. A stylish kill needs no one hunting her within `alert_near` 900; a flit's
  kill is within `flit_window` 1 s of it, and an untouched one `untouched` 30 s since she was last hurt.
  `night_vision` (`kind: night_vision`, read by `src/game/mechanics/sights.mjs`, classic's night vision): it eases in and
  out at `ease` 5 a second (classic's 0.08 a frame), lifts the map's dark entirely at full, eases the map's own look out (`setLookScale`), and
  lays its `effects`, a list with one `grade`: the darks opened (`shadows`, a little `rolloff`), then one violet-silver tone with an
  S-curve, a small bloom and a violet-black vignette (classic's was a flat grey, brightness 1.4 and contrast 1.2, which
  laid over the city's grade cut its streets to black and its fronts to white).
  Its `rosy` is Ms. Jean's: while its `status` is on her the grade takes `saturation` 0.2 and `hue` #ff5fa8 by `hue_amount`
  0.5, and plain sight its `warmth` (`hue`, `hue_amount` 0.07), easing in and out at the same `ease`.
  `night_heat` (`kind: night_heat`, read by `src/game/mechanics/night-heat.mjs`, classic's silhouette-fx.js): in night
  vision every living hostile, and what it holds, is drawn toward `color` #fffcf4 (classic's white-hot, a hair warm) by
  `amount` 0.9 times night vision's strength, with a `halo` bloom round it (#fffcf4, `strength` 2.5, `radius` 6, for
  classic's 10 px white blur) as strong, followed in `step`s of 0.05; civilians, her crew and the fallen are drawn plainly.
  `impact_burst` (`kind: impact_burst`, read by `src/game/mechanics/impact-bursts.mjs`, classic's ProjectileEntity.onHit and
  spawnExplosion): wherever a round lands, wall, car or body, `count` 15 dots of `impact_burst_dots` in the round's own
  colour (`color` #00f3ff, classic's default, for one without) fly out all round at up to 360 a second (classic's 6 a
  frame), slowing with `drag` 6.3 (its 0.9 a frame) and fading in 0.17 to 0.33 s, made within `reach` 64 of the view.
  `round_push` (`kind: round_push`, `src/game/mechanics/round-push.mjs`, classic's "all projectiles can push vehicles"):
  a round that strikes a thing that moves and has no health (a car, a loose prop) pushes it at the point struck with an
  impulse `per` 2 times its damage times its speed (classic's damage × speed × 0.02 over mass × 0.01; a car of mass 1000
  takes 55 a second from an FP-X round), and a car throws `count` 8 of `sparks` (`car_sparks`, classic's spawnSparks).
  `scope` (`kind: scope`, the same file, classic's scope.js SCOPE): eased in at `ease_in` 7 and out at `ease_out` 9 a
  second; a `veil` of 0.55 in `veil_color` 10, 6, 20 but for a lane `width` 30 px out to `range` 950 or the first wall
  or prop; the camera leans `lean` 0.3 of the half view down the line; the lane sways `sway` 0.014 rad until it has
  been held `steady` 0.6 s; time slows to `slow` 0.35 for `focus` 3 real seconds, refilling at `recharge` 0.6 a second
  with the scope down, easing back over the last `fade` 0.6 of it. `mirror` (`kind: mirror`, read by
  `src/game/mechanics/gear.mjs`, classic's COMBAT_RULES.mirror and deflectShots): the Mirrored Glass's `glass` (all she
  deals `damage` 1.35 times as hard; a `shield` of 90 that turns hostile shots back at their shooters, refilling over
  `recharge` 3 s once `delay` 1 s has passed since it was last struck, made up as classic's was not kept, or at once
  when spent; a blow by hand, `cut` or `blunt`, from within `near` 150 px it blunts instead: it stops the share `melee`
  0.4 of it and gives that much back to whoever struck, out of the same shield, ours, not classic's), the Mirror Blade's `blade.pad` (6 px more reach on her cut), the turned rounds' `color` and `core`
  (silver) and the `color` of the glass's silver `ring` (drawn by `mirror-glass.mjs`; `sounds:glass_ting`, `glass_blow`,
  `glass_break` and `glass_whole` are its voice). `quick_draw` (`kind: quick_draw`, read by
  `src/game/mechanics/quick-draw.mjs`, classic's quick-draw.js): the shot `draw` 0.117 s after the release (7 frames),
  holstered again `shot` 0.167 s after it (10 frames), and no release taken for `recover` 0.6 s (36 frames) or the gun's
  own wait and `recover_add` 0.3 s (18 frames).
- `libraries/cosmetics.json`: every classic cosmetic, all 98, and the ones made since (`outfit_glam_goddess_ivory`, Glam Goddess (Ivory): the ruffle top, the ruffle gown and ivory heels), in `catalog` (`kind: cosmetic_catalog`, `items` by the classic
  ids), converted by `cosmetics_kit.py` (kept with the project's tools) from `reference/classic/game-db/cast.json`. Each keeps
  its `category`, `name`, `description` and `price` (and `default`, `crafted`, `pairs_with`, `options`), and does one thing:
  `wear` (a list of `{ garment, values, details? }`, each put on with `humanoid.wear(garment, {values})`; `details` keeps the
  classic's fabric, finish, hem and length words for when garments have materials, and a shoe's `finish` is also
  written into its values (see the thigh heels above); a piece classic coloured by a named material, such as `silver_sequin`, takes that material's colour, fabric and finish from classic's `materials` list), `look` (a skin: `{ skin }`,
  set with `setLook`), `voice` (`{ caption_color }`, for the audio service) or `held` (`{ object, hand, values }`). Beside the catalog, `wardrobe` (`kind: cosmetic_tabs`) lists the phone wardrobe's tabs, each `{ category, label, none?, many?, note?, pours? }`:
  The accessory tab’s `pours` map holds the nine classic glass recipes (name, glass, rim, liquid and optional garnish, ice, foam, bubbles, glow, straw and second colour). NEU.ME saves the selected key as `player.wardrobe.pour`, defaulting to champagne.
  `none` names the card that wears nothing from the tab (a one-piece tab without it always has one on), `many` lets pieces layer (two pieces
  sharing a slot still swap), `note` is the line under its cards. The order is the order pieces go on, so a later tab's garment takes a
  slot from an earlier one's (thigh highs over an outfit's shoes). A tab shows only once a piece in it is ready; an item may carry a `swatch` (CSS paint) for its card,
  else the card shows its skin or the first colours it wears. A garment
  not built yet is still named, so a cosmetic is ready once all its garments exist: every cosmetic that wears
  something (every outfit, all the legwear, every wig, hat and piece of jewelry) is ready, and every skin. The classic list gives one colour per piece; seams and sheens are the Sorcerer port's
  fixed lift toward lavender (top seam +30, +25, +36 in red, green, blue; bottom seam +31, +27, +33; shoe sheen +63, +54,
  +67; hair sheen +43, +34, +51; hair tie +20, +12, +28), so the Sorcerer converts to exactly its port's colours.
  A wig but the ponytail also gets the shades classic's hair finish moved its colour by, each channel alike: `hair_dark`
  -127, `hair_shade` -76, `hair_deep` -45 (the engine's, for the crown's shadow), `hair_mid` +45 (+28 on hair of luma 0.25 or more), `hair_lift` +80 (+50), `hair_shine` +95 (+60).
- Menus come in by `flow`, never by each item's own delay: every pause page, the main menu and the phone's apps name one on their column, so a new
  item takes its turn by itself (`tests/screens.test.mjs` refuses a hand-timed one). Music and Sound FX (`options.music_volume`, `options.sfx_volume`, 0 to
  100, kept between plays) set those audio channels' levels; Sound turns all of it off.
- In `pause.settings`, Simulation (`options.step_rate`) is Full, 60 steps a second, or Half, 30 (`engine.setStepRate`): Half is lighter on a slow phone and nothing changes speed. It starts at Full, and the preview remembers the choice on the device, outside saves.
- In `pause.settings`, Display starts Base Zoom at 100% (1×). Picture Cache (`options.picture_cache`) selects Auto or a 64, 96 or 192 MiB ceiling. Auto uses the renderer default of 96 MiB with a device memory hint of 4 GiB or more and 64 MiB otherwise. The preview remembers this choice in local storage when available. The profiler shows cache hit rate, used MiB against the limit and idle MiB over 60 rendered frames.
- The HUD profiler in `libraries/screens.json` binds `profile_rows` to `timings.rows`.
  Each category supplies a stable `id` and a list of `children` for its arrow.
  In Full mode, expand Rendering and choose Looks, Backend or Level for individual timings.
- `libraries/screens.json`: the game's screens for the engine UI, after the classic's look: the main menu (`main`), the pause
  menu (`pause`) with its pages `pause.settings` and `pause.saves` (every menu is one column sized from the box the UI has, never from guessed heights: the pause menu is its title over a nav that scrolls when the window is short, and each page is `panel` > its `title`, a `body` list that scrolls, and `back` held at the foot; a page covers the pause column with its own, and opened from the title it stands alone without the title. The title screen and story picker are a centred column of the title over a list that scrolls), the `hud`, the phone (`phone`, opened by the `phone` action or the HUD's M, its apps
  as items) and its NEU.ME wardrobe (`phone.neume`: tabs and cards filled from `{wardrobe.tabs}` and `{wardrobe.cards}`, each card's
  swatch read into its style and the worn ones `active`; what she wears is kept in the save section `player.wardrobe`, by tab, and New Game takes it off), its Car.ME (`phone.carme`, classic's 🚗 app, last on the phone as classic had it:
  the car picked large in its own colours with its make and tier, its paint, glow and lights as dots, its spec bars from `{car_me.specs}`, Summon
  (`car_me_summon`, shown greyed where her cars cannot come), then a tile for each of her cars, `car_me_pick`), Torque Auto's `car_shop` (her car itself, `{car_shop.picture}`, drawn by
  the preview in what is picked, three rows of swatches from `{car_shop.paints}`, `{car_shop.underglows}` and
  `{car_shop.headlights}` sending `car_shop_pick`, tabs (Customize and Showroom, `car_shop_tab`), a chip for each of her cars
  (`{car_shop.cars}`, `car_shop_car`, shown when she owns more than one), the showroom's cards (`{car_shop.showroom}`: the car drawn in
  its brand's colours, its price, Buy sending `car_shop_buy` and asking "Sure?" before it buys), Sell for a bought car (`car_shop_sell`,
  asking the same), each row ending in a `+` that opens the colour picker, and Apply and Revert, every button at least 34 px for a thumb; it pauses the game. The picker (`picker`, under `{colour_picker}`) is a floating window moved by its grip, warm black with a dark champagne bronze edge, as ETERNAL chose: a shade square and a hue strip (`pad` items), the old colour beside the new and its hex, the colours used lately, and Use this colour and Cancel); and the classic's three fonts (Anthropology,
  Feminine, Brooklyn, from `assets/fonts/`), and its `film_grain` (a fifth strong: classic's own 192-pixel tile,
  `assets/images/film-grain.png`, one CSS pixel a grain pixel, jumped through classic's twelve `offsets` in 0.84 s), switched by the settings' Film Grain toggle (`options.film_grain`). The Color Grade drawer in Pause and Settings uses `grade_presets` (`none` holds every control's default; the others only what they change), seven sliders and an Advanced section: S-curve, a colour wash and filter, highlights (a lift that cuts nothing off, and how pale the hottest light burns), shadows (lift, crush and a tint), bloom and the vignette's size, softness and colour. The panel is moved by its title bar and folds down to it, and keeps both. Lens and film holds the lens effects, all off at 0: bokeh (Jeweled bokeh sets it to cut glass with a clear centre), an edge blur that can be a tilt-shift, a directional blur, chromatic aberration, star glow, fog glow and film grain. Each slider has a − and a +, and its value can be typed to a tenth. `tools/preview/grade.mjs` stores the grade on the device, separately from saves. Manual retains the fixed grade, including older preferences. Auto starts with Amber Night for Day and Violet Rain for Night. Ember Drive is a warmer alternative. Auto blends all seven Day and Night values using the world clock’s darkness. Opening Auto selects the stronger profile for editing (Night at a tie). Day and Night enable Auto and preview that profile in isolation. Editing, Reset, Export and Import affect only the selected profile. In a place with a `day` and a `night` of its own (the city), Day and Night are that place's own two looks instead: they open on its data's numbers (Built-in puts them back), show it as at noon or full night whatever the clock says, and are kept for that place alone; at Night, Advanced also has the dark's colour, wash and filter, on the unlit areas only (how deep it is stays the map's: stealth reads it). Original bypasses grading. Graded or closing the drawer restores the live result. The settings' Finisher slider (`options.finisher`: Full, Subtle, Off) is read by `src/game/mechanics/finisher.mjs`. The pause menu's Inventory equips and unequips a weapon (the
  item's `active` is `{item.equipped}`), its Map opens `pause.map` and the phone's UMaps (classic's 🗺️ on a gold-edged tile, before NEU.ME, as classic ordered them) `phone.maps` (both `map-ui.json`). The HUD has the
  `mini_map` panel (a small circle, top left, its edge pointing to an off-map waypoint) and, on touch, `touch_abilities`: classic's cat's paw, round buttons arced about the fire stick at
  classic's offsets from its centre (booster vial and count above it, night vision up and in, flit beside it,
  HOLSTER out to the right, SNEAK the outer toe) and a contextual action above them. The touch dock reads `{interaction.label}` for visibility, `{interaction.caption}` for its two lines and `{interaction.kind}` for the icon from the preview.
  It hides without a target. SVG masks distinguish leaving a car, entering or leaving a map, vending or refilling, talking, driving and searching, in input priority order.
  The eight surrounding controls use custom SVG masks. They and the action button render at 80% with a transparent extension for the original touch area.
  The contextual button slides 12px from the right on entry and fades back out to the right with input disabled. Switching targets in range crossfades only the target line with a brief color split. Reduced motion skips both effects.
  Landscape HUD scale follows screen height / 548 up to 1. Fire moves 80 px inward in landscape. Its centre stays at least 112 px above the bottom
  so the 74 px drag fits along with thumb clearance. Portrait uses a 180 px bottom inset. The paw dims while she aims, as
  classic's did. At the wheel (`{driving.at_wheel}`) flit, sneak and holster go (the aim stick stays: she aims out of her window) and classic's HAND BRAKE
  takes flit's place (`touch_handbrake`, the `touchHandbrake` input). Round the move stick's base is classic's flit ring (`touch_flit_ring`, filled by `{moves.attunement_share}`, dim until `{moves.flit_ready}`, gone at the wheel): a fast flick out past it flits, and the stick held at its rim sprints, its knob glowing gold while `{moves.sprinting}` (`tools/preview/sticks.mjs`); `drive_prompt` ("Drive · Your car") shows beside a
  car she could get into and raises `drive`. Holster reads `{weapon_controls.holster_label}` (HOLSTER, DRAW, or QUICK while a quick draw is armed). Pause's Augments opens `pause.augments` (her bought augments, `{augments.owned}`, each row's button fitting or removing it) and talking to Dr. Yin (`people:cast` `dr_yin`, `opens`) opens `resonance_tuning` (her level and the three trees from `{resonance.rows}`, each node RAISE, RESET for 200 PP, and AUGMENTS ▶ to `augment_clinic`; opening it tunes her unsettled Resonance; rows are the part `screens:resonance_row`), the menu sidebar's Skills opens `pause.skills` (the same trees, no RAISE) and its Augments `pause.augments`; `augment_clinic` (all nine, `{augments.catalog}`: BUY with its price, then FIT or REMOVE; the rows are the part `screens:augment_row`). Pause's Team Management opens `pause.team`, her crew from the UI value `crew.members` (`{id, label, status, action, recruited}`), each row the member and a RECRUIT or DISMISS button raising `crew_toggle` (`{id}`). Pause items whose systems are not built yet (DLC, manual)
  are there but inactive, and Save Game is live only when `{saves.can_save}` is. `app_launch` (`kind: app_launch`, read by `tools/preview/app-launch.mjs`) is classic's
  app-launch.js: a phone app opened within 0.7 s of its icon's tap grows its launch screen out of the icon (its glyph on a
  tile, its name, a line of light sweeping under it, on a ground lit in its `accents` colour by the app's item id:
  classic's `#ffc45c` for UMaps, `#ff4fe0` for NEU.ME, `#ffb347` for Car.ME) over `grow_seconds` 0.34, holds to `splash_seconds` 0.52 and fades
  over `fade_seconds` 0.34; the icon (and the HUD's M) squishes in with classic's gold tap flash. The phone rises out of
  the HUD's M button over `rise_seconds` 0.42 (its screen's own transition only fades the shade in, 0.26 s, classic's), and
  its home screen settles back from a touch larger over `settle_seconds` 0.26 when an app closes. Reduced motion skips them all. The game hands the screens `place`, `clock`,
  `weather`, `player`, `saves` and `wardrobe`, and hears `new_game`, `exit`, `save`, `load`, `wardrobe_wear` and the `options.*` and `wardrobe.*` they set.
- `libraries/radio.json` (library `radio`): her music player. `stations` (`kind: radio`, read by `src/game/mechanics/radio.mjs`): `track`, what
  it says is on, and `stations` in order, each `{id, name, logo, face, play}` (`logo` an SVG in `assets/images/stations`, 149 by 92, which the
  build embeds; `face` and `play` CSS backgrounds). `player` is the HUD's part, `style` its look, with the fonts Lobster and Raleway.
- `libraries/rest.json` (library `rest`): sleeping in a bed. `night` (`kind: rest`, read by `src/game/mechanics/rest.mjs`): `wake` the hour first
  offered (8, classic's), `asleep` seconds from Sleep to the clock's jump, the fade to black in it (1.5), and `waking` seconds more of black (1).
  Its screens, in the motif, are `rest` (the hour on a ribbon of the day's light) and `rest.asleep` (the dark). `furniture:bed` carries
  `data.station: "rest"`, so every bed is one to sleep in; a placement with `"data": {"station": null}` is only for show (Enni Cole's showroom, and the House of Death's, where nobody sleeps through a wave).
- `libraries/lists.json` (library `lists`): the lists overlay. `city` (`kind: city_lists`, read by `src/game/mechanics/city-lists.mjs`): the
  street `map`, `rows` a list shows, `refresh` seconds, `captions`, the `activities` and the `work` (rows of `text` and one place: `object` a
  template placed there, `exit` a map its doors lead to, or `cast` a person's post, on `map` when it is another; `contract`: shown once that is
  unlocked) and `attractions`, the map filters whose marks are listed. `overlay` is the HUD's part, `style` its look and its two buttons'.
- `libraries/map-ui.json` (library `map_ui`): `phone_maps`, the screen `phone.maps`, classic's phone app UMaps, opened
  from its icon and shown as a phone panel beside the phone as NEU.ME is: a gold-accented frame with the map's name, the
  chart opened on her (classic's "You are here"), the pin's detail line, zoom, recentre, pin the centre and clear the pin.
  `map`, the screen `pause.map`, classic's golden map as one of the menu's screens: the chart full-bleed (`map_canvas`)
  under classic's shared sidebars (the `sidebar`, `back` and handle parts of `freelancer-menu.json`), framed in the room they leave. The left sidebar is classic's portrait slot
  (`fl_portrait`: the maroon rounded square, its plum glow and split dashed peach rim, holding a pink mystery-person icon until
  portraits are decided, as ETERNAL asked) over the menu's nav. Both sidebars are laid out after ETERNAL's mock-up of the menu (drawn 594 px
  tall, so its sizes are kept as shares of the screen's height: the portrait, divider, item rows, pills and Back scale
  with it between a phone's floor and a desktop's ceiling) (classic's
  FREELANCER_NAV_ITEMS: Story/Missions, Augments, Character, Team, Contacts, Inventory, Map, Equipped, Skills, Collection;
  the page here lit, Team, Inventory and Map swapping one page for another (back, then open, so Back leaves the menu
  rather than bouncing between its pages), the rest inactive until built) over the lilac Back pill (`back`, its own
  item so it never leaves the screen: a short pill in the corner while the sidebar is away);
  the right is classic's Filter sidebar (its ON/OFF pills, and a row per place type, every one on at first; the UI
  value `map_filter`, its events `map_filter` (`data.id`) and `map_filter_all`). Each type is a `map_mark` resource
  (`mark_<filter>`: `filter`, the row's id and its `map_filter` key; `label`; `color`; `shape` `pin`, `diamond` or
  `badge`; `glyph`, SVG path steps on a 24 grid, each `{d, fill: true}` or `{d, stroke: width}`): Missions,
  Restaurants, Nightlife, Workshops, Clinics, Home Bases, Corporate, Pawn Shops / Vendors, Clients, Attractions,
  Special Events, Danger Zones. A row (a focusable panel) wears its mark's icon in its `mark_<filter>` panel, grey
  while that type is hidden, and its name in `name_<filter>`, wrapping to two lines when long. A placed object whose
  data names a mark (`data.map_mark`, a `map_mark` id; the landmarks do) is shown on the chart by that icon while its
  type is on, and a tap on it pins the place by its `data.label` (map-guidance.mjs `marks(map)`). On a small screen (700 px wide or 450 tall) both slide away behind classic's diamond handles
  (`menu_nav_toggle`, `menu_filters_toggle`, and `menu.nav_open` / `filters_open`, kept by `tools/preview/menu.mjs`); an open sidebar's handle rides
  its edge to close it again, and a tap on the chart closes it before it pins anything. Over the chart, the heading
  ("Map", ◀ the map's name ▶, the pin's line) and Zoom, Current map, Pin center and Clear pin. It reads `map_chart`
  (`title`, `detail`, `can_browse`, `can_clear`) and raises `map_prev`, `map_next`, `map_here`, `map_zoom_in`,
  `map_zoom_out` (one split rounded rectangle, − then +), `map_me` (the round locate button: back to her), `map_pin` and `map_clear`.
  `src/game/mechanics/map-guidance.mjs` keeps what she has charted and her pin.
- `libraries/character.json` (library `character`): `sheet` (`kind: character_sheet`, read by `src/game/mechanics/character-sheet.mjs`), what
  the menu's Character page (`pause.character` in `screens.json`) lists, after classic's Character screen: `name`, `line`, `home` and `city`;
  `wears` (`category` of the wardrobe, its `label`, and the word for `none`); `scrap`, the item counted; `properties`, the words for what a
  status effect changes (`label`, `low: true` when less is better for her), which every timed effect's modifiers need; and `stats` (a
  `property`, its `base`: a number, `{resource, field}` or a name the game hands over such as `walk`, `per` units shown as one, and `unit`).
- `libraries/freelancer-menu.json` (library `freelancer_menu`): classic's #freelancer-menu frame, which `pause.map`,
  `pause.inventory` and `pause.team` share. `menu_style` (`kind: screen_style`, added once for every screen with
  `ui.addStyles`) is its look: the sidebars, nav, portrait, Back pill, handles and filter panel moved out of the map's
  CSS, the page's middle column between the sidebars (`fl-page`, `fl-centre`, `fl-title`, `fl-note`, `fl-body`), and
  the lit nav row, one selector naming each page with its own row. Its parts, which a page takes with `use`: `sidebar`
  (`fl_left`: the portrait and the ten nav rows), `back`, `handle_left` and `handle_right` (the small screen's diamond
  handles), and `filter_toggle` (the filter's ON/OFF pills, with no bindings: a page gives its own `active` and
  `on_click`). The sidebar, Back and the left handle are `steady`, so when the nav swaps one page for another they hold
  still and only the middle fades (each page's `transition` is a fade). A page that filters lists a right panel
  (`fl-sidebar-right`) of its own rows with `filter_toggle` and `handle_right`; Team has none.
  `pause.inventory` (in `screens.json`) is the middle's Inventory title, her Personics, and what she carries as
  classic's pills, under a heading per shelf ("Weapons · 7") from `{inventory.sections}` (`id`, `label`, `count`,
  `items`), with classic's Filter: OFF shows every shelf; ON shows one shelf at a time, each an `inventory_filter`
  resource in `items.json` (`shelf_<id>`: `filter`, `label`, `categories`, the item categories it shows: Consumables,
  Collectibles, Weapons, Attachments, Pets, Vehicles and Creatures (both under the `mounts` filter), and Items for her
  furniture, last as the longest; a category no shelf names goes under Other). A pill
  (`fl-inv type-<category>`, classic's colour for each kind: violet weapons, crimson consumables, moonstone
  collectibles, rose-gold mounts, amber furniture, and spell and cosmetic kept for later) shows the icon, the name with
  EQUIPPED while it is worn (the pale pill, `active`), the description and a QTY chip. The list takes the whole middle area, and each pill sizes itself to the width it gets (the shelf list is a size
  container), so a phone keeps everything inside the capsule; the class is not `fl-pill`, which is the Filter switch's. Its gold diamond
  (`pill_node`) opens its one action (`pill_equip` EQUIP or UNEQUIP, `pill_consume` CONSUME), which raises `use_item`;
  one pill is open at a time, and a tap on the pill itself opens it too. The same diamond is the handle a pill is
  dragged by up or down its shelf (the list's `reorder`): the order is kept in saves (`inventory.order`, item ids) as
  classic kept entryOrder. Classic's DROP and INSPECT actions wait for a world drop and notes. It reads
  `inventory_filter` (`on`, and each shelf's id) and raises `inventory_filter` (`data.id`), `inventory_filter_all`,
  `inventory_node` (`data.id`) and `inventory_order` (`value`, a shelf's item ids in their new order); when a shelf is
  empty it says so ("No owned pets"). Each row of `player.items` carries `description`, `count`, `slot_item` and
  `usable` for it. `pause.team` is the middle's Team title over the crew rows. `tools/preview/menu.mjs` keeps the
  shelves, the pills' order and open pill, and the small screen's open sidebars, which close again when the menu closes.
- `libraries/traffic.json`: the city's cars, every type extending `car` (the engine's `vehicle` with what all cars share: their
  look's `layer` 1, `lean` 0.6 and `solid_body` true, so the draw order weighs each car as one rigid body of eight-sided outlines, and `vehicle_template` `max_speed` 700 a second (about 50 km/h), so a street's own `speed_limit` and not the engine vehicle's 240 sets how fast traffic drives, and `acceleration` 200 (4 m/s², the engine's 140 left queues at a short green); a change for every car goes there, once), drawn at real size (no `scale`): `sports` (4.30 by 1.88 m, 1.27 m high), `sedan`
  (4.84 by 1.84 m, 1.46 m) and `suv` (4.90 by 1.96 m, 1.74 m): tyres, a body in `$paint` with a raised bonnet and (sports, sedan) boot lid on it,
  the glass cabin, the roof (body, panels and roof each drawn raised with the engine's `shoulder`: a shoulder shaded from the world's light and an inner outline in `$paint_lo` round its top), mirrors, and headlights and tail lights that glow; and ETERNAL's `lady_blackmark` (the Lady
  Blackmark V1, 5.31 by 2.02 m over its rear flares, 1.63 m high, `data.brand: 'Lady'`) in fifteen parts measured off its blueprint: tub, rear
  wings, cream cap (`$cap`, `$cap_hi`, `$cap_lo`) outlined in a champagne gold trim (`$gold`, `$gold_hi`), cab glass, roof, hood, the Lady, pontoon front wings with headlamp lips,
  nose, bumpers, champagne gold mirrors (each raised part drawn as the sketch draws depth with the engine's `shoulder`: its outline the foot of a shoulder shaded from
  the world's top left however the car turns, and an inner outline set in from it as its top), and `signals`, whose layers switch on the car's `turning_left` / `turning_right` (set by the
  traffic agents): its three red tail lamps a side while not turning that way, else amber sweeping outward (a `pulse`
  with `on` windows) with the front wing's marker blinking in time;
  each car's `collision_shape` is a convex `polygon` traced round its drawn body (the body's footprint, mirrors left out; her
  Lady Blackmark round her solid parts), 10 to 14 points mirrored across the car that sit within 3 units of the drawing,
  so a car is hit at its rounded nose and tail, not at a box's corners (`driving` reads a car's half length and width from it);
  every car's lights are parts in `resources` (`headlight_beam` and `headlight_lamp` in `$headlight`, each type's own colour in its look
  values, the headlamps' glow too; `underglow`, an `area` light the size of the car plus a margin, in `$underglow` at `$underglow_strength`
  and `$underglow_glow`, which the base `car` sets to 0 unless a template or style supplies one); `car_style` (`kind: car_style`) says how
  a car's own style (cars.mjs `restyle`) becomes look values: `paint_hi` and `paint_lo` shaded `shade.hi` lighter and `shade.lo` darker
  from its paint, and an underglow lit at `underglow_strength` 0.85 with `underglow_glow` 0.9;
  The Vesper 01 (`traffic:vesper_01`) parks east of the Silver Queen door at [1020, 2490]. It inherits
  `traffic:car`. Its front wheel and bars use the two steering slots, and the `chain` drivetrain drives one rear wheel.
  `data.single_track` centers spray and skid marks. `data.handling` overrides individual drive settings before augments.
  Its single seat uses `data.saddle` (local rider position) and the live humanoid. `data.riding` names the steering component (`bars`), its local `grip`, the bike-local `peg` and left foot's `ground` point. The mirrored targets use positive Y for the right side. `seat_height` and lateral `lean` are world units, `plant_speed` and `lift_speed` bound the transition from ground to peg in units per second.
  Saddle riders keep their hands on the bars and cannot lean out to shoot.
  Four-wheel cars' wheels are parts of their own (`wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, each at its tyre's middle; the `tyres`
  component keeps the shadow; project tool `wheel_parts.py` split them): `traffic:car` gives every car `data.steers` (the front pair, share 1)
  and `data.drivetrain` (`{use: traffic:rwd}`); the `fwd`, `rwd` and `awd` parts list the wheels each drives (`drives`), and a car picks
  one (my picks: the sedan FWD; the suv, Apex and Bastion AWD; the rest RWD). `steered_wheels` (`step` 0.08 rad, `reach` 300) and
  `tyre_smoke` (from a slide of 45 a second, full at 260, or the handbrake above 140; 90 puffs a second from each driven wheel, carrying .3
  of the car's speed) are read by wheels.mjs; `tyre_smoke_puffs` is the smoke: soft pale dots that grow to 62 across and fade over 1.4 to
  2.4 s, drifting back and with the wind, lit by the lamps they pass.
  `car_brands` (`kind: car_brands`, read by garage.mjs) is classic's three makers (vehicles.json): each brand's `name`, the `paints`
  its cars come in (the first is how a new one is delivered), its `headlight` and `underglow` (`null`: none; Gelfash's), its engine's
  `hum` (a `hum` record in sounds.json, read by engine-sounds.mjs: classic's ENGINE_HUM per brand as data, `hum_lady`, `hum_zenxera`
  and `hum_gelfash`, and a new `hum_luxure`, lower, darker and smoother, with a soft sub-octave and a slow shimmer; every hum's bank closes at 1800 Hz,
  Luxure's at 1300, darker than classic's 2600), and its
  `tier` (classic's: Ultra luxury, Mid luxury, Economy), and `models` by id, each `{name, type, spec}` (the car type that draws it, and
  classic's spec sheet out of 100, against the record's `spec_labels`: top speed, traction, acceleration, toughness, lighting): Lady's Blackmark V1 (`lady_blackmark`), Zenxera's Stratos, Apex and
  Bolt, Gelfash's Commuter, Ranger and Sprint (sedan, suv, sports). Each model has its own layered drawing from classic's: Zenxera's jewel-cut `zenxera_stratos` (prism wedge),
  `zenxera_apex` (cut like a brilliant) and `zenxera_bolt` (arrowhead), flat planes each shaded as it faces the light with a see-through film so
  they read on any paint, cyan creases; Gelfash's are the city's own `sedan`, `suv` and `sports` (ETERNAL: the
  original cars are Gelfash); and Luxure's premium boxes (ETERNAL asked: muscle-car and big-SUV cues), the
  `luxure_vandal` coupe (stripes, scoop, ducktail), `luxure_sovereign` sedan and `luxure_bastion` SUV: long hoods with a power bulge, a
  blacked full-width grille with quad lamps in chrome, a chrome beltline, a racetrack tail lamp. They stand at real heights: the Bolt and Stratos 1.1 m, the Apex 1.2, the Vandal 1.35,
  the Sovereign 1.45 and the Bastion 1.85. Height is cover: a gun held up fires at 1.4 m, so the Sovereign, the Bastion, the sedan and the suv stop it
  and it passes over the rest. Made by project tool `brand_cars.py`. The city's street cars come in all four brands: each keeps its body type and paint, and its paint picks the
  brand (Zenxera's colours drive Zenxera's model, the dark city colours Luxure's, the rest Gelfash's; about one dark SUV in 25 is a Blackmark),
  written into `maps/sdc.json` by project tool `street_brands.py`. Classic's trucks and the Blackmark V3 wait for their own drawings;
  their bodies are `cover: true`, so at night a car hides the lit road markings under it. And the junctions' lights as the
  classic drew them, in its colours: `signal_head` (a housing on the kerb, its green, amber and red lamps lit by the
  properties `go`, `amber` and `red`), `stop_bar` (across the way in) and `walk_strip` (along each kerb of a crossing:
  `walk`, `wait`, and `flash` blinking), on the ground under cars and people, their lit parts glowing at night. The city's
  `agents.settings.looks` names them.
  The city's `agents` profiles pick their paints.
- `libraries/dances.json` (library `dances`): the dances, made big to read from above. `moves` (`kind: dance_moves`, read by
  `src/game/mechanics/dancing.mjs`): `tempo` (120 bpm, classic's relaxed no-music tempo: the dancers' own beat when no
  track with a `bpm` plays), `fade` (0.25 s into a move) and `stop_fade` (0.3 s out of one), and `moves`, each
  `{id, label, icon, clip, path}` (`path`: its picture on the emote wheel, an SVG path in the box 0 0 24 24): `hip_wiggle`, `twirl`, `fist_pump`, `fist_shake`, `raise_roof`, `disco_point`, `shimmy` and
  `side_kick`, in the order the DANCE picker lists them. `clips` (`kind: clip_set`): their clips, `dance_<id>`, each a
  loop whose second is one beat (2 beats a loop, the twirl 4), written by `tools/dance-clips.mjs` from the poses in it
  (edit the poses there and run it; it keeps `moves` as it is). They move the arms out wide and only half way up (an
  arm straight up is lost from above), throw the hips a hand's width (`pelvis` 9 units), bob the whole body by scaling
  the `root` (nearer the camera), and the twirl turns the `root` a full turn in two beats.
- A map's `dance_floor` resource (`kind: dance_floor`, `<map>:dance_floor`, read by `danceFloor` in
  `src/game/mechanics/dancing.mjs`): dancers made when the map is entered. `area` `{x, y, w, h}` they stand in, `count`
  (up to 40) of them `spacing` apart (each moved to the grid's nearest clear spot), facing `face` give or take 0.6 rad,
  made from `template` and dressed with one item of each `wardrobe` list (`cosmetics:catalog` ids: an outfit, a wig, a
  skin), dancing `moves` (ids of `dances:moves`, all of them when left out), each changing to another every `change`
  [fewest, most] beats. No map has one now: Moon City's floor is danced on by its crowd (a `crowd`'s `dance` act, below),
  with its wardrobe lists.
- A map's `crowd` resource (`kind: crowd`, `<map>:crowd`, read by `src/game/mechanics/crowds.mjs`): a venue's ambient
  crowd, classic's venue-crowd.js and club-life.js, cafe-life.js and lobby-life.js. `size` `{low, medium, high}` guests
  at the busiest hour by the settings' Crowds slider (`options.crowds`), `hours` `[{from, to, share}]` (else `quiet`),
  `least`, `prefill` (the share already in on entering, part way through a visit), `pace` `{gap, thin_gap, thin}`
  (seconds between arrivals), `gates` (spots or points they come in and leave by), `wardrobe` (a street wardrobe:
  `{wardrobe, extras}` of `cosmetics:catalog` ids), `pools` (claimable places, one guest each: lists of `{at, face, sit,
  from}`, `from` the point a seat is stepped up to from; or `{grid: {x, y, w, h, step}, avoid, clear, face}`; or a line, `{line: [places], call: [min, max] s, by, sign}`, front first: guests join its tail, move up, and the front one is called on, waved in by the staff member named `by` with the emote `sign`), `around` (`{at, near, gone}`, for a crowd out in a big map: there only while the view's middle is that near; its guests' glowing clothes are live lights, `live_emission`, never baked), `acts`
  (`{pool | at, face, wait: [min, max] s, emote, sit, inside, else}`; `inside: false` is done only on the way in, `else`
  is the act when its pool is full), `visits` (`[{share, steps, from, to, party}]`, `from` and `to` where its guests come in and leave in place of the gates, `party` `[min, max]` how many come together, standing round each stop facing each other and leaving together, a step an act, `{pick: [..] | {act: weight}, count}`
  or `{chance, step}`) and `staff` (`[{name, at, face, wardrobe, voice, watches, rounds}]`, `voice` one of `speech.json`'s, `watches` `{at, reach}` a place they mind: they turn to whoever came there last, her too, then back; the club's bouncer minds the entry, as classic's did). Converted from classic: the club (8, 16,
  26 guests; busiest 22:00 to 03:00; bar stools, the rail, booths, high-tops, the dance floor's cells clear of the poles
  and the three dancers, the powder room's mirrors and settee, urinals, the gents' sinks; bouncer, barback, attendant),
  the café (6, 10, 14; busy 07:00 to 10:00; the queue, the pick-up end, chairs, armchairs by the hearth, booths, the
  window bench, books, the pastry case, the record player) and the lobby (8, 14, 20 at all hours; the desk queue,
  lounges, the floor; arriving and leaving by the doors, the portals and the lifts; bellhops, concierges, a valet).
  The city's (`sdc:crowd`) is the line outside Moon City, after classic's: a bouncer at the head of the west rope, across the
  carpet from it, waves the front one in every 8 to 14 s (classic 5 to 11). Made up: the line's six places along the rope's L, the
  sizes (11, 16, 22 counting everyone out front), the hours, the way in round the west end of the valet lane (guests steer
  round people but plan no way round a parked car), and what they wear (`wardrobe:night_out`,
  which the club's guests inside wear too, in place of classic's casual and runner outfits and hats). Others come out of the door in
  twos and threes, stand talking by the two parked cars or on the east side of the plaza for 14 to 30 s, and walk off: all made up.
  Every walk is laid clear of the two parked cars, which people would push (a test checks it).
  Made up: the club's sizes (classic's 14, 24, 34 cut for the phone: each guest is a whole humanoid, classic's were
  cheap impostors; the preview starts at Low), classic's poses as the emotes there are
  (dancing a dance of `dances:moves`, leaning at the rail, laughing and nodding in a booth, polishing), the staff's suits.
- `libraries/shops.json`: the city's shops. `torque_auto` (`kind: car_shop`, read by `src/game/mechanics/car-shop.mjs`) is Torque Auto, after
  classic's auto shop: `name`, `screen` (the UI screen that shows it, `car_shop` in screens.json), `prices` per change (`paint` 75,
  `headlight` 100, `underglow` 150 PP, classic's), and the swatches offered: `paints` (classic's; a car's own brand colours, from
  `traffic:car_brands`, are offered before them), `headlights`, and `underglows` (`null` is none); `car_prices`, the showroom's cars by
  model id (classic's prices: Lady 15000, Zenxera 3000, 4500, 6000, Gelfash 1200, 1800, 2500 PP), and `sell_rate` 0.4 (classic's: a car
  sells back for that share of its price). `enni_cole` (`kind: store`, read by `src/game/mechanics/store.mjs`) is Enni Cole's
  store: `name`, `screen` (`store` in screens.json, which extends `car_shop` for its look), and `departments`, each `{id, name, hint?,
  offers}`, an offer `{object, name, price}`: the furniture record sold and its PP (Living: the patio sofa 600, sage loveseat 800,
  velvet sofa 1200, cream sofa 1400, velvet settee 1600, channel couch 2400; Sleep: the nightstand 300, the beds 2000 to 2800). The
  prices are new (classic's Enni Cole sold nothing). What she buys is kept as a count per object, saved as `home.furniture`.
  A store may also have a store-wide `hint`, and a department may give a `stock` `{catalog, category}` in place of `offers`: every
  piece of that category in the catalog resource with a price above 0, at its own name and price (the price is written once, in
  the catalog). `neural_systems` is classic's Neural Systems counter (Prisma, `neural_store` in screens.json, which extends
  `store`): the `cosmetics:catalog` outfits, hair, skin, legwear, hats and jewelry, each owned once and kept by the wardrobe
  (`player.wardrobe`: `{owned, worn}`; she starts with the catalog's `default` pieces, NEU.ME lists only what she owns).
  `workbench` (`kind: crafting`, read by `src/game/mechanics/crafting.mjs`) is the crafting table in her apartment,
  classic's SCHEMATICS (story/missions.js) and crafting screen: `name`, `screen` (`workbench` in screens.json, which
  extends `store`), `scrap` (the item it is paid in), `hint`, `kinds` (the screen's tabs: `{id, name, role, color}`, in
  classic's colours, Attachments lavender and Weapons rose gold) and `recipes`, each made once: `{id, kind, name, icon,
  description, scrap, chips}` and what it makes, an `item` (into her inventory), a `cosmetic` (a piece of its `catalog`, owned in the wardrobe) or a
  `flag` (a story flag), with `requires` (a wardrobe piece owned first) and `unlock` (`{flag, hint}`: a story flag set
  first, its hint on the card). Classic's eight gear schematics and prices: the Laser Sight 150, the Mirror Blade 200,
  the Bloodthirsty Muzzle 275, the Crimson Edge 300, Vampiric Fists 350, Golden Child 500, Golden Retribution 400
  (unlocked by beating Lilitu alone in the palace: `gauntlet.lilitu_alone`) and the Mirrored Glass 650 (an Accessory,
  gold, made from the Crystal Glass she owns), and the Clothing Dyer 1000 (For the Apartment, rose: the story flag
  `home.clothing_dyer`). `clothing_dyer` (`kind: dyer`, read by `src/game/mechanics/dyer.mjs`, classic's engine/dyer.js)
  is the dyer itself: `screen` (`dyer` in screens.json), `scrap`, `fee` (20 a piece dyed, classic's), `hint`, `flag`,
  `station` (`{map, object, at}`: `stations:dyer` in her bedroom at classic's spot, [1205, 229]), the outfit colours it
  dyes (`keys`, with their `labels`: the top, bottom and shoes and their trim, lining, accent and stripe, classic's
  DYE_PARTS), the `companions` that follow a dyed colour (a `<key>_seam`, `_sheen` or `_shade` keeps the step it had
  from its colour) and classic's 24-colour `palette`. Dyes are kept per outfit in the `player.wardrobe` save section
  (`dyes`: `{outfit: {key: hex}}`).
- Enni Cole’s Emporium has two runs of twelve 40 × 360 displays. Each department extends `furniture:emporium_aisle` and shares walnut framing, amber strips and lighting through the `aisle_*` parts. Stock panels face east and west. The overhead layer carries the department number, label and samples, including Bath & Body (08) and Books & Stationery (09). Both runs use the same department template.
- **Anything to sit on**, in whichever library, says so: `data: {behaviour: 'sit', label: 'Sit', sit_spots: [{at: [x, y], face}]}`, its seats in its
  own space as drawn unturned (`face` in radians, left out on a stool: whoever sits keeps facing the way they came). `sitting.mjs` reads them.
- `libraries/furniture.json`: furniture as data, each piece layers at their real heights recoloured by its look values. The couches
  (`velvet_sofa`, `velvet_settee`, `cream_sofa`, `channel_couch`, `sage_loveseat`, `patio_sofa`, `crescent_sofa`, the upgrades of the
  classic sofas) and Moon City's own pieces (`moon_city_*`, `champagne_table`); `bed`, the apartment's queen bed after classic's
  (a blush channel-tufted headboard with gold studs, a wine duvet quilted in a diamond stitch, the sheet folded back, euro shams,
  pillows and a lumbar, a knit throw at the foot), its colourways `bed_noir`, `bed_ivory` and `bed_sage` (each `extends` it with its
  look values `main`, `frame`, `duvet`, `sheet`, `pillow`, `accent`, `throw`, `trim`, `leg` and its own side materials), and
  `nightstand` (walnut, a pleated lamp shade, a book, a bud vase). The beds and the nightstand are written by `furniture_bed.py`
  (kept with the project's tools): a walled layer keeps only its body's outline, its details lying flat on its top in a layer with no
  walls (walls cost a frame's time for every outline in their layer), and is `cover: false`, so a room's lamps light it as they
  light the floor. They are placed in the interiors by `place_furniture.py` (placements `furn_*`: the apartment, Enni Cole's
  furniture floor, the penthouse suite, Cozy Cafe), which hangs the nearest lamp over each couch (`height`
  75), as a couch's back keeps the night unless a lamp stands over it.
- `libraries/scenes.json`: the story's scenes, `scene` resources played by the engine's scene player
  (`src/engine/basement/scenes`, its README has the steps and conditions) through the game's verbs in
  `src/game/mechanics/scenes.mjs`, and the screens they show. A scene: `name` and `group` (the scene list), `steps`,
  `flag` (set when it ends, default `seen.<id>`), `start_when`, `once`, `skippable`, `setup` (what a jump from the scene
  list readies: `map`, `at` and `face` where she stands, `time` on the world clock, `player: "hide"`, `people:
  [{cast, at, face}]` brought in whatever their shift, `flags`). The game's verbs: `spawn` (`at`, `face`, `keep`: a
  person the scene brings in leaves with it unless kept), `place`, `move` (`to`, `run`, `face`, `offset`), `face` (`to`),
  `look` (`at`), `emote` (`play` a dance or emote, `wait`, or `stop`), `sit` (`at`, `face`, `from`), `stand`,
  `expression` (`mood`), `player` (`hide` or `show`, `at`, `face`), `camera` (`move` or `cut` with `to`, `zoom`, `seconds`,
  `ease` (`linear`, `smooth`, `in_out`, `out`, `in`), `offset`; `follow` with `who`; `zoom`; `shake` with `amplitude`
  and `seconds`; `player`), `say` (who, `text`, `mood`, `auto` (true for its reading time, or seconds), `side`),
  `narrate`, `clear` (`line`, `marker` or `all`), `card` (lines on black, `sign`, `every`, `hold`), `marker` (place,
  `time`, `seconds`), `fade` (`out` or `in`, `seconds`), `bars` (the letterbox), `memory` (0 to 1: a flashback's
  vignette), `map` (a map, `at`, `face`; a skip waits for it) and the player's `choose` (`timer` seconds picks `default`).
  Conditions may name `map` (she is on it) and `near` (`within` of a place). A place is a point, a spot of the map's
  `spots`, one of its `landmarks`, or someone on it; a face is degrees (0 east, 90 south) or a place to face. Classic's
  ticks are written as seconds (ticks / 60). `prologue` and `van` are classic's story/scenes/prologue.js and van.js with
  the novel's lines; `new_game` plays both (`player:start`'s `scene`); `bartender_talk` is one of classic's Bartender
  talks with a topic; `grum_talk` is classic's Grum North (story/npc-dialogue.js): his line, his record (`{flag:gauntlet.best}` in a line
  reads a flag), and Gauntlet (the `gauntlet` screen, his menu of arenas), Boss replay (the `boss_replay`
  screen, his menu of bosses) or Leave, each told to the game as an `event` once the talk ends. Flags they set: `mirabel_favor`, `mirabel_deposit`, `bond.<crew id>` (made up: classic changed
  each crew member's relationship), `talk.bartender.name`. The `scene` screen (lines with the speaker's name in their
  colour and a placeholder portrait, choices, the timer, title cards, the place marker, the letterbox, fades, Pause and
  Skip, tapped twice) reads the UI value `scene`; `pause.scenes` lists every scene to play from its start.
- `libraries/people.json`: the game's named people, read by `src/game/mechanics/people.mjs`. `cast` (`kind: cast`): each person by id
  (snake_case of their classic name; ids are kept in saves and scenes, never rename one): `name`, `colour` (classic's speaker colour),
  `temperament` (the mood a line falls back on, classic's CHARACTER_TEMPERAMENT, else `neutral`), `talk` (true for classic's talkers:
  Anavia, Mirabel, Barista Ren, the Bartender, Dr. Yin, and Torque), `scene` (a talker's scene, played when she talks to them: the Bartender's `scenes:bartender_talk`, Anavia's `scenes:anavia_talk`, Grum North's `scenes:grum_talk`), `opens` (a talker's screen, opened when she talks to them: Torque's `car_shop`, Barista Ren's `amber.offer`, Concierge Lux's `store`, Prisma's `neural_store`), then either `crew` (a crew member, dressed from `crew:crew`) or a body: `body`
  (`engine:body_female`, `_male` or `_androgynous`), `build`, `skin` and `wear` (wardrobe garments with values, converted from classic's
  cast.json appearances; an android's `skin` is its finish's colour and it carries `android: true`), and `values`, more look colours by name, as the player's `shirt` and `hair`). Every body, the player's, the street's, the crew's, the enemies' and the dancers' too, is made by `src/game/mechanics/person.mjs`. The cast's `player` record is her: `Her`, the preview walker's purple shirt and dark hair. `expressions` (`kind: expressions`):
  `moods`, classic's 13 faces plus `neutral` (`brow {lift, tilt, arch, raise}`, `lids {top, bottom}`, `gaze {x, y}`,
  `mouth {curve, open, width, smirk}`, `blush`). `moods` (`kind: mood_rules`): classic's inferMood as `rules`, the first whose tests all
  hold picks its `mood` (`words`: one of these words; `ends`, `starts`, `has`: text or a list of it; `max_words`). `settings`
  (`kind: people_settings`): the body `template`, posts (`drift` 7, `settle` 0.7 s, `retry` 2.5 s: classic's), `walk` 60 and `run` 140 a
  second, `arrive` 4, `turn_speed` 8, `stuck` 3 s (a walk that gains less than `arrive` in that long is blocked), `talk_reach` 60, `seat_reach` 30 (how near a piece she is to sit on it) and `seat_seconds` 0.35 (stepping on to a seat or off it, `src/game/mechanics/sitting.mjs`), `fade` 0.5 (seconds everyone but her takes to fade in and out of sight, `src/game/mechanics/fading.mjs`), `player` (the cast id that is her: `player`), and `extra_pose_picture` (optional, the renderer's `look.pose_picture` given to extras, a venue's crowd: `{radius: 80, near: 220, zoom: 0.8, rate: 12}`, as the street's walkers).
- `libraries/speech.json` (library `speech`): speech bubbles. Its `voices` are sets of lines by name (`double_nights`: the hotel's robots; `moon_city_bouncer`: the club's, deadpan; `moon_city_valet`: the two valets out front, chatty; `double_nights_one` and `double_nights_another`: the hotel's two doormen, who talk about each other), each with any of the `lines` and emotes, and `bumps` if its owner counts how often she bumps into them (`{again, forget, then}`: the first gets a `bumped` line, each after it the next set of `then`, the last from there on; closer than `again` s is the same bump, `forget` s without one starts over; the bouncers': deadpan, a warning at the third, respect at the fifth, all made up); a cast record, or one of a crowd's `staff`, takes one by `voice`, and with `talk: true` may have `says`: its talks, each a line or a list of beats (the guards': classic's moonrise joke). `speech` (`kind: speech`, read by `src/game/mechanics/speech.mjs`):
  `lines` by what sets them off (`roaming`, `weapon`, `danger`, `bumped`, `near_miss`, `hit`) and by her emote; `answers`, the named
  people's own answers to each emote (by cast id); her `emotes` (`id`, `label`, `path`: the face, an SVG path in the box 4 5 16 14).
  Every word is classic's but the voices', which are new. `chance` is a line's chance a second (classic's per-step chances times 60), `danger_reach` 500,
  `weapon_reach` 180, `emote.reach` 180 and its `answer` after 0.4 to 0.6 s, `read` (1.83 s and 0.033 a letter, 3.67 at most),
  `cooldown` 8 to 12 s and `grace` 1.5 s are classic's too. `noise`: a noise of hers that carries `least` or more alarms people, `chance`
  0.25 and up to `closer` 0.6 more the nearer. Made up: `most` 5 talking at once and none within `gap` (across, down) of another; `range`
  520 and `every` 0.25 s, how the grid is asked; `near_miss`, her car at `speed` 260 or more passing within `reach` 80; `above`; `size`
  (CSS pixels at zoom 1, growing with the zoom between `least` and `most`); `tones`; `alarmed`, the lines said in the danger look.
  `looks` (`kind: speech_looks`): the `looks` the settings' Bubbles offers besides Off (`stitched`, `light`, `neon`), the `default`, and
  their `css`: each look styles the same elements (`.bb`, `.bb-body`, `.bb-name`, `.bb-text`, `.bb-face`, `.bb-tail`) under `.bb-<look>`.
  `wheel` (`kind: emote_wheel`, read by `src/game/mechanics/emote-wheel.mjs`): her emote stick's slots, in px and degrees (90 straight up).
  `rings`, each `{of: 'emotes' or 'dances', radius}` with `from` and `to` (its entries spread evenly between) or `angles` (one each):
  the faces at 77 where classic had them round the paw, the dances outside them at 138; `dead` 34 and `reach` 60, how near the middle
  and how far off a slot picks nothing.
- `libraries/emotes.json`: the people's emotes besides the dances, written by `tools/emote-clips.mjs` (edit the poses there and run it).
  `emotes` (`kind: emote_set`): `fade`, and `emotes`, each `{id, label, icon, kind, clip}`; `kind` is `once` (wave, nod, shrug, laugh,
  point, clap: played through, then they stand again) or `hold` (classic's `arms_crossed`, `hands_on_hips`, `lean` (lean_rail) and
  `polish`, and `sit`: lasting until stopped or until they walk). `clips` (`kind: clip_set`): their clips, `emote_<id>`, in seconds. The
  wave, nod, shrug, laugh, point, clap, lean and sit are new; classic had only the held poses, as still pictures.
- A map's `people` resource (`kind: people`, `<map>:people`): `placements`, each `{cast, at, face, emote, hours}`, classic's layout NPCs (the city's: Grum North by the Scrapyard's Zib stop, all day, as classic); `emote` is a dance or an emote they keep
  up at their post (classic's appearance `pose`: the Bartender, Ren, Chef Koda and Chef Amara polish, Dr. Yin crosses her arms, the guards stand
  hands on hips).
  `hours: [from, to]` ("HH:MM", round midnight when `to` is earlier) is a shift on the world's clock: the person is there only then, and one
  person may have several placements as long as their hours do not overlap. `arrive` and `leave` name the spots a shift starts and ends at
  (the door). Shifts so far: Ren 07:00 to 23:00 and Chef Koda 07:00 to 22:00 at the café, the Bartender 20:00 to 05:00 at the club (made up:
  classic kept them there all day).
  A map's `spots` resource (`kind: spots`, `<map>:spots`): `spots`, named places `{at, face}` the people and the scenes walk to.
- `libraries/crew.json`: `crew` (`kind: crew`), her crew, classic's permanent teammates (GameEngine.teammates, entities/npc.js,
  CONFIG.COMPANION), read by `src/game/mechanics/crew.mjs`. `team` (`player`, hers: their rounds never hurt her or each
  other), `home` (`apt_949`: the downed are back there). `members`: `victoria`, `yenna`, `sabrina`, `max`, `josh`, each
  with classic's `name`, `label`, `bio`, `accent`, `weapon` (a weapon template), `burst` and `burst_gap` (classic's burst
  size and delay, ticks / 60) and `spread_share` (classic's `accuracyMod`, the weapon's spread times this), and their
  look from classic's cast.json as the wardrobe has it: `skin`, `build` (an engine body build) and `wear` (garments and
  their values; Victoria's pink afro and Sabrina's whole look are the catalog's own, the rest converted, their seams and
  hair shades worked out from the colour). `follow` (CONFIG.COMPANION): a ring `radius` 65 behind her spread over
  `arc_degrees` 240, at `cruise` 1, `match` 1.8 and `catch_up` 2.4 times her `walk` 70 past `match_distance` 30 and
  `catch_up_distance` 100 from their slot, stopping within `arrive` 6, re-planning every `replan` 0.5 s, put back
  beside her past `teleport` 300. `fight`: `range` 400, a rest of the weapon's interval times the burst (at least
  `rest_min_shots` 2), `spread` 0.12 for a weapon with none (classic's), facing a target `hold_facing` 0.33 s after a
  shot, in a fight while a hostile is within `enemy_near` 400. `health`: `health` 100, a body of `radius` 14; out of a
  fight `regen_after` 3 s they heal `regen` 1 every `regen_every` 0.5 s; under `stim_below` 0.3 they take one of their
  `stims` 3 (`stim_heal` 50, `stim_gap` 2 s apart); within `aura_reach` 120 of her, `aura` 1 every `aura_every` 1 s.
- `libraries/driving.json`: `drive` (`kind: driving`), her driving, read by `src/game/mechanics/driving.mjs` (classic's
  engine/cars.js and GAME_DB `vehicles.drive`). `reach` (70): how far her centre may be from a car's body to get in;
  `exit_gap` (24, classic's `seating.exit_clearance`): how far out from the side she steps. `handling`, how every car
  handles with her at the wheel (the vehicle motor's `max_speed` 1200 and `reverse_speed` 400 a second, about 86 and
  29 km/h; `acceleration` 520, `braking` 1300, `max_steering` 0.6 rad, `steering_rate` 5 (0.12 s to full lock), `lateral_grip` 9, `drag`
  0.25, and `wheel_base_share` 0.66 of the car's length, classic's axles a third of it either side of the centre).
  Driving uses 7 px of dead travel on the 60 px touch stick. For steering, `stick` shapes the remaining push
  with classic's 30% linear and 70% power (2.2) curve. `light_lock` 0.35 fades in over the first 15% of travel
  outside the dead zone. `full_lock_push` 0.6 is measured after shaping. `center_gain` softens small heading
  corrections. `turn_rate` controls exponential turn-in, multiplied by 1.6 for countersteering. On release the
  rate rises from `return_rate` to `fast_return_rate` with speed (all rates in inverse seconds). Per-vehicle
  `data.stick` can override these settings, as on the Vesper. `yaw_damp` 0.08 (the wheel unwinds by this times the car's turn in rad/s, classic's 5
  a tick), `haul_back` 1.9 rad (pulled back further than this off the nose while rolling, the stick is the brake),
  `reverse_below` 30 (under this speed down is reverse, not brake), `reverse_lock` 0.6 (backing up the wheel turns this
  share as far, classic's REVERSE_STEER_FACTOR); backing up, the stick points where the tail should go. `camera`: `wheel_zoom` 0.5 of the zoom at the
  wheel, `lead` 0.4 s of the car's velocity ahead, eased over `lead_ease` 0.7 s (classic's 700 ms), and at speed down
  by `zoom_span` 0.25 to no less than `zoom_floor` 0.75 (classic's CAM_ZOOM). `own_car`: her car's id (`blackmark`, cars.mjs): the car is a placement on its map like the parked
  ones (`maps/sdc.json`: `traffic:lady_blackmark` in her bay, 949, the middle of the three in the Silver Queen's motor court
  (classic's `parking_spot`), nose to the wing's wall, `authored_id`
  and `data.car_id` `blackmark`, `data.permanent` true, its `data.label` shown in the prompt).
  `garage` (`kind: garage`, read by garage.mjs): her cars, after classic's PlayerGarage: `first` (`{id, brand, model}`: her Blackmark,
  never sold; its id is `own_car`'s), `map` (`sdc`) and `bays` (`[{at, rotation}]`: the motor court's two GUEST bays either side of
  hers, nose to the wing's wall as hers is): a car she buys stands in a free bay, so she owns at most three.
  `handling` also carries the two-axle tyres: `tyre_model` `two_axle`, `front_grip` and `rear_grip` 1,
  `cornering_stiffness` 18, `max_lateral_acceleration` 1600 (classic's driven car held far more; 800 turned in about a
  quarter as far as classic in the first half second), `grip_lock` 1.5 (at speed the wheel turns no further than 1.5 times the
  angle that grip can use, so it unwinds and turns back quickly), `load_transfer` 0.3 at `load_rate` 5, and classic's
  handbrake (`handbrake_braking` 0.2 of the brakes, `handbrake_grip` 0.3 of the rear grip) and `power_oversteer`
  0.3 (throttle at full lock takes this share of the rear grip, classic's 0.2). `skids`, tyre marks at the rear
  wheels: laid while the rear slides faster than `slide` 160 a second, under the handbrake above `handbrake_speed`
  150, or braking hard above `brake_speed` 450; a mark every `every` 0.08 s, `width` 12, `inset` 14 in from the
  car's sides, in `color`, kept `seconds` 25. `crashes`: a contact faster than `crunch_speed` 150 plays `sound`
  (`sounds:crunch`) loud by `crunch_full` 900, at most every `crunch_gap` 0.15 s, and shakes the camera
  `shake_per_speed` 0.012 a unit a second between `shake_min` 2 and `shake_max` 12; a person with health hit above
  `hit_speed` 360 takes `damage_per_speed` 0.055 a unit a second (kind `vehicle`, pushed by `push_share` 0.5 of
  the car's speed, once per `grace` 0.33 s); a walker without health hit above `knock_speed` 250 is shoved and
  stopped for `knock_seconds` 1.2; on foot, a car hitting her above `run_over_speed` 240 does `run_over_damage` 10.
  `seating` (classic's seat layout and vehicle-occupants.js, read by `src/game/mechanics/seats.mjs`): a car has
  `seats` 4 (a car's own `seats` property or template data wins), two to a row, the driver's side (left) first, the
  front row `front_share` 0.35 of the half length ahead of the centre and the back `rear_share` 0.4 behind, at
  `side_share` 0.72 of the half width; each seat shoots out of its own side up to `arc_degrees` 85 either way of square,
  a stick past `knee_degrees` 65 easing into the arc's end; aiming leans one out at `lean_rate` 11.9 a second (classic's
  0.18 a tick) to `lean_out_share` 1 of the half width (the car's side), and a shot waits until `ready_lean` 0.7.
  `doors` (read by driving.mjs's `approach`): she walks to a car's front door at `walk_speed` 175 a second (her jog,
  the touch stick's full push), to a spot `door_gap` 24 out from its side level with the seat, rounding the nose or
  the tail `corner_gap` 30 out when she is on the far side, and gets in within `arrive` 8 of it; making no headway for
  `stuck_seconds` 0.5, or still walking after `give_up_seconds` 3, she gets in anyway while within `reach`, and stops
  otherwise. In by the passenger's door she slides across for `slide_seconds` 0.45 before the car answers; that time,
  as walk, decides which door is nearer. `door_sound` (`sounds:car_door`) closes behind her, in and out (not on a bike).
  `<map>:arrivals` (`kind: arrivals`, read by `src/game/mechanics/arrivals.mjs`): who steps out at a lot traffic calls in at.
  `party` [1, 2] of them, the `first` 1.1 s after the car stops, the `next` 0.9 s behind, the car waiting on `after` 2.5 s, in
  a street `wardrobe`. `lots`: `[{visit, doors: [{at, by, reach}]}]`, `visit` the way through (`drive<i>`, the i-th driveway): they
  go in at `at` (one of the doors) and the cast member `by`, once they are within `reach`, welcomes them with one of `signs`
  and a `greet` line of their voice. A new building's lot with a `through` wants an entry here (a test says so).
  `driving:occupants` (`kind: occupants`, read by `src/game/mechanics/occupants.mjs`): who is in the street's cars. Every
  car in traffic has a driver, and `passenger` 0.35 of them someone beside the driver, all of the map's agent `profile`
  (`people`). `pull`: her `seconds` 1.05 at the door, the driver out `out_at` 0.45 s in; `thrown` at `speed` 420 onto their
  back (`clip` of the clip set `clips`, in over `fade`, up again over `rise`) for `down` 1.5 s; then they `run` at `speed` 185 for
  `seconds` 9. A passenger rides along at least `ride.least` [3, 6] s, yelling every `ride.yell` [2.4, 3.8] s, and is out
  once the car goes below `ride.speed` 140 (`jump`). `tempers` (read by `tempers.mjs`): how a driver takes it. `shout`, `share`
  0.28: up again, they shout at her every `yell` s for `seconds` [5, 8], an arm out at her for `point` s (`clips`), and walk off, or run with her
  within `heed` 60. `fight`, `share` 0.12: out on their feet (`stagger`), up in `up` 0.5 s, at `speed` 150 after her with `health` 55 and a `punch`
  (a melee.mjs weapon, `damage` 6) every `every` s that shows `tell` s ahead; laid out for `beaten` 2.6 s, never killed; they stop after
  `seconds` 18, `lose` 620 away or `chase` 4 s behind her car. The rest run. What they say: `pulled`, `ridden`, `freed`,
  `angry`, `fight` and `beaten` in `speech:speech`.
  `engine` (read by `src/game/mechanics/engines.mjs`): a parked car (a map placement) starts with its engine off and
  its lights out; getting in cranks it for `start_seconds` 0.7 with `start_sound` (`sounds:engine_start`, a starter's
  four chugs and the catch), and left running it stops after `keep_running_seconds` 45.
  `engine_sound` (read by `src/game/mechanics/engine-sounds.mjs`, classic's AudioSystem.engine): a car's `hum` is its own,
  its brand's (`car_brands`), else this `hum` (`sounds:hum_gelfash`). Its pitch rises by `pitch_rise` 1.1 of its root at
  top speed (a car's own top speed, else `top_speed` 1200), its filters open with the throttle (or `open_speed` 0.6 of
  the speed; a car gaining `throttle_rise` 400 a second counts as full throttle), its whine comes in past half speed,
  and it is as loud as `level` `base` 0.45 plus `speed` 0.45 and `throttle` 0.1 (classic's was 0.72 and 0.18: quieter at idle, as
  loud at full speed). At the wheel hers plays beside the ear at
  `cabin.volume` 1; on the street the `street.cars` 4 nearest running cars within `street.range` 700 hum where they
  are, at `street.volume` 1.


### Distant street outfits

The preview applies the renderer's optional `look.pose_picture` to all street humanoids made from the same agent profile path: past `near` they are drawn as sprites, one picture per outfit, per frame of their walk and per facing, kept and shared (see the rendering README). The parameters are `radius` (at most half the picture width in world units), `near` (full detail up to this camera distance), `zoom` (maximum zoom for sprites), `frames` (sprites a clip cycle, 8), `directions` (facings, 16) and `spread` (world units of screen a sprite serves, 512). The preview uses `{radius: 80, near: 220, zoom: 0.8}` to cover the wardrobe and leave nearby interactions at full detail, and at the same distance and zoom rests their hair and hems (the engine's `animation.detail`). A venue's crowd takes the same through the people settings' `extra_pose_picture`; the player and the cast keep their usual look.

### Wave encounters

`waves.json` is the Gauntlet (classic's HordeGauntlet and GAUNTLET_MAPS), read by
`src/game/mechanics/waves.mjs`. Each `wave_encounter` is one arena or fight, keyed by
its id, on its `map` (by default the key). A run starts when its map is entered, unless
its `start` is `asked`: then only when Grum sends her there (the Sanctum's replay).
Times are seconds, distances and spawn coordinates are map units. A group starts at
`from` with `initial` enemies and adds one every `every` waves (none without it) up to
its optional `cap`; it comes in only on waves divisible by `only_every` and never on
those divisible by `not_every`; a group of `members` brings each at its own `at` with
its `variant` and `slot` (the wardens), not kept away from her. Group points take
priority over the shared fallback pool. List weapon thresholds in ascending order.
Health is base plus growth per wave (`health: null`: the enemy record's own),
multiplied by `health_factor` once per wave past `scale_after` unless
`health_scales: false` (the Demoness and Lilitu, as classic). All an enemy does to her
(rounds, claws, whips, hazards, burns) gains `damage_step` of its base per extra wave, as classic's. Eligible groups roll one chance in
`elite_every` starting at `elite_from`. A cleared wave pays once after the last death:
`reward.base` + `per_wave` × wave in PP, `scrap` × wave and `bonus` more every
`every`th wave, and `resonance` × wave of Resonance (classic's 40); a record with no
`reward` pays nothing. `last_wave` ends the run once that wave is cleared. What the
readout and the call say: a group's `call` (`[one, many]`: "6 GANGERS"), `then` (said
after: "AND SHE COMES"), `alone` (the whole call when it comes in alone: "LILITU HUNTS
YOU ALONE"; with `won`, a story flag that counts the waves she clears against it alone, as classic's
`lilituSoloWins`: `gauntlet.lilitu_alone` unlocks Golden Retribution at the workbench) and `chip` (a name, or `[one, many]`, shown while any of it stands); the
record's `name` names a one-wave fight ("Replay"). Classic's numbers:
`house_of_death` (6 gangers and one a wave to 14, rifles from wave 4, sniper rifles
from 8, a gatling gunner from wave 5 and one more every 3; every fifth wave four gangers fewer, its gunners by the chapel, and the rite), `demoness_palace` (hunters
3 + wave to 10 at 55 + 8 a wave, an alpha from wave 3 and one more every 4 at 1.9 times
a hunter's health, the Demoness every fifth wave at 1000 + 80 a wave at classic's
[900, 480], and every tenth Lilitu alone at 3000 + 100 a wave), `sanctum_replay`
(classic's BOSS REPLAY: the Triumvirate at classic's places in the Sanctum; 1500 health
each at wave 1, their own, and 50 more a wave, made up). The
`gauntlet` record is Grum's menu (`arenas`: each names its `encounter`, `label` and
`blurb`, classic's; sealed ones are `locked`) and his boss replays (new: classic had the
Triumvirate's alone): `bosses` each name an `id` (the run's key in a save, never renamed),
the `encounter` and the `enemy` in it, a `label` and a `blurb`; `replay_waves` is the last
wave she may name (`most`, the screen's slider ends there) and the one shown `first`. A
boss's numbers are never written twice: the fight is made from the encounter's own group,
at the strength of the wave she names, alone and once. A replay (any `asked` fight) pays
nothing for the wave, gives no prize, and counts for no record and no `won` flag. An `asked`
fight on an arena's map takes the place of the waves that start there. An arena's exit to the city carries
`arrive` ([30660, 26960], facing north), so she comes out beside Grum: the arenas have
no door in the city. In `screens.json`, the HUD's `wave` panel (classic's #ui-wave: top
centre, the stealth word stepping down beneath it) reads the UI value `waves.hud`
(`show`, `title`, `sub`, `chips`, `bosses` (each `{name, share}`, a health bar hung under the readout, which names it in place of its group's chip), `tag`, `spoils`, `secured`, `share`, `between`), and the
`gauntlet` screen (Grum's menu, classic's look) lists `gauntlet.arenas` (`id`, `label`,
`blurb`, `best`, `open`) and sends `gauntlet_start` with the arena's encounter id. The
`boss_replay` screen lists `boss_replay.bosses` (`id`, `label`, `blurb`, `health` at that wave),
its slider writes `replay.wave`, and a card sends `boss_replay_start` with the boss's `id`.

### Rides

`rides:zib` selects the city map and its cab agent profile. Each stop has a stable
`id`, display `label` and sidewalk position `at` in map units. Both AutoDrive
and Zib look up reachable lanes nearby. The search range is `pickup` and the
cruising speed is `speed` in units per second. A passenger pays `base` plus
`rate` per straight-line unit, rounded to whole personics. A stop's `what` is the
word or two under its name, and `mark` the `map_mark` it wears (`clinics` for
`map_ui:mark_clinics`). `signal_wait` is the seconds a trip's time allows for each
light on the way. The phone screen is `phone.zib` in screens.json; the phone itself
does not pause the game, but `phone.neume` does (its dressing room holds the camera).

### The motif

`motif` in screens.json is a `screen_style`: ETERNAL's look as classes any screen may use. `mo-script` is a script title and
`mo-rule` the hairline under it; `mo-caps`, `mo-fine` and `mo-gold` are the small wide capitals, the line beneath and money;
`mo-bar` is the bar of light behind whatever is focused (`mo-lit` keeps it on, `mo-bar-gold` and `mo-bar-rose` colour it for
going ahead and for trouble); `mo-stitch` is the stitched capsule for a thing you hold (`mo-pale` for its lilac form), ended
by a `mo-diamond`. The violet capsule is the inventory's own pill, not a general one (ETERNAL, 2026-12-31): another page takes
another of his designs and colours, as `pause.character` does (the Story mock-up's wine and ink panels, a mission band in each
buff's colour, his equip slots for her augments). A screen's own CSS only places them. `phone.zib` is the first built from it. On the HUD, Personics and
Resonance are set at the clock's size or near it, so they read at a glance.

### Vehicle lighting

The shared `traffic:car` template names temporary look values in `data.brake_lights`. The wheels system applies them during braking and restores each model’s original rear lens colours, glow and intensity on release.

### Swinging doors, lamps and the kitchen
`libraries/doors.json` lays one look over the engine's `hinged` door kind, so every map's swinging doors wear it: raised panels lined
in brass, a kick plate and a keyed lever, shaded over each door's own `color`. Each map with one names its sounds in
`audio.doors.hinged`: `swing_wood` (the apartment, the cafe, Enni's upstairs, the suite), `swing_heavy` (the palace, the House of
Death, Moon City) or `swing_metal` (Torque Auto, Neural Systems), each `_open` and `_shut`. `libraries/lamps.json` holds indoor lamps
with no light of their own (a map puts its light where they stand); `libraries/kitchen.json` holds the apartment's kitchen.
The workbench's scanline is a layer's `drift`, its ember and its tablet's glow are `pulse`s.

### Rooms she is not in, and roofs
A map's `room_look` (ROOM_LOOK: the rendering README, *Rooms unseen*) says how its other rooms are shown; left out, the classic's veil
(.45, lifted by an open door). A map with an `outdoor` room puts its roof on while she stands in one, and the world's weather
falls there. `roof` is that roof's look: the penthouse suite's edged in gold, the palace's oxblood, the House of Death's slate laid across;
the Silver Queen takes the engine's own. The colours are made up: classic only dimmed the rooms.
### Lights in wet streets
In the rain the city's lamps, shop windows and signs shimmer in the ground (new: classic did it for cars alone). Every street lamp has it from
the one `city:street_bulb` part; the shops from `street:shop_window` and their own front panels (`emits.reflect` .45, their gold sign lines .7).
Each landmark's grounds have a `neon` component: an unseen thin line on the forecourt, clear of its awnings, whose `emits` is its sign's
colour (Torque Auto orange, the Cozy Cafe gold, Dr. Yin's cyan, Neural Systems blue, Enni Cole pink, the Silver Queen violet) with
`reflect` .9 and next to no `strength`, so it adds nothing to a dry night. The Double Nights and Moon City paint their own reflections.
A paved forecourt also has a `wet` component, a clear rectangle just above its paving that names `weather:open_floor`, or `weather:open_forecourt`
(the same made 2.5 times finer) where the grounds are drawn at 2.5 times. The Silver Queen's two lawns name `weather:open_lawn`, snow only, as the city's grass does not darken in rain. It is its own component, so a change of weather redraws it and
not the paving. A new landmark needs both; a test holds them to it.

### Wet outdoor floors
The floors of outdoor rooms name a material for what lies on them, beside their own fill: `weather:open_floor` (teak, travertine, flags) or
`weather:open_soil` (the Blood Garden's loam). Rain leaves `weather:damp` (a darker film, then slivers of sheen) and `weather:deck_puddles`
(the street's puddles, smaller); snow leaves `weather:open_snow`, thinner than the street's, since these maps' lamps would burn a whole white out. The twin sconces and the courtyard's statue lamps say `reflect`, so they shimmer in it. All
of it is new: classic wet only the city. A test holds every outdoor room to it.

### Rain indoors
`weather:city_weather`'s rain has `indoors`: `sounds:rain_indoors` (its low bed) and `sounds:rain_glass` (taps on the panes), after
classic's rain-on-the-roof layer but heard through the windows. Any wall panel or object with `drops` is a window it comes
through, so a new one needs nothing more; a room with none is quiet. The van's `audio.roof` 0.8 drums, as classic's did.
### Sound balance
`sounds:levels` (`kind: sound_levels`) says how far each group of sounds stands over the music: `at` dB, give or take `within`, for its
`sounds`. The score is a sound's clearest moment in the band (`bands`, Hz) where it rises most over the `music` there, so a long wash of
noise and a short click are judged as they are heard. `node tools/sound-levels.mjs` scores every one (`--music` measures the music anew);
a browser test fails for a sound out of its range or in no group, so a new sound joins one.

### What the bosses sound like
Every `hazard` names its `sounds` by what happens to it (`laid`, `burst`, `hit`, `caught`, `turned`, and `hold`, a hum for as long as it
lasts), and each warden's move the `sound` of its wind-up; `warden.last_rites_sound` is the rites'. Classic had one blast for all of them,
kept for the sigil; the rest are new. The Triumvirate's bells and choir are tuned to their track (B flat minor): Vesper chain, brass
and fire, Matins bell and voices (the call rises, the answer falls), Compline chain. `sounds:levels` holds tells at 10 dB over the
music, attacks at 13 and fires at 3, under the guns' 16.

### Her furniture
`libraries/home.json` holds her furniture as records she keeps from home to home, each `kind: furniture`: `object` (the template it is),
`also` (the same piece in other sizes), `name`, `icon`, `description`, `front` (degrees, the way it faces at rotation 0; 90, down the
map, when left out) and `fitted` (built in: listed, never moved); one she can move has its `weight` in kg, which sets her pace, its sound and its feel. `lights` are its own when it is
brought out of storage (as a map's lights, with no position: they stand on it). The inventory lists them under Items. `hands` (`kind: furnishing`) is
how she moves them: `reach` 46, `gap` 15 from her to the piece, `step_seconds` 0.6 to step up to it, `mass` 4 while held (the
solver's), `pace` the share of her walk she keeps, 0.6 with a piece of no weight to 0.34 with one of `full_weight` 120 kg, `turn_speed` 5.5 radians a second at most as she swings it round her, `sweep` 460 units a second at most for its far corner (so a
bed comes round slower than a lamp), `ease` 9 and `heft` 36 a second (how it closes on the way she points, and how it gathers speed),
`pull` 12 and `pull_diagonal` 7 degrees either side of the 90s and the 45s where the stick is held to them, `square` 28 degrees either
side of up, down, left and right that settle there when let go (the diagonals take the rest), `slip` 15 (how far aside a piece
that catches on a corner slides to get by), and `reset_hold` 0.9 to put every piece back (a tap puts back the one she holds). `feel` (`kind: drag_feel`) is how it sounds and feels: the scrape is at
its fullest at `full_speed` 130 px/s (she drags the sofa at about 70 and the bed at 52; a swing goes past it); each of `floors` has its `drag` (a hum), `down` (its sound set down), `grain` (px between ticks)
and `tick` (0..1); a floor with no entry takes `other`; `bump` has the knocks on a `wall` and on `furniture`. A piece she can move needs a box for its foot (`bounds: box` or a box `collision_shape`), round to look at or not: her hands take it by a side. A map with a `home` name is a home of hers. There every piece with a record that is not `fitted` needs an
`authored_id`, and a placement's `data.own_lights` names the map lights that go with it (a floor lamp's).
Light switches (`src/game/mechanics/light-switches.mjs`): what goes off together shares a `data.light_group`, named `<map>/<room>` or
`<map>/<piece>`, on its map lights and on the placements that glow (sconces, the kitchen's bar lamps). `lamps:wall_switch` is placed with
`data.light_switch: {group, room}` and works what is built into that room; a lamp with `own_lights` has a group of its own and is its own
switch. A map's `switches.hiding` (true or false) says whether her being hidden shows there, the HIDDEN meter and the grey (`stealth.mjs`); without it, everywhere
but in a `home`, where only an encounter brings it on. The grey lifts while an enemy sees her, however dark it is. What has no group stays lit: fires, candles, the stove, the machines. (In the palace: the blood pool, the crystal, the roses and the Bath of Embers, the one room that cannot be darkened.) A switch's `data.switch_look` is its look's values `on` and `off`; `data.switch_words: {name, off, on}` words its prompt (the
House of Death's candelabras: Candles, Snuff, Light; the palace's braziers: Brazier, Smother, Light). A switch with no `room` is a lamp's own. What is off stays off in a `home`; anywhere else it is on again once she leaves.
A light without a `height` shines along the floor, so a low piece near it blocks it and goes dark on top: the lounge's floor lamp and the
hall's shine from 75, over the furniture between them, wherever she puts it. Her homes' nights have a `top_light` (`{count: 3, height: 75}`), so a piece takes its three strongest lamps on its top wherever it stands, raised or not. Give a height to as few as do the job: a light aloft is
drawn every frame, not kept (all 22 of the apartment's lamps raised cost a quarter more a frame; the one costs nothing measurable).

### Veranda
In `maps/apt_949.json`, the three outer walls share the `smoked_glass` profile. Its 70-unit spacing fits
20 panels along the front and three on each return. The returns skip the front corner posts, and the right
return reverses the offsets so the warm strip faces the deck. The wall boxes still handle collision.

### Door hits and enemy pickups
In `libraries/combat.json`, `door_strike` gives the capped damage × speed per classic tick, impulse
multiplier, hearing distance and sound IDs for hinged and sliding leaves. The impulse multiplier
3.6 converts classic's 0.005 at 60 Hz for the engine's default 12-mass leaf. The physics solver
uses the contact point and each leaf's inertia.

`drops.items` uses ascending exclusive `below` thresholds on one uniform roll. The remaining
probability gives nothing. Each row has a drawing in `steps`, and an amount for PP or inclusive
min/max for scrap. A stim restores one booster. `exclude` lists enemies that give no roll.
`reach` is measured from the walker. The `magnet` effect triples that distance.

### City entrance pads
The seven transition rectangles in `sdc.json` are 100 × 60 world units, as in classic's
`BuildingV2._setupDoor`. Each rectangle drives both the travel prompt and the marker. The city
draws these markers 3 units above the ground to clear the landmark paving. The glow is a deep violet (`#7c5cff`) at .26, so it does not add up to white in a lamp's amber light, and reaches 26
units past the mat, with a 3-unit border and 14-unit labels for the pulled-back landmark camera.
The city ride stops sit 55 units past the street-facing edge. At the Silver Queen, Moon City
and Neural Systems, the interior exit's `data.arrive` puts the walker 20 units past that edge,
facing the street. This avoids the automatic side choice when the canopy separates the pad from
the building wall.

Every map's entrance pads, indoors and out, fade to deep violet over 0.25 seconds and back to lavender
over 0.4 seconds. The times are the marker's defaults (`MARKER` in the engine's `maps/markers.mjs`), so a map
does not set its own. The travel prompt responds immediately.

### Street and indoor stations

`stations.json` supplies static cabinet templates. `stations:double_nights` inherits `stations:minispree`
and changes its case, rim and wordmark plate. The `station` value in template data selects `vend`, `refill`, `coffee` (a cup to go, no screen), `craft` (the workbench) or `dye` (the Clothing Dyer).
Each south-facing minispree has three map beams at the glass edge (local y = 22).
Cold, hot and ambient use separate colours and fan outward. The lobby beams stop before the wall.
The stim station keeps a circular pool. The street pairs fit along the inside edge
of broad pavements, leaving walking room between them and the kerb.
The shop uses the south-facing panels for its head-on picture and reads the inventory item prices and descriptions. Its third button uses `stations.stellar`,
unlocked at five completed bounties. The desktop prompt uses E and the touch HUD uses the same actions.
`stations:dyer` (station `dye`) is the Clothing Dyer: vats of violet, teal and rose dye, a steamer and a rack of swatches, 58 × 30, standing in her bedroom once the workbench makes it (the page adds it to the apartment's placements, and at once if she makes it at home); it opens the `dyer` screen.
`stations:workbench` (station `craft`) is the crafting table in her apartment, at classic's spot (its `apt_craft`, 60 × 35
at [750, 750], so centred at [780, 767]): a walnut top at 85 cm on dark sides, a pegboard of tools, a vise, a violet
tablet, a parts tray, a copper coil and a soldering iron with a lit tip. Using it opens the `workbench` screen
(`shops:workbench`, below).

A `wave_encounter` may have a `rite` (`src/game/mechanics/rite.mjs`; the House of Death's, every fifth wave, ETERNAL's design, its numbers made up): `chanter` and `captive` the enemy records that
play it (brought in by the encounter's own groups), `lights` the group put out for it, `candles` the groups it burns by, `fill` seconds for a whole circle with every candle lit to drain it once, `breaks` (the circle
breaks with fewer chanters), `drain` the share of the captive's health each draining takes, `strength` and `mend` what each gives every hostile (0.2: a fifth more damage; half their health), and `words`
`{drunk, broken, dry, went}`. Groups also take `holds` (they stay where they come in) and `fewer` `{every, by}` (that many fewer on every such wave). `enemies:cultist` extends the ganger and `chants` (entranced until the circle breaks);
`enemies:captive` (brain `captive`, body `captive`) has `captive`: `see`, `rise`, `speed`, `near_her` (how near it she must stand for it to turn on her), `patience` (the damage it forgives her), `look` and `sink`
(the seconds it takes to go), `lash` `{reach, arc, hit, hit_her, tell, every, push}` and `grasp` `{hazard, near, far, tell, every}` (`combat:grasp`, a hook). The story flags `house.captive.went` and `house.captive.dry` count how it ended. Grum's replay of the captive brings its chanters with it.

A `wave_encounter` may have `prizes`, `[{wave, item, words}]`: what clearing that wave gives her once, if she has none (the palace's twentieth, Lilitu's second duel, gives `items:maiden_kukris`).
