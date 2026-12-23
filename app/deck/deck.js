// The tape deck.
//
// How it stays smooth: the machine is drawn once and then left alone. Only the
// parts that move are separate layers (reels, tape packs, two meter needles, four
// counter drums), and they move by transform alone, so a playing deck repaints
// almost nothing. The reels turn as compositor animations whose rate we steer, and the
// needles get their next fifth of a second handed over in one piece, so both keep
// moving even while the page is busy with search results.
//
// The physics is simplified but honest:
//  - tape pack area is proportional to tape length, so r = √(r0² + p·(r1² − r0²));
//  - reels turn at ω = v / r: the emptying reel speeds up, the filling one slows down;
//  - seeking winds tape from one reel to the other;
//  - each needle is a damped spring chasing its own channel's level.
import { clamp } from '../core/util.js';
import { Scope } from './scope.js';

const W = 600; const H = 724;
const S = { x: 158, y: 176 };
const T = { x: 442, y: 176 };
const FLANGE = 134; const RB = 138; // flange radius; half-size of a reel's box
const PACK_MIN = 40; const PACK_MAX = 127;
const G1 = { x: 50, y: 396, r: 12 };
const G2 = { x: 550, y: 396, r: 12 };
const TAPE = 1.6;
const GR = G1.r + TAPE;
const LINE_Y = G1.y + GR;
const CAP = { x: 424, y: LINE_Y - TAPE - 5, r: 5 };
const PINCH = { x: 424, r: 11 };
const PINCH_ON = LINE_Y + TAPE + PINCH.r;
const FACE = { x: 39, y: 465, w: 254, h: 150 };
const METER = { px: 166, py: 664, min: -30, max: 5, a0: -45, a1: 45 };
const LEVER = { x: 450, y: 652, len: 78 };
const LEVER_POS = { prev: -64, stop: -22, play: 22, next: 64 };
const QKNOB = { x: 266, y: 676, r: 17 };
const QANG = [-52, 0, 52];
const VKNOB = { x: 548, y: 676, r: 21 };
const PILOT = { x: 222, y: 676 };
const SPEEDS = [46, 92, 164]; // tape speed on screen, units/s, at 3¾, 7½ and 15 ips
const WIND = 14000;           // tape wound across one whole track, in units
const SEC_PER_REV = 6;        // seconds scrubbed per turn of a reel
const TAU = Math.PI * 2;

const rad = (d) => (d * Math.PI) / 180;
const f1 = (n) => Math.round(n * 10) / 10;
const polar = (cx, cy, r, deg) => [cx + r * Math.sin(rad(deg)), cy - r * Math.cos(rad(deg))];
const box = (x, y, w, h) => `left:${(x / W) * 100}%;top:${(y / H) * 100}%;width:${(w / W) * 100}%;height:${(h / H) * 100}%`;

function sector(cx, cy, r0, r1, a0, a1) { // 0° = 3 o'clock, clockwise
  const p = (r, a) => `${f1(cx + r * Math.cos(rad(a)))} ${f1(cy + r * Math.sin(rad(a)))}`;
  return `M${p(r0, a0)} L${p(r1, a0)} A${r1} ${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0} ${r0} 0 0 0 ${p(r0, a0)} Z`;
}

// ---- drawing: one reel ---------------------------------------------------------

function reelHTML(id, c) {
  const R = RB;
  const windows = [-90, 30, 150].map((m) => sector(R, R, 58, 112, m - 31, m + 31)).join(' ');
  const around = (n, r, f) => [-90, 30, 150].map((a) => f(f1(R + r * Math.cos(rad(a))), f1(R + r * Math.sin(rad(a))), a)).join('');
  const vb = `viewBox="0 0 ${2 * R} ${2 * R}"`;
  return `
  <div class="d-reel" data-reel="${id}" style="${box(c.x - R, c.y - R, 2 * R, 2 * R)}">
    <svg class="d-pack" ${vb} aria-hidden="true">
      <defs><radialGradient id="pk${id}" gradientUnits="userSpaceOnUse" cx="${R}" cy="${R}" r="5.5" spreadMethod="repeat">
        <stop offset="0" class="s-pack0"/><stop offset=".55" class="s-pack1"/><stop offset="1" class="s-pack2"/></radialGradient></defs>
      <circle cx="${R}" cy="${R}" r="${PACK_MAX}" fill="url(#pk${id})"/>
    </svg>
    <svg class="d-flange" ${vb} aria-hidden="true">
      <defs>
        <mask id="mk${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${2 * R}" height="${2 * R}"><circle cx="${R}" cy="${R}" r="${FLANGE}" fill="#fff"/><path d="${windows}" fill="#000" stroke="#000" stroke-width="14" stroke-linejoin="round"/></mask>
        <radialGradient id="fl${id}"><stop offset=".25" class="s-fl0"/><stop offset=".8" class="s-fl1"/><stop offset="1" class="s-fl2"/></radialGradient>
      </defs>
      <circle cx="${R}" cy="${R}" r="${FLANGE}" fill="url(#fl${id})" mask="url(#mk${id})"/>
      <circle cx="${R}" cy="${R}" r="${FLANGE - 1.5}" class="flange-rim"/>
      <g class="sticker" transform="rotate(-30 ${R} ${R})"><rect x="${R - 27}" y="${R + 61}" width="54" height="16" rx="2.5"/><text x="${R}" y="${R + 72.6}" text-anchor="middle" data-sticker="${id}">BOBINE</text></g>
      <circle cx="${R}" cy="${R}" r="36" class="hub"/><circle cx="${R}" cy="${R}" r="29" class="hub-ring"/>
      ${around(3, 22, (x, y, a) => `<rect x="${f1(x - 4)}" y="${f1(y - 7)}" width="8" height="14" rx="3" transform="rotate(${a + 90} ${x} ${y})" class="hub-slot"/>`)}
      <circle cx="${R}" cy="${R}" r="12" class="spindle"/>${around(3, 8, (x, y) => `<circle cx="${x}" cy="${y}" r="2.6" class="spindle-tab"/>`)}
    </svg>
    <i class="d-sheen"></i>
  </div>`;
}

