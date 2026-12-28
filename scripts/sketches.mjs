// Draws the slides' small pictures as if by hand: lines that wobble a little, drawn twice, and a marker colour slightly off the outline.
// The wobble is seeded, so the same file comes out each time. (The QR code and the screenshots are not made here.)
//   node scripts/sketches.mjs
import { writeFileSync } from 'node:fs';

const dir = new URL('../docs/slides/img/', import.meta.url);
const INK = '#1f1f1f', BLUE = '#1d4ed8', RED = '#c62828', GREEN = '#2e7d32';
const YELLOW = '#ffe066', SKY = '#cfe3ff', PINK = '#ffd3e2', MINT = '#d5efd5', SKIN = '#f7d7b5';

let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const j = (a) => (random() - 0.5) * 2 * a;
const f = (n) => n.toFixed(1);

// a straight line drawn in one go: it bows a little and misses its ends by a hair
const seg = ([x1, y1], [x2, y2], a = 1.6) => `M${f(x1 + j(a))} ${f(y1 + j(a))}Q${f((x1 + x2) / 2 + j(2 * a))} ${f((y1 + y2) / 2 + j(2 * a))} ${f(x2 + j(a))} ${f(y2 + j(a))}`;
// a smooth line through points
function smooth(points, a = 1.2) {
  const p = points.map(([x, y]) => [x + j(a), y + j(a)]);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${f(p[i][0])} ${f(p[i][1])} ${f((p[i][0] + p[i + 1][0]) / 2)} ${f((p[i][1] + p[i + 1][1]) / 2)}`;
  return `${d}L${f(p.at(-1)[0])} ${f(p.at(-1)[1])}`;
}
// an ellipse that does not close exactly
const around = (cx, cy, rx, ry, from = -110, sweep = 385, n = 16) => Array.from({ length: n + 1 }, (_, i) => {
  const t = ((from + (sweep * i) / n) * Math.PI) / 180, k = 1 + j(0.025);
  return [cx + rx * k * Math.cos(t), cy + ry * k * Math.sin(t)];
});

const stroke = (path, { color = INK, w = 4.5 } = {}) => {
  const first = path(), second = path();
  return `<path d="${first}" stroke="${color}" stroke-width="${w}"/><path d="${second}" stroke="${color}" stroke-width="${f(w * 0.45)}" opacity="0.6"/>`;
};
const line = (a, b, o) => stroke(() => seg(a, b), o);
const poly = (points, o, closed = true) => stroke(() => points.slice(0, closed ? points.length : -1).map((p, i) => seg(p, points[(i + 1) % points.length])).join(''), o);
const curve = (points, o) => stroke(() => smooth(points), o);
const oval = (cx, cy, rx, ry, o) => stroke(() => smooth(around(cx, cy, rx, ry), 0.8), o);
const box = (x, y, w, h, r = 8) => [[x + r, y], [x + w - r, y], [x + w, y + r], [x + w, y + h - r], [x + w - r, y + h], [x + r, y + h], [x, y + h - r], [x, y + r]];
// the marker: the same shape, filled, a little beside the lines
const fill = (points, color, dx = 4, dy = 3) => `<path d="M${points.map(([x, y]) => `${f(x + dx + j(2))} ${f(y + dy + j(2))}`).join('L')}Z" fill="${color}"/>`;
const blob = (cx, cy, rx, ry, color) => fill(around(cx, cy, rx, ry, 0, 360, 14), color);
const dot = (x, y, r = 5, color = INK) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;

function save(name, w, h, parts) {
  writeFileSync(new URL(`${name}.svg`, dir), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" fill="none" stroke-linecap="round" stroke-linejoin="round">${parts.join('')}</svg>\n`);
}

