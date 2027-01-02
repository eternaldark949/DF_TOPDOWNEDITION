// ===== LV0 BASEMENT =====
// DAMAGE: health on any object, and the one way it is lost. Any object with a `health` property can be hit; the
// object's own properties say how it takes it (its `armor`, what it `resist`s, how long a `hit_grace` keeps it from
// being hit twice by one swing, its `team`), and a hit is told as a `hit` event (and a `death` one when it ends it),
// heard on the object itself (`entity.on('hit')`) and here (`damage.on('hit')`). A projectile that carries `damage`
// deals it on contact (and opens its `wound`, if it carries one). Wounds that bleed or burn tick on the game's clock. It decides nothing about who fights whom
// or what a hit looks like: that is the game's, through the events. The Lobby steps it after physics.
//
//   entity.set('max_health', 40); entity.set('health', 40); entity.set('team', 'hostile');
//   damage.damage(entity, { amount: 12, kind: 'cut', from: attacker, at: point, direction, push: 80 });
//   damage.afflict(entity, { kind: 'bleed', dps: 6, seconds: 3, from: attacker });
//   entity.on('death', ({ kind }) => ...);

const clamp01 = v => Math.min(1, Math.max(0, v));
/** How often a wound ticks (s) unless it says. */
export const WOUND_TICK = .5;

export class damageSystem {
    #physics; #grace = new Map(); #wounds = new Map(); #listeners = new Map(); #guards = new Set(); #adjusters = new Set(); #stats = { hits: 0, deaths: 0, refused: 0, blocked: 0 };
    /** Whether one team's hits land on its own side (default false). */
    friendly_fire = false;

