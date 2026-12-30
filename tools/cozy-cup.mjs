// THE COZY CAFE'S SIGN: writes src/game/data/libraries/cozy-cup.json, the coffee cup tucked up in bed on the cafe's roof.
// ETERNAL's own drawing, traced: every outline below is in the sketch's pixels, the CC on the blanket included. The heights
// are worked out from it: the cup lies on its side, so it is as tall as it is round, and the blanket drapes over it.
// Placed at the cafe's own spot on the map; its heights start at the roof. Run: node tools/cozy-cup.mjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { line, poly } from './carving.mjs';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/cozy-cup.json');
const tidy = v => typeof v === 'number' ? Math.round(v * 100) / 100 : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v;

// ----- The drawing -----
const LID_BACK = [[625, 510], [660, 455], [720, 400], [800, 360], [870, 330], [920, 318], [1000, 335], [1070, 370], [1112, 430]];
const LID_EDGE = [[635, 590], [700, 505], [770, 445], [850, 395], [930, 362], [1000, 352], [1060, 375], [1112, 430]];
const LID_LIP = [[690, 750], [692, 690], [725, 610], [780, 545], [850, 490], [920, 450], [1000, 425], [1060, 428], [1095, 470], [1125, 530]];
const HEM_TOP = [[535, 898], [620, 870], [690, 845], [760, 790], [850, 700], [950, 620], [1050, 570], [1120, 548], [1200, 535], [1260, 555], [1305, 605]];
const HEM_LOW = [[600, 1000], [650, 970], [720, 935], [800, 895], [870, 830], [950, 745], [1050, 670], [1150, 630], [1250, 615], [1312, 625]];
const back = list => [...list].reverse();
const PILLOW = [[480, 615], [545, 555], [590, 520], [640, 505], [760, 430], [900, 335], [1000, 330], [1090, 310], [1150, 390], [1200, 470], [1220, 540], [1150, 640], [900, 780], [700, 860], [650, 850], [615, 740], [540, 690]];
const CAP = [...LID_BACK, ...back(LID_EDGE)], RIM = [...LID_EDGE, ...back(LID_LIP), [665, 740], [625, 660]], BODY = [...LID_LIP, [1160, 640], [1000, 740], [800, 860], [745, 790]];
const HEM = [...HEM_TOP, ...back(HEM_LOW), [560, 950]], FLAP = [[1295, 625], [1395, 632], [1435, 695], [1400, 712], [1320, 695]];
const BLANKET = [...HEM_LOW, [1420, 700], [1470, 780], [1520, 860], [1545, 935], [1612, 992], [1590, 1040], [1500, 1085], [1400, 1125], [1290, 1155], [1200, 1190], [1130, 1235], [1080, 1290], [1030, 1355], [960, 1395], [910, 1405], [885, 1370], [865, 1300], [820, 1230], [770, 1165], [700, 1110], [650, 1070]];
const FOLD = [[1320, 690], [1400, 705], [1470, 780], [1520, 860], [1545, 935], [1612, 992], [1590, 1040], [1510, 1052], [1480, 980], [1460, 900], [1420, 820], [1380, 770]];
const CREASES = [[[1218, 905], [1130, 950], [1105, 1010], [1097, 1060]], [[700, 1040], [790, 1110], [860, 1200]], [[1010, 1290], [1090, 1190], [1200, 1130]]];
const CC = [[1156,764.6], [1150,766.8], [1144,769.4], [1138,771.8], [1132.1,775], [1128,780], [1126.9,786], [1125.6,792], [1121.7,797.2], [1116,799.2], [1110.4,795.9], [1105.5,790], [1101.9,784], [1097.8,778.5], [1092,773.1], [1086,768.5], [1080,766], [1074,765.1], [1068,765.2], [1062,765.9], [1056,767.2], [1050.3,769.9], [1048.6,774.7], [1052.5,780.2], [1055.9,786], [1054.4,791.2], [1049,794.3], [1043,796.8], [1037,799.6], [1031,801.7], [1025,803.5], [1019,806], [1013,809.1], [1007,812.9], [1001,816.3], [995,819.6], [989.1,824.3], [984.5,830], [982.2,836], [980.9,842], [979.5,848], [979.6,854], [981.8,860], [984.5,866], [987.2,872], [991.3,878], [996.4,884], [1001.4,890], [1007,895.3], [1013,899.3], [1019,902.1], [1025,903.8], [1031,904.7], [1037,905.5], [1043,906.8], [1049,907.8], [1055,908], [1061,907.3], [1067,905.6], [1073,903.2], [1079,900.1], [1085,896.8], [1091,893.7], [1097,891.5], [1103,892.5], [1109,897], [1115,901.9], [1121,904.9], [1127,906.9], [1133,908.5], [1139,908.6], [1145,907.5], [1151,907], [1157,907], [1163,907], [1169,907], [1175,907], [1181,906.7], [1187,904.9], [1193,901.3], [1199,896.8], [1205,893.6], [1211,893], [1217,892.7], [1222.1,890.3], [1223.5,885], [1223.1,879], [1223.6,873], [1224,867], [1224,861], [1223.6,855], [1221.6,849], [1218,843], [1213,838.1], [1207,836.5], [1201,838], [1195,841.5], [1189,846.4], [1183,851.4], [1177,855.2], [1171,858.5], [1165,860.3], [1159,858.7], [1154.1,854], [1152.5,848], [1153.6,842], [1156.3,836], [1159.9,830.2], [1165,825.2], [1171,820.9], [1176.7,816.5], [1181.7,811], [1186,805], [1187,799], [1184.5,793], [1181.6,787], [1178.5,781], [1174.6,775], [1169.8,769.5], [1164,765.5], [1158,764.4]];
const CC_EYE = [[1112,821.6], [1117.4,823], [1119.2,828], [1117.3,834], [1112.9,838.5], [1107,840.5], [1101,842.5], [1095,845.9], [1089,849.2], [1083,851.6], [1077,853.5], [1071,854.7], [1065,855.4], [1059,856.3], [1053,856.9], [1047.2,855.5], [1043.9,851], [1046.3,845.4], [1052,840.9], [1058,836.3], [1064,832.7], [1070,832], [1076,831.6], [1082,831.1], [1088,830.7], [1094,829], [1100,825.5], [1106,822.8]];