// a capsule: half a circle on top, half a circle below, straight sides
const capsule = (cx, top, r, h, n = 7) => [
  ...Array.from({ length: n }, (_, i) => { const t = Math.PI + (Math.PI * i) / (n - 1); return [cx + r * Math.cos(t), top + r + r * Math.sin(t)]; }),
  [cx + r, top + h / 2],
  ...Array.from({ length: n }, (_, i) => { const t = (Math.PI * i) / (n - 1); return [cx + r * Math.cos(t), top + h - r + r * Math.sin(t)]; }),
  [cx - r, top + h / 2],
];
const microphone = (cx, top, s = 1) => [
  fill(capsule(cx, top, 22 * s, 82 * s), SKY), stroke(() => smooth([...capsule(cx, top, 22 * s, 82 * s), capsule(cx, top, 22 * s, 82 * s)[0]], 0.6), { w: 4.5 * s }),
  curve([[cx - 42 * s, top + 54 * s], [cx - 38 * s, top + 86 * s], [cx, top + 106 * s], [cx + 38 * s, top + 86 * s], [cx + 42 * s, top + 54 * s]], { w: 4.5 * s }),
  line([cx, top + 106 * s], [cx, top + 128 * s], { w: 4.5 * s }), line([cx - 26 * s, top + 130 * s], [cx + 28 * s, top + 130 * s], { w: 4.5 * s }),
];
const waves = (x, y, n = 2, s = 1, side = 1) => Array.from({ length: n }, (_, i) => curve(
  [[x + side * i * 18 * s, y - (18 + 14 * i) * s], [x + side * (i * 18 + 14 + 4 * i) * s, y], [x + side * i * 18 * s, y + (18 + 14 * i) * s]], { color: BLUE, w: 4.5 * s }));
const head = (cx, cy) => [
  fill([[cx - 66, cy + 104], [cx - 52, cy + 64], [cx, cy + 52], [cx + 52, cy + 64], [cx + 66, cy + 104]], SKY),
  curve([[cx - 68, cy + 106], [cx - 56, cy + 66], [cx, cy + 50], [cx + 56, cy + 66], [cx + 68, cy + 106]]),
  blob(cx, cy, 44, 46, SKIN), oval(cx, cy, 45, 47),
  curve([[cx - 46, cy - 4], [cx - 42, cy - 44], [cx - 4, cy - 58], [cx + 36, cy - 46], [cx + 48, cy - 2]], { w: 6 }),
  curve([[cx - 38, cy - 24], [cx - 14, cy - 34], [cx + 2, cy - 48], [cx + 10, cy - 28], [cx + 40, cy - 20]], { w: 5 }),
  dot(cx - 15, cy - 2), dot(cx + 17, cy - 3), oval(cx + 4, cy + 23, 10, 8, { w: 4 }),
];

save('mic', 160, 160, microphone(80, 14));
save('parle', 220, 180, [...head(84, 68), ...waves(166, 92)]);
save('vad', 220, 160, [
  line([6, 82], [50, 80]), line([168, 80], [214, 82]),
  ...[[66, 24], [80, 46], [94, 62], [108, 34], [122, 54], [136, 40], [150, 20]].map(([x, h]) => line([x, 81 - h], [x, 81 + h], { color: BLUE, w: 5.5 })),
  line([54, 18], [52, 142], { color: RED }), line([163, 16], [165, 144], { color: RED }),
  line([52, 18], [66, 18], { color: RED }), line([52, 142], [66, 142], { color: RED }), line([150, 16], [163, 16], { color: RED }), line([151, 144], [165, 144], { color: RED }),
]);
const paper = [[36, 12], [102, 12], [126, 36], [126, 148], [36, 148]];
save('text', 160, 160, [fill(paper, '#eef2f7'), poly(paper), poly([[102, 12], [101, 37], [126, 36]], {}, false),
  ...[[54, 104], [72, 112], [90, 96], [108, 108], [126, 82]].map(([y, x]) => curve([[50, y], [(50 + x) / 2, y - 2], [x, y + 1]], { color: BLUE, w: 4 }))]);
const label = [[20, 78], [58, 36], [146, 36], [146, 122], [58, 122]];
save('tag', 160, 160, [fill(label, YELLOW), poly(label), oval(52, 79, 8, 8),
  curve([[84, 62], [92, 51], [112, 51], [118, 64], [103, 76], [101, 90]], { w: 5.5 }), dot(101, 106, 5.5)]);
