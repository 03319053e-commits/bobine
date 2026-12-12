# Bobine

蓝白开盘机风格的网页音乐播放器：在多个开放音源里同时搜索，按音质完整串流，歌单可以生成链接分享。

A blue-and-white reel-to-reel deck for the web. Search several open music sources at once, stream full tracks in the quality you choose, and share playlists as links.

**在线使用 / Live:** https://03319053e-commits.github.io/bobine/

![Bobine](assets/og.png)

## 功能

- **多源同时搜索**：Audius、Internet Archive、Jamendo 与 ccMixter（经 Openverse）、Wikimedia Commons、Radio Browser 电台目录，结果按来源分组，各自独立加载。
- **音质可选**：每首歌列出所有可用格式（24 位 FLAC、FLAC、MP3 320k / VBR、Ogg Vorbis、AAC 直播流……），可以在播放中随时切换，位置保持不变。某个格式加载失败会自动换下一个。
- **走带速度＝音质**：机器上的速度旋钮 3¾ / 7½ / 15 ips 对应「省流量 / 高音质 / 无损优先」。
- **完整串流**：所有音频都直接从原站播放，没有中转服务器。
- **歌单与分享**：歌单保存在浏览器本地；「分享链接」把整份歌单压缩进网址的 `#` 片段（JSON → deflate-raw → base64url），别人打开就能看到并一键保存，不经过任何服务器。
- **会动的机器**：
  - 磁带盘转速遵循 ω = v / r，供带盘越放越快，收带盘越收越慢；
  - 带盘上的磁带厚度按面积守恒随进度变化，拖动进度条时会「快速绕带」；
  - 用手转动磁带盘可以快进/倒带；
  - 电平表是带阻尼的弹簧指针，读取的是 Web Audio 实际分析出的音频电平（音源不允许跨域读取时改为模拟显示）；
  - 机械计数器、主控拨杆、压带轮、指示灯都跟随播放状态。
- 键盘快捷键、锁屏/耳机媒体控制（Media Session）、手机迷你播放条、中英文界面、减少动态效果设置。

## 音源

| 音源 | 内容 | 格式 |
| --- | --- | --- |
| [Audius](https://audius.co) | 音乐人自己上传的作品 | MP3 320k |
| [Internet Archive](https://archive.org) | Live Music Archive 现场录音、网络厂牌，以及标注了 CC/公有领域授权的条目 | FLAC、24 位 FLAC、VBR MP3、Ogg |
| [Jamendo](https://www.jamendo.com) / [ccMixter](https://ccmixter.org)（经 [Openverse](https://openverse.org)） | CC 授权独立音乐 | FLAC、MP3、Ogg |
| [Wikimedia Commons](https://commons.wikimedia.org) | 公有领域与自由授权录音 | 原始文件（常为 FLAC/WAV/Ogg）＋ MP3/Ogg 转码 |
| [Radio Browser](https://www.radio-browser.info) | 全球网络电台（只收 HTTPS、非 HLS 的流） | AAC、MP3、Ogg… |

只接入了允许公开完整串流的来源。网易云、QQ 音乐、Spotify 等商业平台的完整曲目只对其自家登录客户端开放，本项目不抓取。每首歌的信息里都有原始页面链接和授权标注。

## 本地运行

纯静态站点，没有构建步骤。因为用了 ES modules，需要通过 HTTP 打开：

```sh
python3 -m http.server 8000
# 然后访问 http://localhost:8000
```

部署到 GitHub Pages：仓库设置 → Pages → 从 `main` 分支根目录发布。

## 快捷键

| 键 | 作用 |
| --- | --- |
| 空格 | 播放 / 暂停 |
| ← / → | 后退 / 前进 10 秒 |
| Shift + ← / → | 上一首 / 下一首 |
| ↑ / ↓ | 音量 |
| / | 搜索 |

## 目录结构

```
index.html
css/style.css
js/
  main.js        入口，连接各部分
  deck.js        开盘机 SVG 与动画（磁带物理、电平表、计数器、拨杆、旋钮）
  engine.js      音频引擎（Web Audio 分析、CORS 回退、格式回退）
  app.js         播放队列、音质偏好、Media Session
  quality.js     格式识别、排序与标签
  share.js       分享链接编解码
  store.js       localStorage：设置、歌单、队列
  i18n.js        中英文文案
  sources/       各音源适配器
  ui/            搜索、队列、歌单、正在播放
fonts/           Archivo（SIL OFL）
```

## English summary

Bobine is a zero-build static site (HTML, CSS, ES modules). It queries the public APIs of Audius, the Internet Archive (Live Music Archive, netlabels, and items marked CC or public domain), Openverse (for Jamendo and ccMixter), Wikimedia Commons and Radio Browser directly from the browser, then streams audio straight from each host. Every track lists all of its formats, and the deck's tape-speed knob (3¾ / 7½ / 15 ips) sets the default: data saver, high quality, or lossless first. Playlists live in `localStorage`; a share link carries the whole playlist in the URL fragment, compressed, so no server is involved.

The deck animation is driven by playback state: reel angular speed follows ω = v / r, tape packs grow and shrink with progress, seeking winds the tape, and the meter needle is a damped spring fed by a Web Audio analyser.

The visual design is inspired by classic Swiss portable tape recorders. Bobine is not affiliated with Nagra or Kudelski.

## License

Code: [MIT](LICENSE). Font: Archivo, [SIL Open Font License](fonts/OFL.txt). Music and streams belong to their creators and are played from the original hosts under their own licenses.