// ---- drawing: the front panel ----------------------------------------------------

const ang = (v) => METER.a0 + ((v - METER.min) / (METER.max - METER.min)) * (METER.a1 - METER.a0);
function scaleSVG() {
  const { px, py } = METER;
  let ticks = '';
  for (let v = -30; v <= 5; v++) {
    const major = [-30, -20, -10, -5, 0, 5].includes(v);
    if (!major && v % 5 !== 0 && v < -10) continue;
    const [x0, y0] = polar(px, py, major ? 126 : v % 5 === 0 ? 130 : 133, ang(v));
    const [x1, y1] = polar(px, py, 139, ang(v));
    ticks += `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" class="${major ? 'tick-major' : 'tick'}"/>`;
  }
  const labels = [[-30, '−30'], [-20, '−20'], [-10, '−10'], [-5, '−5'], [0, '0'], [5, '+5']].map(([v, s]) => { const [x, y] = polar(px, py, 151, ang(v)); return `<text x="${f1(x)}" y="${f1(y + 4)}" text-anchor="middle" class="meter-num">${s}</text>`; }).join('');
  const arc = (r, a, b) => { const [x0, y0] = polar(px, py, r, ang(a)); const [x1, y1] = polar(px, py, r, ang(b)); return `M${f1(x0)} ${f1(y0)} A${r} ${r} 0 0 1 ${f1(x1)} ${f1(y1)}`; };
  return `<g class="scale"><path d="${arc(139, -30, 0)}" class="scale-arc"/><path d="${arc(135.5, 0, 5)}" class="scale-hot"/>${ticks}${labels}<text x="${px}" y="570" text-anchor="middle" class="meter-db">dB</text></g>
    <text x="${px}" y="586" text-anchor="middle" class="eng eng-xs on-face" id="meter-name">NIVEAU</text>
    <g class="chan"><rect x="52" y="596" width="9" height="2.6" class="key-l"/><text x="65" y="600.6" class="eng eng-xs on-face">G</text><text x="267" y="600.6" text-anchor="end" class="eng eng-xs on-face">D</text><rect x="271" y="596" width="9" height="2.6" class="key-r"/></g>`;
}
const guide = (g) => `<circle cx="${g.x}" cy="${g.y}" r="${g.r}" class="guide-body"/><circle cx="${g.x}" cy="${g.y}" r="${g.r - 4}" class="guide-cap"/><circle cx="${g.x}" cy="${g.y}" r="2" class="screw"/>`;
const DEFS = `<defs>
  <linearGradient id="chassis" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-ch0"/><stop offset=".6" class="s-ch1"/><stop offset="1" class="s-ch2"/></linearGradient>
  <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="s-cr0"/><stop offset=".45" class="s-cr1"/><stop offset=".55" class="s-cr2"/><stop offset="1" class="s-cr3"/></linearGradient>
  <linearGradient id="alu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-al0"/><stop offset="1" class="s-al1"/></linearGradient>
  <radialGradient id="lampGlow"><stop offset="0" style="stop-color:var(--lamp-on)" stop-opacity=".9"/><stop offset="1" style="stop-color:var(--lamp-on)" stop-opacity="0"/></radialGradient>
  <radialGradient id="reelShadow"><stop offset=".86" style="stop-color:rgb(var(--sh))" stop-opacity=".16"/><stop offset="1" style="stop-color:rgb(var(--sh))" stop-opacity="0"/></radialGradient>
</defs>`;