const nodes = [[[24, 38], [24, 82], [24, 126]], [[80, 30], [82, 82], [80, 134]], [[136, 58], [136, 108]]];
save('network', 160, 160, [
  ...[0, 1].flatMap((l) => nodes[l].flatMap((a) => nodes[l + 1].map((b) => line(a, b, { w: 2.2 })))),
  ...nodes.flat().flatMap(([x, y]) => [`<circle cx="${x}" cy="${y}" r="13" fill="#fff"/>`, blob(x, y, 11, 11, PINK), oval(x, y, 13, 13, { w: 4 })]),
]);
const shield = [[80, 12], [136, 34], [128, 100], [80, 148], [32, 100], [24, 34]];
save('shield', 160, 160, [fill(shield, MINT), poly(shield), poly([[52, 78], [72, 100], [112, 56]], { color: GREEN, w: 9 }, false)]);
save('speaker', 160, 160, [fill(box(48, 34, 66, 112, 14), '#e5e7eb'), poly(box(48, 34, 66, 112, 14)), oval(81, 38, 31, 9, { w: 3.5 }),
  oval(81, 100, 22, 22), dot(81, 100, 7), ...waves(128, 90, 2, 0.8), ...waves(34, 90, 2, 0.8, -1)]);
save('phone', 160, 160, [fill(box(46, 8, 68, 144, 14), SKY), poly(box(46, 8, 68, 144, 14)), poly(box(56, 30, 48, 92, 4), { w: 3.5 }), line([70, 19], [92, 19]), oval(80, 137, 7, 7, { w: 3.5 }),
  ...waves(128, 76, 2, 0.8)]);
const car = [[14, 116], [20, 84], [52, 74], [72, 42], [134, 40], [160, 76], [186, 86], [188, 116]];
save('car', 200, 160, [fill(car, SKY), poly(car), poly([[72, 74], [84, 52], [104, 52], [103, 74]], { w: 3.5 }), poly([[116, 52], [130, 52], [146, 74], [116, 74]], { w: 3.5 }),
  ...[52, 148].flatMap((x) => [`<circle cx="${x}" cy="118" r="20" fill="#fff"/>`, oval(x, 118, 20, 20, { w: 6 }), dot(x, 118, 5)])]);
save('yes', 160, 160, [blob(80, 80, 62, 60, MINT), oval(80, 80, 66, 64, { color: GREEN, w: 6 }), poly([[48, 82], [70, 106], [116, 56]], { color: GREEN, w: 11 }, false)]);
save('no', 160, 160, [blob(80, 80, 62, 60, PINK), oval(80, 80, 66, 64, { color: RED, w: 6 }), line([54, 54], [108, 108], { color: RED, w: 11 }), line([108, 52], [52, 108], { color: RED, w: 11 })]);
save('eye', 160, 160, [blob(80, 82, 26, 26, SKY), curve([[10, 82], [42, 46], [80, 34], [118, 46], [150, 82]]), curve([[10, 82], [42, 116], [80, 128], [118, 116], [150, 82]]),
  oval(80, 81, 28, 28), dot(80, 81, 12)]);
const coin = (cx, cy) => [`<ellipse cx="${cx}" cy="${cy}" rx="38" ry="13" fill="#fff"/>`, blob(cx, cy, 35, 11, YELLOW), oval(cx, cy, 39, 13, { w: 4 }),
  line([cx - 39, cy], [cx - 39, cy + 16], { w: 4 }), line([cx + 39, cy], [cx + 39, cy + 16], { w: 4 }), curve([[cx - 39, cy + 16], [cx - 20, cy + 28], [cx + 20, cy + 28], [cx + 39, cy + 16]], { w: 4 })];
save('price', 160, 160, [...coin(58, 110), ...coin(58, 92), ...coin(58, 74), ...coin(112, 116), ...coin(112, 98)]);
save('simple', 160, 160, [line([46, 80], [114, 80], { w: 8 }), ...[[18, 56], [32, 44], [112, 44], [128, 56]].flatMap(([x, y]) => [fill(box(x, y, 14, 160 - 2 * y, 5), '#d1d5db'), poly(box(x, y, 14, 160 - 2 * y, 5), { w: 4 })]),
  line([26, 138], [138, 22], { color: RED, w: 8 })]);
