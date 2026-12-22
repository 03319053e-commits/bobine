// Segmented radio (HLS). hls.js joins the pieces, which also lets the meters read them; it is
// fetched the first time a station needs it. iPhones play these streams by themselves.
const isIOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const scripted = !isIOS && !!(self.MediaSource || self.ManagedMediaSource);
export const native = !!document.createElement('audio').canPlayType('application/vnd.apple.mpegurl');

let lib = null;
const load = () => (lib ||= import('../../vendor/hls.light.min.js').then(() => { if (!self.Hls) throw new Error('hls.js'); return self.Hls; }).catch((e) => { lib = null; throw e; }));

/** Feed `slot.el` from a playlist. `fail` is called once it can't go on, `title` with every change of song. */
export async function attach(slot, url, { fail, title }) {
  let Hls; try { Hls = await load(); } catch (e) { if (slot.key === url) fail(e); return; }
  if (slot.key !== url) return; // another station was chosen meanwhile
  const hls = new Hls({ maxBufferLength: 24, maxMaxBufferLength: 45, backBufferLength: 8, liveSyncDurationCount: 3, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 3, fragLoadingMaxRetry: 4 });
  slot.hls = hls;
  let mended = 0;
  hls.on(Hls.Events.ERROR, (_, d) => {
    if (!d.fatal || slot.hls !== hls) return;
    if (d.type === Hls.ErrorTypes.MEDIA_ERROR && mended++ < 2) hls.recoverMediaError(); else fail(new Error(d.details));
  });
  // iHeart, Audacy and others write the song into every segment: title="…",artist="…"
  hls.on(Hls.Events.FRAG_CHANGED, (_, { frag }) => {
    const t = /title="([^"]*)"/.exec(frag.title || ''); const a = /artist="([^"]*)"/.exec(frag.title || '');
    if (t && a && t[1].trim() && a[1].trim()) title({ title: t[1].trim(), artist: a[1].trim() });
  });
  hls.loadSource(url);
  hls.attachMedia(slot.el);
}
export function detach(slot) { const h = slot.hls; if (!h) return; slot.hls = null; h.destroy(); }
