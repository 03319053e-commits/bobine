// Composers. Their music is searched for differently: what matters is the piece and
// who recorded it, not an account with the same name. This table lets a search for
// 巴赫, バッハ or "JS Bach" find the same person, and offers a way in through the works.
//
// [ name as on English Wikipedia, name used in titles, birthday or year, year of death,
//   names people type (the first Chinese one is shown), [Chinese title, title used for searching]… ]
// A birthday that is only known from a baptism is given as a year. "+" before a name:
// too common to mean the composer on its own.
import { norm } from './text.js';

const T = [
  ['Hildegard of Bingen', 'Hildegard', '1098', 1179, '希尔德加德', ['美德典律', 'Ordo Virtutum']],
  ['Giovanni Pierluigi da Palestrina', 'Palestrina', '1525', 1594, '帕莱斯特里纳', ['马切洛教皇弥撒', 'Missa Papae Marcelli']],
  ['John Dowland', 'Dowland', '1563', 1626, '约翰·道兰德', ['流吧，我的眼泪', 'Flow my tears']],
  ['Claudio Monteverdi', 'Monteverdi', '1567', 1643, '蒙特威尔第', ['奥菲欧', 'Orfeo'], ['圣母晚祷', 'Vespers']],
  ['Johann Pachelbel', 'Pachelbel', '1653', 1706, '帕赫贝尔', ['D 大调卡农', 'Canon']],
  ['Arcangelo Corelli', 'Corelli', '1653-02-17', 1713, '科雷利', ['圣诞协奏曲', 'Christmas Concerto'], ['福利亚', 'La Folia']],
  ['Henry Purcell', 'Purcell', '1659', 1695, '珀塞尔|普赛尔', ['狄朵与埃涅阿斯', 'Dido and Aeneas'], ['仙后', 'Fairy Queen']],
  ['François Couperin', 'Couperin', '1668-11-10', 1733, '库普兰', ['神秘的障碍', 'Les Barricades Mystérieuses']],
  ['Tomaso Albinoni', 'Albinoni', '1671-06-08', 1751, '阿尔比诺尼', ['双簧管协奏曲', 'Oboe Concerto']],
  ['Antonio Vivaldi', 'Vivaldi', '1678-03-04', 1741, '维瓦尔第|ヴィヴァルディ|비발디', ['四季', 'Four Seasons'], ['荣耀经', 'Gloria'], ['曼陀林协奏曲', 'Mandolin Concerto']],
  ['Georg Philipp Telemann', 'Telemann', '1681-03-24', 1767, '泰勒曼', ['餐桌音乐', 'Tafelmusik'], ['无伴奏幻想曲', 'Fantasia']],
  ['Jean-Philippe Rameau', 'Rameau', '1683-09-25', 1764, '让-菲利普·拉莫', ['殷勤的印地', 'Les Indes galantes'], ['野蛮人', 'Les Sauvages']],
  ['George Frideric Handel', 'Handel', '1685-03-05', 1759, '亨德尔|ヘンデル|헨델|Händel|Haendel|Georg Friedrich Händel', ['弥赛亚', 'Messiah'], ['水上音乐', 'Water Music'], ['皇家焰火音乐', 'Royal Fireworks'], ['绿树成荫', 'Largo'], ['帕萨卡利亚', 'Passacaglia']],
  ['Johann Sebastian Bach', 'Bach', '1685-03-31', 1750, '巴赫|バッハ|바흐|JS Bach|J S Bach', ['哥德堡变奏曲', 'Goldberg Variations'], ['无伴奏大提琴组曲', 'Cello Suite'], ['平均律', 'Well-Tempered Clavier'], ['勃兰登堡协奏曲', 'Brandenburg Concerto'], ['托卡塔与赋格', 'Toccata and Fugue'], ['赋格的艺术', 'Art of Fugue'], ['恰空', 'Chaconne'], ['G 弦上的咏叹调', 'Air']],
  ['Domenico Scarlatti', 'Scarlatti', '1685-10-26', 1757, '斯卡拉蒂', ['键盘奏鸣曲', 'Sonata']],
  ['Christoph Willibald Gluck', 'Gluck', '1714-07-02', 1787, '克里斯托夫·格鲁克', ['奥菲欧与尤丽狄茜', 'Orfeo ed Euridice']],
  ['Joseph Haydn', 'Haydn', '1732-03-31', 1809, '海顿|ハイドン|하이든|Franz Joseph Haydn', ['惊愕交响曲', 'Surprise Symphony'], ['小号协奏曲', 'Trumpet Concerto'], ['皇帝四重奏', 'Emperor Quartet'], ['创世纪', 'Creation']],
  ['Luigi Boccherini', 'Boccherini', '1743-02-19', 1805, '博凯里尼', ['小步舞曲', 'Minuet'], ['马德里街头的夜乐', 'Musica notturna']],
  ['Muzio Clementi', 'Clementi', '1752-01-23', 1832, '克莱门蒂', ['小奏鸣曲', 'Sonatina']],
  ['Wolfgang Amadeus Mozart', 'Mozart', '1756-01-27', 1791, '莫扎特|モーツァルト|모차르트|WA Mozart', ['安魂曲', 'Requiem'], ['弦乐小夜曲', 'Eine kleine Nachtmusik'], ['土耳其进行曲', 'Alla Turca'], ['第 40 交响曲', 'Symphony 40'], ['魔笛', 'Magic Flute'], ['费加罗的婚礼', 'Figaro'], ['单簧管协奏曲', 'Clarinet Concerto']],
  ['Ludwig van Beethoven', 'Beethoven', '1770', 1827, '贝多芬|ベートーヴェン|ベートーベン|베토벤', ['第五“命运”', 'Symphony 5'], ['第九“合唱”', 'Symphony 9'], ['月光奏鸣曲', 'Moonlight Sonata'], ['致爱丽丝', 'Für Elise'], ['悲怆奏鸣曲', 'Pathétique'], ['第六“田园”', 'Symphony 6'], ['皇帝协奏曲', 'Emperor Concerto'], ['热情奏鸣曲', 'Appassionata']],
  ['Fernando Sor', 'Fernando Sor', '1778', 1839, '费尔南多·索尔', ['练习曲', 'Study'], ['魔笛主题变奏曲', 'Magic Flute Variations']],
  ['Niccolò Paganini', 'Paganini', '1782-10-27', 1840, '帕格尼尼|パガニーニ', ['随想曲', 'Caprice'], ['钟', 'La Campanella'], ['无穷动', 'Moto Perpetuo']],
  ['Carl Maria von Weber', 'Weber', '1786-11-18', 1826, '+韦伯|卡尔·马利亚·冯·韦伯', ['邀舞', 'Invitation to the Dance'], ['魔弹射手', 'Der Freischütz']],
  ['Carl Czerny', 'Czerny', '1791-02-21', 1857, '车尔尼', ['练习曲', 'Etude']],
  ['Gioachino Rossini', 'Rossini', '1792-02-29', 1868, '罗西尼', ['威廉·退尔序曲', 'William Tell'], ['塞维利亚的理发师', 'Barber of Seville'], ['贼鹊', 'Gazza Ladra']],
  ['Franz Schubert', 'Schubert', '1797-01-31', 1828, '舒伯特|シューベルト|슈베르트', ['鳟鱼五重奏', 'Trout Quintet'], ['未完成交响曲', 'Unfinished Symphony'], ['冬之旅', 'Winterreise'], ['圣母颂', 'Ave Maria'], ['即兴曲', 'Impromptu'], ['小夜曲', 'Serenade'], ['死神与少女', 'Death and the Maiden']],
  ['Gaetano Donizetti', 'Donizetti', '1797-11-29', 1848, '多尼采蒂', ['爱的甘醇', "L'elisir d'amore"], ['拉美莫尔的露琪亚', 'Lucia di Lammermoor']],
  ['Vincenzo Bellini', 'Bellini', '1801-11-03', 1835, '贝利尼', ['诺尔玛', 'Norma']],
  ['Hector Berlioz', 'Berlioz', '1803-12-11', 1869, '柏辽兹', ['幻想交响曲', 'Symphonie fantastique'], ['罗马狂欢节', 'Roman Carnival']],
  ['Friedrich Burgmüller', 'Burgmüller', '1806-12-04', 1874, '布格缪勒', ['阿拉伯风格曲', 'Arabesque'], ['练习曲', 'Etude']],
  ['Felix Mendelssohn', 'Mendelssohn', '1809-02-03', 1847, '门德尔松|メンデルスゾーン|멘델스존', ['小提琴协奏曲', 'Violin Concerto'], ['仲夏夜之梦', "Midsummer Night's Dream"], ['无词歌', 'Songs Without Words'], ['芬格尔山洞', 'Hebrides'], ['意大利交响曲', 'Italian Symphony']],
  ['Frédéric Chopin', 'Chopin', '1810-03-01', 1849, '肖邦|萧邦|ショパン|쇼팽|Fryderyk Chopin', ['夜曲', 'Nocturne'], ['练习曲', 'Etude'], ['前奏曲', 'Prelude'], ['叙事曲', 'Ballade'], ['圆舞曲', 'Waltz'], ['玛祖卡', 'Mazurka'], ['波兰舞曲', 'Polonaise'], ['第一钢琴协奏曲', 'Piano Concerto 1']],
  ['Robert Schumann', 'Schumann', '1810-06-08', 1856, '舒曼|シューマン|슈만', ['童年情景', 'Kinderszenen'], ['梦幻曲', 'Träumerei'], ['狂欢节', 'Carnaval'], ['诗人之恋', 'Dichterliebe'], ['钢琴协奏曲', 'Piano Concerto']],
  ['Franz Liszt', 'Liszt', '1811-10-22', 1886, '李斯特|フランツ・リスト', ['匈牙利狂想曲', 'Hungarian Rhapsody'], ['爱之梦', 'Liebestraum'], ['钟', 'La Campanella'], ['安慰曲', 'Consolation'], ['B 小调奏鸣曲', 'Sonata in B minor']],
  ['Richard Wagner', 'Wagner', '1813-05-22', 1883, '瓦格纳|ワーグナー', ['女武神的骑行', 'Ride of the Valkyries'], ['唐豪瑟', 'Tannhäuser'], ['特里斯坦与伊索尔德', 'Tristan'], ['罗恩格林', 'Lohengrin']],
  ['Giuseppe Verdi', 'Verdi', '1813-10-10', 1901, '威尔第', ['茶花女', 'La traviata'], ['阿依达', 'Aida'], ['弄臣', 'Rigoletto'], ['命运之力', 'Forza del destino'], ['纳布科', 'Nabucco']],
  ['Charles Gounod', 'Gounod', '1818-06-17', 1893, '夏尔·古诺', ['圣母颂', 'Ave Maria'], ['浮士德', 'Faust']],
  ['Jacques Offenbach', 'Offenbach', '1819-06-20', 1880, '奥芬巴赫', ['康康舞曲', 'Can-Can'], ['船歌', 'Barcarolle']],
  ['Clara Schumann', 'Clara Schumann', '1819-09-13', 1896, '克拉拉·舒曼', ['三首浪漫曲', 'Romance'], ['钢琴三重奏', 'Piano Trio']],
  ['César Franck', 'Franck', '1822-12-10', 1890, '塞扎尔·弗兰克', ['小提琴奏鸣曲', 'Violin Sonata'], ['天使之粮', 'Panis Angelicus']],
  ['Bedřich Smetana', 'Smetana', '1824-03-02', 1884, '斯美塔那', ['伏尔塔瓦河', 'Moldau'], ['被出卖的新嫁娘', 'Bartered Bride']],
  ['Anton Bruckner', 'Bruckner', '1824-09-04', 1896, '布鲁克纳', ['第四“浪漫”', 'Symphony 4'], ['第七交响曲', 'Symphony 7']],
  ['Johann Strauss II', 'Strauss', '1825-10-25', 1899, '小约翰·施特劳斯|约翰·施特劳斯|Johann Strauss|Johann Strauss Jr', ['蓝色多瑙河', 'Blue Danube'], ['蝙蝠序曲', 'Fledermaus'], ['皇帝圆舞曲', 'Emperor Waltz'], ['春之声', 'Voices of Spring']],
  ['Johannes Brahms', 'Brahms', '1833-05-07', 1897, '勃拉姆斯|ブラームス|브람스', ['匈牙利舞曲', 'Hungarian Dance'], ['间奏曲', 'Intermezzo'], ['第四交响曲', 'Symphony 4'], ['德意志安魂曲', 'German Requiem'], ['小提琴协奏曲', 'Violin Concerto'], ['摇篮曲', 'Lullaby']],
  ['Alexander Borodin', 'Borodin', '1833-11-12', 1887, '鲍罗丁', ['鞑靼人舞曲', 'Polovtsian Dances'], ['夜曲', 'Nocturne'], ['在中亚细亚草原上', 'Steppes of Central Asia']],
  ['Camille Saint-Saëns', 'Saint-Saëns', '1835-10-09', 1921, '圣桑', ['动物狂欢节', 'Carnival of the Animals'], ['天鹅', 'Swan'], ['骷髅之舞', 'Danse macabre'], ['引子与回旋随想曲', 'Introduction and Rondo Capriccioso']],
  ['Georges Bizet', 'Bizet', '1838-10-25', 1875, '比才', ['卡门', 'Carmen'], ['阿莱城姑娘', "L'Arlésienne"]],
  ['Modest Mussorgsky', 'Mussorgsky', '1839-03-21', 1881, '穆索尔斯基|Moussorgsky', ['图画展览会', 'Pictures at an Exhibition'], ['荒山之夜', 'Bald Mountain']],
  ['Pyotr Ilyich Tchaikovsky', 'Tchaikovsky', '1840-05-07', 1893, '柴可夫斯基|柴科夫斯基|チャイコフスキー|차이콥스키|Peter Tchaikovsky|Tschaikowsky', ['天鹅湖', 'Swan Lake'], ['胡桃夹子', 'Nutcracker'], ['第一钢琴协奏曲', 'Piano Concerto 1'], ['第六“悲怆”', 'Symphony 6'], ['1812 序曲', '1812'], ['小提琴协奏曲', 'Violin Concerto'], ['四季', 'Seasons']],
  ['Antonín Dvořák', 'Dvorak', '1841-09-08', 1904, '德沃夏克|ドヴォルザーク|드보르자크', ['自新大陆', 'New World'], ['大提琴协奏曲', 'Cello Concerto'], ['斯拉夫舞曲', 'Slavonic Dance'], ['幽默曲', 'Humoresque'], ['美国四重奏', 'American Quartet']],
  ['Jules Massenet', 'Massenet', '1842-05-12', 1912, '马斯内', ['沉思', 'Meditation Thais'], ['曼侬', 'Manon']],
  ['Edvard Grieg', 'Grieg', '1843-06-15', 1907, '格里格|グリーグ', ['培尔·金特', 'Peer Gynt'], ['钢琴协奏曲', 'Piano Concerto'], ['抒情小品', 'Lyric Pieces'], ['山魔王的宫殿', 'Mountain King']],
  ['Nikolai Rimsky-Korsakov', 'Rimsky-Korsakov', '1844-03-18', 1908, '里姆斯基-科萨科夫|里姆斯基·科萨科夫', ['天方夜谭', 'Scheherazade'], ['野蜂飞舞', 'Bumblebee']],
  ['Gabriel Fauré', 'Fauré', '1845-05-12', 1924, '福雷', ['安魂曲', 'Requiem'], ['帕凡舞曲', 'Pavane'], ['西西里舞曲', 'Sicilienne'], ['悲歌', 'Élégie'], ['梦后', 'Après un rêve']],
  ['Francisco Tárrega', 'Tárrega', '1852-11-21', 1909, '塔雷加', ['阿尔罕布拉宫的回忆', 'Alhambra'], ['泪', 'Lágrima'], ['阿拉伯随想曲', 'Capricho Árabe']],
  ['Leoš Janáček', 'Janáček', '1854-07-03', 1928, '雅纳切克', ['小交响曲', 'Sinfonietta'], ['在雾中', 'In the Mists']],
  ['John Philip Sousa', 'Sousa', '1854-11-06', 1932, '约翰·菲利普·苏萨', ['星条旗永不落', 'Stars and Stripes Forever'], ['华盛顿邮报进行曲', 'Washington Post']],
  ['Edward Elgar', 'Elgar', '1857-06-02', 1934, '埃尔加|エルガー', ['威风堂堂', 'Pomp and Circumstance'], ['谜语变奏曲', 'Enigma Variations'], ['大提琴协奏曲', 'Cello Concerto'], ['爱的致意', "Salut d'amour"]],
  ['Giacomo Puccini', 'Puccini', '1858-12-22', 1924, '普契尼', ['波希米亚人', 'La bohème'], ['托斯卡', 'Tosca'], ['蝴蝶夫人', 'Madama Butterfly'], ['我亲爱的爸爸', 'O mio babbino caro'], ['曼侬·莱斯科', 'Manon Lescaut'], ['菊花', 'Crisantemi']],
  ['Isaac Albéniz', 'Albéniz', '1860-05-29', 1909, '阿尔贝尼斯|阿尔贝尼兹', ['阿斯图里亚斯', 'Asturias'], ['伊比利亚', 'Iberia'], ['格拉纳达', 'Granada']],
  ['Gustav Mahler', 'Mahler', '1860-07-07', 1911, '马勒|マーラー|말러', ['第五交响曲', 'Symphony 5'], ['第一“巨人”', 'Symphony 1'], ['大地之歌', 'Lied von der Erde'], ['第四交响曲', 'Symphony 4']],
  ['Claude Debussy', 'Debussy', '1862-08-22', 1918, '德彪西|ドビュッシー|드뷔시', ['月光', 'Clair de Lune'], ['阿拉伯风格曲', 'Arabesque'], ['大海', 'La Mer'], ['牧神午后', 'Faune'], ['亚麻色头发的少女', 'Cheveux de lin'], ['儿童园地', "Children's Corner"]],
  ['Richard Strauss', 'Richard Strauss', '1864-06-11', 1949, '理查·施特劳斯|理查德·施特劳斯', ['查拉图斯特拉如是说', 'Zarathustra'], ['唐璜', 'Don Juan']],
  ['Carl Nielsen', 'Carl Nielsen', '1865-06-09', 1931, '卡尔·尼尔森', ['第四“不灭”', 'Symphony 4'], ['木管五重奏', 'Wind Quintet']],
  ['Jean Sibelius', 'Sibelius', '1865-12-08', 1957, '西贝柳斯|シベリウス', ['芬兰颂', 'Finlandia'], ['小提琴协奏曲', 'Violin Concerto'], ['忧郁圆舞曲', 'Valse triste'], ['图奥内拉的天鹅', 'Swan of Tuonela'], ['第二交响曲', 'Symphony 2'], ['卡累利阿组曲', 'Karelia']],
  ['Erik Satie', 'Satie', '1866-05-17', 1925, '萨蒂|サティ|사티', ['吉姆诺佩蒂', 'Gymnopédie'], ['玄秘曲', 'Gnossienne'], ['我想要你', 'Je te veux']],
  ['Enrique Granados', 'Granados', '1867-07-27', 1916, '格拉纳多斯', ['安达卢西亚', 'Andaluza'], ['戈雅之画', 'Goyescas']],
  ['Scott Joplin', 'Scott Joplin', '1868', 1917, '斯科特·乔普林|乔普林', ['枫叶拉格', 'Maple Leaf Rag'], ['演艺人', 'Entertainer'], ['慰藉', 'Solace']],
  ['Alexander Scriabin', 'Scriabin', '1872-01-06', 1915, '斯克里亚宾', ['前奏曲', 'Prelude'], ['练习曲', 'Etude'], ['第五奏鸣曲', 'Sonata 5']],
  ['Sergei Rachmaninoff', 'Rachmaninoff', '1873-04-01', 1943, '拉赫玛尼诺夫|拉赫曼尼诺夫|ラフマニノフ|라흐마니노프|Rachmaninov', ['第二钢琴协奏曲', 'Piano Concerto 2'], ['升 C 小调前奏曲', 'Prelude in C sharp minor'], ['练声曲', 'Vocalise'], ['交响舞曲', 'Symphonic Dances']],
  ['Arnold Schoenberg', 'Schoenberg', '1874-09-13', 1951, '勋伯格|Schönberg', ['升华之夜', 'Verklärte Nacht'], ['月迷彼埃罗', 'Pierrot Lunaire']],
  ['Gustav Holst', 'Holst', '1874-09-21', 1934, '霍尔斯特', ['行星组曲', 'Planets'], ['圣保罗组曲', "St Paul's Suite"]],
  ['Maurice Ravel', 'Ravel', '1875-03-07', 1937, '拉威尔|ラヴェル|라벨', ['波莱罗', 'Boléro'], ['悼念公主的帕凡', 'Pavane'], ['水之嬉戏', "Jeux d'eau"], ['小奏鸣曲', 'Sonatine'], ['F 大调弦乐四重奏', 'String Quartet']],
  ['Manuel de Falla', 'de Falla', '1876-11-23', 1946, '曼努埃尔·德·法雅|法雅|Falla', ['火祭舞', 'Ritual Fire Dance'], ['三角帽', 'Three-Cornered Hat']],
  ['Ottorino Respighi', 'Respighi', '1879-07-09', 1936, '雷斯庇基', ['罗马的松树', 'Pines of Rome'], ['古代歌调与舞曲', 'Ancient Airs and Dances']],
  ['Béla Bartók', 'Bartók', '1881-03-25', 1945, '巴托克', ['罗马尼亚民间舞曲', 'Romanian Folk Dances'], ['小宇宙', 'Mikrokosmos']],
  ['Igor Stravinsky', 'Stravinsky', '1882-06-17', 1971, '斯特拉文斯基', ['春之祭', 'Rite of Spring'], ['火鸟', 'Firebird'], ['彼得鲁什卡', 'Petrushka']],
  ['Heitor Villa-Lobos', 'Villa-Lobos', '1887-03-05', 1959, '维拉-罗伯斯|维拉罗伯斯', ['巴西的巴赫风格', 'Bachianas Brasileiras'], ['吉他前奏曲', 'Guitar Prelude']],
  ['Sergei Prokofiev', 'Prokofiev', '1891-04-27', 1953, '普罗科菲耶夫', ['彼得与狼', 'Peter and the Wolf'], ['罗密欧与朱丽叶', 'Romeo and Juliet'], ['古典交响曲', 'Classical Symphony']],
  ['George Gershwin', 'Gershwin', '1898-09-26', 1937, '格什温', ['蓝色狂想曲', 'Rhapsody in Blue'], ['一个美国人在巴黎', 'American in Paris'], ['夏日时光', 'Summertime']],
  ['Dmitri Shostakovich', 'Shostakovich', '1906-09-25', 1975, '肖斯塔科维奇', ['第二圆舞曲', 'Waltz 2'], ['第五交响曲', 'Symphony 5'], ['第八弦乐四重奏', 'String Quartet 8']],
];