save('wave-text', 640, 196, [
  ...[16, 34, 62, 44, 80, 56, 30, 66, 40, 18].map((h, i) => line([20 + 24 * i, 98 - h], [20 + 24 * i, 98 + h], { color: BLUE, w: 7 })),
  line([286, 98], [372, 96], { w: 6 }), poly([[352, 80], [374, 96], [352, 114]], { w: 6 }, false),
  ...[[62, 610], [98, 560], [134, 594]].map(([y, x]) => curve([[408, y], [500, y - 4], [x, y + 2]], { w: 6 })),
]);
save('ordinateur', 320, 200, [
  ...waves(38, 92, 2, 1, -1), fill(box(66, 10, 214, 152, 12), '#e5e7eb'), poly(box(66, 10, 214, 152, 12)), `<path d="M80 26H266V146H80Z" fill="#fff"/>`, poly(box(80, 26, 186, 120, 3), { w: 3.5 }),
  fill([[66, 168], [284, 168], [308, 190], [40, 190]], '#d1d5db'), poly([[64, 170], [284, 168], [308, 190], [38, 192]]), ...microphone(173, 40, 0.68), dot(173, 18, 4, RED),
]);
// the child who speaks, for the first slide
const bubble = [[196, 34], [222, 16], [386, 14], [410, 38], [408, 130], [384, 152], [262, 154], [214, 190], [222, 148], [196, 128]];
save('cover', 420, 260, [...head(90, 140), fill(bubble, SKY), poly(bubble),
  ...[16, 34, 52, 30, 44, 22].map((h, i) => line([236 + 28 * i, 84 - h], [236 + 28 * i, 84 + h], { color: BLUE, w: 8 }))]);
// arrows and rules
save('fleche', 120, 60, [line([8, 32], [106, 28]), poly([[84, 12], [108, 28], [86, 48]], {}, false)]);
save('fleche-courbe', 140, 110, [curve([[126, 10], [96, 14], [58, 34], [30, 66], [18, 96]]), poly([[14, 70], [18, 98], [42, 84]], {}, false)]);
save('trait', 1660, 24, [curve([[8, 14], [400, 9], [820, 13], [1250, 8], [1652, 12]], { color: '#8a8f98', w: 3 })]);

