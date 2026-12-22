// Dates written the many ways people write them, in titles and in file names.
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const M = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const Y = '((?:19|20)\\d\\d)'; const D = '(\\d{1,2})(?:st|nd|rd|th)?';
export const iso = (y, m, d) => (+y >= 1920 && +y <= new Date().getFullYear() ? [y, m && String(m).padStart(2, '0'), m && d && +d >= 1 && +d <= 31 && String(d).padStart(2, '0')].filter(Boolean).join('-') : null);
const mon = (s) => MON.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const RULES = [
  [new RegExp(`${M}\\s*${D}(?:\\s*(?:[,&/-]|and|or)\\s*(?:${M}\\s*)?${D})*,?\\s*,?\\s*${Y}`, 'i'), (m) => iso(m[m.length - 1], mon(m[1]), m[2])],
  [new RegExp(`${D}\\s*(?:of\\s+)?${M},?\\s*${Y}`, 'i'), (m) => iso(m[3], mon(m[2]), m[1])],
  [new RegExp(`\\b${Y}[-._](\\d\\d)[-._](\\d\\d)\\b`), (m) => iso(m[1], m[2], m[3])],
  [new RegExp(`${M}\\s*(?:of\\s+)?,?\\s*${Y}`, 'i'), (m) => iso(m[2], mon(m[1]))],
  [new RegExp(`\\b${Y}(?=\\b|'?s\\b)`), (m) => iso(m[1])],
];
/** A date in a title, and the title without it. */
export function dated(title) {
  for (const [re, f] of RULES) {
    const m = re.exec(title); const d = m && f(m); if (!d) continue;
    // "1991 cassette of…" needs its year; "Radio Moscow: December 3, 1978" doesn't.
    const before = title.slice(0, m.index).trim(); const after = title.slice(m.index + m[0].length).trim();
    if (after && !/^(['’]?s?\s*)?[-–:,;()\[\]]/.test(after) && !/^['’]?s$/.test(after)) return { date: d, rest: title };
    if (/^[-–]\s*(circa\s*)?\d/.test(after) || (!before && !/^[-–:,;]/.test(after))) return { date: d, rest: title };
    const rest = `${before} ${after}`.replace(/\b(circa|ca\.|c\.|the|on|of|in|mid|early|late|summer|winter|autumn|fall|spring|friday|monday|tuesday|wednesday|thursday|saturday|sunday)\s*$/i, '').replace(/\(\s*(circa|c\.)?\s*\)|\[\s*\]/gi, '').replace(/['’]?s?\s*$/, (x) => (/^['’]/.test(x) ? '' : x)).replace(/\s+/g, ' ').replace(/[\s:,;(–-]+$/, '').replace(/\b(circa|c)\s*$/i, '').replace(/[\s:,;(–-]+$/, '').replace(/^[\s:,;)–-]+/, '').trim();
    return { date: d, rest: rest.length > 3 ? rest : title };
  }
  return { date: null, rest: title };
}
/** Dates hide in file names too: 02October1990, 06Jan13, 1977-03-27. */
export function fileDate(name) {
  const s = name.replace(/_/g, ' '); let m = /(\d{1,2})[- ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[- ]?((?:19|20)?\d\d)(?!\d)/i.exec(s); if (m) return iso(m[3].length === 2 ? `${+m[3] > 30 ? 19 : 20}${m[3]}` : m[3], mon(m[2]), m[1]);
  m = /((?:19|20)\d\d)[-. ]?(0\d|1[0-2])[-. ]?([0-3]\d)(?!\d)/.exec(s); return m ? iso(m[1], m[2], m[3]) : null;
}