// How a work is written out, where that differs from the words that find it.
const FULL = { Orfeo: "L'Orfeo", Vespers: 'Vespro della Beata Vergine', Canon: 'Canon in D', 'Fairy Queen': 'The Fairy-Queen', 'Four Seasons': 'The Four Seasons', 'Royal Fireworks': 'Music for the Royal Fireworks', Largo: 'Ombra mai fu (Largo)', 'Art of Fugue': 'The Art of Fugue', Air: 'Air on the G String',
  Creation: 'The Creation', 'Musica notturna': 'Musica notturna delle strade di Madrid', 'Alla Turca': 'Rondo alla Turca', 'Magic Flute': 'The Magic Flute', Figaro: 'The Marriage of Figaro', 'Pathétique': 'Pathétique Sonata', 'Magic Flute Variations': 'Variations on The Magic Flute', 'William Tell': 'William Tell Overture',
  'Barber of Seville': 'The Barber of Seville', 'Gazza Ladra': 'La gazza ladra', "Midsummer Night's Dream": "A Midsummer Night's Dream", Hebrides: 'The Hebrides', Tristan: 'Tristan und Isolde', 'Forza del destino': 'La forza del destino', Moldau: 'Vltava (The Moldau)', 'Bartered Bride': 'The Bartered Bride',
  'Blue Danube': 'The Blue Danube', Fledermaus: 'Die Fledermaus', 'German Requiem': 'A German Requiem', 'Steppes of Central Asia': 'In the Steppes of Central Asia', 'Carnival of the Animals': 'The Carnival of the Animals', Swan: 'The Swan', 'Bald Mountain': 'Night on Bald Mountain', Nutcracker: 'The Nutcracker',
  1812: '1812 Overture', Seasons: 'The Seasons', 'New World': 'New World Symphony', 'Meditation Thais': 'Méditation from Thaïs', 'Mountain King': 'In the Hall of the Mountain King', Bumblebee: 'Flight of the Bumblebee', Alhambra: 'Recuerdos de la Alhambra', 'Stars and Stripes Forever': 'The Stars and Stripes Forever',
  'Washington Post': 'The Washington Post', 'Lied von der Erde': 'Das Lied von der Erde', Faune: "Prélude à l'après-midi d'un faune", 'Cheveux de lin': 'La fille aux cheveux de lin', Zarathustra: 'Also sprach Zarathustra', 'Swan of Tuonela': 'The Swan of Tuonela', Karelia: 'Karelia Suite', Entertainer: 'The Entertainer',
  Planets: 'The Planets', "St Paul's Suite": "St Paul's Suite", Pavane: 'Pavane', 'Three-Cornered Hat': 'The Three-Cornered Hat', 'Rite of Spring': 'The Rite of Spring', Firebird: 'The Firebird', 'American in Paris': 'An American in Paris',
  Nocturne: 'Nocturnes', Etude: 'Études', Study: 'Studies', Prelude: 'Preludes', Ballade: 'Ballades', Waltz: 'Waltzes', Mazurka: 'Mazurkas', Polonaise: 'Polonaises', Impromptu: 'Impromptus', Intermezzo: 'Intermezzi', Caprice: 'Caprices', Sonata: 'Sonatas', Sonatina: 'Sonatinas', Fantasia: 'Fantasias', Consolation: 'Consolations', Romance: 'Romances',
  'Cello Suite': 'Cello Suites', 'Brandenburg Concerto': 'Brandenburg Concertos', 'Hungarian Dance': 'Hungarian Dances', 'Hungarian Rhapsody': 'Hungarian Rhapsodies', 'Slavonic Dance': 'Slavonic Dances', 'Gymnopédie': 'Gymnopédies', Gnossienne: 'Gnossiennes', Arabesque: 'Arabesques', 'Guitar Prelude': 'Guitar Preludes' };
