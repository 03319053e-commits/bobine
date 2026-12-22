// Title, artist, album and cover from a local file: ID3v2, FLAC/Ogg comments, MP4
// atoms. Reads only the start (and for MP4 the index) of the file.
const latin = new TextDecoder('windows-1252');
const utf8 = new TextDecoder('utf-8');
const utf16 = (b) => (b[0] === 0xfe && b[1] === 0xff ? new TextDecoder('utf-16be').decode(b.subarray(2)) : new TextDecoder('utf-16le').decode(b[0] === 0xff ? b.subarray(2) : b));
const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const sync = (b, o) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];
const fourcc = (b, o) => latin.decode(b.subarray(o, o + 4));
const bytes = async (file, a, z) => new Uint8Array(await file.slice(a, z).arrayBuffer());

function id3Text(b) {
  const enc = b[0]; const d = b.subarray(1);
  const s = enc === 1 || enc === 2 ? (enc === 2 ? new TextDecoder('utf-16be').decode(d) : utf16(d)) : enc === 3 ? utf8.decode(d) : gb(d);
  return s.replace(/\0+$/, '').replace(/\0/g, ' / ').trim();
}
/** Old Chinese MP3s often store GBK while claiming Latin-1. */
function gb(d) {
  if (!d.some((x) => x > 0x7f)) return latin.decode(d);
  try { const s = new TextDecoder('gb18030', { fatal: true }).decode(d); if (/[\u4e00-\u9fff]{2}/.test(s)) return s; } catch { /* not GBK */ }
  return latin.decode(d);
}

function readID3(b) {
  const out = {}; const ver = b[3]; const end = Math.min(b.length, 10 + sync(b, 6));
  let o = 10;
  if (b[5] & 0x40) o += ver === 4 ? sync(b, 10) : u32(b, 10) + 4;
  while (o + 10 < end) {
    const id = latin.decode(b.subarray(o, o + (ver === 2 ? 3 : 4)));
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
    const size = ver === 2 ? (b[o + 3] << 16) | (b[o + 4] << 8) | b[o + 5] : ver === 4 ? sync(b, o + 4) : u32(b, o + 4);
    const d = b.subarray(o + (ver === 2 ? 6 : 10), o + (ver === 2 ? 6 : 10) + size);
    const key = { TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TALB: 'album', TAL: 'album', TRCK: 'track', TRK: 'track', TDRC: 'date', TYER: 'date', TYE: 'date' }[id];
    if (key && d.length > 1) out[key] = id3Text(d);
    if ((id === 'APIC' || id === 'PIC') && !out.art && d.length > 20) {
      const enc = d[0]; let p = 1; let mime = 'image/jpeg';
      if (id === 'APIC') { const z = d.indexOf(0, 1); mime = latin.decode(d.subarray(1, z)) || mime; p = z + 1; } else p = 4;
      p += 1; // picture type
      if (enc === 1 || enc === 2) { while (p + 1 < d.length && (d[p] || d[p + 1])) p += 2; p += 2; } else { while (p < d.length && d[p]) p++; p++; }
      out.art = new Blob([d.slice(p)], { type: mime.includes('/') ? mime : `image/${mime.toLowerCase()}` });
    }
    o += (ver === 2 ? 6 : 10) + size;
  }
  return out;
}

function vorbis(b, o, out) {
  o += 4 + le32(b, o); const n = le32(b, o); o += 4;
  for (let i = 0; i < n && o + 4 <= b.length; i++) {
    const len = le32(b, o); o += 4;
    const m = /^([^=]+)=([\s\S]*)$/.exec(utf8.decode(b.subarray(o, o + len))); o += len;
    if (!m) continue;
    const key = { title: 'title', artist: 'artist', album: 'album', tracknumber: 'track', date: 'date' }[m[1].toLowerCase()];
    if (key && !out[key]) out[key] = m[2].trim();
  }
}
function flacPicture(b) {
  let o = 4; const ml = u32(b, o); const mime = latin.decode(b.subarray(o + 4, o + 4 + ml)); o += 4 + ml; o += 4 + u32(b, o); o += 16; const n = u32(b, o);
  return new Blob([b.slice(o + 4, o + 4 + n)], { type: mime || 'image/jpeg' });
}
async function readFLAC(file, at) {
  const out = {}; let o = at + 4;
  for (let i = 0; i < 40; i++) {
    const h = await bytes(file, o, o + 4); if (h.length < 4) break;
    const type = h[0] & 0x7f; const size = (h[1] << 16) | (h[2] << 8) | h[3];
    if (type === 0) { const s = await bytes(file, o + 4, o + 4 + 18); out.rate = (s[10] << 12) | (s[11] << 4) | (s[12] >> 4); out.bits = (((s[12] & 1) << 4) | (s[13] >> 4)) + 1; out.duration = ((s[13] & 0xf) * 2 ** 32 + u32(s, 14)) / out.rate || null; }
    if (type === 4) vorbis(await bytes(file, o + 4, o + 4 + size), 0, out);
    if (type === 6 && !out.art && size < 12e6) out.art = flacPicture(await bytes(file, o + 4, o + 4 + size));
    o += 4 + size;
    if (h[0] & 0x80) break;
  }
  return out;
}
async function readMP4(file) {
  let o = 0; const out = {};
  for (let i = 0; i < 60 && o < file.size; i++) {
    const h = await bytes(file, o, o + 16); if (h.length < 8) break;
    let size = u32(h, 0); if (size === 1) size = u32(h, 8) * 2 ** 32 + u32(h, 12); if (size < 8) break;
    if (fourcc(h, 4) === 'moov' && size < 40e6) {
      const b = await bytes(file, o, o + size);
      const walk = (s, e) => {
        for (let p = s; p + 8 <= e;) {
          const n = u32(b, p); const t = fourcc(b, p + 4); if (n < 8) break;
          if (/^(udta|ilst)$/.test(t)) walk(p + 8, p + n); else if (t === 'meta') walk(p + 12, p + n);
          else { const key = { '©nam': 'title', '©ART': 'artist', '©alb': 'album', '©day': 'date', covr: 'art' }[t];
            if (key && fourcc(b, p + 12) === 'data') { const d = b.subarray(p + 24, p + 8 + u32(b, p + 8)); out[key] = key === 'art' ? new Blob([d.slice()], { type: d[0] === 0x89 ? 'image/png' : 'image/jpeg' }) : utf8.decode(d).trim(); } }
          p += n;
        }
      };
      walk(8, b.length);
      break;
    }
    o += size;
  }
  return out;
}

export async function readTags(file) {
  try {
    const head = await bytes(file, 0, 16);
    if (latin.decode(head.subarray(0, 3)) === 'ID3') {
      const size = 10 + sync(head, 6);
      const tags = readID3(await bytes(file, 0, Math.min(size, 16e6)));
      if (fourcc(await bytes(file, size, size + 4), 0) === 'fLaC') return { ...tags, ...(await readFLAC(file, size)) };
      return tags;
    }
    if (fourcc(head, 0) === 'fLaC') return await readFLAC(file, 0);
    if (fourcc(head, 4) === 'ftyp') return await readMP4(file);
    if (fourcc(head, 0) === 'OggS') {
      const b = await bytes(file, 0, 300e3); const out = {};
      const text = latin.decode(b); const at = [text.indexOf('\x03vorbis'), text.indexOf('OpusTags')];
      if (at[0] > 0) vorbis(b, at[0] + 7, out); else if (at[1] > 0) vorbis(b, at[1] + 8, out);
      return out;
    }
  } catch (e) { console.warn('tags', file.name, e); }
  return {};
}
