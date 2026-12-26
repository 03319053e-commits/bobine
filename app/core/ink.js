// One accent → a whole set of colours. Every colour of the set keeps its lightness and only
// turns with the accent, so what could be read before can still be read; where another hue comes
// out too weak for what stands on it, it is moved until it isn't.

// ---- OKLCH: lightness, chroma and hue as the eye sees them --------------------------------------------

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const hexOf = (c) => `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
export function toLCH(rgb) { const [r, g, b] = rgb.map(lin); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b); const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b); const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s; const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s; return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)]; }
const raw = ([L, C, h]) => { const a = C * Math.cos(h); const b = C * Math.sin(h); const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3; const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3; const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s]; };
/** Back to what a screen can show: chroma gives way, lightness and hue don't. */
export function toRGB([L, C, h]) { const ok = (c) => raw([L, c, h]).every((v) => v > -0.0005 && v < 1.0005); let c = C; if (!ok(c)) { let lo = 0; let hi = C; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } c = lo; } return raw([L, c, h]).map((v) => gam(Math.min(1, Math.max(0, v)))); }
const light = (rgb) => { const [r, g, b] = rgb.map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; export const contrast = (a, b) => { const x = light(rgbOf(a)); const y = light(rgbOf(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// ---- from one accent to a hundred colours ------------------------------------------------------------------

const OWN = ['--cobalt', '--cobalt-2', '--cobalt-deep', '--eng', '--tone0', '--w-fill']; // these follow the accent's own lightness as well
const READ = [['--on-cobalt', '--cobalt', 4.6], ['--cobalt-2', '--on-cobalt', 4.3], ['--cobalt', '--paper', 4.6], ['--cobalt', '--mist-2', 4.5], ['--cobalt', '--dial-paper', 4.5], ['--slate', '--paper', 4.6], ['--slate', '--mist-2', 4.5], ['--slate', '--mist', 4.5], ['--slate-2', '--paper', 4.5], ['--slate-2', '--mist-2', 4.3], ['--plate', '--label', 4.7], ['--plate-2', '--label', 4.5], ['--on-plate', '--plate', 4.6], ['--label-ink', '--label', 4.6], ['--toast-act', '--toast', 4.5], ['--tone2', '--dial-paper', 3], ['--tone3', '--dial-paper', 3], ['--eng', '--ch1', 4], ['--scale', '--face', 4.5], ['--on-hinge', '--hinge', 7], ['--hinge-line', '--hinge', 4.6], ['--on-hinge-key', '--hinge-key', 4.6]]; // [what is read, what it stands on, the least contrast]
/** set: { '--name': '#rrggbb' or 'rgba(…)' or 'r g b' } */
export function recolour(set, accent, night) {
  const was = toLCH(rgbOf(set['--cobalt'])); const now = toLCH(rgbOf(accent)); const k = Math.min(1.25, now[1] / was[1]); const turn = now[1] < 0.012 ? 0 : now[2] - was[2]; const L = Math.min(night ? 0.88 : 0.53, Math.max(night ? 0.7 : 0.3, now[0])); const lift = L - was[0]; const out = {};
  const move = (rgb, name) => { const c = toLCH(rgb); const off = Math.atan2(Math.sin(c[2] - was[2]), Math.cos(c[2] - was[2])); return toRGB([Math.min(0.985, Math.max(0.03, c[0] + (OWN.includes(name) ? lift : 0))), c[1] * k, was[2] + turn + (Math.abs(off) < 1 ? off * 0.35 : off)]); }; // orange goes red in the dark, other hues don't
  for (const [name, v] of Object.entries(set)) { let m; if (/^#[\da-f]{6}$/i.test(v)) out[name] = hexOf(move(rgbOf(v), name)); else if ((m = /^rgba?\((\d+), (\d+), (\d+), ([.\d]+)\)$/.exec(v))) out[name] = `rgba(${move(m.slice(1, 4).map((x) => x / 255), name).map((x) => Math.round(x * 255)).join(', ')}, ${m[4]})`; else if ((m = /^(\d+) (\d+) (\d+)$/.exec(v))) out[name] = move(m.slice(1).map((x) => x / 255), name).map((x) => Math.round(x * 255)).join(' '); }
  if (now[1] < 0.05) out['--needle-r'] = set['--needle-r']; // a grey set still needs to tell its two needles apart
  for (const [fg, bg, least] of READ) { if (!out[fg] || !out[bg]) continue; const c = toLCH(rgbOf(out[fg])); const up = toLCH(rgbOf(out[bg]))[0] < 0.55 ? 1 : -1; for (let i = 0; i < 60 && contrast(out[fg], out[bg]) < least; i++) { c[0] = Math.min(1, Math.max(0, c[0] + up * 0.01)); out[fg] = hexOf(toRGB(c)); } }
  return out;
}