const written = (en) => FULL[en] || en.replace(/ (\d+)$/, ' No. $1');

// Surnames that mean somebody else at least as often: ask for the full name.
const SHARED = new Set(['weber', 'strauss', 'franck', 'bellini', 'sousa', 'hildegard', 'de falla']);
const spelled = (s) => norm(s).replace(/ /g, '');

export const COMPOSERS = T.map(([name, short, born, died, names, ...works]) => {
  const typed = names.split('|');
  const zh = typed.find((n) => /[\u4e00-\u9fff]/.test(n) && !n.startsWith('+')) || null;
  return { name, short, zh, born: born.length > 4 ? born : null, from: Number(born.slice(0, 4)), to: died, works: works.map(([z, en]) => ({ zh: z, en, full: written(en) })),
    typed: [name, ...(SHARED.has(norm(short)) ? [] : [short]), ...typed.filter((n) => !n.startsWith('+'))] };
});

const byName = new Map();
for (const c of COMPOSERS) for (const n of c.typed) if (!byName.has(spelled(n))) byName.set(spelled(n), c);

/** The composer somebody means when this is all they typed. */
export const composerOf = (q) => byName.get(spelled(q)) || null;

/** A composer named somewhere in a longer query: "Chopin nocturne", "肖邦夜曲". Returns what is left, too. */
export function composerIn(q) {
  const whole = composerOf(q);
  if (whole) return { composer: whole, rest: '' };
  let best = null;
  const words = ` ${norm(q)} `;
  for (const c of COMPOSERS) {
    for (const n of c.typed) {
      const k = norm(n); const cjk = /[\u3040-\u9fff\uac00-\ud7af]/.test(k);
      if (k.length < 2 || (best && k.length <= best.k.length)) continue;
      const at = cjk ? words.indexOf(k) : words.indexOf(` ${k} `);
      if (at >= 0) best = { composer: c, k, rest: (cjk ? words.replace(k, ' ') : words.replace(` ${k} `, ' ')).replace(/\s的|^\s*的/g, ' ').replace(/\s+/g, ' ').trim() };
    }
  }
  return best && { composer: best.composer, rest: best.rest };
}