// ----- From the sketch to the roof -----
const K = .385, AT = [1046, 1040], ROOF = 349, RISE = 88;   // world units a pixel, the pixel over the middle of the house, the roof, the cup's height as it lies
const put = ([x, y]) => [(x - AT[0]) * K, (y - AT[1]) * K], lay = list => list.map(put);
const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const COLOR = { cap: '#74432a', rim: '#54301d', body: '#cbb283', hem: '#e3b05c', blanket: '#dc8618', deep: '#b05c12', pillow: '#b98d62', ink: '#2e140c' };
const GLOW = { emits: { strength: 0, reach: 30, color: '#ffb52a' } };   // it is a sign: lit, or the night's grade would turn it crimson

// The cup under it all: its middle line runs from the lid down to the foot of the hump the blanket makes
const AXIS = { from: [872, 440], dir: [.435, .9], tuck: 500 };
const HUMP = [...LID_BACK, [1165, 530], [1290, 670], [1345, 800], [1335, 910], [1270, 1005], [1180, 1065], [1100, 1085], [1020, 1065], [950, 1020], [890, 960], [835, 870], [665, 740], [625, 660]];
// The hump's outline at a share of its height: round across, and round again at its foot, but upright at the lid
function ring(share) {
    const k = Math.sqrt(Math.max(0, 1 - share * share)), [dx, dy] = AXIS.dir;
    return hull(HUMP.map(([x, y]) => { const u = x - AXIS.from[0], v = y - AXIS.from[1]; let along = u * dx + v * dy; const over = u * dy - v * dx; if (along > AXIS.tuck - 240) along = AXIS.tuck - 240 + (along - AXIS.tuck + 240) * k; return [AXIS.from[0] + dx * along + dy * over * k, AXIS.from[1] + dy * along - dx * over * k]; }));
}
function hull(points) {
    const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = list => { const out = []; for (const q of list) { while (out.length > 1 && turn(out.at(-2), out.at(-1), q) <= 0) out.pop(); out.push(q); } return out.slice(0, -1); };
    return [...half(p), ...half(back(p))];
}
// What of an outline lies inside a ring
function within(shape, outline) {
    let out = shape;
    for (let i = 0; i < outline.length && out.length; i++) {
        const a = outline[i], b = outline[(i + 1) % outline.length], side = p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), next = [];
        out.forEach((p, j) => { const q = out[(j + 1) % out.length], s = side(p), t = side(q); if (s >= 0) next.push(p); if (s >= 0 !== t >= 0) next.push([p[0] + (q[0] - p[0]) * s / (s - t), p[1] + (q[1] - p[1]) * s / (s - t)]); });
        out = next;
    }
    return out;
}
const shrunk = (list, k) => { const c = [0, 1].map(i => list.reduce((s, p) => s + p[i], 0) / list.length); return list.map(p => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]); };
const layer = (n, height, thickness, sides, steps) => ({ layer: n, height, thickness, solid: false, cover: false, sides, steps });   // (it all shines, so nothing under it has to be kept out of the night)
const paint = (list, fill, more = {}) => poly(lay(list), fill, { ...GLOW, ...more });
// The pencil's line along an edge, as a shape of its own, so it climbs the cup with what it borders
const stroke = (list, w) => { const side = s => list.map((p, i) => { const a = list[Math.max(0, i - 1)], b = list[Math.min(list.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / l * w / 2 * s, p[1] + (b[0] - a[0]) / l * w / 2 * s]; }); return [...side(1), ...back(side(-1))]; };
const ink = (list, width, color = COLOR.ink) => line(lay(list), color, width, { line_cap: 'round', line_join: 'round' });

const BASE = 20, STEPS = 6;
function humps(parts, side) {
    return Array.from({ length: STEPS }, (_, i) => {
        const z = i / STEPS, shape = ring(z), shade = .5 * (1 - z) ** 1.5;
        return layer(i, ROOF + BASE + RISE * z, RISE / STEPS, side, parts.map(([list, color]) => [within(list, shape), color]).filter(([list]) => list.length > 2).map(([list, color]) => paint(list, mix(color, '#6b2e0c', shade))));
    }).filter(l => l.steps.length);
}
const top = share => ROOF + BASE + RISE * share + .5, bare = (name, height, steps) => ({ name, at: [0, 0], layers: [{ layer: 0, height, thickness: .5, solid: false, cover: false, steps }] });
const components = [
    { name: 'shade', at: [0, 0], layers: [{ layer: 0, height: ROOF - .4, thickness: .3, solid: false, cover: false, steps: [PILLOW, BLANKET].map(l => poly(lay(l.map(([x, y]) => [x + 26, y + 30])), 'rgba(20,6,2,0.42)')) }] },
    { name: 'pillow', at: [0, 0], layers: [[1, 0], [.9, 14]].map(([k, z], i) => layer(i, ROOF + z, 14, '#c9a26a', [paint(shrunk(PILLOW, k), mix(COLOR.pillow, '#6b2e0c', .24 - i * .2)), ...(i ? [] : [ink([...PILLOW, PILLOW[0]], 5)])])) },
    { name: 'blanket', at: [0, 0], layers: [layer(0, ROOF, BASE - 6, COLOR.deep, [paint(BLANKET, COLOR.deep), paint(HEM, mix(COLOR.hem, '#6b2e0c', .3))]), layer(1, ROOF + BASE - 6, 6, COLOR.deep, [paint(BLANKET, mix(COLOR.blanket, '#6b2e0c', .2)), paint(FOLD, COLOR.deep), paint(HEM, mix(COLOR.hem, '#6b2e0c', .16)), paint(FLAP, COLOR.hem), ...CREASES.slice(1).map(c => ink(c, 2.6, COLOR.deep)), ink([...BLANKET, BLANKET[0]], 5), ink([...HEM, HEM[0]], 5), ink([...FLAP, FLAP[0]], 4), ink(FOLD.slice(7), 4)])] },
    { name: 'cup', at: [0, 0], layers: humps([[BODY, COLOR.body], [RIM, COLOR.rim], [CAP, COLOR.cap], ...[LID_BACK, LID_EDGE, LID_LIP].map(l => [stroke(l, 13), COLOR.ink])], COLOR.ink) },
    { name: 'drape', at: [0, 0], layers: humps([[[...HEM_LOW, [1420, 700], [1500, 1085], [900, 1300], [650, 1070]], COLOR.blanket], [HEM, COLOR.hem], ...[HEM_TOP, HEM_LOW].map(l => [stroke(l, 13), COLOR.ink])], COLOR.deep) },
    bare('stitches', top(1), [paint(CC, COLOR.ink, { emits: undefined }), paint(CC_EYE, COLOR.blanket)])
];
const library = { library_id: 'cozy_cup', description: "The Cozy Cafe's roof sign: a coffee cup tucked up in bed, from ETERNAL's drawing. Written by tools/cozy-cup.mjs: change it there, never here.", resources: {},
    templates: { sign: { kind: 'decoration', look: { layer: 1, lean: 1.5 }, components } } };
writeFileSync(FILE, JSON.stringify(tidy(library)) + '\n');
console.log(`cozy-cup.json: ${Math.round(JSON.stringify(tidy(library)).length / 1024)} KB`);
