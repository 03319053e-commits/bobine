// Interface strings. Hardware engravings on the deck stay in English/French on purpose.

const zh = {
  player: '播放器',
  searchLabel: '搜索音乐',
  searchPlaceholder: '搜索曲目、艺人、专辑或电台',
  searchBtn: '搜索',
  sourcesLabel: '音源',
  losslessOnly: '只看无损',
  langSwitch: 'EN',
  langSwitchLabel: 'Switch to English',
  about: '关于',
  tabSearch: '搜索',
  tabQueue: '队列',
  tabReels: '歌单',

  src_audius: '音乐人自己上传的完整曲目，MP3 320k',
  src_archive: '现场录音档案与网络厂牌专辑，FLAC、MP3、OGG',
  src_openverse: 'Jamendo 与 ccMixter 的 CC 授权音乐，FLAC、MP3、OGG',
  src_commons: '公有领域与自由授权录音，可直接听原始文件',
  src_radio: '全球网络电台直播，AAC、MP3',

  searching: '正在搜索…',
  noResults: '没有找到结果',
  srcError: '{name} 暂时没有响应，稍后再试。',
  srcRateLimited: '{name} 今天的匿名额度用完了。明天再试，或先关掉这个音源。',
  showAll: '显示全部 {n} 条',
  showFewer: '收起',
  tracksN: '{n} 首',
  playAll: '全部播放',
  showTracks: '展开曲目',
  hideTracks: '收起曲目',
  loadingTracks: '正在读取曲目…',
  noPlayable: '这个条目里没有浏览器能播放的音频。',
  live: '直播',

  playTitle: '播放 {title}',
  addMenu: '添加到…',
  playNext: '下一首播放',
  addQueue: '加入队列末尾',
  addToPlaylist: '加入歌单',
  newPlaylistDots: '新建歌单…',
  playlistName: '歌单名称',
  create: '创建',
  added: '已加入「{name}」',
  addedQueue: '已加入队列',
  willPlayNext: '下一首播放',

  intro: '在五个开放音源里同时找歌。输入关键词，按回车。',
  tryThese: '试试',
  trending: '本周 Audius 热门',
  sampleReel: '示例歌单',
  sampleDesc: '24 位 FLAC、MP3 320k、1977 年调音台录音和瑞士电台直播，听听音质的差别。',
  sampleName: '示例歌单',

  queueEmpty: '队列是空的。在搜索结果里点一首歌就会开始播放。',
  clear: '清空',
  saveAsPlaylist: '存为歌单',
  repeatOff: '不循环',
  repeatAll: '列表循环',
  repeatOne: '单曲循环',
  remove: '移除',
  dragToReorder: '拖动排序',
  queueName: '队列 {date}',

  playlistsEmpty: '还没有歌单。新建一个，或者点任意曲目旁边的 ＋。',
  newPlaylist: '新建歌单',
  shareLink: '分享链接',
  linkCopied: '链接已复制',
  copyManually: '复制下面的链接分享给别人：',
  rename: '重命名',
  deletePlaylist: '删除歌单',
  confirmDelete: '删除「{name}」？删除后无法恢复。',
  deleted: '已删除「{name}」',
  allPlaylists: '全部歌单',
  sharedBanner: '这是别人分享给你的歌单',
  saveShared: '保存到我的歌单',
  savedShared: '已保存到我的歌单',
  playlistEmpty: '这个歌单还没有曲目。',
  untitled: '未命名歌单',
  shareFailed: '无法生成链接',
  badLink: '这个分享链接不完整或已损坏，读不出歌单。',
  totalDuration: '共 {d}',
  play: '播放',

  idleHint: '选一首歌开始播放',
  openOn: '在 {name} 打开',
  quality: '音质',
  unsupported: '此浏览器不支持这种格式',
  share: '分享',
  addToPlaylistBtn: '加入歌单',
  seek: '播放进度',
  liveNow: '直播中',
  buffering: '缓冲中…',
  fallback: '{from} 播放失败，已改用 {to}',
  playError: '这首播放不了，已跳到下一首。',
  playErrorLast: '这首播放不了。',
  pressPlay: '按播放键开始',
  meterLive: '电平表读取的是实际音频',
  meterSim: '这个音源不允许读取音频电平，电平表为模拟显示',

  transport: '走带控制',
  prev: '上一首',
  pause: '暂停',
  playBtn: '播放',
  next: '下一首',
  speed: '音质（走带速度）',
  speed0: '3¾ ips：省流量',
  speed1: '7½ ips：高音质',
  speed2: '15 ips：无损优先',
  speedChanged: '已切换为 {label}',
  volume: '音量',
  reelScrub: '拖动磁带盘可以快进或倒带',

  aboutTitle: '关于 Bobine',
  close: '关闭',
  aboutP1: 'Bobine 是一台网页开盘机。它同时搜索 Audius、Internet Archive、Jamendo 与 ccMixter（经 Openverse）、Wikimedia Commons 和 Radio Browser 收录的电台，所有音频都直接从原站完整串流。',
  aboutP2: '这些音源只收录音乐人自己发布、自由授权或公有领域的作品，以及电台的公开直播。点曲目信息里的来源链接可以查看授权和原始页面。',
  aboutP3: '走带速度旋钮就是音质开关：3¾ 省流量，7½ 高音质，15 优先播放无损文件。歌单只存在你自己的浏览器里，分享链接把整份歌单编码在网址中，不经过任何服务器。',
  aboutKeys: '快捷键：空格 播放/暂停，← → 快退/快进 10 秒，Shift + ← → 上一首/下一首，↑ ↓ 音量，/ 搜索。',
  aboutSource: '源代码',
};