// ---- Chinese titles --------------------------------------------------------------

const DIGIT = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function number(s) {
  if (/^\d+$/.test(s)) return Number(s);
  const m = /^([一二三四五六七八九])?(十)?([一二三四五六七八九])?$/.exec(s);
  if (!m || !s) return null;
  return m[2] ? (DIGIT[m[1]] || 1) * 10 + (DIGIT[m[3]] || 0) : DIGIT[s] || null;
}
const FORM = { 钢琴协奏曲: 'Piano Concerto', 小提琴协奏曲: 'Violin Concerto', 大提琴协奏曲: 'Cello Concerto', 小号协奏曲: 'Trumpet Concerto', 单簧管协奏曲: 'Clarinet Concerto', 双簧管协奏曲: 'Oboe Concerto', 长笛协奏曲: 'Flute Concerto', 曼陀林协奏曲: 'Mandolin Concerto', 协奏曲: 'Concerto', 交响曲: 'Symphony', 弦乐四重奏: 'String Quartet', 钢琴奏鸣曲: 'Piano Sonata', 小提琴奏鸣曲: 'Violin Sonata', 奏鸣曲: 'Sonata',
  大提琴组曲: 'Cello Suite', 组曲: 'Suite', 圆舞曲: 'Waltz', 夜曲: 'Nocturne', 练习曲: 'Etude', 前奏曲: 'Prelude', 叙事曲: 'Ballade', 谐谑曲: 'Scherzo', 变奏曲: 'Variations', 进行曲: 'March', 序曲: 'Overture', 狂想曲: 'Rhapsody', 即兴曲: 'Impromptu', 赋格: 'Fugue', 安魂曲: 'Requiem', 弥撒: 'Mass', 康塔塔: 'Cantata', 钢琴三重奏: 'Piano Trio', 三重奏: 'Trio', 木管五重奏: 'Wind Quintet', 钢琴五重奏: 'Piano Quintet', 五重奏: 'Quintet', 小奏鸣曲: 'Sonatina', 间奏曲: 'Intermezzo', 摇篮曲: 'Lullaby', 随想曲: 'Caprice', 幻想曲: 'Fantasia', 波兰舞曲: 'Polonaise', 玛祖卡: 'Mazurka', 小步舞曲: 'Minuet', 浪漫曲: 'Romance', 船歌: 'Barcarolle', 恰空: 'Chaconne', 帕萨卡利亚: 'Passacaglia', 幽默曲: 'Humoresque', 小夜曲: 'Serenade' };
