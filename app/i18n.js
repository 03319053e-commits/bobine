// Words. The engravings on the machine (NIVEAU, LAMPE, IPS…) stay as they are.
import * as radio from './i18n-radio.js';
import * as archive from './i18n-archive.js';
import * as news from './i18n-news.js';
import * as pictorial from './i18n-pictorial.js';
import * as funds from './i18n-funds.js';

const zh = {
  // navigation and search
  player: '播放器', library: '我的', discover: '发现', search: '搜索', queue: '队列', all: '全部', more: '更多', close: '关闭', retry: '重试', undo: '撤销', stop: '停止', open: '打开', clear: '清空', off: '关', loading: '正在读取…', label: '厂牌', album: '专辑', artist: '艺人', station: '电台',
  searchLabel: '搜索音乐', searchPlaceholder: '搜索音乐，或粘贴链接', searchFor: '搜索', openThis: '打开这个链接',
  rangeLabel: '搜索范围', range_core: '常用', range_extended: '扩展', range_deep: '深度爬取',
  range_core_note: '只问 6 个常用音源，最快', range_extended_note: '再加上混音、播客、独立站点等 6 个音源', range_deep_note: '再加上视频音轨和论坛，并继续翻页、跟进艺人主页和评论里的链接',
  losslessOnly: '无损', losslessTitle: '只看有无损版本的结果', sourcesLabel: '音源', settings: '设置', openPanel: '打开链接、种子或文件',
  kinds: '结果类型', k_tracks: '曲目', k_albums: '专辑', k_artists: '艺人', k_playlists: '歌单', k_stations: '电台', k_shows: '节目与混音', k_videos: '视频音轨', k_posts: '社区推荐',
  asking: '正在问各个音源，{done}/{all} 个已回复，找到 {n} 条', crawling: '正在深入：看过 {hosts} 个网站，发出 {requests} 次请求，还有 {queued} 处待查，找到 {n} 条', found: '找到 {n} 条，来自 {hosts} 个网站', alsoSearched: '同时搜了“{q}”。',
  widen1: '再搜更多音源', widen2: '深度爬取', limited: '额度用完', down: '没响应',
  bestMatch: '最佳匹配', famousNote: '官方录音不在开放音源里，这里多是翻唱、混音和节目。艺人页有资料、唱片目录和官方链接。', playTop: '播放热门', followersN: '{n} 位关注者', worksN: '{n} 首作品', recordingsN: '{n} 场录音', votes: '{n} 票', originPlus: '{name} 等 {n} 处',
  showAll: '全部 {n} 条', showFewer: '收起', thatsAll: '就这些了，共 {n} 条', noResultsFor: '没有找到“{q}”。', tryWider: '可以把范围放宽，多问一些音源。', someDown: '有的音源这会儿没响应，稍后再试一次。', trySpelling: '换个写法试试，或者用艺人的外文名。', noLossless: '这些结果里没有无损版本。', showEverything: '显示全部结果',
  postsNote: '论坛和联邦社区里有人推荐、并且带着可播放链接的帖子。', videosNote: '默认只放声音。播放后点“画面”可以看影像。',

  // sources
  src_audius: '音乐人自己上传，MP3 320k', src_archive: '现场录音与网络厂牌，常有 FLAC', src_openverse: 'CC 授权音乐，FLAC、MP3、OGG', src_funkwhale: '联邦音乐库，CC 授权曲目', src_commons: '公有领域与自由授权录音', src_radio: '全球网络电台',
  src_hearthis: '独立音乐人与 DJ，带波形和曲目单', src_wavlake: '音乐人直接发布', src_podcast: '音乐播客与电台节目', src_mixcloud: 'DJ 混音，用官方播放器', src_loc: '国会图书馆的早期唱片', src_indie: '爬虫收录的音乐人自建网站',
  src_peertube: '独立视频站的开放授权音轨', src_archivevideo: '现场影像的音轨', src_commonsvideo: '自由授权影像的音轨', src_lemmy: '音乐论坛里的推荐', src_fediverse: '联邦社区里分享的录音与链接',

  // rows and menus
  tracksN: '{n} 首', albumsN: '{n} 张专辑或录音', playAll: '播放', shuffle: '随机', playTitle: '播放 {title}', live: '直播', onAir: '直播中', like: '喜欢', unlike: '取消喜欢', liked: '已加入喜欢', unliked: '已取消喜欢', remove: '移除', dragToReorder: '拖动排序',
  playNext: '下一首播放', addQueue: '加入队列', addedQueue: '已加入队列', addedQueueN: '已把 {n} 首加入队列', willPlayNext: '下一首就放它', goArtist: '去艺人页', goAlbum: '去专辑页', playSimilar: '从这首开始放相似的', findingSimilar: '正在找相似的音乐…', noSimilar: '没有找到相似的音乐', shareTrack: '分享这一首', openOn: '在 {name} 打开', playFrom: '改用 {name} 的版本',
  addToPlaylist: '加入歌单', newPlaylistDots: '新建歌单…', playlistName: '歌单名称', create: '创建', added: '已加入“{name}”', untitled: '未命名歌单',
  keepTape: '存为离线磁带', dropTape: '删除离线磁带', tapeGone: '离线磁带已删除', taping: '正在录下“{name}” {p}%', taped: '“{name}”已存好，断网也能听', tapeFailed: '没有录成，来源可能不允许下载', notKeepable: '作者没有开放这首的下载', noStorage: '这个浏览器不能保存离线磁带', keepAll: '把 {n} 首都存为离线磁带',
  noPlayable: '这里面没有浏览器能播放的音频。', loadFailed: '{name} 没有响应，稍后再试。', loadFailedShort: '这一栏没有读到。', nothingHere: '今天这里是空的。', threading: '正在装带：{name}', follow: '关注', following: '已关注', followed: '已关注“{name}”', unfollowed: '已取消关注“{name}”', scrollBack: '向左', scrollOn: '向右',
  share: '分享', shareLink: '分享链接', shareAsList: '作为歌单分享', linkCopied: '链接已复制', copyManually: '复制下面的链接：', cantShare: '本机文件和种子里的曲目不能用链接分享', sharedSome: '已分享 {n} 首，另有 {m} 首是本机文件，没有放进链接',

  // discover
  intro: '一台能搜遍开放音乐世界的开盘机。搜索，或者从下面随便拿一盘。', keepListening: '接着听', allHistory: '全部历史', onThisDay: '历史上的今天，{day}', onThisDayNote: '同一天的现场录音，按年份排列。', nagraTitle: '用 Nagra 录下的现场', nagraNote: '录音说明里写着 Nagra 的演出，多半由乐迷用开盘机录下。', trending: '本周热门', allGenres: '全部',
  composers: '作曲家', composer: '作曲家', composersNote: '按年代排。点开看代表作，以及自由授权和公有领域的演奏录音。', allComposers: '全部作曲家', birthdays: '作曲家的生日', today: '今天', bornToday: '今天是{name}诞辰 {n} 周年。', bornNext: '下一个生日：{name}，{day}。', staveNote: '盒子上的旋律，是用音符拼出来的名字。', motif: '听听用音符拼出来的名字', motifShort: '名字写成的旋律', works: '代表作', worksAndTakes: '全部作品与演奏', performances: '演奏录音', performanceAlbums: '整张专辑', era_early: '早期音乐', era_baroque: '巴洛克', era_classical: '古典', era_romantic: '浪漫主义', era_modern: '近现代',
  indieTitle: '音乐人自己的网站', indieNote: '由 Bobine 的爬虫从音乐人自建站点收录。', oldTitle: '{year} 年及更早的唱片', oldNote: '已进入公有领域的 78 转老唱片，每次随机取一批。', netlabelTitle: '网络厂牌', netlabelNote: '以自由授权发行的专辑。', radios: '电台', mixesTitle: '最近流行的混音', mixesNote: '来自 hearthis.at，很多带曲目单。', sampleReel: '试听带', sampleDesc: '24 位 FLAC、320k MP3、1977 年的调音台录音和瑞士电台，听听差别。', totalDuration: '共 {d}',
  g_Electronic: '电子', 'g_Hip-Hop/Rap': '嘻哈', g_Ambient: '氛围', g_Jazz: '爵士', g_Classical: '古典', g_House: '浩室', g_Techno: 'Techno', 'g_Lo-Fi': 'Lo-Fi', g_Rock: '摇滚', g_Folk: '民谣', g_Experimental: '实验', g_Soundtrack: '原声',

  // artist and album
  topTracks: '热门曲目', byYear: '按年份翻现场', byYearNote: '现场音乐档案里有 {n} 场录音。选一年看看。', nightsN: '{n} 个晚上，{m} 份录音', noShows: '{y} 年没有录音。', albumsLives: '专辑与现场', discography: '唱片目录', discographyNote: '官方发行的唱片，仅供查阅，大多不能免费完整播放。点一张会在开放音源里找它。', neighbours: '相近的艺人', foundIn: '在这些地方找到', officialPages: '官方页面', elsewhere: '在其他平台', fromWikipedia: '摘自维基百科（CC BY-SA）', readMore: '展开', readLess: '收起', born: '{y} 年出生', since: '{y} 年起', mb_Person: '个人', mb_Group: '乐队', mb_Orchestra: '管弦乐团', mb_Choir: '合唱团', mb_Character: '虚拟角色', mb_Other: '其他',
  artistEmpty: '开放音源里还没有 {name} 的作品。', searchName: '搜索 {name}', keepAlbum: '收藏', keptAlbum: '已收藏', source: '来源', getTorrent: '下载种子', torrentHint: '用 BitTorrent 客户端整张下载，也可以把文件拖回这里播放', magnet: '磁力链',
  lineage: '走带路径', lineageNote: '从话筒到这个页面，声音经过的每一站。', details: '录音信息', taper: '录音', transferer: '转录', rating: '评分', ratingN: '{a} / 5（{n} 人）', place: '地点', notes: '说明', sameNight: '同一晚的其他录音', sameNightNote: '不同人、不同位置录下的同一场演出。', openedGone: '刷新后，打开过的文件需要重新选择。',

  // library, playlists, queue
  l_playlists: '歌单', l_likes: '喜欢', l_follows: '关注', l_history: '历史', l_tapes: '离线磁带', newPlaylist: '新建歌单', backup: '备份', import: '导入', playlistsEmpty: '还没有歌单。新建一个，或者在任意曲目的“更多”里加入。', likesEmpty: '点曲目旁的心，它就会出现在这里。', historyEmpty: '听过的曲目会记在这里，只存在这个浏览器里。', followsEmpty: '关注艺人或收藏专辑后，会出现在这里。', tapesEmpty: '在曲目的“更多”里选“存为离线磁带”，断网也能听。', tapesNote: '离线磁带占用 {mb} MB。', odometer: '已走带 {dist}，听了 {hours} 小时，播放 {n} 次', rename: '重命名', deletePlaylist: '删除歌单', deleted: '已删除“{name}”', removed: '已移除“{name}”', playlistEmpty: '这个歌单还是空的。', playlistGone: '这个歌单已经不在了。', sharedBanner: '有人分享给你的歌单', saveShared: '存到我的歌单', savedShared: '已存到我的歌单', badLink: '这个分享链接不完整，读不出歌单。', goHome: '去发现页', exportM3U: '导出为 M3U', imported: '已导入 {n} 项', notBackup: '这不是 Bobine 的备份文件',
  queueEmpty: '队列是空的。', leftTime: '还剩 {d}', rep_off: '循环', rep_all: '列表循环', rep_one: '单曲循环', autoplay: '自动续播', autoplayNote: '队列放完后，自动接上相似的音乐。', autoplayAdded: '已接上 {n} 首相似的', saveAsPlaylist: '存为歌单', queueName: '队列 {date}', clearRest: '只留正在播放的', queueCleared: '队列已清空',

  // now playing
  idleHint: '选一首开始播放', play: '播放', pause: '暂停', prev: '上一首', next: '下一首', seek: '播放进度', quality: '音质', unsupported: '这个浏览器放不了这种格式', fromTape: '来自离线磁带', tapeTag: '离线', picture: '画面', noPicture: '这个来源没有提供画面', cueSheet: '曲目单（{n}）', cueTitle: '曲目单',
  console: '调音台', tapeSpeed: '带速', keepPitch: '保持音高', keepPitchNote: '关掉就像真的转快转慢', tone_low: '低音', tone_mid: '中音', tone_high: '高音', noShape: '这个来源不允许处理声音，音色暂时不起作用。', flat: '全部归零', sleep: '定时停带', thisTrack: '放完这首', stopsIn: '{m} 分钟后停', timerDone: '定时到了，已停带', loop: 'A–B 循环', loopSetA: '标记起点 A', loopSetB: '标记终点 B', loopOff: '取消循环', loopA: '起点已标记，再按一次标记终点', fade: '淡入淡出', secs: '{n} 秒', gapless: '无缝接带', gaplessNote: '提前读好下一首，中间不停顿', mono: '单声道',
  fallback: '{from} 放不出来，已改用 {to}', otherSource: '换到 {name} 的版本', playError: '“{name}”放不了，已跳到下一首', playErrorLast: '“{name}”放不了，来源可能已经下线', pressPlay: '浏览器拦下了自动播放，按一下播放键', noPeers: '没有找到能连上的分享者。浏览器只能连接支持 WebRTC 的客户端。', noP2P: '这个浏览器不支持点对点播放。', embedNote: '由 {name} 官方播放器播放', monitorSize: '切换大小', monitorClose: '关掉画面',

  // the machine
  speed: '音质（走带速度）', speed0: '3¾ ips，省流量', speed1: '7½ ips，高音质', speed2: '15 ips，无损优先', speedChanged: '已切换为 {label}', volume: '音量', lamp: 'LAMPE 夜灯', reelScrub: '拖动带盘快进或倒带', meter_level: '电平表', meter_phase: '相位镜', meter_spectrum: '频谱', meterNext: '点一下换一种表', meterSim: '这个来源读不到实际电平，指针为示意', muted: '已静音', unmuted: '已取消静音', shuffleOn: '随机播放已打开', shuffleOff: '随机播放已关闭', focusOn: '专注模式，按 F 或 Esc 返回',

  // open panel
  openPlaceholder: '粘贴链接、磁力链或 RSS 地址', opening: '正在打开…', openUnknown: '认不出这个地址。', openBlocked: '这个网站不允许其他网页读取。把“打开”面板里的书签按钮拖到书签栏，就能在那个页面上直接收集。', openEmpty: '里面没有找到能播放的音频。', openFailed: '打不开，地址可能失效了。', openNothing: '没有可以播放的文件。', findingPeers: '正在找分享者，已连上 {n} 个…', openedList: '打开的列表', localFiles: '本机文件', thisDevice: '本机',
  dropTitle: '选择文件，或把它们拖进窗口', dropNote: '音频、文件夹、.torrent、M3U、PLS、XSPF、RSS、备份文件。都只在本机读取，不会上传。', veil: '松手，装带', openLinks: '链接', openLinksNote: '音频直链、播客 RSS、播放列表，以及 Internet Archive、Audius、hearthis、PeerTube、Wavlake、Wikimedia Commons 的页面。', openTorrents: '种子与磁力链', openTorrentsNote: '带网页做种的直接串流，否则点对点播放（对方需支持 WebRTC）。请只打开你有权使用的内容。', openPlatforms: '商业平台', openPlatformsNote: 'YouTube、SoundCloud、Mixcloud、Vimeo、Spotify 的链接，用它们的官方播放器播放。', bookmarkName: '收进 Bobine', bookmarkNote: '把它拖到书签栏。在任何网页上点一下，就能把页面里的音频链接收进来。', bookmarkHint: '不是在这里点，把它拖到浏览器的书签栏。',

  // settings
  language: '语言', lighting: '灯光', day: '日间', night: '夜灯', playback: '播放', data: '数据', dataNote: '歌单、喜欢和历史只存在这个浏览器里。换设备前可以先备份。', shortcuts: '快捷键', about: '关于',
  k_space: '播放或暂停', k_seek: '快退、快进 10 秒', k_skip: '上一首、下一首', k_vol: '音量', k_find: '搜索', k_like: '喜欢', k_shuffle: '随机', k_repeat: '循环', k_loop: '标记 A–B 循环', k_mute: '静音', k_meter: '换一种表', k_lamp: '夜灯', k_focus: '专注模式', k_quality: '走带速度', k_help: '打开这一页',
  aboutP1: 'Bobine 是一台开盘机和五座档案：唱片、广播、市场、新闻、画报。能播放的只有音乐人自己发布、自由授权或公有领域的内容，以及电台的公开直播。每首都标着来源，点开能看到原始页面和授权；还在版权期内的唱片只有数字。', aboutP2: '搜索、播放和歌单都在你的浏览器里完成，没有自己的服务器。分享链接把整份歌单写在网址里。', aboutP3: '商业平台的内容只通过它们的官方播放器播放，不会抽取音轨。', sourceCode: '源代码', credits: '音源与致谢',
};

