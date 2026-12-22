// A little geography: the Mercator sheet, and where the sun is.
export const RAD = Math.PI / 180;
/** Degrees of longitude, folded into -180…180. */
export const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
/** Latitude → height on the sheet, in degrees of the equator, and back. */
export const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-84, Math.min(84, lat)) * RAD) / 2)) / RAD;
export const latitude = (y) => (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD;

/** Where the sun stands overhead. */
export function sun(ms = Date.now()) {
  const d = ms / 86400000 + 2440587.5 - 2451545; const g = (357.529 + 0.98560028 * d) * RAD; const q = 280.459 + 0.98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD; const e = 23.439 * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD; const gmst = (280.46061837 + 360.98564736629 * d) % 360;
  return { lat: Math.asin(Math.sin(e) * Math.sin(l)) / RAD, lon: wrap(ra - gmst) };
}