const en = {
  player: 'Player',
  searchLabel: 'Search music',
  searchPlaceholder: 'Search tracks, artists or stations',
  searchBtn: 'Search',
  sourcesLabel: 'Sources',
  losslessOnly: 'Lossless only',
  langSwitch: '中文',
  langSwitchLabel: '切换到中文',
  about: 'About',
  tabSearch: 'Search',
  tabQueue: 'Queue',
  tabReels: 'Playlists',

  src_audius: 'Full tracks uploaded by the artists themselves, MP3 320k',
  src_archive: 'Live concert archives and netlabel albums, FLAC, MP3, OGG',
  src_openverse: 'CC-licensed music from Jamendo and ccMixter, FLAC, MP3, OGG',
  src_commons: 'Public-domain and freely licensed recordings, original files included',
  src_radio: 'Live internet radio from around the world, AAC, MP3',

  searching: 'Searching…',
  noResults: 'No results',
  srcError: '{name} isn’t responding. Try again in a moment.',
  srcRateLimited: '{name} has used up today’s anonymous requests. Try again tomorrow, or turn this source off for now.',
  showAll: 'Show all {n}',
  showFewer: 'Show fewer',
  tracksN: '{n} tracks',
  playAll: 'Play all',
  showTracks: 'Show tracks',
  hideTracks: 'Hide tracks',
  loadingTracks: 'Loading tracks…',
  noPlayable: 'Nothing in this item plays in your browser.',
  live: 'Live',

  playTitle: 'Play {title}',
  addMenu: 'Add to…',
  playNext: 'Play next',
  addQueue: 'Add to end of queue',
  addToPlaylist: 'Add to playlist',
  newPlaylistDots: 'New playlist…',
  playlistName: 'Playlist name',
  create: 'Create',
  added: 'Added to “{name}”',
  addedQueue: 'Added to queue',
  willPlayNext: 'Playing next',

  intro: 'Search five open music sources at once. Type a few words and press Enter.',
  tryThese: 'Try',
  trending: 'Trending on Audius this week',
  sampleReel: 'Sample playlist',
  sampleDesc: 'A 24-bit FLAC, an MP3 at 320k, a 1977 soundboard tape and live Swiss radio. Hear the difference.',
  sampleName: 'Sample playlist',

  queueEmpty: 'The queue is empty. Click any search result to start playing.',
  clear: 'Clear',
  saveAsPlaylist: 'Save as playlist',
  repeatOff: 'Repeat off',
  repeatAll: 'Repeat all',
  repeatOne: 'Repeat one',
  remove: 'Remove',
  dragToReorder: 'Drag to reorder',
  queueName: 'Queue {date}',

  playlistsEmpty: 'No playlists yet. Create one, or press + next to any track.',
  newPlaylist: 'New playlist',
  shareLink: 'Share link',
  linkCopied: 'Link copied',
  copyManually: 'Copy this link to share it:',
  rename: 'Rename',
  deletePlaylist: 'Delete playlist',
  confirmDelete: 'Delete “{name}”? This can’t be undone.',
  deleted: 'Deleted “{name}”',
  allPlaylists: 'All playlists',
  sharedBanner: 'Someone shared this playlist with you',
  saveShared: 'Save to my playlists',
  savedShared: 'Saved to your playlists',
  playlistEmpty: 'This playlist has no tracks yet.',
  untitled: 'Untitled playlist',
  shareFailed: 'Couldn’t create the link',
  badLink: 'This share link is incomplete or damaged, so the playlist can’t be read.',
  totalDuration: '{d} total',
  play: 'Play',

  idleHint: 'Pick a track to start',
  openOn: 'Open on {name}',
  quality: 'Quality',
  unsupported: 'Your browser can’t play this format',
  share: 'Share',
  addToPlaylistBtn: 'Add to playlist',
  seek: 'Position',
  liveNow: 'Live',
  buffering: 'Buffering…',
  fallback: '{from} failed, switched to {to}',
  playError: 'This track couldn’t play. Skipped to the next one.',
  playErrorLast: 'This track couldn’t play.',
  pressPlay: 'Press play to start',
  meterLive: 'The meter reads the actual audio',
  meterSim: 'This source doesn’t allow reading audio levels, so the meter is simulated',

  transport: 'Transport',
  prev: 'Previous',
  pause: 'Pause',
  playBtn: 'Play',
  next: 'Next',
  speed: 'Quality (tape speed)',
  speed0: '3¾ ips: data saver',
  speed1: '7½ ips: high quality',
  speed2: '15 ips: lossless first',
  speedChanged: 'Switched to {label}',
  volume: 'Volume',
  reelScrub: 'Drag a reel to wind forward or back',

  aboutTitle: 'About Bobine',
  close: 'Close',
  aboutP1: 'Bobine is a reel-to-reel deck for the web. It searches Audius, the Internet Archive, Jamendo and ccMixter (through Openverse), Wikimedia Commons and the stations listed by Radio Browser, and streams every track in full straight from the original host.',
  aboutP2: 'These sources only carry music published by the artists themselves, freely licensed or public-domain recordings, and public radio streams. The source link under each track shows its license and original page.',
  aboutP3: 'The tape-speed knob is the quality switch: 3¾ saves data, 7½ plays high quality, 15 prefers lossless files. Playlists live only in your browser. A share link encodes the whole playlist in the address itself, so no server ever sees it.',
  aboutKeys: 'Shortcuts: Space play/pause, ← → back/forward 10 s, Shift + ← → previous/next, ↑ ↓ volume, / search.',
  aboutSource: 'Source code',
};

const dict = { zh, en };
let lang = 'zh';

export function detectLang(saved) {
  if (saved === 'zh' || saved === 'en') return saved;
  const langs = navigator.languages || [navigator.language || 'en'];
  return langs.some((l) => /^zh/i.test(l)) ? 'zh' : 'en';
}

export function getLang() { return lang; }

export function setLang(l) {
  lang = l === 'en' ? 'en' : 'zh';
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  applyStatic();
}

export function t(key, vars) {
  let s = dict[lang][key] ?? dict.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}

export function applyStatic(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
}