function baseSVG() {
  return `<svg class="d-base" viewBox="0 0 ${W} ${H}" aria-hidden="true">${DEFS}
    <rect x="6" y="6" width="588" height="712" rx="28" fill="url(#chassis)" class="chassis"/><rect x="9.5" y="9.5" width="581" height="705" rx="25" class="chassis-hi"/>
    <line x1="7" y1="438" x2="593" y2="438" class="seam"/><line x1="7" y1="439.5" x2="593" y2="439.5" class="seam-hi"/>
    ${[[24, 24], [576, 24], [24, 700], [576, 700], [24, 452], [576, 452]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" class="screw"/>`).join('')}
    ${[S, T].map((c) => `<circle cx="${c.x}" cy="${c.y + 5}" r="${FLANGE + 3}" fill="url(#reelShadow)"/><circle cx="${c.x}" cy="${c.y}" r="47" class="turntable"/>`).join('')}
    <rect x="170" y="354" width="196" height="${LINE_Y - 355}" rx="12" class="head-cover"/><path d="M186 366 H350 M186 372 H350" class="vent"/>
    ${[214, 266, 318].map((x) => `<rect x="${x - 10}" y="${LINE_Y - 13}" width="20" height="12" rx="2" class="head"/>`).join('')}
    <rect x="28" y="454" width="276" height="172" rx="16" class="bezel"/><rect x="31" y="457" width="270" height="166" rx="13" class="bezel-in"/>
    <rect x="${FACE.x}" y="${FACE.y}" width="${FACE.w}" height="${FACE.h}" rx="8" class="face"/>${scaleSVG()}
    <rect x="332" y="456" width="234" height="56" rx="10" class="counter-case"/>
    <text x="389" y="530" text-anchor="middle" class="eng eng-xs">MIN</text><text x="501" y="530" text-anchor="middle" class="eng eng-xs">SEC</text>
    <text x="34" y="688" class="wordmark">BOBINE</text>
  </svg>`;
}

const DRUMS = [[344, 10], [392, 10], [456, 6], [504, 10]];
const drumHTML = () => DRUMS.map(([x, base], i) => {
  let digits = '';
  for (let d = 0; d <= base; d++) digits += `<text x="21" y="${27 + d * 40}" text-anchor="middle" class="digit">${d % base}</text>`;
  return `<div class="d-window" style="${box(x, 464, 42, 40)}"><svg class="d-drum" data-i="${i}" viewBox="0 0 42 ${40 * (base + 1)}" aria-hidden="true">${digits}</svg></div>`;
}).join('') + `<i class="d-shade" style="${box(344, 464, 202, 40)}"></i><i class="d-colon" style="${box(446.4, 474.4, 5.2, 19.2)}"></i>`;

function glyph(kind, x, y) {
  const s = 7;
  const tri = (cx, dir) => (dir > 0 ? `M${cx - s * 0.75} ${y - s} L${cx + s * 0.85} ${y} L${cx - s * 0.75} ${y + s} Z` : `M${cx + s * 0.75} ${y - s} L${cx - s * 0.85} ${y} L${cx + s * 0.75} ${y + s} Z`);
  return { prev: `<path d="${tri(x + 5, -1)} ${tri(x - 6, -1)}"/>`, next: `<path d="${tri(x - 5, 1)} ${tri(x + 6, 1)}"/>`, play: `<path d="${tri(x + 1, 1)}"/>`, stop: `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" rx="1"/>` }[kind];
}
const knurl = (cx, cy, r, n) => { let d = ''; for (let i = 0; i < n; i++) { const [x0, y0] = polar(cx, cy, r - 3, (i / n) * 360); const [x1, y1] = polar(cx, cy, r, (i / n) * 360); d += `M${f1(x0)} ${f1(y0)} L${f1(x1)} ${f1(y1)} `; } return `<path d="${d}" class="knurl"/>`; };

function controlsSVG() {
  const { x, y, len } = LEVER;
  const spots = Object.entries(LEVER_POS).map(([k, a]) => {
    const [lx, ly] = polar(x, y, 104, a); const [dx, dy] = polar(x, y, 88, a);
    return `<g class="lv-pos" data-pos="${k}" tabindex="0" role="button" id="lv-${k}"><circle cx="${f1(lx)}" cy="${f1(ly)}" r="19" class="hit"/><circle cx="${f1(lx)}" cy="${f1(ly)}" r="16" class="focus-ring"/><g class="glyph">${glyph(k, lx, ly)}</g><circle cx="${f1(dx)}" cy="${f1(dy)}" r="2.2" class="detent"/></g>`;
  }).join('');
  const q = QKNOB; const v = VKNOB;
  const marks = ['3¾', '7½', '15'].map((s, i) => { const [lx, ly] = polar(q.x, q.y, q.r + 15, QANG[i]); return `<text x="${f1(lx)}" y="${f1(ly + 4)}" text-anchor="middle" class="eng eng-num q-label" data-q="${i}">${s}</text>`; }).join('');
  let dots = '';
  for (let i = 0; i <= 10; i++) { const [dx, dy] = polar(v.x, v.y, v.r + 7, -135 + i * 27); dots += `<circle cx="${f1(dx)}" cy="${f1(dy)}" r="${i % 5 === 0 ? 1.8 : 1.1}" class="vol-dot"/>`; }
  const knob = (k, id) => `<circle cx="${k.x}" cy="${k.y}" r="${k.r}" class="knob-skirt"/>${knurl(k.x, k.y, k.r, k.r > 18 ? 34 : 28)}<g id="${id}" style="transform-origin:${k.x}px ${k.y}px"><circle cx="${k.x}" cy="${k.y}" r="${k.r - 5}" class="knob-cap"/><line x1="${k.x}" y1="${k.y - 4}" x2="${k.x}" y2="${k.y - k.r + 1}" class="knob-pointer"/></g>`;
  return `<svg class="d-ctl" viewBox="0 0 ${W} ${H}" role="group" aria-label="Bobine">
    <path d="M${polar(x, y, 88, -70).map(f1).join(' ')} A88 88 0 0 1 ${polar(x, y, 88, 70).map(f1).join(' ')}" class="lever-track"/>${spots}
    <g id="lever" class="lever" style="transform-origin:${x}px ${y}px"><path d="M${x - 7} ${y} L${x - 3.6} ${y - len + 6} L${x + 3.6} ${y - len + 6} L${x + 7} ${y} Z" class="lever-arm"/><circle cx="${x}" cy="${y - len}" r="13.5" class="lever-knob"/><ellipse cx="${x - 4}" cy="${y - len - 5}" rx="5" ry="3.2" class="lever-hi"/>
      <path d="M${x - 16} ${y - 20} L${x - 20} ${y - len - 4} A20 20 0 0 1 ${x + 20} ${y - len - 4} L${x + 16} ${y - 20} Z" class="lever-grab" id="lever-grab"/></g>
    <circle cx="${x}" cy="${y}" r="24" class="boss"/><circle cx="${x}" cy="${y}" r="16" class="boss-ring"/><circle cx="${x}" cy="${y}" r="4" class="screw"/>
    <g class="knob" id="qknob" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="2"><circle cx="${q.x}" cy="${q.y}" r="${q.r + 26}" class="hit"/>${marks}<circle cx="${q.x}" cy="${q.y}" r="${q.r + 5}" class="focus-ring"/>${knob(q, 'qrot')}<text x="${q.x}" y="${q.y + q.r + 22}" text-anchor="middle" class="eng eng-xs">IPS</text></g>
    <g class="knob" id="vknob" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="100"><circle cx="${v.x}" cy="${v.y}" r="${v.r + 16}" class="hit"/>${dots}<circle cx="${v.x}" cy="${v.y}" r="${v.r + 4}" class="focus-ring"/>${knob(v, 'vrot')}<text x="${v.x}" y="${v.y + v.r + 18}" text-anchor="middle" class="eng eng-xs">VOL</text></g>
    <g class="pilot" id="pilot" tabindex="0" role="button"><circle cx="${PILOT.x}" cy="${PILOT.y}" r="17" class="hit"/><circle cx="${PILOT.x}" cy="${PILOT.y}" r="12" class="focus-ring"/><circle cx="${PILOT.x}" cy="${PILOT.y}" r="9" class="lamp-glow" id="pilot-glow"/><circle cx="${PILOT.x}" cy="${PILOT.y}" r="4.2" class="lamp" id="pilot-lamp"/><text x="${PILOT.x}" y="${PILOT.y + 25}" text-anchor="middle" class="eng eng-xs">LAMPE</text></g>
    <g class="peak"><circle cx="282" cy="478" r="7" class="lamp-glow" id="peak-glow"/><circle cx="282" cy="478" r="3.4" class="lamp" id="peak-lamp"/></g>
  </svg>`;
}

