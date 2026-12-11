// Classifies a search query. First match wins, so specific beats generic: stb first ("tv box xiaomi"),
// device types before phone because "hp" also means handphone ("hp elitedesk", "hp laserjet") and phone
// brands make other gear ("galaxy watch", "xiaomi cctv", "xiaomi monitor", "huawei modem", "xiaomi rice cooker",
// "galaxy tab"); camera after phone ("hp kamera bagus").
// label: shown in the box and given to the AI classifier; fields: the rows an AI summary fills, in order;
// upgrade: the rows of the AI "Slot & upgrade" section, shown even when a spec site had the model.
const CATEGORIES = [
  {
    id: 'stb',
    label: 'TV box / STB',
    re: /\b(stb|set ?top ?box|tv ?box|android ?box|hg680\w*|b860\w*|x96\w*|h96\w*|tx[0-9]\w*|tanix|mxq\w*|mecool|a95x\w*|t95\w*|hk1|vontar|fiberhome)\b/,
    sources: [['ophub', 'github.com/ophub'], ['Armbian Forum', 'forum.armbian.com'], ['CoreELEC', 'discourse.coreelec.org']],
  },
  {
    id: 'board',
    label: 'Dev board (Raspberry Pi, Arduino, ESP32)',
    re: /\b(raspberry ?pi|rpi\d*|orange ?pi|banana ?pi|rock ?pi|radxa|jetson|arduino|esp32\w*|esp8266|nodemcu|wemos|stm32\w*)\b/,
    sources: [['HackerBoards', 'hackerboards.com'], ['Arduino Docs', 'docs.arduino.cc'], ['Espressif', 'espressif.com']],
    fields: ['SoC / MCU', 'CPU', 'RAM', 'Penyimpanan', 'Konektivitas', 'GPIO', 'Daya', 'Rilis'], // AI summary template
  },
  {
    id: 'server',
    label: 'Server / NAS',
    re: /\b(server|nas|poweredge|proliant|thinksystem|primergy|supermicro|synology|qnap|truenas)\b/,
    sources: [['ServeTheHome', 'servethehome.com'], ['StorageReview', 'storagereview.com']],
    fields: ['Prosesor', 'RAM maks', 'Bay disk', 'Jaringan', 'Form factor', 'Daya / PSU', 'Rilis'], // AI summary template
  },
  {
    id: 'console',
    label: 'Konsol game',
    re: /\b(playstation|ps[2-5]|psp|ps ?vita|xbox|nintendo|steam ?deck|rog ally|legion go)\b/,
    sources: [['IGN', 'ign.com'], ['Digital Foundry', 'eurogamer.net']],
    fields: ['Prosesor', 'Grafis', 'RAM', 'Penyimpanan', 'Resolusi maks', 'Konektivitas', 'Rilis'], // AI summary template
  },
  {
    id: 'desktop',
    label: 'PC desktop',
    re: /\b(mini ?pc|desktop|pc rakitan|all ?in ?one|aio|u?sff|\d+ tower|elitedesk|prodesk|(pro|elite) ?(tower|sff|mini) \d{3}|z[1-8]( mini)? g\d+|optiplex|thinkcentre|thinkstation|ideacentre|veriton|expertcenter|nuc|imac|mac ?mini|mac ?studio|mac ?pro)\b/,
    sources: [['ServeTheHome', 'servethehome.com'], ['Notebookcheck', 'notebookcheck.net']],
    fields: ['Prosesor', 'Grafis', 'RAM', 'Penyimpanan', 'Port', 'Daya / PSU', 'Dimensi', 'OS', 'Rilis'], // AI summary template
    upgrade: ['Slot RAM (terpakai / total)', 'RAM maksimal', 'RAM disolder?', 'Slot M.2 / NVMe', 'Bay SATA 2.5"', 'Slot lain (PCIe, Wi-Fi M.2)', 'Bisa upgrade?'],
  },
  {
    id: 'laptop',
    label: 'Laptop',
    re: /\b(laptop|notebook|macbook|matebook|magicbook|chromebook|ultrabook|thinkpad|ideapad|yoga|legion|loq|thinkbook|vivobook|zenbook|expertbook|rog|tuf|aspire|swift|nitro|predator|travelmate|pavilion|victus|omen|envy|spectre|elitebook|probook|zbook|dragonfly|latitude|inspiron|vostro|xps|precision|alienware|katana|surface|galaxy ?book|netbook|axioo|advan)\b/,
    sources: [['Notebookcheck', 'notebookcheck.net'], ['LaptopMedia', 'laptopmedia.com']],
    fields: ['Prosesor', 'Grafis', 'RAM', 'Penyimpanan', 'Layar', 'Port', 'Baterai', 'Berat', 'OS', 'Rilis'], // AI summary template
    upgrade: ['Slot RAM (terpakai / total)', 'RAM maksimal', 'RAM disolder?', 'Slot M.2 / NVMe', 'Bay SATA 2.5"', 'Slot lain (PCIe, Wi-Fi M.2)', 'Bisa upgrade?'],
  },
  {
    id: 'tv',
    label: 'TV',
    re: /\b(tv|televisi|bravia)\b/,
    sources: [['RTINGS', 'rtings.com'], ['DisplaySpecifications', 'displayspecifications.com']],
    fields: ['Ukuran', 'Panel', 'Resolusi', 'Refresh rate', 'HDR', 'Sistem operasi', 'Port', 'Audio', 'Rilis'], // AI summary template
  },
  {
    id: 'monitor',
    label: 'Monitor',
    re: /\b(monitor|odyssey|ultragear|ultrasharp|proart|predator x\w*)\b/,
    sources: [['RTINGS', 'rtings.com'], ['DisplaySpecifications', 'displayspecifications.com']],
    fields: ['Ukuran', 'Panel', 'Resolusi', 'Refresh rate', 'Waktu respons', 'Kecerahan', 'Gamut warna', 'Port', 'Rilis'], // AI summary template
  },
  {
    id: 'wearable',
    label: 'Jam / gelang pintar',
    re: /\b((smart|apple|galaxy|pixel|redmi|xiaomi|mi|huawei|honor|oppo|realme|kids) ?watch|smart ?band|(mi|xiaomi|redmi|huawei|honor) ?band|amazfit|garmin|fitbit)\b/,
    sources: [['GSMArena', 'gsmarena.com'], ['DC Rainmaker', 'dcrainmaker.com']],
    fields: ['Layar', 'Sensor', 'Baterai', 'Tahan air', 'Konektivitas', 'OS', 'Rilis'], // AI summary template
  },
  {
    id: 'iot',
    label: 'Perangkat smart home',
    re: /\b(iot|smart ?(home|plug|bulb|lamp|switch|socket|lock|sensor|doorbell)|lampu pintar|cctv|ip ?cam\w*|robot vacuum|sonoff|tuya|zigbee|z-?wave|mijia|aqara|ezviz|imou|tapo|google (nest|home)|echo dot|alexa|broadlink|shelly|switchbot|roborock|ecovacs)\b/,
    sources: [['Home Assistant', 'home-assistant.io'], ['Tasmota Templates', 'templates.blakadder.com'], ['Zigbee2MQTT', 'zigbee2mqtt.io']],
    fields: ['Protokol', 'Daya', 'Fitur', 'Integrasi (Home Assistant dll.)', 'Firmware alternatif', 'Rilis'], // AI summary template
  },
  {
    id: 'appliance',
    label: 'Peralatan rumah tangga',
    re: /\b(kulkas|lemari es|freezer|showcase|mesin cuci|ac (split|portable|inverter|standing|\d+(\/\d)? ?pk)|air conditioner|microwave|oven|air ?fryer|rice cooker|magic ?com|blender|juicer|mixer|kipas angin|dispenser|setrika|vacuum cleaner|water heater|kompor (listrik|induksi|gas)|air purifier|dehumidifier|pompa air)\b/,
    sources: [['Pricebook', 'pricebook.co.id'], ['RTINGS', 'rtings.com']],
    fields: ['Tipe', 'Kapasitas', 'Daya listrik', 'Fitur', 'Dimensi', 'Berat', 'Rilis'], // AI summary template
  },
  {
    id: 'audio',
    label: 'Audio',
    re: /\b(tws|earbuds?|buds\d*|earphones?|headphones?|headsets?|speakers?|soundbar|airpods|jbl|bose)\b/,
    sources: [['RTINGS', 'rtings.com'], ['SoundGuys', 'soundguys.com']],
    fields: ['Tipe', 'Driver', 'Konektivitas', 'Codec', 'ANC', 'Baterai', 'Tahan air', 'Rilis'], // AI summary template
  },
  {
    id: 'printer',
    label: 'Printer / scanner',
    re: /\b(printer|scanner|pixma|ecotank|laserjet|deskjet|officejet|inkjet)\b/,
    sources: [['RTINGS', 'rtings.com'], ['PCMag', 'pcmag.com']],
    fields: ['Tipe', 'Fungsi', 'Kecepatan cetak', 'Resolusi', 'Konektivitas', 'Tinta / toner', 'Rilis'], // AI summary template
  },
  {
    id: 'network',
    label: 'Router / modem',
    re: /\b(router|modem|mifi|access ?point|mikrotik|routerboard|tp-?link|ubiquiti|unifi)\b/,
    sources: [['OpenWrt', 'openwrt.org'], ['WikiDevi', 'wikidevi.wi-cat.ru']],
    fields: ['Standar Wi-Fi', 'Kecepatan', 'Port', 'Chipset', 'Antena', 'OpenWrt', 'Rilis'], // AI summary template
  },
  {
    id: 'radio',
    label: 'HT / radio komunikasi',
    re: /\b(ht|handy ?talk(y|ie)|walkie ?talkie|two ?way radio|radio (rig|komunikasi|ht)|baofeng|icom|alinco|hytera|uv-?\d+\w*|[uv]hf)\b/,
    sources: [['RadioReference', 'wiki.radioreference.com'], ['Miklor', 'miklor.com']],
    fields: ['Frekuensi', 'Daya pancar', 'Jumlah kanal', 'Mode (analog / digital)', 'Baterai', 'Tahan air / debu', 'Fitur', 'Rilis'], // AI summary template
  },
  {
    id: 'motorcycle',
    label: 'Motor',
    re: /\b(sepeda motor|motor|motorcycle|skuter|scooter|nmax|pcx|vario|scoopy|aerox|xmax|vespa)\b/,
    sources: [['Oto.com', 'oto.com'], ['GridOto', 'gridoto.com']],
    fields: ['Mesin', 'Kapasitas mesin', 'Tenaga', 'Torsi', 'Transmisi', 'Konsumsi BBM', 'Kapasitas tangki', 'Berat', 'Rem', 'Fitur', 'Tahun'], // AI summary template
  },
  {
    id: 'car',
    label: 'Mobil',
    re: /\b(mobil|avanza|xenia|innova|fortuner|pajero|xpander|ertiga|brio|calya|sigra|ayla|agya|terios|alphard|wuling)\b/,
    sources: [['Oto.com', 'oto.com'], ['Carmudi', 'carmudi.co.id']],
    fields: ['Mesin', 'Tenaga', 'Torsi', 'Transmisi', 'Penggerak', 'Konsumsi BBM', 'Kapasitas penumpang', 'Dimensi', 'Fitur keselamatan', 'Tahun'], // AI summary template
  },
  {
    id: 'tablet',
    label: 'Tablet',
    re: /\b(tablet|tab|ipad|matepad|(xiaomi|redmi|honor|oppo|realme|lenovo|huawei|oneplus) pad\w*)\b/,
    sources: [['GSMArena', 'gsmarena.com'], ['Notebookcheck', 'notebookcheck.net']],
    fields: ['Rilis', 'Layar', 'Chipset', 'RAM / Memori', 'Kamera belakang', 'Baterai', 'Stylus', 'OS', 'Berat'], // AI summary template
    upgrade: ['RAM disolder?', 'Slot microSD', 'Kapasitas microSD maks', 'Penyimpanan bisa diganti?', 'Bisa upgrade?'],
  },
  {
    id: 'phone',
    label: 'HP / smartphone',
    re: /\b(hp|handphone|smartphone|ponsel|iphone|galaxy|redmi|poco|xiaomi|oppo|vivo|realme|infinix|tecno|itel|pixel|oneplus|huawei|honor|nokia|motorola|moto|blackberry|lumia|symbian|windows phone)\b/,
    sources: [['GSMArena', 'gsmarena.com'], ['PhoneArena', 'phonearena.com']],
    fields: ['Rilis', 'Layar', 'Chipset', 'RAM / Memori', 'Kamera belakang', 'Kamera depan', 'Baterai', 'OS', 'Berat'], // AI summary template
  },
  {
    id: 'camera',
    label: 'Kamera',
    re: /\b(kamera|camera|mirrorless|dslr|gopro|action ?cam|lumix|eos)\b/,
    sources: [['DPReview', 'dpreview.com'], ['CameraDecision', 'cameradecision.com']],
    fields: ['Sensor', 'Resolusi', 'Mount lensa', 'ISO', 'Autofokus', 'Burst', 'Video', 'Layar', 'Jendela bidik', 'Baterai', 'Berat', 'Rilis'], // AI summary template
  },
  {
    id: 'pc',
    label: 'Komponen PC / chip (CPU, GPU, SoC, SSD, RAM)',
    re: /\b(cpu|processor|prosesor|gpu|vga|rtx ?\d*|gtx ?\d*|rx ?\d{3,4}|radeon|geforce|ryzen|i[3579]-?\d*|intel|amd|core ?ultra|celeron|pentium|athlon|xeon|epyc|threadripper|apple ?m\d|snapdragon|dimensity|helio|exynos|kirin|unisoc|tensor ?g\d|ssd|nvme|hdd|motherboard|mobo|ddr[345]|psu)\b/,
    sources: [['TechPowerUp', 'techpowerup.com'], ['Tom\'s Hardware', 'tomshardware.com']],
    fields: ['Tipe', 'Arsitektur', 'Inti / thread', 'Clock', 'Memori', 'TDP / daya', 'Socket / slot', 'Rilis'], // AI summary template
  },
];

