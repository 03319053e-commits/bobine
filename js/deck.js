// The tape deck: an SVG drawing animated from playback state.
//
// Physics, simplified but honest:
//  - tape pack area is proportional to tape length, so pack radius = sqrt(r0² + p·(r1² − r0²));
//  - reels turn at ω = v / r, so the emptying reel speeds up and the filling one slows down;
//  - seeking "winds" the tape: the change in progress is converted into tape length;
//  - the meter needle is a damped spring chasing a PPM-style level.
import { clamp, prefersReducedMotion } from './util.js';

const S = { x: 158, y: 176 };
const T = { x: 442, y: 176 };
const FLANGE = 134;
const PACK_MIN = 40;
const PACK_MAX = 127;
const G1 = { x: 50, y: 396, r: 12 };
const G2 = { x: 550, y: 396, r: 12 };
const TAPE = 1.6;
const GR = G1.r + TAPE;
const LINE_Y = G1.y + GR;
const CAP = { x: 424, y: LINE_Y - TAPE - 5, r: 5 };
const PINCH = { x: 424, r: 11 };
const PINCH_ON = LINE_Y + TAPE + PINCH.r;
const PINCH_OFF = PINCH_ON + 7;
const METER = { px: 166, py: 664, min: -30, max: 5, a0: -45, a1: 45 };
const LEVER = { x: 450, y: 652, len: 78 };
const LEVER_POS = { prev: -64, stop: -22, play: 22, next: 64 };
const QKNOB = { x: 266, y: 676, r: 17 };
const QANG = [-52, 0, 52];
const VKNOB = { x: 548, y: 676, r: 21 };
const SPEEDS = [30, 60, 120]; // visual tape speed (px/s) at 3¾, 7½ and 15 ips
const WIND_LEN = 14000;       // tape length (px) wound across one whole track
const SEC_PER_REV = 6;        // seconds scrubbed per reel revolution
const DIGIT_H = 40;

const rad = (d) => (d * Math.PI) / 180;
const f1 = (n) => Math.round(n * 10) / 10;
const polar = (cx, cy, r, deg) => [cx + r * Math.sin(rad(deg)), cy - r * Math.cos(rad(deg))];

function sector(cx, cy, r0, r1, a0, a1) {
  // screen-space angles, 0° = 3 o'clock, clockwise
  const p = (r, a) => `${f1(cx + r * Math.cos(rad(a)))} ${f1(cy + r * Math.sin(rad(a)))}`;
  return `M${p(r0, a0)} L${p(r1, a0)} A${r1} ${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0} ${r0} 0 0 0 ${p(r0, a0)} Z`;
}

function reelSVG(id, c) {
  const windows = [-90, 30, 150].map((m) => sector(c.x, c.y, 58, 112, m - 31, m + 31)).join(' ');
  const slots = [-90, 30, 150].map((a) => {
    const [x, y] = [c.x + 22 * Math.cos(rad(a)), c.y + 22 * Math.sin(rad(a))];
    return `<rect x="${f1(x - 4)}" y="${f1(y - 7)}" width="8" height="14" rx="3" transform="rotate(${a + 90} ${f1(x)} ${f1(y)})" class="hub-slot"/>`;
  }).join('');
  const tabs = [-90, 30, 150].map((a) => {
    const [x, y] = [c.x + 8 * Math.cos(rad(a)), c.y + 8 * Math.sin(rad(a))];
    return `<circle cx="${f1(x)}" cy="${f1(y)}" r="2.6" class="spindle-tab"/>`;
  }).join('');
  return `
  <g class="reel" id="${id}">
    <circle cx="${c.x}" cy="${c.y + 5}" r="${FLANGE + 3}" fill="url(#reelShadow)"/>
    <circle cx="${c.x}" cy="${c.y}" r="47" class="turntable"/>
    <radialGradient id="${id}-pack" gradientUnits="userSpaceOnUse" cx="${c.x}" cy="${c.y}" r="5.5" spreadMethod="repeat">
      <stop offset="0" stop-color="#16244d"/><stop offset=".55" stop-color="#0c1633"/><stop offset="1" stop-color="#1b2b58"/>
    </radialGradient>
    <circle id="${id}-packc" cx="${c.x}" cy="${c.y}" r="${PACK_MAX}" fill="url(#${id}-pack)"/>
    <mask id="${id}-mask" maskUnits="userSpaceOnUse" x="${c.x - FLANGE - 2}" y="${c.y - FLANGE - 2}" width="${2 * FLANGE + 4}" height="${2 * FLANGE + 4}">
      <circle cx="${c.x}" cy="${c.y}" r="${FLANGE}" fill="#fff"/>
      <path d="${windows}" fill="#000" stroke="#000" stroke-width="14" stroke-linejoin="round"/>
    </mask>
    <linearGradient id="${id}-sheen" gradientUnits="userSpaceOnUse" x1="${c.x - FLANGE}" y1="${c.y - FLANGE}" x2="${c.x + FLANGE}" y2="${c.y + FLANGE}">
      <stop offset="0" stop-color="#3a5ee0"/><stop offset=".34" stop-color="#2346c4"/>
      <stop offset=".5" stop-color="#4a6be6"/><stop offset=".62" stop-color="#1f3fb8"/>
      <stop offset="1" stop-color="#16309a"/>
    </linearGradient>
    <g id="${id}-rot">
      <circle cx="${c.x}" cy="${c.y}" r="${FLANGE}" fill="url(#${id}-sheen)" mask="url(#${id}-mask)"/>
      <circle cx="${c.x}" cy="${c.y}" r="${FLANGE - 1.5}" class="flange-rim"/>
      <g class="sticker" transform="rotate(-30 ${c.x} ${c.y})">
        <rect x="${c.x - 24}" y="${c.y + 62}" width="48" height="15" rx="2.5"/>
        <text x="${c.x}" y="${c.y + 73}" text-anchor="middle">BOBINE</text>
      </g>
      <circle cx="${c.x}" cy="${c.y}" r="36" class="hub"/>
      <circle cx="${c.x}" cy="${c.y}" r="29" class="hub-ring"/>
      ${slots}
      <circle cx="${c.x}" cy="${c.y}" r="12" class="spindle"/>
      ${tabs}
    </g>
    <circle cx="${c.x}" cy="${c.y}" r="${FLANGE + 2}" class="reel-hit" data-reel="${id}"/>
  </g>`;
}

