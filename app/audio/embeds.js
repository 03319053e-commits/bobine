// Official embedded players. Each platform's own player, its picture always in
// view, driven through the control API that platform publishes. The deck mirrors
// what the player reports.

const scripts = new Map();
function script(src, ready) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => { const t0 = Date.now(); const poll = () => { const v = ready(); if (v) res(v); else if (Date.now() - t0 > 9000) rej(new Error('Player API did not load')); else setTimeout(poll, 40); }; poll(); };
      s.onerror = () => { scripts.delete(src); rej(new Error('Player API blocked')); };
      document.head.append(s);
    }));
  }
  return scripts.get(src);
}
const frame = (src, title, extra = {}) => Object.assign(document.createElement('iframe'), { src, title, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', referrerPolicy: 'strict-origin-when-cross-origin', ...extra });
const later = (ms) => new Promise((r) => setTimeout(r, ms));

const PLAYERS = {
  async youtube(e, host, hooks, { autoplay, at }) {
    const YT = await script('https://www.youtube.com/iframe_api', () => window.YT?.Player && window.YT);
    const mount = document.createElement('div');
    host.append(mount);
    let p;
    await new Promise((res, rej) => {
      p = new YT.Player(mount, {
        host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%', ...(e.id ? { videoId: e.id } : {}),
        playerVars: { autoplay: autoplay ? 1 : 0, start: Math.floor(at || e.start || 0), playsinline: 1, rel: 0, origin: location.origin, ...(e.list ? { listType: 'playlist', list: e.list } : {}) },
        events: {
          onReady: () => res(),
          onError: (ev) => { rej(new Error(`YouTube ${ev.data}`)); hooks.error(); },
          onStateChange: ({ data }) => {
            const S = YT.PlayerState;
            if (data === S.PLAYING) { const d = p.getVideoData?.(); hooks.meta({ duration: p.getDuration(), title: d?.title, artist: d?.author }); hooks.state('playing'); }
            else if (data === S.PAUSED) hooks.state('paused');
            else if (data === S.BUFFERING) hooks.state('buffering');
            else if (data === S.ENDED && (!e.list || p.getPlaylistIndex?.() >= (p.getPlaylist?.()?.length || 1) - 1)) hooks.state('ended');
          },
        },
      });
      setTimeout(() => rej(new Error('YouTube timed out')), 15000);
    });
    return { controllable: true, play: () => p.playVideo(), pause: () => p.pauseVideo(), seek: (t) => p.seekTo(t, true), time: () => p.getCurrentTime?.() || 0, duration: () => p.getDuration?.() || NaN,
      volume: (v) => p.setVolume?.(v * 100), rate: (r) => p.setPlaybackRate?.(r), next: e.list ? () => p.nextVideo() : null, destroy: () => { try { p.destroy(); } catch { /* gone */ } } };
  },

  async soundcloud(e, host, hooks, { autoplay, at }) {
    const SC = await script('https://w.soundcloud.com/player/api.js', () => window.SC?.Widget && window.SC);
    const f = frame(`https://w.soundcloud.com/player/?url=${encodeURIComponent(`https://soundcloud.com/${e.id}`)}&auto_play=${autoplay}&color=%231e3fb8&visual=true&show_teaser=false&hide_related=true`, 'SoundCloud');
    host.append(f);
    const w = SC.Widget(f);
    const E = SC.Widget.Events;
    let time = 0; let dur = NaN; let start = at;
    await new Promise((res, rej) => { w.bind(E.READY, res); setTimeout(() => rej(new Error('SoundCloud timed out')), 15000); });
    w.bind(E.PLAY, () => { if (start) { w.seekTo(start * 1000); start = 0; } w.getDuration((d) => { dur = d / 1000; w.getCurrentSound((s) => hooks.meta({ duration: dur, title: s?.title, artist: s?.user?.username, art: s?.artwork_url })); }); hooks.state('playing'); });
    w.bind(E.PAUSE, () => { if (!Number.isFinite(dur) || time < dur - 1) hooks.state('paused'); });
    w.bind(E.FINISH, () => hooks.state('ended'));
    w.bind(E.ERROR, () => hooks.error());
    w.bind(E.PLAY_PROGRESS, (x) => { time = x.currentPosition / 1000; });
    return { controllable: true, play: () => w.play(), pause: () => w.pause(), seek: (t) => { time = t; w.seekTo(t * 1000); }, time: () => time, duration: () => dur, volume: (v) => w.setVolume(v * 100), destroy: () => f.remove() };
  },

  async mixcloud(e, host, hooks, { autoplay, at }) {
    const MC = await script('https://widget.mixcloud.com/media/js/widgetApi.js', () => window.Mixcloud?.PlayerWidget && window.Mixcloud);
    const f = frame(`https://player-widget.mixcloud.com/widget/iframe/?feed=${encodeURIComponent(e.id)}&light=1&autoplay=${autoplay ? 1 : 0}`, 'Mixcloud');
    host.append(f);
    const w = MC.PlayerWidget(f);
    await Promise.race([w.ready, later(15000).then(() => { throw new Error('Mixcloud timed out'); })]);
    let time = 0; let dur = NaN; let start = at;
    w.getDuration().then((d) => { dur = d; hooks.meta({ duration: d }); });
    w.events.play.on(() => { if (start) { w.seek(start); start = 0; } hooks.state('playing'); });
    w.events.pause.on(() => hooks.state('paused'));
    w.events.buffering?.on(() => hooks.state('buffering'));
    w.events.ended.on(() => hooks.state('ended'));
    w.events.error?.on(() => hooks.error());
    w.events.progress.on((t, d) => { time = t; if (d) dur = d; });
    if (autoplay) w.play();
    return { controllable: true, play: () => w.play(), pause: () => w.pause(), seek: (t) => { time = t; w.seek(t); }, time: () => time, duration: () => dur, volume: (v) => w.setVolume?.(v), destroy: () => f.remove() };
  },

  async vimeo(e, host, hooks, { autoplay, at }) {
    const V = await script('https://player.vimeo.com/api/player.js', () => window.Vimeo?.Player);
    const f = frame(`https://player.vimeo.com/video/${encodeURIComponent(e.id)}?dnt=1&autoplay=${autoplay ? 1 : 0}`, 'Vimeo');
    host.append(f);
    const p = new V(f);
    let time = 0; let dur = NaN;
    await Promise.race([p.ready(), later(15000).then(() => { throw new Error('Vimeo timed out'); })]);
    dur = await p.getDuration();
    p.getVideoTitle().then((title) => hooks.meta({ duration: dur, title }));
    if (at) p.setCurrentTime(at);
    p.on('playing', () => hooks.state('playing')); p.on('play', () => hooks.state('playing')); p.on('pause', () => { if (time < dur - 0.6) hooks.state('paused'); });
    p.on('ended', () => hooks.state('ended')); p.on('error', () => hooks.error()); p.on('timeupdate', (x) => { time = x.seconds; });
    return { controllable: true, play: () => p.play(), pause: () => p.pause(), seek: (t) => { time = t; p.setCurrentTime(t); }, time: () => time, duration: () => dur, volume: (v) => p.setVolume(v), rate: (r) => p.setPlaybackRate(r).catch(() => {}), destroy: () => f.remove() };
  },

  // These two publish no control API we can use without an account: show the player and let it be.
  async spotify(e, host) { return passive(host, frame(`https://open.spotify.com/embed/${String(e.id).split('/').map(encodeURIComponent).join('/')}`, 'Spotify')); },
  async bandcamp(e, host) { if (!/^https:\/\/bandcamp\.com\/EmbeddedPlayer\//.test(e.id)) throw new Error('Not a Bandcamp player'); return passive(host, frame(e.id, 'Bandcamp')); },
};
function passive(host, f) {
  host.append(f);
  const t0 = performance.now();
  return { controllable: false, play() {}, pause() {}, seek() {}, time: () => (performance.now() - t0) / 1000, duration: () => NaN, volume() {}, destroy: () => f.remove() };
}

export async function createEmbed(embed, host, hooks, opts) {
  const make = PLAYERS[embed.provider];
  if (!make) throw new Error('Unknown player');
  host.replaceChildren();
  host.dataset.provider = embed.provider;
  return make(embed, host, hooks, opts);
}