const BRANDS = [
  [/\b(samsung|galaxy)\b/, 'samsung.com'],
  [/\b(apple|iphone|ipad|macbook|imac|mac)\b/, 'apple.com'],
  [/\b(xiaomi|redmi|poco|mijia)\b/, 'mi.com'],
  [/\boppo\b/, 'oppo.com'],
  [/\bvivo\b/, 'vivo.com'],
  [/\brealme\b/, 'realme.com'],
  [/\binfinix\b/, 'infinixmobility.com'],
  [/\boneplus\b/, 'oneplus.com'],
  [/\b(huawei|honor)\b/, 'huawei.com'],
  [/\b(asus|rog|tuf|vivobook|zenbook|expertbook|expertcenter)\b/, 'asus.com'],
  [/\b(lenovo|thinkpad|thinkbook|ideapad|yoga|legion|loq|thinkcentre|thinkstation|ideacentre|thinksystem)\b/, 'lenovo.com'],
  [/\b(acer|aspire|swift|nitro|predator|travelmate|veriton)\b/, 'acer.com'],
  // "hp" alone means handphone in Indonesian, so HP laptops match by product line only.
  [/\b(pavilion|victus|omen|envy|spectre|elitebook|probook|zbook|dragonfly|elitedesk|prodesk|(pro|elite) ?(tower|sff|mini) \d{3}|z[1-8]( mini)? g\d+|proliant|laserjet|deskjet|officejet)\b/, 'hp.com'],
  [/\b(dell|latitude|inspiron|vostro|xps|precision|alienware|optiplex|poweredge)\b/, 'dell.com'],
  [/\b(msi|katana)\b/, 'msi.com'],
  [/\b(sony|playstation|ps[2-5]|bravia)\b/, 'sony.com'],
  [/\b(microsoft|xbox|surface)\b/, 'microsoft.com'],
  [/\bnintendo\b/, 'nintendo.com'],
  [/\b(canon|pixma|eos)\b/, 'canon.com'],
  [/\b(epson|ecotank)\b/, 'epson.com'],
  [/\bmikrotik\b/, 'mikrotik.com'],
  [/\b(tp-?link|tapo)\b/, 'tp-link.com'],
  [/\bsupermicro\b/, 'supermicro.com'],
  [/\bsynology\b/, 'synology.com'],
  [/\bgarmin\b/, 'garmin.com'],
  [/\b(raspberry ?pi|rpi\d*)\b/, 'raspberrypi.com'],
  [/\barduino\b/, 'arduino.cc'],
  [/\b(espressif|esp32\w*|esp8266)\b/, 'espressif.com'],
  [/\baqara\b/, 'aqara.com'],
  [/\bsonoff\b/, 'sonoff.tech'],
  [/\b(nvidia|rtx|gtx|geforce)\b/, 'nvidia.com'],
  [/\b(amd|ryzen|radeon|athlon|epyc|threadripper)\b/, 'amd.com'],
  [/\b(intel|nuc|core ?ultra|core ?i[3579]|i[3579][ -]\d{4,5}\w*|celeron|pentium|xeon)\b/, 'intel.com'],
  [/\b(qualcomm|snapdragon)\b/, 'qualcomm.com'],
  [/\b(mediatek|dimensity|helio)\b/, 'mediatek.com'],
];

// Shopping words that would pollute a spec lookup.
const NOISE = /\b(sepeda motor|motor|mobil|ht|handy ?talk(y|ie)|stb|set ?top ?box|tv ?box|android ?box|hp|handphone|harga|bekas|second|seken|baru|jual|murah|spek|spesifikasi|specs?|review|original|ori|garansi|resmi|inter|mulus|terbaru)\b/g;

function detect(query) {
  const q = query.toLowerCase();
  const category = CATEGORIES.find(c => c.re.test(q));
  if (!category) return null;
  const name = q.replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
  if (!name) return null;
  return { category, name, official: brandOf(q) };
}

// classify()'s answer (background.js) in detect()'s shape; categories outside CATEGORIES are dropped.
function fromAi(ai) {
  const category = ai && CATEGORIES.find(c => c.id === ai.category);
  if (!category) return null;
  return { category, name: ai.name, official: brandOf(ai.name.toLowerCase()) ?? ai.brand };
}

const brandOf = q => BRANDS.find(([re]) => re.test(q))?.[1];
// Category list for the AI prompt.
const KINDS = CATEGORIES.map(c => `${c.id} (${c.label})`).join(', ');
