# Bobine

一台蓝白开盘机，用来听整个开放音乐世界：同时搜索 17 个音源的曲目、专辑、艺人、现场录音、混音、电台和视频音轨，按音质完整串流，也能打开你自己的链接、播客、种子和文件。

An open-reel deck for the open music world. [English below](#english).

**在线使用 / Live:** https://03319053e-commits.github.io/bobine/

![Bobine](assets/og.png)

## 能做什么

**找音乐**
- 一次搜索，按类型看：曲目、专辑、艺人、歌单、电台、节目与混音、视频音轨、社区推荐。同一首歌出现在多个来源时会合并，播放失败自动换下一个来源。
- 三档范围：**常用**最快；**扩展**多问混音、播客和音乐人自己的网站；**深度爬取**再加视频音轨和论坛，并继续翻页、跟进艺人主页、读评论里的链接，随时可以停。
- 中文名也能搜外文目录：“肖邦夜曲”会同时搜 Chopin Nocturne，“贝多芬第五交响曲”会同时搜 Beethoven Symphony 5。
- **艺人页**：简介、官方链接、热门曲目、唱片目录、相近的艺人；现场乐队可以按年份翻每一晚的录音。
- **作曲家页**：82 位作曲家，中外文名字都认得。列出代表作，汇集自由授权和公有领域的演奏，早到 1900 年代的唱片。每位作曲家的名字还被写成了一小段旋律，可以点来听。
- **专辑页**：画出录音的“走带路径”（话筒 → Nagra → DAT → FLAC），列出同一晚的其他录音，提供种子下载。
- **发现页**：历史上的今天、用 Nagra 录下的现场、作曲家的生日、百年前的唱片、网络厂牌、音乐人自己的网站、电台。

**听**
- 每首歌列出全部格式（最高 24 位 FLAC），播放中可以随时切换。机器上的 3¾ / 7½ / 15 ips 旋钮就是音质：省流量 / 高音质 / 无损优先。
- 无缝接带、淡入淡出、变速（可保持音高，也可像真的磁带一样变调）、三段音色、A–B 循环、定时停带、自动续播。
- 作者允许下载的曲目可以存为“离线磁带”，断网也能听。

**看**
- 带盘转速遵循 ω = v / r，磁带厚度按面积守恒变化，拖进度会绕带，用手转带盘可以快进倒带。
- 双针电平表读左右声道的真实电平，点一下换成相位镜或频谱。按 LAMPE 打开夜灯，按 F 进入专注模式。

**留下和分享**
- 歌单、喜欢、关注、历史只存在你的浏览器里，可以备份成文件。
- 一条链接就是一整份歌单，内容压缩在网址的 `#` 后面，不经过任何服务器。旧版链接仍然有效。也能导出 M3U。

![专辑页](docs/album.webp)

## 打开你自己的

点右上角的文件夹，或把东西直接拖进窗口：

| 内容 | 怎么播放 |
| --- | --- |
| 音频文件、文件夹 | 在本机读取，带标签和封面，不会上传 |
| 音频直链、播客 RSS、M3U / PLS / XSPF、含音频的网页 | 直接串流。网站不允许跨域读取时，用面板里的“收进 Bobine”书签 |
| `.torrent`、磁力链 | 有网页做种就直接串流；否则经 WebRTC 点对点播放，对方也需要支持 WebRTC |
| Internet Archive、Audius、hearthis、PeerTube、Wavlake、Commons 的页面 | 识别成专辑、艺人或曲目 |
| YouTube、SoundCloud、Mixcloud、Vimeo、Spotify | 用它们的官方播放器，画面保持可见 |

<a id="sources"></a>
## 音源

| 范围 | 音源 | 内容 |
| --- | --- | --- |
| 常用 | [Audius](https://audius.co) | 音乐人自己上传，MP3 320k |
| | [Internet Archive](https://archive.org) | 现场音乐档案、网络厂牌、自由授权专辑、公有领域的 78 转唱片，常有 FLAC |
| | [Jamendo](https://www.jamendo.com)、[ccMixter](https://ccmixter.org)（经 [Openverse](https://openverse.org)） | CC 授权音乐 |
| | [open.audio](https://open.audio)（Funkwhale） | 联邦音乐库里标明授权的曲目 |
| | [Wikimedia Commons](https://commons.wikimedia.org) | 公有领域与自由授权录音 |
| | [Radio Browser](https://www.radio-browser.info) | 全球网络电台 |
| 扩展 | [hearthis.at](https://hearthis.at) | 独立音乐人与 DJ，带波形和曲目单 |
| | [Wavlake](https://wavlake.com) | 音乐人直接发布 |
| | 播客（Apple Podcasts 目录） | 音乐播客与电台节目，从发布者的服务器播放 |
| | [Mixcloud](https://www.mixcloud.com) | DJ 混音，官方播放器 |
| | [美国国会图书馆 National Jukebox](https://www.loc.gov/collections/national-jukebox/) | 早期唱片 |
| | Indie web | 本项目爬虫收录的音乐人自建网站：64 个站点、6,183 首 |
| 深度 | [PeerTube](https://joinpeertube.org)（经 Sepia Search） | 标明开放授权的视频音轨 |
| | Internet Archive、Wikimedia Commons 影像 | 现场影像的音轨 |
| | [Lemmy](https://join-lemmy.org)、[Mastodon](https://joinmastodon.org) | 论坛与联邦社区里带可播放链接的推荐 |

艺人资料来自 [MusicBrainz](https://musicbrainz.org)、[Cover Art Archive](https://coverartarchive.org)、[ListenBrainz](https://listenbrainz.org)、[Wikidata](https://www.wikidata.org) 和 [Wikipedia](https://www.wikipedia.org)（CC BY-SA）。

### 收什么，不收什么

只收音乐人自己发布、自由授权或公有领域的内容，以及电台的公开直播。每首都标着来源，点开就是原始页面和授权。

- **不索引盗版。** 开放档案馆里也有人把商业专辑标成“公有领域”。搜索会排除翻录合集、翻录式标题、署名为知名签约艺人的匿名上传，以及播客目录里搬运的单曲，规则见 [`app/core/trust.js`](app/core/trust.js)。规则不会百分之百准确，发现漏网的请[提 issue](https://github.com/03319053e-commits/bobine/issues)。
- **不抽取商业平台的音轨。** 它们的条款不允许，所以只嵌入官方播放器。
- 搜到签约艺人时，会给出资料、唱片目录和官方链接。

## 快捷键

| 键 | 作用 | 键 | 作用 |
| --- | --- | --- | --- |
| 空格 | 播放 / 暂停 | L | 喜欢 |
| ← → | 快退 / 快进 10 秒 | S / R | 随机 / 循环 |
| Shift + ← → | 上一首 / 下一首 | B | 标记 A–B 循环 |
| ↑ ↓ / M | 音量 / 静音 | V / N | 换表 / 夜灯 |
| 1 2 3 | 走带速度 | F | 专注模式 |
| / | 搜索 | ? | 设置与快捷键 |

## 自己运行

纯静态站点，没有构建步骤，也没有依赖要装：

```sh
git clone https://github.com/03319053e-commits/bobine && cd bobine
python3 -m http.server 8000     # 打开 http://localhost:8000
```

部署：Fork 后在仓库 Settings → Pages 选 `main` 分支根目录。

测试：

```sh
node --test tests/*.test.mjs                                          # 单元测试
pip install playwright && playwright install chromium && python3 tests/e2e.py   # 浏览器端到端测试
```

## 爬虫

`crawler/` 从音乐人自建的网站（主要是用 [Faircamp](https://simonrepp.com/faircamp/) 做的）收集曲目信息，生成 `data/index.json`。只存标题、时长和地址，音频始终从原站播放。

它遵守 robots.txt 和 noindex，每个站点一次只发一个请求，间隔至少 1.5 秒，对方要求放慢就停。

```sh
node crawler/crawl.mjs                      # 全部（约十分钟）
node crawler/crawl.mjs --only example.com   # 只更新一个站点
node crawler/known.mjs                      # 更新签约艺人名单
```

也可以在 GitHub 的 Actions 里手动运行 “Refresh the index”。

**想加入或移除你的网站？** 提一个 issue，或者改 [`crawler/seeds.txt`](crawler/seeds.txt)。在 robots.txt 里对 `BobineCrawler` 写 `Disallow: /` 同样有效。

代码怎么组织、怎么加一个音源、动画为什么流畅，见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)（英文）。

---

<a id="english"></a>
## English

Bobine is a zero-build static site that searches 17 open sources from your browser and streams straight from each host. There is no Bobine server.

- **Search** tracks, albums, artists, playlists, radio, mixes, film soundtracks and forum recommendations in one ranked answer. Three ranges: *core*, *extended*, and *deep crawl*, which keeps turning pages, follows artists and reads links in comments until you stop it.
- **82 composers** recognised in several languages, with their best-known works and free recordings going back to the 1900s.
- **Artist and album pages** with biography, official links, discography, similar artists, concerts by year, the signal path of a recording (microphone → Nagra → DAT → FLAC) and other tapes of the same night.
- **Play** any of a track's formats up to 24-bit FLAC. The deck's 3¾ / 7½ / 15 ips knob sets the preference. Gapless, crossfade, varispeed, tone, A–B loop, sleep timer, autoplay, offline copies where the artist allows downloads.
- **Open your own** links, podcast feeds, playlists, torrents, magnet links and files. YouTube, SoundCloud, Mixcloud, Vimeo and Spotify links play in their official players.
- **Share** a playlist as one link. The whole list is packed after the `#`, so it never reaches a server.

**What is in and what is out.** Only music published by its makers, freely licensed or in the public domain, plus public radio streams. Uploads that look like commercial rips wearing a free licence are filtered out ([`trust.js`](app/core/trust.js)); please report any that slip through. Sound is never extracted from commercial platforms.

**Run it:** `python3 -m http.server` in a clone. **Test it:** `node --test tests/*.test.mjs` and `python3 tests/e2e.py`. **How it works:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). **Your site in the index, or out of it:** open an issue, edit [`crawler/seeds.txt`](crawler/seeds.txt), or disallow `BobineCrawler` in robots.txt.

The look is inspired by classic Swiss portable recorders. Bobine is not affiliated with Nagra or Kudelski.

## License

Code: [MIT](LICENSE). Font: Archivo, [SIL OFL](fonts/OFL.txt). [WebTorrent](https://github.com/webtorrent/webtorrent) in `vendor/`: [MIT](vendor/webtorrent.LICENSE.txt). Music and streams belong to their creators and play from the original hosts under their own licences.
