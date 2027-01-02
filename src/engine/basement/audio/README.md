# Audio (LV0 Basement)

The sound service, after classic's sound kit and sound system and ETERNAL's g7 audio threads. It knows nothing about
any game: the game names its sounds, rooms and tracks as data and hands them over.

```
master ── limiter ── speakers
  ├── dialogue ┐
  ├── music    ├── each channel: a wet input (its send feeds the reverb) and a dry one (beside the ear)
  ├── sfx      ┘
  └── reverb  (two convolvers: a new room fades in as the old one fades out)
```

## Sounds are data (`records.mjs`)

A sound is a list of steps, as a drawing is a list of shapes: nobody writes Web Audio code to add a shot or a door.

```json
"shoot": {"kind": "sound", "voices": 4, "reach": 900,
  "steps": [{"shape": "tone", "wave": "square", "from": 800, "to": 100, "glide": 0.15, "amp": 0.1, "decay": 0.15}]}
```

| Field | Default | Meaning |
| --- | --- | --- |
| `channel` | `sfx` | `dialogue` (lowers the music while it plays), `music` or `sfx` |
| `steps` | | `tone` `{wave, from, to?, glide?, filter?, amp, attack?, decay, at?}`, `noise` `{color: white \| pink \| brown, filter: [type, Hz, Q?, gain?], sweep?: [Hz, s], amp, attack?, decay, rate?, at?}`, `file` `{file, amp?, rate?, loop?, at?}` |
| `volume` | 1 | Its level |
| `voices` | 6 | How many ring at once; another one asked for meanwhile is not played |
| `length` | its longest step | Seconds one rings, for the voice count |
| `reach` | 600 | World units a placed sound carries: full beside the listener, silent at `reach` |
| `vary` | 0 | How much each play's pitch and level wander (0..0.5) |
| `dry` | false | Beside the ear, out of the room's reverb |

A **hum** (`kind: hum`, `readHum`) is a sound held for as long as it is wanted, a motor, a machine or the wind, whose
pitch, level and brightness change while it plays: `{channel, root (Hz), volume, reach, dry, filter? (over the whole
bank), glide, swell, fade (s), voices}`, each voice `{wave, ratio (of the pitch), amp, detune? (cents), wobble? [Hz,
cents], filter? [type, Hz, Q?], open? (Hz its filter opens by at open 1), from? (0..1: silent until the lift reaches
it, full at lift 1), judder? [Hz, 0..1] (its level shakes that often by that share, faster as the pitch rises)}`. A `wave`
of `white`, `pink` or `brown` is noise going round, at `ratio` times its own speed: a scrape, the wind.

A **reverb** is `{decay (s), predelay (ms), damp (Hz), wet, echo? (s), feedback?, echo_level?}`. A **footstep table** is
`{floors: {<floor>: {sound, soft?}}, shoes?: {<shoe>: sound}, shoe?, volume?}`: each floor's own sound, and the shoe's
through it as far as `soft` lets it (carpet hushes a heel). A **map's audio** (`readMapAudio`) is
`{reverb?, rooms?: {<room>: {reverb?, floor?}}, floor?, floors?: [{x, y, w, h, floor}], footsteps?, doors?: {<door type>: {open, shut}}, music?: [{track, room?, area?, fade?, volume?, lowpass?, bpm?, beat0?}], roof?}`: `roof` (0..1, 0) is how much the world's weather drums on it, heard anywhere inside (a van), `doors` names
the sounds its `sliding` (or `plain`) doors make as they start to open and to shut, and its `hinged` ones as they leave their frame and as they fall home.

## The audio system (`system.mjs`)

`engine.audio` (`basement.audio`). The Lobby calls `updateState({paused})` every frame, paused or not.

| Call | What it does |
| --- | --- |
| `playSound(sound, {at, volume, pan, rate, muffle})` | Plays a sound (record or resource id). `at` places it: heard from the listener, quieter with distance, to its side, muffled by the hearing. Returns the voice (`stop(fade)`) or null (out of reach, or all its voices ringing) |
| `holdSound(hum, {at, volume, pitch, open, lift, muffle, dry})` | Holds a hum (record or resource id) until stopped. `pitch` is a share of its root, `open` (0..1) opens its voices' filters, `lift` (0..1) brings in voices that start `from` a lift. Placed (`at`), it is heard from the listener as a placed sound is, again each frame as the listener moves, and silent past its reach while still held. It swells in, sinks under a pause, and moves to a new backend. Returns `{set(changes), stop(fade?), playing}`; `set` glides to any of the same fields. `held` counts them |
| `listen(position)` | Where the ears are |
| `setHearing(fn)` | `fn(at)` → how muffled a point is (0..1): a map level asks its rooms and doors |
| `setRoom(reverb, {fade})` | The room's reverb (record, id or null) |
| `music({track, level, cutoff, bpm, beat0})` / `music(null)` | The music: the same track glides, another crossfades; a track silent for 4 s stops. It sinks to 30% under a pause |
| `musicBeat()` / `playing` | Beats played of the track (from where the speakers are in the loop), and what is playing |
| `setLevel(name, v)` / `getLevel(name)` / `duck(on)` | `master`, `dialogue`, `music`, `sfx` (0..1); the dial lowers the music 30% under dialogue or `duck` |
| `setBackend(backend)` / `wake()` | Which backend plays; wake it after a gesture |

## Backends

- `webAudioBackend({load, latency})`: plays on a page. `load(name)` gives a file's bytes; files are decoded once.
- `recordingAudio({now})`: plays nothing and logs everything (`log`, `played()`); the engine starts on one, so it runs with no sound card.

## The sums (`mix.mjs`)

`hearAt(at, listener, {reach, pan_width, muffle})`, `musicMix(tracks, {position, room, outdoor, openness})` (which of a
map's tracks plays and how loud and bright: an area track rises over its `fade` and wins inside it; from outside the
speakers' room it is heard through the doors, quieter and darker) and `floorAt(audio, point, room)`.

Tests: `tests/audio.test.mjs`.
