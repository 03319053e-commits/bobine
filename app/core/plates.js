// Pictures at Wikimedia Commons, by their place there: "a/ab/Name.jpg".

/** Widths that are ready and waiting; any other would have to be made first, and is refused. */
export const STEPS = [250, 330, 500, 960, 1280, 1920];
const enc = (s) => encodeURIComponent(s).replace(/%2F/g, '/').replace(/%2C/g, ',').replace(/'/g, '%27');
const drawn = (p) => /\.svg$/i.test(p); const tiff = (p) => /\.tiff?$/i.test(p); const HOME = 'https://upload.wikimedia.org/wikipedia/commons'; const SMALL = 'https://thumb.wikimedia.org/wikipedia/commons/thumb'; // small copies are served from a house of their own
/** The picture in a width of at least so many points, or itself if it isn't larger than that. */
export function plate(path, width, full = 0) {
  const w = STEPS.find((s) => s >= width) || 1920; if (full && full <= w && !drawn(path) && !tiff(path)) return `${HOME}/${enc(path)}`;
  return `${SMALL}/${enc(path)}/${tiff(path) ? 'lossy-page1-' : ''}${w}px-${enc(path.split('/').pop())}${drawn(path) ? '.png' : tiff(path) ? '.jpg' : ''}`;
}
/** All widths up to `most`, for the browser to choose from. */
export const plates = (path, full, most = 1920) => { const l = STEPS.filter((s) => s >= 330 && s <= most && (s < full || drawn(path))).map((s) => `${plate(path, s)} ${s}w`); if (full <= most && !drawn(path) && !tiff(path) && full <= 2600) l.push(`${plate(path, full, full)} ${full}w`); return l.join(', '); };
export const filePage = (path) => `https://commons.wikimedia.org/wiki/File:${enc(path.split('/').pop())}`;
/** Where a picture lies, from any of its addresses. Nothing that a single Wikipedia keeps for itself. */
export const pathOf = (url) => { const m = /wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?(\w\/\w\w\/[^/?]+)/.exec(url || ''); try { return m ? decodeURIComponent(m[1]) : ''; } catch { return ''; } };
/** Photographs only: no maps, flags, coats of arms or curves. */
export const photo = (p, w, h) => /\.(jpe?g|webp)$/i.test(p) && w >= 640 && w / h > 0.5 && w / h < 2.6 && !/(^|[\W_])(maps?|flags?|logos?|locat(?:or|ion)|coat[ _]of[ _]arms|seals?|emblem|diagram|chart|plan|route|track|poster|cover|screenshot|signature|stamp|collage|montage)([\W_]|$)|地图|地圖|国旗|國旗|徽/i.test(p);