function guideSVG(g) {
  return `<g class="guide"><circle cx="${g.x}" cy="${g.y}" r="${g.r}" class="guide-body"/>
    <circle cx="${g.x}" cy="${g.y}" r="${g.r - 4}" class="guide-cap"/><circle cx="${g.x}" cy="${g.y}" r="2" class="screw"/></g>`;
}

function meterSVG() {
  const { px, py } = METER;
  const ang = (db) => METER.a0 + ((db - METER.min) / (METER.max - METER.min)) * (METER.a1 - METER.a0);
  let ticks = '';
  for (let db = -30; db <= 5; db++) {
    const major = [-30, -20, -10, -5, 0, 5].includes(db);
    const mid = db % 5 === 0;
    if (!major && !mid && db < -10) continue;
    const a = ang(db);
    const r0 = major ? 126 : mid ? 130 : 133;
    const [x0, y0] = polar(px, py, r0, a);
    const [x1, y1] = polar(px, py, 139, a);
    ticks += `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" class="${major ? 'tick-major' : 'tick'}"/>`;
  }
  const labels = [[-30, '−30'], [-20, '−20'], [-10, '−10'], [-5, '−5'], [0, '0'], [5, '+5']].map(([db, s]) => {
    const [x, y] = polar(px, py, 151, ang(db));
    return `<text x="${f1(x)}" y="${f1(y + 4)}" text-anchor="middle" class="meter-num">${s}</text>`;
  }).join('');
  const arcPath = (r, d0, d1) => {
    const [x0, y0] = polar(px, py, r, ang(d0));
    const [x1, y1] = polar(px, py, r, ang(d1));
    return `M${f1(x0)} ${f1(y0)} A${r} ${r} 0 0 1 ${f1(x1)} ${f1(y1)}`;
  };
  return `
  <g class="meter" id="meter">
    <title id="meter-title"></title>
    <rect x="28" y="454" width="276" height="172" rx="16" class="bezel"/>
    <rect x="31" y="457" width="270" height="166" rx="13" class="bezel-in"/>
    <clipPath id="faceClip"><rect x="39" y="465" width="254" height="150" rx="8"/></clipPath>
    <g clip-path="url(#faceClip)">
      <rect x="39" y="465" width="254" height="150" class="face" id="meter-face"/>
      <path d="${arcPath(139, -30, 0)}" class="scale-arc"/>
      <path d="${arcPath(135.5, 0, 5)}" class="scale-hot"/>
      ${ticks}${labels}
      <text x="${px}" y="573" text-anchor="middle" class="meter-db">dB</text>
      <text x="${px}" y="589" text-anchor="middle" class="eng eng-xs">NIVEAU</text>
      <g id="needle"><path d="M${px - 1.6} ${py} L${px - 0.55} ${py - 152} L${px + 0.55} ${py - 152} L${px + 1.6} ${py} Z" class="needle"/></g>
      <rect x="${px - 38}" y="596" width="76" height="30" rx="14" class="pivot-cover"/>
      <path d="M39 465 H293 V500 Q166 470 39 530 Z" class="glare"/>
    </g>
    <circle cx="282" cy="478" r="7" class="lamp-glow" id="peak-glow"/>
    <circle cx="282" cy="478" r="3.4" class="lamp" id="peak-lamp"/>
  </g>`;
}