    /** `physics` is the world whose objects it hurts; its projectiles that carry `damage` deal it. */
    constructor({ physics }) {
        this.#physics = physics;
        physics.on('projectileHit', event => this.#projectileHit(event));
        physics.on('entityRemoved', ({ entity }) => { if (entity) { this.#grace.delete(entity.entity_id); this.#wounds.delete(entity.entity_id); } });
    }
    /** Listens for `hit` or `death` packets as they happen (an entity's own `on` hears them with the next step's events). Returns the call that stops. */
    on(event, fn) {
        if (event !== 'hit' && event !== 'death' && event !== 'blocked') throw new TypeError("damage's events are 'hit', 'death' and 'blocked'");
        if (typeof fn !== 'function') throw new TypeError('A listener is a function');
        let set = this.#listeners.get(event); if (!set) this.#listeners.set(event, set = new Set());
        set.add(fn); return () => set.delete(fn);
    }
    #emit(event, packet) {
        for (const fn of [...(this.#listeners.get(event) ?? [])]) fn(packet);
        this.#physics._emit(event, { body: packet.target.body, source_body: packet.from?.body ?? null, ...packet });
    }

    /**
     * Adds a guard: `fn({target, amount, kind, from, at, direction})` sees every hit about to land (after grace and
     * teams, before armor) and returns true to stop it (a shield, a ward, a dodge). A stopped hit is a `blocked`
     * event. Returns the call that takes the guard away.
     */
    guard(fn) { if (typeof fn !== 'function') throw new TypeError('A guard is a function'); this.#guards.add(fn); return () => this.#guards.delete(fn); }
    /**
     * Adds an adjuster: `fn({target, amount, kind, from, at, direction})` sees every hit that got past the guards and
     * returns a number that multiplies it (a shell that turns most of a shot, a weak spot that takes more), or nothing
     * to leave it be. Armor and resist still apply after. Returns the call that takes it away.
     */
    adjust(fn) { if (typeof fn !== 'function') throw new TypeError('An adjuster is a function'); this.#adjusters.add(fn); return () => this.#adjusters.delete(fn); }

    /** Whether `target` can still be hurt: it has health, is not dead and is still in the world. */
    alive(target) { return !!target && !target.destroyed && Number.isFinite(target.get('health')) && !target.get('dead'); }
    /** Seconds before `target` can be hit again by a hit that starts grace. */
    graceOf(target) { return this.#grace.get(target.entity_id) ?? 0; }

    /**
     * Hurts `target` by `amount` of `kind`, from `from` (an object, or null), landing `at` (a point) along `direction`
     * (a unit vector the hit travels). Its `armor` (0..1) takes that share off, its `resist: {<kind>: share}` more;
     * `push` (an impulse) shoves it along `direction`, less by its `poise` (0..1, the share it stands against); a character is knocked (its motor's `knock`, the impulse over its mass, carried and easing off). `grace` (default true) is a hit that, landing, keeps the target
     * from the next graced hit for its `hit_grace` seconds (a swing or a bump), and is refused inside one; shots, bleeds
     * and burns pass `grace: false`. `crit` multiplies it. Returns `{amount, health, killed}`, or null when it did not land
     * (no health, dead, the same team, inside grace).
     */
    damage(target, { amount, kind = 'hit', from = null, at = null, direction = null, push = 0, grace = true, crit = 1 } = {}) {
        if (!(Number.isFinite(amount) && amount >= 0)) throw new TypeError('A hit\'s amount is a number >= 0');
        if (!this.alive(target)) return null;
        const team = target.get('team'), theirs = from && !from.destroyed ? from.get('team') : undefined;
        if (!this.friendly_fire && team !== undefined && team === theirs && from !== target) { this.#stats.refused++; return null; }
        if (grace && this.graceOf(target) > 0) { this.#stats.refused++; return null; }
        if (this.#guards.size) {
            const asked = { target, amount: amount * crit, kind, from: from ?? null, at: at ? [at[0], at[1]] : [...target.position], direction: direction ? [direction[0], direction[1]] : null };
            for (const fn of [...this.#guards]) if (fn(asked) === true) { this.#stats.blocked++; this.#emit('blocked', asked); return null; }
        }
        let scale = 1;
        if (this.#adjusters.size) {
            const asked = { target, amount: amount * crit, kind, from: from ?? null, at: at ? [at[0], at[1]] : [...target.position], direction: direction ? [direction[0], direction[1]] : null };
            for (const fn of [...this.#adjusters]) { const m = fn(asked); if (Number.isFinite(m) && m >= 0) scale *= m; }
        }
        const resist = target.get('resist')?.[kind] ?? 0;
        const dealt = amount * crit * scale * (1 - clamp01(target.get('armor') ?? 0)) * (1 - clamp01(resist));
        const health = Math.max(0, target.get('health') - dealt);
        target.set('health', health);
        if (grace && target.get('hit_grace') > 0) this.#grace.set(target.entity_id, target.get('hit_grace'));
        if (push && direction && target.physics_type !== 'static') {
            const shove = push * (1 - clamp01(target.get('poise') ?? 0));
            // (a character is knocked: its motor carries the shove beside its own walking, which would brake a bare impulse away)
            const motor = target.motor;
            if (typeof motor?.knock === 'function') { const mass = target.mass; if (mass > 0) motor.knock([direction[0] * shove / mass, direction[1] * shove / mass]); }
            else try { target.body.applyImpulse([direction[0] * shove, direction[1] * shove]); } catch { /* a body that takes no impulse (a mount) is not shoved */ }
        }
        const killed = health <= 0;
        this.#stats.hits++;
        const packet = { target, from: from ?? null, amount: dealt, kind, at: at ? [at[0], at[1]] : [...target.position], direction: direction ? [direction[0], direction[1]] : null, health, crit: crit > 1, killed };
        this.#emit('hit', packet);
        if (killed) {
            target.set('dead', true);
            this.#wounds.delete(target.entity_id); this.#grace.delete(target.entity_id);
            this.#stats.deaths++;
            this.#emit('death', packet);
        }
        return { amount: dealt, health, killed };
    }
    /**
     * A wound that hurts `target` by `dps` a second for `seconds`, ticking every `tick` s; the same `kind` again keeps
     * the worse of the two. With `stack` above 1 (the most it stacks) the same kind again, while it still ticks, adds
     * a stack instead, up to `stack`: it then hurts by its `dps` (the higher of the two) for each stack, and runs its
     * `seconds` again (classic's bleed stacks: a blade's cuts open a wound deeper each time).
     */
    afflict(target, { kind = 'bleed', dps, seconds, from = null, tick = WOUND_TICK, stack = 1 } = {}) {
        if (!(dps > 0 && seconds > 0 && tick > 0)) throw new TypeError('A wound has dps, seconds and tick above 0');
        if (!(Number.isInteger(stack) && stack >= 1)) throw new TypeError('A wound\'s stack is a whole number >= 1');
        if (!this.alive(target)) return false;
        let wounds = this.#wounds.get(target.entity_id); if (!wounds) this.#wounds.set(target.entity_id, wounds = new Map());
        const old = wounds.get(kind);
        if (old && stack > 1) {
            old.stacks = Math.min(Math.max(stack, old.most), old.stacks + 1); old.most = Math.max(stack, old.most);
            old.base = Math.max(old.base, dps); old.dps = old.base * old.stacks; old.left = Math.max(old.left, seconds); old.from = from ?? old.from;
            return true;
        }
        if (old && old.dps * old.left >= dps * seconds) return true;
        // (a fresh wound over an old one keeps the old one's tick, so a fire stood in ticks on rather than starting over each step)
        wounds.set(kind, { target, kind, dps, base: dps, stacks: 1, most: stack, left: seconds, from, tick, next: old ? Math.min(old.next, tick) : tick });
        return true;
    }
    /** The wounds on `target`: `[{kind, dps, left, stacks}]`. */
    woundsOf(target) { return [...(this.#wounds.get(target.entity_id)?.values() ?? [])].map(({ kind, dps, left, stacks }) => ({ kind, dps, left, stacks })); }
    /** Ends `target`'s wounds (of one `kind`, or all). */
    cure(target, kind = null) { const w = this.#wounds.get(target.entity_id); if (!w) return; if (kind) w.delete(kind); else this.#wounds.delete(target.entity_id); }
    /** Gives back up to `amount` health, never past `max_health`. Returns what it gave. */
    heal(target, amount) {
        if (!this.alive(target)) return 0;
        const max = target.get('max_health') ?? Infinity, now = target.get('health'), next = Math.min(max, now + Math.max(0, amount));
        target.set('health', next); return next - now;
    }
    /** Brings a dead `target` back at `health` (default its max). */
    revive(target, health = target.get('max_health')) { target.set('dead', false); target.set('health', health); this.#grace.delete(target.entity_id); return target; }

    #projectileHit({ projectile, target_body, world_point, incoming_direction, sensor_only, impact_scale = 1 }) {
        if (sensor_only || !projectile?.get) return;
        // (a round that went through something on its way hits for what it kept: the physics' `impact_scale`)
        const amount = projectile.get?.('damage') * (Number.isFinite(impact_scale) ? impact_scale : 1); if (!(amount > 0)) return;
        const target = this.#physics.elements.getEntityForBody(target_body); if (!target) return;
        const owner_id = projectile.motor?.config?.owner_id ?? null, from = owner_id !== null ? this.#physics.elements.fetchEntity(owner_id) : null;
        const direction = incoming_direction ? [-incoming_direction[0], -incoming_direction[1]] : null;
        // (a shot is told apart from its owner's team by its own `team`, so a dead shooter's bullets still know their side)
        const team = projectile.get('team');
        if (!this.friendly_fire && team !== undefined && team === target.get('team')) return;
        const hit = this.damage(target, { amount, kind: projectile.get('damage_kind') ?? 'shot', from: from ?? null, at: world_point, direction, push: projectile.get('push') ?? 0, grace: false, crit: projectile.get('crit') ?? 1 });
        // (a round that leaves a wound, as Golden Child's orbs burn on where they stick, opens it on a target it did not kill)
        const wound = projectile.get('wound');
        if (hit && !hit.killed && wound) this.afflict(target, { ...wound, from: from ?? null });
    }

    /** Each step after physics: grace runs out and wounds tick. */
    updateState(seconds) {
        for (const [id, left] of this.#grace) { const next = left - seconds; if (next <= 0) this.#grace.delete(id); else this.#grace.set(id, next); }
        for (const [id, wounds] of this.#wounds) for (const [kind, w] of wounds) {
            w.next -= seconds; w.left -= seconds;
            while (w.next <= 1e-9 && this.#wounds.get(id)?.has(kind)) {
                w.next += w.tick;
                this.damage(w.target, { amount: w.dps * w.tick, kind, from: w.from && !w.from.destroyed ? w.from : null, grace: false });
            }
            if (w.left <= 1e-9) wounds.delete(kind);
            if (!wounds.size) this.#wounds.delete(id);
        }
        return this;
    }
    getStatistics() { return { ...this.#stats, wounded: this.#wounds.size }; }
}