// ---- the robot: a Thymio 3 seen at three quarters. Its shape is worked out in 3D (x forward, y to its left, z up, about millimetres),
// then drawn by hand like the rest. It comes last, so that changing it leaves the wobble of the other pictures as it is.
const deg = (d) => (d * Math.PI) / 180;
const LOOK = deg(46), TURN = deg(326), SCALE = 0.9;                       // how much we look down, where the nose points
const pr = (x, y, z) => {
  const u = x * Math.cos(TURN) - y * Math.sin(TURN), v = x * Math.sin(TURN) + y * Math.cos(TURN);
  return [120 + SCALE * u, 90 - SCALE * (v * Math.sin(LOOK) + (z - 24) * Math.cos(LOOK))];
};
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
// seen from above: round back corners, straight sides, a domed front
const outline = [
  ...many(7, (i) => [-47 + 13 * Math.cos(deg(180 + 15 * i)), -43 + 13 * Math.sin(deg(180 + 15 * i))]),
  ...many(37, (i) => { const c = Math.cos(deg(5 * i - 90)), s = Math.sin(deg(5 * i - 90)); return [5 + 55 * Math.abs(c) ** 0.89, 56 * Math.sign(s) * Math.abs(s) ** 0.89]; }),
  ...many(7, (i) => [-47 + 13 * Math.cos(deg(90 + 15 * i)), 43 + 13 * Math.sin(deg(90 + 15 * i))]),
];
const hull = (points) => {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => list.reduce((out, p) => {
    while (out.length > 1 && (out.at(-1)[0] - out.at(-2)[0]) * (p[1] - out.at(-2)[1]) - (out.at(-1)[1] - out.at(-2)[1]) * (p[0] - out.at(-2)[0]) <= 0) out.pop();
    return [...out, p];
  }, []).slice(0, -1);
  return [...half(sorted), ...half([...sorted].reverse())];
};
// n points at equal distances along a closed shape: enough to keep its form, few enough for the wobble to stay gentle
const evenly = (points, n) => {
  const sides = points.map((p, i) => [p, points[(i + 1) % points.length]]), length = ([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const total = sides.reduce((sum, side) => sum + length(side), 0);
  return many(n, (k) => {
    let d = (total * k) / n, i = 0;
    while (d > length(sides[i])) d -= length(sides[i++]);
    const [a, b] = sides[i], t = d / length(sides[i]);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  });
};
const closedPath = (points) => `M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
const paint = (points, color) => `<path d="${closedPath(points)}" fill="${color}"/>`;
const loop = (points, o, n = 24, a = 0.5) => { const p = evenly(points, n); return stroke(() => smooth([...p, p[0], p[1]], a), o); };
const flat = (x, y, z, rx, ry = rx, n = 24) => many(n, (i) => pr(x + rx * Math.cos((2 * Math.PI * i) / n), y + ry * Math.sin((2 * Math.PI * i) / n), z));   // lying flat

const TOP = 46, BOTTOM = 10, AXLE = 12, side = -1;                        // (side: the robot's side that faces us)
// the wheel sits low, its upper half inside the body: one line says where the side of the body is cut around it
const arch = many(19, (i) => { const a = deg(-4 + (188 * i) / 18); return pr(-27 + 25 * Math.cos(a), side * 56.3, AXLE + 25 * Math.sin(a)); });
const wheel = (y, r = 19) => many(30, (i) => pr(-27 + r * Math.cos((2 * Math.PI * i) / 30), y, AXLE + r * Math.sin((2 * Math.PI * i) / 30)));
const tyre = (s) => hull([...wheel(s * 52), ...wheel(s * 58)]);        // (the rest of its width is inside the body)
const wall = hull([...outline.map(([x, y]) => pr(x, y, BOTTOM)), ...outline.map(([x, y]) => pr(x, y, TOP))]);
const lid = outline.map(([x, y]) => pr(x, y, TOP));
const thin = { w: 2.2 };

save('robot', 200, 160, [
  // three light strokes behind it, along the way it drives, well clear of the body
  ...[[-30, -82, -108], [8, -84, -120], [46, -80, -102]].map(([y, from, to]) => line(pr(from, y, 24), pr(to, y, 24), { color: '#8a8f98', w: 2.8 })),
  paint(tyre(-side), '#4b5563'), loop(tyre(-side), { w: 3 }),
  paint(wall, '#dde3ee'), loop(wall, { w: 3.6 }, 30),
  paint(lid, '#fff'), loop(lid, { w: 3.6 }, 30),
  // the front sensors
  ...[-62, -31, 0, 31, 62].filter((d) => Math.cos(deg(d)) * Math.sin(TURN) + Math.sin(deg(d)) * Math.cos(TURN) < -0.2).map((d) => {
    const c = Math.cos(deg(d)), s = Math.sin(deg(d)), [x, y] = pr(5 + 55.3 * Math.abs(c) ** 0.89, 56.3 * Math.sign(s) * Math.abs(s) ** 0.89, 28);
    return dot(f(x), f(y), 2.8);
  }),
  // the line of the arch (filled like the side, so that the bottom edge does not cross it) and the wheel in it
  paint(arch, '#dde3ee'), `<path d="${smooth(arch, 0.4)}" stroke="${INK}" stroke-width="2.4"/>`,
  `<clipPath id="arch">${paint([...arch, pr(-58, side * 56.3, -40), pr(4, side * 56.3, -40)], '#000')}</clipPath>`,
  `<g clip-path="url(#arch)">${paint(tyre(side), '#6b7280')}${loop(tyre(side), { w: 3 })}${paint(wheel(side * 58), '#4b5563')}${loop(wheel(side * 58), { w: 3 }, 16)}`
  + `${paint(wheel(side * 58.5, 10), '#e5e7eb')}${loop(wheel(side * 58.5, 10), thin, 12, 0.3)}${dot(...pr(-27, side * 59, AXLE).map(f), 2.4)}</g>`,
  // on top: the pad with its five buttons and orange lights, a few studs, two green lights, the hole for a pen
  paint(flat(27, 0, TOP, 27), '#f1f3f9'), loop(flat(27, 0, TOP, 27), { w: 2.8 }, 20),
  ...[45, 135, 225, 315].map((d) => curve(many(6, (i) => pr(27 + 21 * Math.cos(deg(d - 20 + 8 * i)), 21 * Math.sin(deg(d - 20 + 8 * i)), TOP)), { color: '#f59e0b', w: 3.6 })),
  ...[[0, 0], [13.5, 0], [-13.5, 0], [0, 13.5], [0, -13.5]].flatMap(([x, y]) => [paint(flat(27 + x, y, TOP, 6), SKY), loop(flat(27 + x, y, TOP, 6), { w: 1.8 }, 9, 0.3)]),
  ...[-6, -22].flatMap((x) => [-34, -17, 0, 17, 34].map((y) => (x === -6 && Math.abs(y) === 17
    ? dot(...pr(x, y, TOP).map(f), 3.4, '#16a34a') : dot(...pr(x, y, TOP).map(f), 1.9, '#9ca3af')))),
  loop(flat(-39, 0, TOP, 6.5), thin, 10, 0.3),
]);