function counterSVG() {
  const x0 = 332;
  const y0 = 462;
  const xs = [x0 + 12, x0 + 60, x0 + 124, x0 + 172];
  const bases = [10, 10, 6, 10];
  let drums = '';
  xs.forEach((x, i) => {
    let digits = '';
    for (let d = 0; d <= bases[i]; d++) {
      digits += `<text x="${x + 21}" y="${y0 + 29 + d * DIGIT_H}" text-anchor="middle" class="digit">${d % bases[i]}</text>`;
    }
    drums += `<clipPath id="drumClip${i}"><rect x="${x}" y="${y0 + 2}" width="42" height="40" rx="3"/></clipPath>
      <g clip-path="url(#drumClip${i})"><rect x="${x}" y="${y0 + 2}" width="42" height="40" class="drum"/>
      <g id="drum${i}">${digits}</g><rect x="${x}" y="${y0 + 2}" width="42" height="40" fill="url(#drumShade)"/></g>`;
  });
  return `
  <g class="counter">
    <rect x="${x0}" y="${y0 - 6}" width="234" height="56" rx="10" class="counter-case"/>
    ${drums}
    <circle cx="${x0 + 117}" cy="${y0 + 15}" r="2.6" class="colon"/>
    <circle cx="${x0 + 117}" cy="${y0 + 29}" r="2.6" class="colon"/>
    <text x="${x0 + 57}" y="${y0 + 68}" text-anchor="middle" class="eng eng-xs">MIN</text>
    <text x="${x0 + 169}" y="${y0 + 68}" text-anchor="middle" class="eng eng-xs">SEC</text>
  </g>`;
}

function glyph(kind, x, y) {
  const s = 7;
  const tri = (cx, dir) => dir > 0
    ? `M${cx - s * 0.75} ${y - s} L${cx + s * 0.85} ${y} L${cx - s * 0.75} ${y + s} Z`
    : `M${cx + s * 0.75} ${y - s} L${cx - s * 0.85} ${y} L${cx + s * 0.75} ${y + s} Z`;
  switch (kind) {
    case 'prev': return `<path d="${tri(x + 5, -1)} ${tri(x - 6, -1)}"/>`;
    case 'next': return `<path d="${tri(x - 5, 1)} ${tri(x + 6, 1)}"/>`;
    case 'play': return `<path d="${tri(x + 1, 1)}"/>`;
    default: return `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" rx="1"/>`;
  }
}

function leverSVG() {
  const { x, y, len } = LEVER;
  const labels = Object.entries(LEVER_POS).map(([k, a]) => {
    const [lx, ly] = polar(x, y, 104, a);
    const [dx, dy] = polar(x, y, 88, a);
    return `<g class="lv-pos" data-pos="${k}" tabindex="0" role="button" id="lv-${k}">
      <circle cx="${f1(lx)}" cy="${f1(ly)}" r="19" class="hit"/>
      <circle cx="${f1(lx)}" cy="${f1(ly)}" r="16" class="focus-ring"/>
      <g class="glyph">${glyph(k, lx, ly)}</g>
      <circle cx="${f1(dx)}" cy="${f1(dy)}" r="2.2" class="detent"/>
    </g>`;
  }).join('');
  return `
  <g class="lever-area">
    <path d="M${polar(x, y, 88, -70).map(f1).join(' ')} A88 88 0 0 1 ${polar(x, y, 88, 70).map(f1).join(' ')}" class="lever-track"/>
    ${labels}
    <g id="lever" class="lever" style="transform-origin:${x}px ${y}px">
      <path d="M${x - 7} ${y} L${x - 3.6} ${y - len + 6} L${x + 3.6} ${y - len + 6} L${x + 7} ${y} Z" class="lever-arm"/>
      <circle cx="${x}" cy="${y - len}" r="13.5" class="lever-knob"/>
      <ellipse cx="${x - 4}" cy="${y - len - 5}" rx="5" ry="3.2" class="lever-hi"/>
      <path d="M${x - 16} ${y - 20} L${x - 20} ${y - len - 4} A20 20 0 0 1 ${x + 20} ${y - len - 4} L${x + 16} ${y - 20} Z" class="lever-grab" id="lever-grab"/>
    </g>
    <circle cx="${x}" cy="${y}" r="24" class="boss"/>
    <circle cx="${x}" cy="${y}" r="16" class="boss-ring"/>
    <circle cx="${x}" cy="${y}" r="4" class="screw"/>
  </g>`;
}

function knurl(cx, cy, r, n) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 360;
    const [x0, y0] = polar(cx, cy, r - 3, a);
    const [x1, y1] = polar(cx, cy, r, a);
    d += `M${f1(x0)} ${f1(y0)} L${f1(x1)} ${f1(y1)} `;
  }
  return `<path d="${d}" class="knurl"/>`;
}

function qKnobSVG() {
  const { x, y, r } = QKNOB;
  const marks = ['3¾', '7½', '15'].map((s, i) => {
    const [lx, ly] = polar(x, y, r + 15, QANG[i]);
    return `<text x="${f1(lx)}" y="${f1(ly + 4)}" text-anchor="middle" class="eng eng-num q-label" data-q="${i}">${s}</text>`;
  }).join('');
  return `
  <g class="knob qknob" id="qknob" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="2">
    <circle cx="${x}" cy="${y}" r="${r + 26}" class="hit"/>
    ${marks}
    <circle cx="${x}" cy="${y}" r="${r + 5}" class="focus-ring"/>
    <circle cx="${x}" cy="${y}" r="${r}" class="knob-skirt"/>
    ${knurl(x, y, r, 28)}
    <g id="qknob-rot" style="transform-origin:${x}px ${y}px">
      <circle cx="${x}" cy="${y}" r="${r - 5}" class="knob-cap"/>
      <line x1="${x}" y1="${y - 4}" x2="${x}" y2="${y - r + 1}" class="knob-pointer"/>
    </g>
    <text x="${x}" y="${y + r + 22}" text-anchor="middle" class="eng eng-xs">IPS</text>
  </g>`;
}