const TEMPLATE = `${baseSVG()}
  <svg class="d-tape" viewBox="0 150 ${W} 270" style="${box(0, 150, W, 270)}" aria-hidden="true"><path class="tape" d=""/></svg>
  <div class="d-line" style="${box(G1.x, LINE_Y - 2, G2.x - G1.x, 4)}"><i class="d-splice"></i></div>
  <svg class="d-fix" viewBox="0 370 ${W} 66" style="${box(0, 370, W, 66)}" aria-hidden="true"><circle cx="${CAP.x}" cy="${CAP.y}" r="${CAP.r}" class="capstan"/><g class="pinch"><circle cx="${PINCH.x}" cy="${PINCH_ON}" r="${PINCH.r}" class="pinch-body"/><circle cx="${PINCH.x}" cy="${PINCH_ON}" r="3.5" class="screw"/></g>${guide(G1)}${guide(G2)}</svg>
  ${reelHTML('S', S)}${reelHTML('T', T)}
  <button type="button" class="d-meter" style="${box(FACE.x, FACE.y, FACE.w, FACE.h)}"><canvas class="d-scope" aria-hidden="true"></canvas><i class="d-needle r"></i><i class="d-needle l"></i><i class="d-pivot"></i><i class="d-glare"></i></button>
  ${drumHTML()}
  ${controlsSVG()}`;

// ---- geometry ----------------------------------------------------------------------

function tangent(c1, r1, c2, r2, right) { // external tangent of two circles on the chosen side
  const dx = c2.x - c1.x; const dy = c2.y - c1.y; const L = Math.hypot(dx, dy);
  const ux = dx / L; const uy = dy / L; const c = (r2 - r1) / L; const s = Math.sqrt(Math.max(0, 1 - c * c));
  for (const k of [1, -1]) {
    const nx = c * ux - k * s * uy; const ny = c * uy + k * s * ux;
    const p1 = [c1.x - r1 * nx, c1.y - r1 * ny]; const p2 = [c2.x - r2 * nx, c2.y - r2 * ny];
    if ((p1[0] > c1.x) === right) return [p1, p2];
  }
  return [[c1.x, c1.y], [c2.x, c2.y]];
}
function tapePath(rs, rt) {
  const [a, b] = tangent(S, rs, G1, GR, false);
  const [c, d] = tangent(G2, GR, T, rt, true);
  const p = (q) => `${f1(q[0])} ${f1(q[1])}`;
  return `M${p(a)} L${p(b)} A${GR} ${GR} 0 0 0 ${G1.x} ${f1(LINE_Y)} L${G2.x} ${f1(LINE_Y)} A${GR} ${GR} 0 0 0 ${p(c)} L${p(d)}`;
}

const smooth = (x) => x * x * (3 - 2 * x);
function drumValues(t) {
  const s = Math.max(0, t % 6000); const whole = Math.floor(s);
  const roll = smooth(clamp((s - whole - 0.82) / 0.18, 0, 1));
  const m = Math.floor(whole / 60); const carry = whole % 60 === 59 ? roll : 0;
  return [(Math.floor(m / 10) % 10) + (m % 10 === 9 ? carry : 0), (m % 10) + carry, (Math.floor(whole / 10) % 6) + (whole % 10 === 9 ? roll : 0), (whole % 10) + roll];
}