/** 第五交响曲 → "Symphony 5" */
export function formOf(s) {
  const m = /^(?:[一二三四五六七八九十两\d]+首|第?\s*([一二三四五六七八九十\d]{1,3})\s*号?)?\s*(\D+)$/.exec(s.trim());
  const form = m && FORM[m[2].trim()];
  if (!form) return null;
  const n = m[1] ? number(m[1]) : null;
  return m[1] && !n ? null : `${form}${n ? ` ${n}` : ''}`;
}

// Everyday words and other people's titles, too.
const PLAIN = new Set('狂欢节 在雾中 格拉纳达 小宇宙 夏日时光 三角帽 罗密欧与朱丽叶 创世纪 春之声 野蛮人 伊比利亚 交响舞曲 安慰曲 演艺人 浮士德 安达卢西亚 小交响曲 无穷动 福利亚 儿童园地 三首浪漫曲 键盘奏鸣曲 无伴奏幻想曲'.split(' '));
/** Titles only one composer in the table has: 哥德堡变奏曲 → "Bach Goldberg Variations". */
export const ZH_WORKS = (() => {
  const count = new Map(); const out = {};
  const key = (s) => s.replace(/[\s“”]/g, '');
  for (const c of COMPOSERS) for (const w of c.works) count.set(key(w.zh), (count.get(key(w.zh)) || 0) + 1);
  for (const c of COMPOSERS) for (const w of c.works) { const k = key(w.zh); if (count.get(k) === 1 && k.length > 2 && !PLAIN.has(k) && !formOf(k) && !/^第/.test(k)) out[k] = `${c.short} ${w.en}`; }
  return out;
})();
export const ZH_COMPOSERS = Object.fromEntries(COMPOSERS.flatMap((c) => c.typed.filter((n) => /[\u4e00-\u9fff]/.test(n)).map((n) => [n, c.short])));