function vKnobSVG() {
  const { x, y, r } = VKNOB;
  let dots = '';
  for (let i = 0; i <= 10; i++) {
    const a = -135 + i * 27;
    const [dx, dy] = polar(x, y, r + 7, a);
    dots += `<circle cx="${f1(dx)}" cy="${f1(dy)}" r="${i % 5 === 0 ? 1.8 : 1.1}" class="vol-dot"/>`;
  }
  return `
  <g class="knob vknob" id="vknob" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="100">
    <circle cx="${x}" cy="${y}" r="${r + 16}" class="hit"/>
    ${dots}
    <circle cx="${x}" cy="${y}" r="${r + 4}" class="focus-ring"/>
    <circle cx="${x}" cy="${y}" r="${r}" class="knob-skirt"/>
    ${knurl(x, y, r, 34)}
    <g id="vknob-rot" style="transform-origin:${x}px ${y}px">
      <circle cx="${x}" cy="${y}" r="${r - 5}" class="knob-cap"/>
      <line x1="${x}" y1="${y - 4}" x2="${x}" y2="${y - r + 1}" class="knob-pointer"/>
    </g>
    <text x="${x}" y="${y + r + 18}" text-anchor="middle" class="eng eng-xs">VOL</text>
  </g>`;
}

const TEMPLATE = `
<svg viewBox="0 0 600 724" xmlns="http://www.w3.org/2000/svg" class="deck-svg boot" role="group" aria-label="Bobine">
  <defs>
    <linearGradient id="chassis" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fbfcfe"/><stop offset=".6" stop-color="#f3f6fb"/><stop offset="1" stop-color="#e9eef6"/>
    </linearGradient>
    <radialGradient id="reelShadow"><stop offset=".86" stop-color="#0c1633" stop-opacity=".16"/><stop offset="1" stop-color="#0c1633" stop-opacity="0"/></radialGradient>
    <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#cdd5e1"/><stop offset=".55" stop-color="#f3f6fa"/><stop offset="1" stop-color="#a9b4c6"/>
    </linearGradient>
    <linearGradient id="alu" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#eef2f7"/><stop offset="1" stop-color="#d6dde8"/>
    </linearGradient>
    <linearGradient id="drumShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset=".3" stop-color="#000" stop-opacity="0"/>
      <stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/>
    </linearGradient>
    <linearGradient id="glareGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="lampGlow"><stop offset="0" stop-color="#5b8dff" stop-opacity=".9"/><stop offset="1" stop-color="#5b8dff" stop-opacity="0"/></radialGradient>
  </defs>

  <rect x="6" y="6" width="588" height="712" rx="28" fill="url(#chassis)" class="chassis"/>
  <rect x="9.5" y="9.5" width="581" height="705" rx="25" class="chassis-hi"/>
  <line x1="7" y1="438" x2="593" y2="438" class="seam"/>
  <line x1="7" y1="439.5" x2="593" y2="439.5" class="seam-hi"/>
  ${[[24, 24], [576, 24], [24, 700], [576, 700], [24, 452], [576, 452]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" class="screw"/>`).join('')}

  <g class="headblock">
    <rect x="170" y="354" width="196" height="${LINE_Y - 354 - 1}" rx="12" class="head-cover"/>
    <path d="M186 366 H350" class="vent"/><path d="M186 372 H350" class="vent"/>
    ${[214, 266, 318].map((x) => `<rect x="${x - 10}" y="${LINE_Y - 13}" width="20" height="12" rx="2" class="head"/>`).join('')}
  </g>
  <path id="tape" class="tape" d=""/>
  <circle cx="${CAP.x}" cy="${CAP.y}" r="${CAP.r}" class="capstan"/>
  <g id="pinch" class="pinch" style="transform:translateY(${PINCH_OFF - PINCH_ON}px)">
    <circle cx="${PINCH.x}" cy="${PINCH_ON}" r="${PINCH.r}" class="pinch-body"/>
    <circle cx="${PINCH.x}" cy="${PINCH_ON}" r="3.5" class="screw"/>
  </g>
  ${guideSVG(G1)}${guideSVG(G2)}
  ${reelSVG('reelS', S)}
  ${reelSVG('reelT', T)}

  ${meterSVG()}
  ${counterSVG()}
  ${leverSVG()}
  ${qKnobSVG()}
  ${vKnobSVG()}

  <text x="34" y="688" class="wordmark">BOBINE</text>
  <circle cx="206" cy="678" r="9" class="lamp-glow" id="pilot-glow"/>
  <circle cx="206" cy="678" r="4" class="lamp" id="pilot-lamp"/>