const en = {
  player: 'Player', library: 'Yours', discover: 'Discover', search: 'Search', queue: 'Queue', all: 'All', more: 'More', close: 'Close', retry: 'Try again', undo: 'Undo', stop: 'Stop', open: 'Open', clear: 'Clear', off: 'Off', loading: 'Loading…', label: 'Label', album: 'Album', artist: 'Artist', station: 'Radio station',
  searchLabel: 'Search music', searchPlaceholder: 'Search, or paste a link', searchFor: 'Search', openThis: 'Open this link',
  rangeLabel: 'How far to search', range_core: 'Core', range_extended: 'Wide', range_deep: 'Deep',
  range_core_note: 'Asks the 6 core sources. Fastest.', range_extended_note: 'Adds 6 more: mixes, podcasts, independent sites', range_deep_note: 'Adds film soundtracks and forums, then keeps turning pages and following artist pages and links in comments',
  losslessOnly: 'Lossless', losslessTitle: 'Only show results with a lossless copy', sourcesLabel: 'Sources', settings: 'Settings', openPanel: 'Open links, torrents or files',
  kinds: 'Kinds of result', k_tracks: 'Tracks', k_albums: 'Albums', k_artists: 'Artists', k_playlists: 'Playlists', k_stations: 'Radio', k_shows: 'Shows and mixes', k_videos: 'Film sound', k_posts: 'From forums',
  asking: 'Asking around: {done} of {all} have answered, {n} found', crawling: 'Going deeper: {hosts} sites, {requests} requests, {queued} still to check, {n} found', found: '{n} found on {hosts} {hosts|site|sites}', alsoSearched: 'Also searched “{q}”.',
  widen1: 'Ask more sources', widen2: 'Go deeper', limited: 'out of quota', down: 'no answer',
  bestMatch: 'Best match', famousNote: 'Official recordings aren’t in the open sources; expect covers, mixes and shows. The artist page has the discography and official links.', playTop: 'Play top tracks', followersN: '{n} {n|follower|followers}', worksN: '{n} {n|work|works}', recordingsN: '{n} {n|recording|recordings}', votes: '{n} {n|vote|votes}', originPlus: '{name} +{n}',
  showAll: 'All {n}', showFewer: 'Show fewer', thatsAll: 'That’s everything: {n}', noResultsFor: 'Nothing found for “{q}”.', tryWider: 'Widen the search to ask more sources.', someDown: 'Some sources aren’t answering right now. Try again in a while.', trySpelling: 'Try another spelling.', noLossless: 'None of these results has a lossless copy.', showEverything: 'Show all results',
  postsNote: 'Posts from forums and the fediverse that carry something playable.', videosNote: 'Sound only by default. Press “Picture” while playing to watch.',

  src_audius: 'Uploaded by the artists, MP3 320k', src_archive: 'Concerts and netlabels, often FLAC', src_openverse: 'CC-licensed music, FLAC, MP3, OGG', src_funkwhale: 'Federated library, CC-licensed tracks', src_commons: 'Public-domain and free recordings', src_radio: 'Internet radio from everywhere',
  src_hearthis: 'Independent artists and DJs, with waveforms', src_wavlake: 'Published directly by musicians', src_podcast: 'Music podcasts and radio shows', src_mixcloud: 'DJ mixes in the official player', src_loc: 'Early discs from the Library of Congress', src_indie: 'Musicians’ own sites, found by our crawler',
  src_peertube: 'Openly licensed sound from independent video sites', src_archivevideo: 'Sound of concert films', src_commonsvideo: 'Sound of freely licensed films', src_lemmy: 'Recommendations in music forums', src_fediverse: 'Recordings and links shared on the fediverse',

  tracksN: '{n} {n|track|tracks}', albumsN: '{n} {n|album or recording|albums or recordings}', playAll: 'Play', shuffle: 'Shuffle', playTitle: 'Play {title}', live: 'Live', onAir: 'On air', like: 'Like', unlike: 'Unlike', liked: 'Added to likes', unliked: 'Removed from likes', remove: 'Remove', dragToReorder: 'Drag to reorder',
  playNext: 'Play next', addQueue: 'Add to queue', addedQueue: 'Added to queue', addedQueueN: 'Added {n} {n|track|tracks} to the queue', willPlayNext: 'Playing next', goArtist: 'Go to artist', goAlbum: 'Go to album', playSimilar: 'Play this and similar', findingSimilar: 'Looking for similar music…', noSimilar: 'Nothing similar found', shareTrack: 'Share this track', openOn: 'Open on {name}', playFrom: 'Use the copy from {name}',
  addToPlaylist: 'Add to playlist', newPlaylistDots: 'New playlist…', playlistName: 'Playlist name', create: 'Create', added: 'Added to “{name}”', untitled: 'Untitled playlist',
  keepTape: 'Keep offline', dropTape: 'Remove offline copy', tapeGone: 'Offline copy removed', taping: 'Recording “{name}” {p}%', taped: '“{name}” is saved for offline listening', tapeFailed: 'Couldn’t save it. The source may not allow downloads.', notKeepable: 'The artist hasn’t made this one downloadable', noStorage: 'This browser can’t keep offline copies', keepAll: 'Keep all {n} offline',
  noPlayable: 'Nothing in here plays in a browser.', loadFailed: '{name} isn’t answering. Try again in a while.', loadFailedShort: 'This shelf didn’t load.', nothingHere: 'Nothing here today.', threading: 'Threading {name}', follow: 'Follow', following: 'Following', followed: 'Following “{name}”', unfollowed: 'No longer following “{name}”', scrollBack: 'Scroll back', scrollOn: 'Scroll on',
  share: 'Share', shareLink: 'Share link', shareAsList: 'Share as a playlist', linkCopied: 'Link copied', copyManually: 'Copy this link:', cantShare: 'Local files and torrent tracks can’t go into a link', sharedSome: 'Shared {n} {n|track|tracks}. {m} {m|is a local file and was|are local files and were} left out.',

  intro: 'An open-reel deck that searches the open music world. Look something up, or pick a tape below.', keepListening: 'Keep listening', allHistory: 'All history', onThisDay: 'On this day, {day}', onThisDayNote: 'Concerts recorded on this date, in order of year.', nagraTitle: 'Recorded on a Nagra', nagraNote: 'Concerts whose notes mention a Nagra, mostly taped by fans on open reel.', trending: 'Popular this week', allGenres: 'All',
  composers: 'Composers', composer: 'Composer', composersNote: 'By period. Open one for the best-known works and recordings that are freely licensed or in the public domain.', allComposers: 'All composers', birthdays: 'Composers’ birthdays', today: 'Today', bornToday: '{name} was born {n} years ago today.', bornNext: 'Next: {name}, {day}.', staveNote: 'The tune on each box spells the name in notes.', motif: 'Hear the name spelled in notes', motifShort: 'The name as a tune', works: 'Best-known works', worksAndTakes: 'All works and recordings', performances: 'Recordings', performanceAlbums: 'Full albums', era_early: 'Early music', era_baroque: 'Baroque', era_classical: 'Classical', era_romantic: 'Romantic', era_modern: 'Twentieth century',
  indieTitle: 'Musicians’ own websites', indieNote: 'Gathered from artist-run sites by the Bobine crawler.', oldTitle: 'Records from {year} and earlier', oldNote: 'Public-domain 78s, a different handful each time.', netlabelTitle: 'Netlabels', netlabelNote: 'Albums released under free licences.', radios: 'Radio', mixesTitle: 'Popular mixes', mixesNote: 'From hearthis.at, many with a tracklist.', sampleReel: 'Test tape', sampleDesc: 'A 24-bit FLAC, a 320k MP3, a 1977 soundboard and Swiss radio. Hear the difference.', totalDuration: '{d} in total',
  g_Electronic: 'Electronic', 'g_Hip-Hop/Rap': 'Hip-hop', g_Ambient: 'Ambient', g_Jazz: 'Jazz', g_Classical: 'Classical', g_House: 'House', g_Techno: 'Techno', 'g_Lo-Fi': 'Lo-fi', g_Rock: 'Rock', g_Folk: 'Folk', g_Experimental: 'Experimental', g_Soundtrack: 'Soundtrack',

  topTracks: 'Top tracks', byYear: 'Concerts by year', byYearNote: 'The Live Music Archive has {n} recordings. Pick a year.', nightsN: '{n} {n|night|nights}, {m} {m|recording|recordings}', noShows: 'No recordings from {y}.', albumsLives: 'Albums and concerts', discography: 'Discography', discographyNote: 'Official releases, for reference. Most aren’t free to stream in full. Press one to look for it in the open sources.', neighbours: 'Similar artists', foundIn: 'Found in', officialPages: 'Official pages', elsewhere: 'Elsewhere', fromWikipedia: 'From Wikipedia (CC BY-SA)', readMore: 'Read more', readLess: 'Show less', born: 'born {y}', since: 'since {y}', mb_Person: 'Solo artist', mb_Group: 'Band', mb_Orchestra: 'Orchestra', mb_Choir: 'Choir', mb_Character: 'Character', mb_Other: 'Other',
  artistEmpty: 'The open sources have nothing by {name} yet.', searchName: 'Search {name}', keepAlbum: 'Keep', keptAlbum: 'Kept', source: 'Source', getTorrent: 'Get torrent', torrentHint: 'Download the whole item with a BitTorrent client, or drop the file back here to play it', magnet: 'Magnet link',
  lineage: 'Signal path', lineageNote: 'Every stop between the microphone and this page.', details: 'Recording', taper: 'Taped by', transferer: 'Transferred by', rating: 'Rating', ratingN: '{a} / 5 ({n} {n|review|reviews})', place: 'Place', notes: 'Notes', sameNight: 'Other tapes of this night', sameNightNote: 'The same concert, recorded by other people from other spots.', openedGone: 'Opened files have to be chosen again after a reload.',

  l_playlists: 'Playlists', l_likes: 'Likes', l_follows: 'Following', l_history: 'History', l_tapes: 'Offline tapes', newPlaylist: 'New playlist', backup: 'Back up', import: 'Import', playlistsEmpty: 'No playlists yet. Make one, or add any track from its “More” menu.', likesEmpty: 'Press the heart next to a track and it shows up here.', historyEmpty: 'What you play is noted here, in this browser only.', followsEmpty: 'Follow an artist or keep an album and it shows up here.', tapesEmpty: 'Choose “Keep offline” in a track’s menu to hear it without a connection.', tapesNote: 'Offline tapes take up {mb} MB.', odometer: '{dist} of tape run, {hours} hours heard, {n} {n|play|plays}', rename: 'Rename', deletePlaylist: 'Delete playlist', deleted: 'Deleted “{name}”', removed: 'Removed “{name}”', playlistEmpty: 'This playlist is still empty.', playlistGone: 'This playlist is gone.', sharedBanner: 'A playlist someone shared with you', saveShared: 'Save to my playlists', savedShared: 'Saved to your playlists', badLink: 'This share link is incomplete, so the playlist can’t be read.', goHome: 'Go to Discover', exportM3U: 'Export as M3U', imported: '{n} {n|item|items} imported', notBackup: 'That isn’t a Bobine backup',
  queueEmpty: 'The queue is empty.', leftTime: '{d} left', rep_off: 'Repeat', rep_all: 'Repeat all', rep_one: 'Repeat one', autoplay: 'Autoplay', autoplayNote: 'When the queue runs out, carry on with similar music.', autoplayAdded: 'Added {n} similar {n|track|tracks}', saveAsPlaylist: 'Save as playlist', queueName: 'Queue {date}', clearRest: 'Keep only this track', queueCleared: 'Queue cleared',

  idleHint: 'Pick something to play', play: 'Play', pause: 'Pause', prev: 'Previous', next: 'Next', seek: 'Position', quality: 'Quality', unsupported: 'This browser can’t play this format', fromTape: 'From your offline tape', tapeTag: 'offline', picture: 'Picture', noPicture: 'This source offers no picture', cueSheet: 'Tracklist ({n})', cueTitle: 'Tracklist',
  console: 'Console', tapeSpeed: 'Tape speed', keepPitch: 'Keep pitch', keepPitchNote: 'Off: pitch follows speed, like real tape', tone_low: 'Low', tone_mid: 'Mid', tone_high: 'High', noShape: 'This source doesn’t allow its sound to be processed, so tone has no effect.', flat: 'Reset all', sleep: 'Sleep timer', thisTrack: 'After this', stopsIn: 'stops in {m} min', timerDone: 'Time’s up. Tape stopped.', loop: 'A–B loop', loopSetA: 'Mark start (A)', loopSetB: 'Mark end (B)', loopOff: 'Clear loop', loopA: 'Start marked. Press again to mark the end.', fade: 'Crossfade', secs: '{n} s', gapless: 'Gapless', gaplessNote: 'Loads the next track early so there’s no pause', mono: 'Mono',
  fallback: '{from} won’t play, switched to {to}', otherSource: 'Switched to the copy from {name}', playError: '“{name}” won’t play. Skipped to the next one.', playErrorLast: '“{name}” won’t play. The source may be gone.', pressPlay: 'The browser blocked autoplay. Press play.', noPeers: 'Nobody reachable is sharing this. Browsers can only connect to WebRTC peers.', noP2P: 'This browser doesn’t support peer-to-peer playback.', embedNote: 'Played by {name}’s own player', monitorSize: 'Change size', monitorClose: 'Close picture',

  speed: 'Quality (tape speed)', speed0: '3¾ ips, saves data', speed1: '7½ ips, high quality', speed2: '15 ips, lossless first', speedChanged: 'Switched to {label}', volume: 'Volume', lamp: 'LAMPE night light', reelScrub: 'Turn a reel to wind the tape', meter_level: 'Level meter', meter_phase: 'Phase scope', meter_spectrum: 'Spectrum', meterNext: 'Press for another meter', meterSim: 'this source hides its levels, so the needles are only indicative', muted: 'Muted', unmuted: 'Sound on', shuffleOn: 'Shuffle on', shuffleOff: 'Shuffle off', focusOn: 'Focus mode. Press F or Esc to leave.',

  openPlaceholder: 'Paste a link, magnet or RSS address', opening: 'Opening…', openUnknown: 'That doesn’t look like an address.', openBlocked: 'That site doesn’t let other pages read it. The bookmark in the Open panel can collect its links while you’re on it.', openEmpty: 'Nothing playable in there.', openFailed: 'Couldn’t open it. The address may be dead.', openNothing: 'No playable files.', findingPeers: 'Looking for peers, {n} connected…', openedList: 'Opened list', localFiles: 'Local files', thisDevice: 'This device',
  dropTitle: 'Choose files, or drop them anywhere', dropNote: 'Audio, folders, .torrent, M3U, PLS, XSPF, RSS, backups. Read on this device only, never uploaded.', veil: 'Let go to thread the tape', openLinks: 'Links', openLinksNote: 'Audio files, podcast feeds, playlists, and pages on Internet Archive, Audius, hearthis, PeerTube, Wavlake and Wikimedia Commons.', openTorrents: 'Torrents and magnets', openTorrentsNote: 'Web-seeded torrents stream directly, others peer to peer (from WebRTC peers). Only open what you have the right to use.', openPlatforms: 'Commercial platforms', openPlatformsNote: 'YouTube, SoundCloud, Mixcloud, Vimeo and Spotify links play in their official players.', bookmarkName: 'Send to Bobine', bookmarkNote: 'Drag this to your bookmarks bar. Press it on any page to collect the audio links there.', bookmarkHint: 'Don’t press it here. Drag it to your bookmarks bar.',

  language: 'Language', lighting: 'Lighting', day: 'Day', night: 'Night', playback: 'Playback', data: 'Your data', dataNote: 'Playlists, likes and history live in this browser only. Back up before you switch devices.', shortcuts: 'Shortcuts', about: 'About',
  k_space: 'Play or pause', k_seek: 'Back or forward 10 s', k_skip: 'Previous or next', k_vol: 'Volume', k_find: 'Search', k_like: 'Like', k_shuffle: 'Shuffle', k_repeat: 'Repeat', k_loop: 'Mark an A–B loop', k_mute: 'Mute', k_meter: 'Another meter', k_lamp: 'Night light', k_focus: 'Focus mode', k_quality: 'Tape speed', k_help: 'This page',
  aboutP1: 'Bobine is an open-reel deck and five archives: records, radio, markets, the news and a picture paper. It only plays what was published by its makers, freely licensed or in the public domain, plus public radio streams. Every track names its source and links to the original page and licence; records still in copyright are numbers only.', aboutP2: 'Searching, playing and playlists all happen in your browser. There is no Bobine server. A share link carries the whole playlist in the address.', aboutP3: 'Commercial platforms play only through their own official players. Their sound is never extracted.', sourceCode: 'Source code', credits: 'Sources and credits',
};

