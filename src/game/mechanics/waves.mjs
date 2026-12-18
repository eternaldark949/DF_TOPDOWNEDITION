// Wave encounters. The level owns the bodies. Only deaths of this run's members count.
export function wavePlan(record, wave, random = Math.random) {
    const extra = Math.max(0, wave - record.scale_after), plan = [];
    for (const group of record.groups) {
        if (wave < group.from) continue;
        const count = Math.min(group.cap ?? Infinity, group.initial + Math.floor((wave - group.from) / group.every));
        const weapon = group.weapons?.filter(t => wave >= t.from).at(-1)?.id;
        for (let i = 0; i < count; i++) {
            const elite = group.elites && wave >= record.elite_from && random() < 1 / record.elite_every
                ? group.elites[Math.floor(random() * group.elites.length)] : null;
            plan.push({ id: group.enemy, points: group.points ?? record.fallback, options: {
                health: Math.round((group.health + group.growth * wave) * record.health_factor ** extra),
                damage_scale: 1 + record.damage_step * extra, weapon, elite
            } });
        }
    }
    return plan;
}

export function waveEncounter({ forces, place, player, notify, random = Math.random }) {
    let record, wave, delay, pending, stall, kills, retry;
    const members = new Set();
    forces.on('death', ({ enemy }) => { if (members.delete(enemy)) kills++; });

    function enter(data) {
        members.clear();
        record = data;
        wave = kills = stall = 0;
        delay = data?.initial_delay ?? 0;
        pending = [];
    }
    function lead(enemy, error) {
        const angle = random() * Math.PI * 2, [x, y] = player.entity.position;
        enemy.brain.hear([x + Math.cos(angle) * error, y + Math.sin(angle) * error]);
    }
    function update(seconds) {
        if (!record) return;
        if (delay > 0) {
            delay -= seconds;
            if (delay > 0) return;
            pending = wavePlan(record, ++wave, random);
            notify(`Wave ${wave}`);
            stall = retry = 0;
        }
        if (pending.length && (retry -= seconds) <= 0) {
            retry = .25;
            const [x, y] = player.entity.position;
            pending = pending.filter(({ id, points, options }) => {
                const pool = points === record.fallback ? [...points] : [...points, ...record.fallback];
                for (let n = points.length; n > 0; n--) {
                    const i = Math.floor(random() * n);
                    [pool[i], pool[n - 1]] = [pool[n - 1], pool[i]];
                }
                for (const at of pool) {
                    if (Math.hypot(x - at[0], y - at[1]) < record.min_distance || !place(at)) continue;
                    const enemy = forces.spawn(id, at, options);
                    members.add(enemy);
                    lead(enemy, record.lead_error);
                    return false;
                }
                return true; // retry blocked positions without paying for an empty wave
            });
        }
        if (members.size || pending.length) {
            for (const enemy of members) if (enemy.brain.state === 'alert') { stall = 0; return; }
            if ((stall += seconds) >= record.stall_seconds) {
                for (const enemy of members) lead(enemy, record.stall_error);
                stall = 0;
            }
            return;
        }
        delay = record.intermission;
        const reward = record.reward, money = reward.base + reward.per_wave * wave;
        const scrap = reward.scrap * wave + (wave % reward.every === 0 ? reward.bonus : 0);
        player.earn(money);
        player.inventory.add('items:scrap', scrap);
        notify(`Wave ${wave} cleared · +${money} PP · +${scrap} scrap`);
    }
    return { enter, update, get wave() { return wave; }, get kills() { return kills; }, get remaining() { return members.size + pending.length; } };
}