</svg>`;

// ---------------------------------------------------------------------------

function tangent(c1, r1, c2, r2, wantRight) {
  // External tangent line between two circles; contact points on the chosen side.
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const L = Math.hypot(dx, dy);
  const ux = dx / L;
  const uy = dy / L;
  const c = (r2 - r1) / L;
  const s = Math.sqrt(Math.max(0, 1 - c * c));
  for (const sign of [1, -1]) {
    const nx = c * ux - sign * s * uy;
    const ny = c * uy + sign * s * ux;
    const p1 = { x: c1.x - r1 * nx, y: c1.y - r1 * ny };
    const p2 = { x: c2.x - r2 * nx, y: c2.y - r2 * ny };
    if ((p1.x > c1.x) === wantRight) return [p1, p2];
  }
  return [c1, c2];
}

const smooth = (x) => x * x * (3 - 2 * x);

function drumValues(t) {
  const s = Math.max(0, Math.min(t, 99 * 60 + 59.99));
  const whole = Math.floor(s);
  const frac = s - whole;
  const roll = smooth(clamp((frac - 0.82) / 0.18, 0, 1));
  const secOnes = (whole % 10) + roll;
  const secTens = (Math.floor(whole / 10) % 6) + (whole % 10 === 9 ? roll : 0);
  const mins = Math.floor(whole / 60);
  const minCarry = whole % 60 === 59 ? roll : 0;
  const minOnes = (mins % 10) + minCarry;
  const minTens = (Math.floor(mins / 10) % 10) + (mins % 10 === 9 ? minCarry : 0);
  return [minTens, minOnes, secTens, secOnes];
}

export class Deck {
  constructor(host, handlers = {}) {
    this.h = handlers;
    host.innerHTML = TEMPLATE;
    this.svg = host.querySelector('svg');
    const $ = (id) => this.svg.querySelector('#' + id);
    this.el = {
      tape: $('tape'),
      rotS: $('reelS-rot'), rotT: $('reelT-rot'),
      packS: $('reelS-packc'), packT: $('reelT-packc'),
      sheenS: $('reelS-sheen'), sheenT: $('reelT-sheen'),
      needle: $('needle'), face: $('meter-face'), meterTitle: $('meter-title'),
      peak: $('peak-lamp'), peakGlow: $('peak-glow'),
      pilot: $('pilot-lamp'), pilotGlow: $('pilot-glow'),
      lever: $('lever'), leverGrab: $('lever-grab'),
      pinch: $('pinch'),
      drums: [0, 1, 2, 3].map((i) => $('drum' + i)),
      qknob: $('qknob'), qrot: $('qknob-rot'),
      vknob: $('vknob'), vrot: $('vknob-rot'),
    };
    this.reduced = prefersReducedMotion();
    this.s = {
      thetaS: 0, thetaT: 0, v: 0, p: 0, disp: 0,
      needle: METER.a0, needleV: 0, meterDb: -40,
      simT: 0, simTarget: -40, peakHold: 0,
      drums: [-1, -1, -1, -1],
      lastR: [0, 0],
      leverAngle: LEVER_POS.stop, leverRest: 'stop',
      quality: 1, volume: 0.8,
      scrub: null, leverDrag: null,
      bootStart: performance.now(),
    };
    this.provider = () => ({ t: 0, d: NaN, live: false, state: 'idle', level: null });
    this._bind();
    this._setLever('stop', true);
    this.setQuality(1);
    this.setVolume(0.8);
    this.setMeterMode(null);
    this.last = performance.now();
    if (this.reduced) this.svg.classList.remove('boot');
    else requestAnimationFrame(() => requestAnimationFrame(() => this.svg.classList.remove('boot')));
    this._tick = this._tick.bind(this);
    requestAnimationFrame(this._tick);
  }

  attach(provider) { this.provider = provider; }

  // ---- public setters -------------------------------------------------------

  setQuality(i) {
    this.s.quality = clamp(i, 0, 2);
    this.el.qrot.style.transform = `rotate(${QANG[this.s.quality]}deg)`;
    this.el.qknob.setAttribute('aria-valuenow', String(this.s.quality));
    for (const t of this.svg.querySelectorAll('.q-label')) t.classList.toggle('on', Number(t.dataset.q) === this.s.quality);
  }

  setVolume(v) {
    this.s.volume = clamp(v, 0, 1);
    this.el.vrot.style.transform = `rotate(${-135 + 270 * this.s.volume}deg)`;
    this.el.vknob.setAttribute('aria-valuenow', String(Math.round(this.s.volume * 100)));
    this.el.vknob.setAttribute('aria-valuetext', `${Math.round(this.s.volume * 100)}%`);
  }

  setLabels(l) {
    // l: { transport, prev, pause, play, next, speed, speeds[], volume, reel }
    const map = { prev: l.prev, stop: l.pause, play: l.play, next: l.next };
    for (const [k, v] of Object.entries(map)) this.svg.querySelector('#lv-' + k).setAttribute('aria-label', v);
    this.el.qknob.setAttribute('aria-label', l.speed);
    this.el.qknob.setAttribute('aria-valuetext', l.speeds[this.s.quality]);
    this.speedLabels = l.speeds;
    this.el.vknob.setAttribute('aria-label', l.volume);
    for (const r of this.svg.querySelectorAll('.reel-hit')) {
      let title = r.querySelector('title');
      if (!title) { title = document.createElementNS('http://www.w3.org/2000/svg', 'title'); r.append(title); }
      title.textContent = l.reel;
    }
    this.meterTexts = { live: l.meterLive, sim: l.meterSim };
    this.setMeterMode(this.meterMode);
  }

  setMeterMode(mode) {
    this.meterMode = mode;
    if (!this.meterTexts) return;
    this.el.meterTitle.textContent = mode === 'sim' ? this.meterTexts.sim : mode === 'live' ? this.meterTexts.live : '';
  }

  /** Visual feedback for prev/next: the lever kicks over and springs back. */
  kick(pos) {
    this.kicking = true;
    this._setLever(pos);
    clearTimeout(this.kickTimer);
    this.kickTimer = setTimeout(() => {
      this.kicking = false;
      this._setLever(this.s.leverRest);
    }, 280);
  }

  // ---- internals ------------------------------------------------------------

  _setLever(pos, instant = false) {
    const a = LEVER_POS[pos];
    this.s.leverAngle = a;
    if (pos === 'play' || pos === 'stop') this.s.leverRest = pos;
    const L = this.el.lever;
    L.classList.toggle('instant', instant);
    L.style.transform = `rotate(${a}deg)`;
    for (const k of Object.keys(LEVER_POS)) this.svg.querySelector('#lv-' + k).classList.toggle('on', k === pos);
  }

  _bind() {
    const svg = this.svg;
    const pt = (e) => {
      const m = svg.getScreenCTM();
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      return { x: p.x, y: p.y };
    };
    const fire = (pos) => this.h.onTransport?.(pos === 'stop' ? 'pause' : pos);

    for (const g of svg.querySelectorAll('.lv-pos')) {
      const pos = g.dataset.pos;
      g.addEventListener('click', () => fire(pos));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(pos); }
      });
    }

    // Lever drag
    const grab = this.el.leverGrab;
    grab.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      grab.setPointerCapture(e.pointerId);
      this.s.leverDrag = { id: e.pointerId };
      this.el.lever.classList.add('instant');
    });
    grab.addEventListener('pointermove', (e) => {
      if (!this.s.leverDrag) return;
      const p = pt(e);
      const a = clamp((Math.atan2(p.x - LEVER.x, LEVER.y - p.y) * 180) / Math.PI, -70, 70);
      this.el.lever.style.transform = `rotate(${a}deg)`;
      this.s.leverDragAngle = a;
    });
    const endLever = () => {
      if (!this.s.leverDrag) return;
      this.s.leverDrag = null;
      this.el.lever.classList.remove('instant');
      const a = this.s.leverDragAngle ?? this.s.leverAngle;
      this.s.leverDragAngle = null;
      let best = 'stop';
      let bd = Infinity;
      for (const [k, v] of Object.entries(LEVER_POS)) {
        if (Math.abs(v - a) < bd) { bd = Math.abs(v - a); best = k; }
      }
      if ((best === 'play' || best === 'stop') && best === this.s.leverRest) this._setLever(best);
      else fire(best);
    };
    grab.addEventListener('pointerup', endLever);
    grab.addEventListener('pointercancel', endLever);

    // Quality knob
    const q = this.el.qknob;
    const setQ = (i) => {
      i = clamp(i, 0, 2);
      if (i === this.s.quality) return;
      this.setQuality(i);
      if (this.speedLabels) q.setAttribute('aria-valuetext', this.speedLabels[i]);
      this.h.onQuality?.(i);
    };
    for (const lab of svg.querySelectorAll('.q-label')) {
      lab.addEventListener('click', (e) => { e.stopPropagation(); setQ(Number(lab.dataset.q)); });
    }
    let qDrag = null;
    q.addEventListener('pointerdown', (e) => {
      if (e.target.classList.contains('q-label')) return;
      q.setPointerCapture(e.pointerId);
      qDrag = { y: e.clientY, x: e.clientX, start: this.s.quality, moved: false };
    });
    q.addEventListener('pointermove', (e) => {
      if (!qDrag) return;
      const d = (e.clientX - qDrag.x) - (e.clientY - qDrag.y);
      if (Math.abs(d) > 6) qDrag.moved = true;
      if (qDrag.moved) setQ(qDrag.start + Math.round(d / 28));
    });
    q.addEventListener('pointerup', () => {
      if (qDrag && !qDrag.moved) setQ((this.s.quality + 1) % 3);
      qDrag = null;
    });
    q.addEventListener('keydown', (e) => {
      if (['ArrowRight', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setQ(this.s.quality + 1); }
      if (['ArrowLeft', 'ArrowDown'].includes(e.key)) { e.preventDefault(); setQ(this.s.quality - 1); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setQ((this.s.quality + 1) % 3); }
    });

    // Volume knob
    const vk = this.el.vknob;
    const setV = (v) => {
      v = clamp(v, 0, 1);
      this.setVolume(v);
      this.h.onVolume?.(v);
    };
    let vDrag = null;
    vk.addEventListener('pointerdown', (e) => {
      vk.setPointerCapture(e.pointerId);
      vDrag = { y: e.clientY, x: e.clientX, start: this.s.volume };
    });
    vk.addEventListener('pointermove', (e) => {
      if (!vDrag) return;
      const d = (e.clientX - vDrag.x) - (e.clientY - vDrag.y);
      setV(vDrag.start + d / 160);
    });
    vk.addEventListener('pointerup', () => { vDrag = null; });
    vk.addEventListener('pointercancel', () => { vDrag = null; });
    vk.addEventListener('wheel', (e) => {
      e.preventDefault();
      setV(this.s.volume - Math.sign(e.deltaY) * 0.04);
    }, { passive: false });
    vk.addEventListener('keydown', (e) => {
      if (['ArrowRight', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setV(this.s.volume + 0.05); }
      if (['ArrowLeft', 'ArrowDown'].includes(e.key)) { e.preventDefault(); setV(this.s.volume - 0.05); }
      if (e.key === 'Home') { e.preventDefault(); setV(0); }
      if (e.key === 'End') { e.preventDefault(); setV(1); }
    });

    // Reel scrubbing: turn a reel by hand to wind the tape.
    for (const hit of svg.querySelectorAll('.reel-hit')) {
      const c = hit.dataset.reel === 'reelS' ? S : T;
      hit.addEventListener('pointerdown', (e) => {
        const st = this.provider();
        if (st.live || !Number.isFinite(st.d)) return;
        e.preventDefault();
        hit.setPointerCapture(e.pointerId);
        const p = pt(e);
        this.s.scrub = { c, last: Math.atan2(p.y - c.y, p.x - c.x), acc: 0, reel: hit.dataset.reel };
        this.svg.classList.add('scrubbing');
      });
      hit.addEventListener('pointermove', (e) => {
        const sc = this.s.scrub;
        if (!sc) return;
        const p = pt(e);
        const a = Math.atan2(p.y - c.y, p.x - c.x);
        let da = a - sc.last;
        if (da > Math.PI) da -= 2 * Math.PI;
        if (da < -Math.PI) da += 2 * Math.PI;
        sc.last = a;
        // Counter-clockwise (negative in screen space) winds forward.
        const secs = (-da / (2 * Math.PI)) * SEC_PER_REV;
        sc.acc += secs;
        const deg = (da * 180) / Math.PI;
        if (sc.reel === 'reelS') this.s.thetaS += deg; else this.s.thetaT += deg;
        const [rs, rt] = this.s.lastR;
        const ratio = sc.reel === 'reelS' ? rs / (rt || 1) : rt / (rs || 1);
        if (sc.reel === 'reelS') this.s.thetaT += deg * ratio; else this.s.thetaS += deg * ratio;
        if (!this.scrubRaf) {
          this.scrubRaf = requestAnimationFrame(() => {
            this.scrubRaf = 0;
            if (this.s.scrub && this.s.scrub.acc) {
              this.h.onScrub?.(this.s.scrub.acc);
              this.s.scrub.acc = 0;
            }
          });
        }
      });
      const end = () => {
        if (!this.s.scrub) return;
        if (this.s.scrub.acc) this.h.onScrub?.(this.s.scrub.acc);
        this.s.scrub = null;
        this.svg.classList.remove('scrubbing');
        this.h.onScrubEnd?.();
      };
      hit.addEventListener('pointerup', end);
      hit.addEventListener('pointercancel', end);
    }
  }

  _tick(now) {
    requestAnimationFrame(this._tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const st = this.provider();
    const s = this.s;
    const running = st.state === 'playing';

    // Lever follows the transport state (unless the user is holding it).
    const rest = (st.state === 'playing' || st.state === 'loading' || st.state === 'buffering') ? 'play' : 'stop';
    if (!s.leverDrag && rest !== s.leverRest && !this.kickTimerActive()) this._setLever(rest);

    // Progress → pack radii. Display progress eases toward the real one; the
    // difference is wound as tape (fast-wind look when seeking).
    let p = 0;
    if (st.live) p = 0.5;
    else if (Number.isFinite(st.d) && st.d > 0) p = clamp(st.t / st.d, 0, 1);
    else if (st.state !== 'idle') p = s.disp;
    const prevDisp = s.disp;
    if (s.scrub || this.reduced) s.disp = p;
    else s.disp += (p - s.disp) * (1 - Math.exp(-dt * 5));
    if (Math.abs(p - s.disp) < 1e-5) s.disp = p;
    const A = PACK_MIN * PACK_MIN;
    const B = PACK_MAX * PACK_MAX;
    const rs = Math.sqrt(A + (1 - s.disp) * (B - A));
    const rt = Math.sqrt(A + s.disp * (B - A));
    s.lastR = [rs, rt];

    // Motor: tape speed ramps like a real capstan motor.
    const target = running ? SPEEDS[s.quality] : 0;
    s.v += (target - s.v) * (1 - Math.exp(-dt / 0.22));
    if (Math.abs(s.v) < 0.05) s.v = 0;
    const wind = s.scrub ? 0 : (s.disp - prevDisp) * WIND_LEN; // px of tape moved by seeking
    const moved = s.v * dt + wind;
    if (!this.reduced && moved !== 0) {
      s.thetaS -= ((moved / rs) * 180) / Math.PI;
      s.thetaT -= ((moved / rt) * 180) / Math.PI;
    }
    s.thetaS %= 360;
    s.thetaT %= 360;
    const e = this.el;
    if (s.thetaS !== s.drawnS || s.thetaT !== s.drawnT) {
      s.drawnS = s.thetaS;
      s.drawnT = s.thetaT;
      e.rotS.setAttribute('transform', `rotate(${f1(s.thetaS)} ${S.x} ${S.y})`);
      e.rotT.setAttribute('transform', `rotate(${f1(s.thetaT)} ${T.x} ${T.y})`);
      e.sheenS.setAttribute('gradientTransform', `rotate(${f1(-s.thetaS)} ${S.x} ${S.y})`);
      e.sheenT.setAttribute('gradientTransform', `rotate(${f1(-s.thetaT)} ${T.x} ${T.y})`);
    }
    if (Math.abs(rs - (s.drawnRs || 0)) > 0.05 || Math.abs(rt - (s.drawnRt || 0)) > 0.05) {
      s.drawnRs = rs;
      s.drawnRt = rt;
      e.packS.setAttribute('r', f1(rs));
      e.packT.setAttribute('r', f1(rt));
      e.tape.setAttribute('d', this._tapePath(rs, rt));
    }

    // Pinch roller engages while the tape runs.
    const engaged = running || st.state === 'buffering' || st.state === 'loading';
    if (engaged !== s.engaged) {
      s.engaged = engaged;
      e.pinch.style.transform = `translateY(${engaged ? 0 : PINCH_OFF - PINCH_ON}px)`;
    }

    // Meter
    const boot = now - s.bootStart;
    let db;
    if (!this.reduced && boot > 700 && boot < 1250) db = 6;
    else if (st.level) db = st.level.rms + 15;
    else if (running) {
      s.simT -= dt;
      if (s.simT <= 0) {
        const r = Math.random();
        s.simTarget = r < 0.12 ? -18 + Math.random() * 6 : -9 + Math.random() * 11;
        s.simT = 0.07 + Math.random() * 0.22;
      }
      db = s.simTarget;
    } else db = -45;
    const attack = db > s.meterDb ? 0.03 : 0.42;
    s.meterDb += (db - s.meterDb) * (1 - Math.exp(-dt / attack));
    const targetAngle = clamp(
      METER.a0 + ((s.meterDb - METER.min) / (METER.max - METER.min)) * (METER.a1 - METER.a0),
      METER.a0 - 3, METER.a1 + 3,
    );
    const k = 260;
    const c = 2 * Math.sqrt(k) * 0.6;
    const steps = Math.ceil(dt / 0.004);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      s.needleV += (k * (targetAngle - s.needle) - c * s.needleV) * h;
      s.needle += s.needleV * h;
      if (s.needle < METER.a0 - 3) { s.needle = METER.a0 - 3; s.needleV = Math.abs(s.needleV) * 0.3; }
      if (s.needle > METER.a1 + 3) { s.needle = METER.a1 + 3; s.needleV = -Math.abs(s.needleV) * 0.3; }
    }
    const na = f1(s.needle);
    if (na !== s.drawnNeedle) {
      s.drawnNeedle = na;
      e.needle.setAttribute('transform', `rotate(${na} ${METER.px} ${METER.py})`);
    }
    if (s.meterDb > 1.5) s.peakHold = 0.25; else s.peakHold -= dt;
    const peakOn = s.peakHold > 0;
    if (peakOn !== s.peakOn) {
      s.peakOn = peakOn;
      e.peak.classList.toggle('on', peakOn);
      e.peakGlow.classList.toggle('on', peakOn);
    }

    // Pilot lamp: steady when running, blinking while loading/buffering.
    const waiting = st.state === 'loading' || st.state === 'buffering';
    const pilotOn = running || (waiting && Math.floor(now / 380) % 2 === 0);
    if (pilotOn !== s.pilotOn) {
      s.pilotOn = pilotOn;
      e.pilot.classList.toggle('on', pilotOn);
      e.pilotGlow.classList.toggle('on', pilotOn);
    }

    // Counter drums
    const t = Number.isFinite(st.t) ? st.t : 0;
    const vals = drumValues(t);
    for (let i = 0; i < 4; i++) {
      if (Math.abs(vals[i] - s.drums[i]) > 0.001) {
        s.drums[i] = vals[i];
        e.drums[i].setAttribute('transform', `translate(0 ${f1(-vals[i] * DIGIT_H)})`);
      }
    }
  }

  kickTimerActive() {
    return !!this.kicking;
  }

  _tapePath(rs, rt) {
    const [a1, b1] = tangent(S, rs, G1, GR, false);
    const [c2, d2] = tangent(G2, GR, T, rt, true);
    const r = GR;
    return `M${f1(a1.x)} ${f1(a1.y)} L${f1(b1.x)} ${f1(b1.y)} ` +
      `A${r} ${r} 0 0 0 ${G1.x} ${f1(LINE_Y)} L${G2.x} ${f1(LINE_Y)} ` +
      `A${r} ${r} 0 0 0 ${f1(c2.x)} ${f1(c2.y)} L${f1(d2.x)} ${f1(d2.y)}`;
  }
}