/** Let a needle follow `v`, a level on the scale in dB, for `secs`. */
const SPRING = 260; const DAMP = 2 * Math.sqrt(SPRING) * 0.6; const PEGS = [METER.a0 - 3, METER.a1 + 3];
function swing(n, v, secs) {
  const steps = Math.max(1, Math.ceil(secs / 0.004)); const h = secs / steps;
  for (let i = 0; i < steps; i++) {
    n.db += (v - n.db) * (1 - Math.exp(-h / (v > n.db ? 0.03 : 0.42)));
    n.v += (SPRING * (clamp(ang(n.db), ...PEGS) - n.a) - DAMP * n.v) * h; n.a += n.v * h;
    if (n.a < PEGS[0]) { n.a = PEGS[0]; n.v = Math.abs(n.v) * 0.3; }
    if (n.a > PEGS[1]) { n.a = PEGS[1]; n.v = -Math.abs(n.v) * 0.3; }
  }
}
const HAND = 48; const JUMP = 2.5; // ms between two new paths, unless the level jumps by this many dB
const LEAD = 0.016; // s: a new level takes effect this much later, so the browser has time to change over without a jump
const AHEAD = 12; const STRIDE = 0.016; // … and how far the path runs on, in case the page is late

// ---- the machine ---------------------------------------------------------------------