Object.assign(zh, radio.zh, archive.zh, news.zh, pictorial.zh, funds.zh); Object.assign(en, radio.en, archive.en, news.en, pictorial.en, funds.en);
const packs = { zh, en };
let cur = 'zh';
export const lang = () => cur;
export function setLang(l) { cur = packs[l] ? l : 'en'; document.documentElement.lang = cur === 'zh' ? 'zh-CN' : 'en'; nf = null; }
export const detect = (saved) => saved || (/^zh/i.test(navigator.language || '') ? 'zh' : 'en');
export function t(key, vars) {
  let s = packs[cur][key] ?? packs.en[key];
  if (s == null) { console.warn('missing text', key); return key; }
  // {n} is a value; {n|track|tracks} picks a word by it.
  if (vars) s = s.replace(/\{(\w+)\|([^|}]*)\|([^}]*)\}/g, (m, k, one, many) => (String(vars[k]) === '1' ? one : many)).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return s;
}
let nf = null;
export const compact = (n) => (nf ??= new Intl.NumberFormat(cur === 'zh' ? 'zh-CN' : 'en', { notation: 'compact', maximumFractionDigits: 1 })).format(n || 0);

/** Fill the words into the static part of the page. */
export function applyStatic(root = document) {
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of root.querySelectorAll('[data-t-aria]')) { el.setAttribute('aria-label', t(el.dataset.tAria)); if (el.hasAttribute('title')) el.title = t(el.dataset.tTitle || el.dataset.tAria); }
  for (const el of root.querySelectorAll('[data-t-ph]')) el.placeholder = t(el.dataset.tPh);
  for (const el of root.querySelectorAll('[data-t-title]')) el.title = t(el.dataset.tTitle);
}
export const packsForTest = packs;
