// Classifies a search query. First match wins, so specific beats generic: stb first ("tv box xiaomi"),
// device types before phone because "hp" also means handphone ("hp elitedesk", "hp laserjet") and phone
// brands make other gear ("galaxy watch", "xiaomi cctv", "huawei modem"); camera after phone ("hp kamera bagus").
const CATEGORIES = [
  {
    id: 'stb',
    hint: 'TV box',
    re: /\b(stb|set ?top ?box|tv ?box|android ?box|hg680\w*|b860\w*|x96\w*|h96\w*|tx[0-9]\w*|tanix|mxq\w*|mecool|a95x\w*|t95\w*|hk1|vontar|fiberhome)\b/,
    sources: [['ophub', 'github.com/ophub'], ['Armbian Forum', 'forum.armbian.com'], ['CoreELEC', 'discourse.coreelec.org']],
  },
  {
    id: 'board',
    hint: 'dev board like Raspberry Pi',
    re: /\b(raspberry ?pi|rpi\d*|orange ?pi|banana ?pi|rock ?pi|radxa|jetson|arduino|esp32\w*|esp8266|nodemcu|wemos|stm32\w*)\b/,
    sources: [['HackerBoards', 'hackerboards.com'], ['Arduino Docs', 'docs.arduino.cc'], ['Espressif', 'espressif.com']],
  },
  {
    id: 'server',
    re: /\b(server|nas|poweredge|proliant|thinksystem|primergy|supermicro|synology|qnap|truenas)\b/,
    sources: [['ServeTheHome', 'servethehome.com'], ['StorageReview', 'storagereview.com']],
  },
  {
    id: 'console',
    re: /\b(playstation|ps[2-5]|psp|ps ?vita|xbox|nintendo|steam ?deck|rog ally|legion go)\b/,
    sources: [['IGN', 'ign.com'], ['Digital Foundry', 'eurogamer.net']],
  },
  {
    id: 'desktop',
    re: /\b(mini ?pc|desktop|pc rakitan|all ?in ?one|aio|u?sff|\d+ tower|elitedesk|prodesk|(pro|elite) ?(tower|sff|mini) \d{3}|z[1-8]( mini)? g\d+|optiplex|thinkcentre|thinkstation|ideacentre|veriton|expertcenter|nuc|imac|mac ?mini|mac ?studio|mac ?pro)\b/,
    sources: [['ServeTheHome', 'servethehome.com'], ['Notebookcheck', 'notebookcheck.net']],
  },
  {
    id: 'laptop',
    re: /\b(laptop|notebook|macbook|matebook|magicbook|chromebook|ultrabook|thinkpad|ideapad|yoga|legion|loq|thinkbook|vivobook|zenbook|expertbook|rog|tuf|aspire|swift|nitro|predator|travelmate|pavilion|victus|omen|envy|spectre|elitebook|probook|zbook|dragonfly|latitude|inspiron|vostro|xps|precision|alienware|katana|surface|galaxy ?book|netbook|axioo|advan)\b/,
    sources: [['Notebookcheck', 'notebookcheck.net'], ['LaptopMedia', 'laptopmedia.com']],
  },
  {
    id: 'tv',
    re: /\b(tv|televisi|bravia)\b/,
    sources: [['RTINGS', 'rtings.com'], ['DisplaySpecifications', 'displayspecifications.com']],
  },
  {
    id: 'wearable',
    re: /\b((smart|apple|galaxy|pixel|redmi|xiaomi|mi|huawei|honor|oppo|realme|kids) ?watch|smart ?band|(mi|xiaomi|redmi|huawei|honor) ?band|amazfit|garmin|fitbit)\b/,
    sources: [['GSMArena', 'gsmarena.com'], ['DC Rainmaker', 'dcrainmaker.com']],
  },
  {
    id: 'iot',
    re: /\b(iot|smart ?(home|plug|bulb|lamp|switch|socket|lock|sensor|doorbell)|lampu pintar|cctv|ip ?cam\w*|robot vacuum|sonoff|tuya|zigbee|z-?wave|mijia|aqara|ezviz|imou|tapo|google (nest|home)|echo dot|alexa|broadlink|shelly|switchbot|roborock|ecovacs)\b/,
    sources: [['Home Assistant', 'home-assistant.io'], ['Tasmota Templates', 'templates.blakadder.com'], ['Zigbee2MQTT', 'zigbee2mqtt.io']],
  },
  {
    id: 'audio',
    re: /\b(tws|earbuds?|buds\d*|earphones?|headphones?|headsets?|speakers?|soundbar|airpods|jbl|bose)\b/,
    sources: [['RTINGS', 'rtings.com'], ['SoundGuys', 'soundguys.com']],
  },
  {
    id: 'printer',
    re: /\b(printer|scanner|pixma|ecotank|laserjet|deskjet|officejet|inkjet)\b/,
    sources: [['RTINGS', 'rtings.com'], ['PCMag', 'pcmag.com']],
  },
  {
    id: 'network',
    re: /\b(router|modem|mifi|access ?point|mikrotik|routerboard|tp-?link|ubiquiti|unifi)\b/,
    sources: [['OpenWrt', 'openwrt.org'], ['WikiDevi', 'wikidevi.wi-cat.ru']],
  },
  {
    id: 'vehicle',
    hint: 'car or motorbike',
    re: /\b(motor|mobil|sepeda motor|skuter|scooter)\b/,
    sources: [['Oto.com', 'oto.com'], ['Carmudi', 'carmudi.co.id']],
  },
  {
    id: 'phone',
    hint: 'phone or tablet',
    re: /\b(hp|handphone|smartphone|ponsel|tablet|tab|ipad|iphone|galaxy|redmi|poco|xiaomi|oppo|vivo|realme|infinix|tecno|itel|pixel|oneplus|huawei|honor|nokia|motorola|moto|blackberry|lumia|symbian|windows phone)\b/,
    sources: [['GSMArena', 'gsmarena.com'], ['PhoneArena', 'phonearena.com']],
  },
  {
    id: 'camera',
    re: /\b(kamera|camera|mirrorless|dslr|gopro|action ?cam|lumix|eos)\b/,
    sources: [['DPReview', 'dpreview.com'], ['CameraDecision', 'cameradecision.com']],
  },
  {
    id: 'pc',
    hint: 'PC part or chip: CPU, GPU, SoC, SSD, RAM, monitor',
    re: /\b(cpu|processor|prosesor|gpu|vga|rtx ?\d*|gtx ?\d*|rx ?\d{3,4}|radeon|geforce|ryzen|i[3579]-?\d*|intel|amd|core ?ultra|celeron|pentium|athlon|xeon|epyc|threadripper|apple ?m\d|snapdragon|dimensity|helio|exynos|kirin|unisoc|tensor ?g\d|ssd|nvme|hdd|motherboard|mobo|ddr[345]|psu|monitor)\b/,
    sources: [['TechPowerUp', 'techpowerup.com'], ['Tom\'s Hardware', 'tomshardware.com']],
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
const NOISE = /\b(stb|set ?top ?box|tv ?box|android ?box|hp|handphone|harga|bekas|second|seken|baru|jual|murah|spek|spesifikasi|specs?|review|original|ori|garansi|resmi|inter|mulus|terbaru)\b/g;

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
const KINDS = CATEGORIES.map(c => (c.hint ? `${c.id} (${c.hint})` : c.id)).join(', ');