export class Deck {
  constructor(host, handlers = {}) {
    this.h = handlers;
    this.host = host;
    host.innerHTML = TEMPLATE;
    const $ = (s) => host.querySelector(s);
    this.el = {
      tape: $('.tape'), line: $('.d-line'), splice: $('.d-splice'), pinch: $('.pinch'), meter: $('.d-meter'), meterName: $('#meter-name'), scale: $('.scale'), chan: $('.chan'),
      packs: [$('[data-reel=S] .d-pack'), $('[data-reel=T] .d-pack')], flanges: [$('[data-reel=S] .d-flange'), $('[data-reel=T] .d-flange')],
      needles: [$('.d-needle.l'), $('.d-needle.r')], drums: [...host.querySelectorAll('.d-drum')],
      peak: [$('#peak-lamp'), $('#peak-glow')], pilot: [$('#pilot-lamp'), $('#pilot-glow')], pilotBtn: $('#pilot'),
      lever: $('#lever'), grab: $('#lever-grab'), qknob: $('#qknob'), qrot: $('#qrot'), vknob: $('#vknob'), vrot: $('#vrot'), stickers: [$('[data-sticker=S]'), $('[data-sticker=T]')],
    };
    this.scope = new Scope($('.d-scope'));
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.s = {
      v: 0, disp: 0, r: [PACK_MAX, PACK_MIN], drawnR: [0, 0], rate: [0, 0],
      needle: [0, 1].map(() => ({ at: { a: METER.a0, v: 0, db: -45 }, level: -45, run: null })), looked: 0, swinging: false, hot: false, sim: [{ t: 0, to: -40 }, { t: 0, to: -40 }],
      drums: [-1, -1, -1, -1], peak: 0, lever: 'stop', quality: 1, volume: 0.8, scrub: null, drag: null, boot: performance.now(),
    };
    // One turn per second at rate 1; we steer playbackRate. Start far from zero so it can also run backwards.
    this.spin = this.el.flanges.map((el) => {
      const a = el.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-360deg)' }], { duration: 1000, iterations: Infinity });
      a.playbackRate = 0; a.currentTime = 1e7;
      return a;
    });
    this.provider = () => ({ t: 0, d: NaN, live: false, state: 'idle', rate: 1, level: null });
    this._bind();
    this._lever('stop', true);
    this.setQuality(1); this.setVolume(0.8);
    this._reels(0);
    requestAnimationFrame(() => requestAnimationFrame(() => host.classList.remove('boot')));
    this.last = performance.now();
    this._tick = this._tick.bind(this);
    requestAnimationFrame(this._tick);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });
  }

  attach(p) { this.provider = p; this.wake(); }

  // ---- what the page can set -----------------------------------------------------------

  setQuality(i) {
    this.s.quality = clamp(i, 0, 2);
    this.el.qrot.style.transform = `rotate(${QANG[this.s.quality]}deg)`;
    this.el.qknob.setAttribute('aria-valuenow', this.s.quality);
    if (this.speeds) this.el.qknob.setAttribute('aria-valuetext', this.speeds[this.s.quality]);
    for (const el of this.host.querySelectorAll('.q-label')) el.classList.toggle('on', Number(el.dataset.q) === this.s.quality);
    this.wake();
  }
  setVolume(v) {
    this.s.volume = clamp(v, 0, 1);
    this.el.vrot.style.transform = `rotate(${-135 + 270 * this.s.volume}deg)`;
    this.el.vknob.setAttribute('aria-valuenow', Math.round(this.s.volume * 100));
    this.el.vknob.setAttribute('aria-valuetext', `${Math.round(this.s.volume * 100)}%`);
  }
  setLabels(l) {
    for (const [k, v] of Object.entries({ prev: l.prev, stop: l.pause, play: l.play, next: l.next })) this.host.querySelector(`#lv-${k}`).setAttribute('aria-label', v);
    this.speeds = l.speeds;
    this.el.qknob.setAttribute('aria-label', l.speed); this.el.qknob.setAttribute('aria-valuetext', l.speeds[this.s.quality]);
    this.el.vknob.setAttribute('aria-label', l.volume);
    this.el.pilotBtn.setAttribute('aria-label', l.lamp);
    for (const r of this.host.querySelectorAll('.d-reel')) r.title = l.reel;
    this.texts = l; this._meterTitle();
  }
  setLive(on) { this.liveMeter = on; this._meterTitle(); }
  setLamp(on) { this.el.pilotBtn.setAttribute('aria-pressed', on); }
  /** 'level' | 'phase' | 'spectrum' */
  setScope(mode) {
    this.mode = mode;
    this.host.dataset.meter = mode;
    this.el.meterName.setAttribute('y', mode === 'level' ? 586 : 607);
    this.el.meterName.textContent = { level: 'NIVEAU', phase: 'PHASE', spectrum: 'SPECTRE' }[mode];
    this.scope.setMode(mode);
    this._meterTitle(); this.wake();
  }
  _meterTitle() {
    if (!this.texts) return;
    const name = this.texts.meters[this.mode || 'level'];
    this.el.meter.setAttribute('aria-label', `${name}. ${this.texts.meterNext}`);
    this.el.meter.title = `${name}${this.liveMeter === false ? ` (${this.texts.meterSim})` : ''}\n${this.texts.meterNext}`;
  }
  /** What is written on the paper label of the reels. */
  setSticker(text) { const v = (text || 'BOBINE').toUpperCase().slice(0, 10); for (const el of this.el.stickers) if (el.textContent !== v) el.textContent = v; }

  /** A new track is spliced on: a strip of leader tape runs past the heads. */
  splice() {
    if (this.reduced.matches) return;
    const v = SPEEDS[this.s.quality];
    this.spliceAnim?.cancel();
    this.spliceAnim = this.el.splice.animate([{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(1900%)', opacity: 1 }], { duration: ((G2.x - G1.x) / v) * 1000, easing: 'linear' });
  }
  /** The lever kicks over and springs back. */
  kick(pos) { this.kicking = true; this._lever(pos); clearTimeout(this.kt); this.kt = setTimeout(() => { this.kicking = false; this._lever(this.s.lever); }, 280); }

  _lever(pos, instant = false) {
    if (pos === 'play' || pos === 'stop') this.s.lever = pos;
    this.s.angle = LEVER_POS[pos];
    this.el.lever.classList.toggle('instant', instant);
    this.el.lever.style.transform = `rotate(${LEVER_POS[pos]}deg)`;
    for (const k of Object.keys(LEVER_POS)) this.host.querySelector(`#lv-${k}`).classList.toggle('on', k === pos);
  }

  // ---- hands on the machine ----------------------------------------------------------------

  _bind() {
    const E = this.el;
    const pt = (e) => { const r = this.host.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
    const fire = (pos) => this.h.onTransport?.(pos === 'stop' ? 'pause' : pos);
    const press = (el, fn) => { el.addEventListener('click', fn); el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } }); };
    for (const g of this.host.querySelectorAll('.lv-pos')) press(g, () => fire(g.dataset.pos));
    press(E.pilotBtn, () => this.h.onLamp?.());
    E.meter.addEventListener('click', () => this.h.onMeter?.());

    // lever
    E.grab.addEventListener('pointerdown', (e) => { e.preventDefault(); E.grab.setPointerCapture(e.pointerId); this.s.drag = { a: null }; E.lever.classList.add('instant'); });
    E.grab.addEventListener('pointermove', (e) => {
      if (!this.s.drag) return;
      const p = pt(e);
      this.s.drag.a = clamp((Math.atan2(p.x - LEVER.x, LEVER.y - p.y) * 180) / Math.PI, -70, 70);
      E.lever.style.transform = `rotate(${this.s.drag.a}deg)`;
    });
    const drop = () => {
      if (!this.s.drag) return;
      const a = this.s.drag.a ?? this.s.angle;
      this.s.drag = null; E.lever.classList.remove('instant');
      const best = Object.entries(LEVER_POS).sort((x, y) => Math.abs(x[1] - a) - Math.abs(y[1] - a))[0][0];
      if (best === this.s.lever) this._lever(best); else fire(best);
    };
    E.grab.addEventListener('pointerup', drop); E.grab.addEventListener('pointercancel', drop);

    // quality knob
    const setQ = (i) => { i = clamp(i, 0, 2); if (i !== this.s.quality) { this.setQuality(i); this.h.onQuality?.(i); } };
    for (const l of this.host.querySelectorAll('.q-label')) l.addEventListener('click', (e) => { e.stopPropagation(); setQ(Number(l.dataset.q)); });
    let q = null;
    E.qknob.addEventListener('pointerdown', (e) => { if (e.target.classList.contains('q-label')) return; E.qknob.setPointerCapture(e.pointerId); q = { x: e.clientX, y: e.clientY, at: this.s.quality, moved: false }; });
    E.qknob.addEventListener('pointermove', (e) => { if (!q) return; const d = (e.clientX - q.x) - (e.clientY - q.y); if (Math.abs(d) > 6) q.moved = true; if (q.moved) setQ(q.at + Math.round(d / 28)); });
    E.qknob.addEventListener('pointerup', () => { if (q && !q.moved) setQ((this.s.quality + 1) % 3); q = null; });
    E.qknob.addEventListener('pointercancel', () => { q = null; });
    const step = (el, up, down, extra = {}) => el.addEventListener('keydown', (e) => { const fn = { ArrowRight: up, ArrowUp: up, ArrowLeft: down, ArrowDown: down, ...extra }[e.key]; if (fn) { e.preventDefault(); e.stopPropagation(); fn(); } });
    const turn = () => setQ((this.s.quality + 1) % 3);
    step(E.qknob, () => setQ(this.s.quality + 1), () => setQ(this.s.quality - 1), { Enter: turn, ' ': turn });

    // volume knob
    const setV = (v) => { this.setVolume(v); this.h.onVolume?.(this.s.volume); };
    let v = null;
    E.vknob.addEventListener('pointerdown', (e) => { E.vknob.setPointerCapture(e.pointerId); v = { x: e.clientX, y: e.clientY, at: this.s.volume }; });
    E.vknob.addEventListener('pointermove', (e) => { if (v) setV(v.at + ((e.clientX - v.x) - (e.clientY - v.y)) / 160); });
    for (const t of ['pointerup', 'pointercancel']) E.vknob.addEventListener(t, () => { v = null; });
    E.vknob.addEventListener('wheel', (e) => { e.preventDefault(); setV(this.s.volume - Math.sign(e.deltaY) * 0.03); }, { passive: false });
    step(E.vknob, () => setV(this.s.volume + 0.05), () => setV(this.s.volume - 0.05), { Home: () => setV(0), End: () => setV(1) });

    // turn a reel by hand to wind the tape
    for (const reel of this.host.querySelectorAll('.d-reel')) {
      const k = reel.dataset.reel === 'S' ? 0 : 1; const c = k ? T : S;
      reel.addEventListener('pointerdown', (e) => {
        const st = this.provider();
        if (st.live || !Number.isFinite(st.d) || e.button) return;
        e.preventDefault(); reel.setPointerCapture(e.pointerId);
        const p = pt(e);
        this.s.scrub = { last: Math.atan2(p.y - c.y, p.x - c.x), acc: 0, k };
        this.host.classList.add('scrubbing'); this.wake();
      });
      reel.addEventListener('pointermove', (e) => {
        const sc = this.s.scrub; if (!sc || sc.k !== k) return;
        const p = pt(e); const a = Math.atan2(p.y - c.y, p.x - c.x);
        let da = a - sc.last; if (da > Math.PI) da -= TAU; if (da < -Math.PI) da += TAU;
        sc.last = a; sc.acc -= (da / TAU) * SEC_PER_REV; // counter-clockwise winds forward
        const turns = -da / TAU; const [r0, r1] = this.s.r;
        this._nudge(k, turns); this._nudge(1 - k, turns * (k ? r1 / r0 : r0 / r1));
        this.sr ??= requestAnimationFrame(() => { this.sr = null; if (this.s.scrub?.acc) { this.h.onScrub?.(this.s.scrub.acc); this.s.scrub.acc = 0; } });
      });
      const end = () => { const sc = this.s.scrub; if (!sc) return; if (sc.acc) this.h.onScrub?.(sc.acc); this.s.scrub = null; this.host.classList.remove('scrubbing'); };
      reel.addEventListener('pointerup', end); reel.addEventListener('pointercancel', end);
    }
  }
  _nudge(k, turns) { const a = this.spin[k]; a.currentTime = (Number(a.currentTime) || 0) + turns * 1000; }

  // ---- every frame ------------------------------------------------------------------------------

  /** Something changed: make sure the loop is running. */
  wake() { if (this.sleeping) { clearTimeout(this.sleeping); this.sleeping = null; this.last = performance.now(); requestAnimationFrame(this._tick); } }

  _tick(now) {
    if (document.hidden) { this.sleeping = setTimeout(() => { this.sleeping = null; this.last = performance.now(); requestAnimationFrame(this._tick); }, 1000); return; }
    const dt = clamp((now - this.last) / 1000, 0.001, 0.05);
    this.last = now;
    const st = this.provider(); const s = this.s; const E = this.el;
    const running = st.state === 'playing'; const waiting = st.state === 'loading' || st.state === 'buffering';

    const rest = running || waiting ? 'play' : 'stop';
    if (!s.drag && !this.kicking && rest !== s.lever) this._lever(rest);

    // progress → tape packs; jumps are wound rather than teleported
    let p = s.disp;
    if (st.live) p = 0.5; else if (Number.isFinite(st.d) && st.d > 0) p = clamp(st.t / st.d, 0, 1); else if (st.state === 'idle') p = 0;
    const was = s.disp;
    const calm = this.reduced.matches;
    if (s.scrub || calm || Math.abs(p - s.disp) < 2e-4) s.disp = p; else s.disp += (p - s.disp) * (1 - Math.exp(-dt * 5));
    this._reels(s.disp);

    // capstan motor, with a real machine's lag
    const target = running ? SPEEDS[s.quality] * (st.live ? 1 : st.rate || 1) : 0;
    s.v += (target - s.v) * (1 - Math.exp(-dt / 0.22));
    if (Math.abs(s.v - target) < 0.4) s.v = target;
    const natural = running && st.d > 0 && !st.live ? (dt * (st.rate || 1)) / st.d : 0;
    const jump = s.disp - was;
    const wind = s.scrub || calm || Math.abs(jump) <= natural * 2.5 + 1e-5 ? 0 : (jump * WIND) / dt;
    for (let k = 0; k < 2; k++) {
      const rate = calm || s.scrub ? 0 : (s.v + wind) / (TAU * s.r[k]);
      if (Math.abs(rate - s.rate[k]) > Math.abs(s.rate[k]) * 0.012 + 0.0004 || (rate === 0 && s.rate[k] !== 0)) { s.rate[k] = rate; this.spin[k].updatePlaybackRate(rate); }
    }

    const engaged = running || waiting;
    if (engaged !== s.engaged) { s.engaged = engaged; this.host.classList.toggle('engaged', engaged); }

    const level = st.level; const since = now - s.looked;
    if (since > HAND - 5 || (since > 12 && level && s.needle.some((n, k) => Math.abs(clamp((k ? level.r : level.l).rms + 15, -34, 6) - clamp(n.level, -34, 6)) > JUMP))) this._needles(level, now, running, calm);
    s.peak = s.hot ? 0.25 : s.peak - dt;
    this._lamp(E.peak, 'peakOn', s.peak > 0);
    this._lamp(E.pilot, 'pilotOn', running || (waiting && Math.floor(now / 380) % 2 === 0));
    if (this.mode && this.mode !== 'level') this.scope.draw(st, now, running);

    // counter drums
    const vals = drumValues(Number.isFinite(st.t) ? st.t : 0);
    for (let i = 0; i < 4; i++) if (Math.abs(vals[i] - s.drums[i]) > 0.001) { s.drums[i] = vals[i]; E.drums[i].style.transform = `translate3d(0,${(-vals[i] / (DRUMS[i][1] + 1)) * 100}%,0)`; }

    // Nothing moving? Look again in a moment instead of sixty times a second.
    if (!running && !waiting && s.v === 0 && !s.swinging && !s.scrub && !s.drag && s.disp === p && now - s.boot > 2600) { this.sleeping = setTimeout(() => { this.sleeping = null; this.last = performance.now(); requestAnimationFrame(this._tick); }, 140); return; }
    requestAnimationFrame(this._tick);
  }

  /** Look at the level, work out where each needle goes from here, and hand that to the browser. Turning
   *  them by hand would make it sort the whole page into layers again on every single frame. */
  _needles(level, now, running, calm) {
    const s = this.s; const gone = Math.min((now - s.looked) / 1000, LEAD + AHEAD * STRIDE); s.looked = now; s.hot = false; s.swinging = false;
    const test = !calm && now - s.boot > 700 && now - s.boot < 1250; // power-on self test
    s.needle.forEach((n, k) => {
      let v = -45;
      if (test) v = 6;
      else if (level) v = (k ? level.r : level.l).rms + 15;
      else if (running) {
        const m = s.sim[k]; m.t -= gone;
        if (m.t <= 0) { const beat = k ? s.sim[0].to : (Math.random() < 0.12 ? -18 : -9 + Math.random() * 10); m.to = beat + (Math.random() - 0.5) * 2.4; m.t = 0.07 + Math.random() * 0.2; }
        v = m.to;
      }
      // Up to now, and a moment longer, the needle is on the path it was given last time.
      const p = n.at; swing(p, n.level, Math.max(0.001, gone - LEAD)); const from = p.a; const path = [[0, from]];
      const go = (level2, secs) => { swing(p, level2, secs); path.push([path[path.length - 1][0] + secs, p.a]); };
      for (let i = 0; i < 2; i++) go(n.level, LEAD / 2);
      n.at = { ...p }; n.level = v; if (p.db > 1.5) s.hot = true;
      const el = this.el.needles[k]; const old = n.run; const rest = () => { if (!old) return; n.shown = from; el.style.transform = `rotate(${from.toFixed(2)}deg)`; old.cancel(); n.run = null; };
      if (this.mode && this.mode !== 'level') { rest(); return; } // the other faces have no needles
      for (let i = 0; i < AHEAD; i++) go(v, STRIDE);
      const here = old ? from : n.shown ?? METER.a0; if (path.every(([, x]) => Math.abs(x - here) < 0.05)) { rest(); return; }
      s.swinging = true; const secs = path[path.length - 1][0];
      n.run = el.animate(path.map(([t, x]) => ({ offset: Math.min(1, t / secs), transform: `rotate(${x.toFixed(2)}deg)` })), { duration: secs * 1000, fill: 'both' });
      n.run.startTime = document.timeline.currentTime; old?.cancel();
    });
  }

  _lamp(pair, key, on) { if (this.s[key] !== on) { this.s[key] = on; for (const el of pair) el.classList.toggle('on', on); } }

  _reels(p) {
    const s = this.s; const A = PACK_MIN ** 2; const B = PACK_MAX ** 2;
    s.r = [Math.sqrt(A + (1 - p) * (B - A)), Math.sqrt(A + p * (B - A))];
    if (Math.abs(s.r[0] - s.drawnR[0]) < 0.12 && Math.abs(s.r[1] - s.drawnR[1]) < 0.12) return;
    s.drawnR = s.r;
    s.r.forEach((r, k) => { this.el.packs[k].style.transform = `scale(${(r / PACK_MAX).toFixed(4)})`; });
    this.el.tape.setAttribute('d', tapePath(...s.r));
  }
}