/** A work of this composer by its Chinese name: 月光 → "Clair de Lune" for Debussy. */
export const workOf = (c, zh) => c.works.find((w) => { const k = w.zh.replace(/[\s“”]/g, ''); return k === zh || (zh.length > 1 && k.includes(zh)); })?.en || null;

/** Is this the composer's music? "Enrico Caruso, Puccini" is; a folk song by the Chopin Conservatory Quintette is not. */
export function isBy(item, c) {
  const names = c.typed.map(norm);
  const text = ` ${norm(`${item.title || ''} ${item.album || ''}`)} `;
  if (names.some((n) => text.includes(` ${n} `))) return true;
  return String(item.artist || '').split(/\s*[,;/&|]\s*| and | - /).some((p) => { const n = norm(p); return names.includes(n) || names.includes(n.split(' ').pop()) && n.split(' ').length <= 4; });
}

// ---- ranking ---------------------------------------------------------------------

const PIECE = /\b(bwv|kv|k\.?\s?\d{2,3}|op(us)?\.?\s?\d+|hob|rv\.?\s?\d+|d\.?\s?\d{3}|woo|sonat\w*|suites?|fug(ue|a|e)s?|prelud\w*|pr[ée]lude\w*|concert(o|i|os)|symphon\w*|sinfoni\w*|arias?|cantata\w*|partita\w*|toccata\w*|nocturn\w*|[ée]tudes?|waltz\w*|valses?|mazurk\w*|ballades?|quartet\w*|quintet\w*|trio|variation\w*|variatio|mass|requiem|minuet|menuet|gavotte|sarabande|allemande|courante|gigue|choral\w*|scherzo|rondo|impromptu\w*|overture|ouverture|polonaise|rhapsod\w*|lieder|caprice\w*|adagio|allegro|andante|largo|presto|invention\w*|bagatelle\w*|chaconne|passacaglia|gymnop\w*|gnossienne\w*|arabesque\w*|in [a-h](\s?[-♭♯]?\s?(flat|sharp))?\s?(major|minor|moll|dur))\b/i;
/** For a composer's name, a performance of a piece beats a dance track that borrows the name. */
export function pieceBonus(item, c) {
  const title = `${item.title || ''} ${item.album || ''}`;
  const who = ` ${norm(`${item.artist || ''}`)} `;
  const named = who.includes(` ${norm(c.short)} `) || who.includes(` ${norm(c.name)} `);
  return (PIECE.test(title) || c.works.some((w) => norm(title).includes(norm(w.en))) ? 14 : 0) + (named ? 6 : 0)
    + (/\b(remix|bootleg|mashup|type beat|drill|phonk|trap|lo-?fi|edm|hardstyle)\b/i.test(title) ? -14 : 0);
}
