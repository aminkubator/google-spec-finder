// Run: node test.js
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

// Fake network: URL -> body (string or object). Anything else is a 404.
const NET = {
  'https://download.lineageos.org/api/v2/oems': [
    { name: 'Samsung', devices: [{ model: 'a52q', name: 'Galaxy A52 4G' }] },
    { name: 'Xiaomi', devices: [{ model: 'alioth', name: 'POCO F3 / Redmi K40' }] },
  ],
  'https://raw.githubusercontent.com/LineageOS/lineage_wiki/HEAD/_data/devices/alioth.yml':
    'codename: alioth\ncurrent_branch: 23.0\nmaintainers: [someone, other]\n',
  'https://raw.githubusercontent.com/crdroidandroid/android_vendor_crDroidOTA/HEAD/alioth.json':
    { response: [{ maintainer: 'ray', version: '13.1', filename: 'crDroidAndroid-17.0-2026-alioth-v13.1.zip', forum: 'https://xdaforums.com/t/x' }] },
  'https://raw.githubusercontent.com/Evolution-X/OTA/HEAD/builds/alioth.json':
    { response: [{ maintainer: 'evo', version: '12.4', filename: 'x', forum: 'javascript:alert(1)', currently_maintained: false }] },
};
NET['https://raw.githubusercontent.com/ophub/amlogic-s9xxx-armbian/HEAD/build-armbian/armbian-files/common-files/etc/model_database.conf'] = `# comment line
105 :HG680P,BTV-9 :s905x :a.dtb :u.bin :NA :NA :2+8G,100Mb-Nic :stable/all :amlogic :meson-gxl :uEnv.txt :rapdodge :s905x :yes
106 :B860H :s905x :b.dtb :u.bin :NA :NA :2+8G,100Mb-Nic :stable/all :amlogic :meson-gxl :uEnv.txt :sibondt :s905x-b860h :yes
107 :ZTE-B860H-V5 :s905x2 :c.dtb :u.bin :NA :NA :2+8G :stable/all :amlogic :g12a :uEnv.txt :x :s905x2-b860h :yes
108 :X96-Mini :s905w :d.dtb :u.bin :NA :NA :NA :stable/all :amlogic :meson-gxl :uEnv.txt :y :s905w-x96-mini :no
r703 :H96-Max-M2 :rk3528 :e.dtb :NA :u.itb :idb.img :4GB :rk35xx/all :rockchip :rk3528 :armbianEnv.txt :z :h96-max-m2 :yes
`;
// Wikipedia: search -> parsed page HTML (a spec list with rowspan/colspan/footnotes, and a product infobox).
const WIKI = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&action=';
const wikiSearch = (q, ...titles) => (NET[`${WIKI}query&list=search&srlimit=2&srprop=redirecttitle&srsearch=${encodeURIComponent(q)}`] =
  { query: { search: titles.map(title => ({ title })) } });
const wikiPage = (title, text) => (NET[`${WIKI}parse&prop=text&disableeditsection=1&disabletoc=1&page=${encodeURIComponent(title)}`] = { parse: { text } });
wikiSearch('elitedesk 800 g3', 'List of HP business desktops');
wikiPage('List of HP business desktops', `<table class="wikitable sortable"><tbody>
<tr><th rowspan="2">Model</th><th colspan="2">RAM</th><th rowspan="2">Released</th></tr>
<tr><th>Type</th><th>Max</th></tr>
<tr><th colspan="4">Elite line</th></tr>
<tr><td>HP EliteDesk 800 G3<sup class="reference">[5]</sup></td><td rowspan="2">DDR4, 4</td><td>64&#160;GB</td><td>Q1 2017</td></tr>
<tr><td>HP EliteOne 800 G3</td><td>32 GB</td><td><p>Q2 2017</p><p>Q3 2017</p></td></tr>
<tr><td>HP EliteDesk 800 G4</td><td>DDR4, 4</td><td colspan="2">n/a</td></tr>
</tbody></table>`);
wikiSearch('elitedesk 800 g9', 'List of HP business desktops');
wikiSearch('eliteone 800 g3', 'List of HP business desktops');
// CPU lists: the row name spans header cells ("Core i5 | 12400F") or Model-column cells ("Intel Processor | N100").
wikiSearch('intel core i5 12400f', 'List of Intel Core desktop processors');
wikiSearch('intel n100', 'List of Intel Core desktop processors');
wikiPage('List of Intel Core desktop processors', `<table class="wikitable sortable"><tbody>
<tr><th>Processor branding</th><th>Model</th><th>Cores</th><th>E-cores</th></tr>
<tr><th rowspan="2">Core i5</th><th>12400</th><td>6 (12)</td><td>—N/a</td></tr>
<tr><th>12400F</th><td>6 (12)</td><td>—N/a</td></tr>
<tr><td>Intel Processor</td><td>N100</td><td>4 (4)</td><td>4</td></tr>
</tbody></table>`);
wikiSearch('canon eos m50', 'Canon EOS M50 Mark II', 'Canon EOS M50');
wikiPage('Canon EOS M50 Mark II', '<table class="infobox"><caption>M50 II</caption><tr><th>Sensor</th><td>APS-C</td></tr></table>');
wikiPage('Canon EOS M50', `<table class="infobox hproduct"><caption>Canon EOS M50</caption>
<tr><td colspan="2"><img src="x"></td></tr><tr><th colspan="2">Overview</th></tr>
<tr><th>Sensor</th><td>APS-C<style>.x{}</style></td></tr><tr><th>ISO</th><td>100 – 25,600</td></tr></table>`);
wikiSearch('canon 450d', 'Canon EOS 450D');
wikiPage('Canon EOS 450D', '<table class="infobox"><tr><th>Sensor</th><td>APS-C</td></tr></table>');
wikiSearch('sony a6400', 'Sony α6400');
wikiPage('Sony α6400', '<table class="infobox"><tr><th>Sensor</th><td>APS-C</td></tr></table>');
// Chip makers: snippets of the real spec pages.
const INTEL = 'https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html';
NET[INTEL] = `<title>Intel® Core™ i5-12400 Processor (18M Cache, up to 4.40 GHz) - Product Specifications | Intel</title>
<tr><th scope="row" class="key"><div class="row-key">Total Cores</div></th><td class="value"><div class="row-value">6
<button class="copy-icon" type="button" data-success-message="Copied" data-copy-text="6" tabindex="-1" aria-label="Copy Total Cores"></button></div></td></tr>
<button class="copy-icon" type="button" data-copy-text="DDR4 &amp; DDR5" tabindex="-1" aria-label="Copy Memory Types"></button>`;
NET['https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600x.html'] =
  '<title>AMD Ryzen™ 5 5600X Desktop Processors</title><div> <dt> # of CPU Cores </dt> <dd> 6 </dd> </div><dt>Empty</dt><dd> </dd>';
NET['https://www.mediatek.com/products/smartphones/mediatek-dimensity-9400'] = `<title>MediaTek Dimensity 9400 | Flagship 5G Chipset | Smartphones</title>
<div class="prod_det_item"> <h3 class="sub_title"> Processor </h3> <div class="prod_det"> <ul> <li>1x Arm Cortex-X925</li> <li>3x Arm Cortex-X4</li> </ul> </div>`;
NET['https://www.qualcomm.com/laptops/products/snapdragon-x-elite.model.json'] = JSON.stringify({ geoArtifactsData: { schemaJson: JSON.stringify({
  about: { name: 'Snapdragon X Elite' },
  hasPart: [{ name: 'Features' }, { name: 'Specifications', additionalProperty: [{ '@type': 'PropertyValue', name: 'CPU number of cores', value: 12 }] }],
}) } });
NET['https://www.notebookcheck.net/Asus-A455LF-WX039D.141234.0.html'] = `<div class="specs_whole "><div class="specs_header">Asus&nbsp;A455LF-WX039D</div>
<div class="specs_element"><div class="specs">Processor</div><div class="specs_details"><a href="x">Intel Core i3-4030U</a> 2c/4t 1.9&nbsp;GHz, Haswell</div></div>
<div class="specs_element"><div class="specs">Memory</div><div class="specs_details">4&nbsp;GB&nbsp; <div class="specs_indicator"><div class="specs_indicator_rest" style="height:75%"></div><div class="specs_indicator_color" style="height:25%"></div></div>, DDR3L</div></div>
<div class="specs_element"><div class="specs">Links</div><div class="specs_details"><a href='http://www.asus.com/'>Asus homepage</a></div></div></div>`;
const store = {};
const AI_CONFIG = { aiUrl: 'https://ai.test/v1', aiModel: 'm', aiKey: 'k' };
const aiReply = content => (NET['https://ai.test/v1/chat/completions'] = { choices: [{ message: { content } }] });
const load = (file, extra) => {
  const ctx = vm.createContext({
    chrome: {
      runtime: { onMessage: { addListener() {} } },
      storage: { local: { get: async () => AI_CONFIG }, session: {
        get: async k => (k in store ? { [k]: store[k] } : {}),
        set: async o => Object.assign(store, o),
      } },
    },
    AbortSignal,
    fetch: async url => ({
      ok: url in NET,
      json: async () => NET[url],
      text: async () => NET[url],
    }),
  });
  vm.runInContext(fs.readFileSync(`${__dirname}/${file}`, 'utf8') + extra, ctx);
  return ctx;
};
const { detect, fromAi, KINDS } = load('detect.js', ';Object.assign(globalThis, { detect, fromAi, KINDS });');
const { parseSpecs, getRoms, androidNote, getStb, rom, gsmLink, getWiki, getChip, classify, aiResult, specRows } = load('background.js', ';Object.assign(globalThis, { parseSpecs, getRoms, androidNote, getStb, rom, gsmLink, getWiki, getChip, classify, aiResult, specRows });');
const plain = v => JSON.parse(JSON.stringify(v)); // values from another vm realm

let r = detect('harga hp Samsung Galaxy A54 bekas');
assert.strictEqual(r.category.id, 'phone');
assert.strictEqual(r.name, 'samsung galaxy a54');
assert.strictEqual(r.official, 'samsung.com');
assert.strictEqual(detect('laptop asus vivobook 14 second').category.id, 'laptop');
assert.strictEqual(detect('jual rtx 4060 murah').category.id, 'pc');
assert.strictEqual(detect('hp ram 8gb murah').category.id, 'phone');
assert.strictEqual(detect('resep nasi goreng'), null);
assert.strictEqual(detect('harga mobil bekas'), null); // only type words: nothing to look up
assert.strictEqual(detect('motor honda beat').name, 'honda beat');
assert.strictEqual(detect('HT motorola 328 UHF').name, 'motorola 328 uhf');
assert.strictEqual(detect('hp'), null);
assert.strictEqual(detect('blackberry q10 bekas').category.id, 'phone');
assert.strictEqual(detect('stb hg680p bekas').name, 'hg680p');
assert.strictEqual(detect('tv box x96 mini').category.id, 'stb');
assert.strictEqual(detect('huawei matebook d14').category.id, 'laptop');
// "hp" + product line is the HP brand, not handphone; phone brands' other gear isn't a phone.
const cat = q => detect(q)?.category.id;
assert.deepStrictEqual(detect('hp elitedesk 800 g3'), detect('elitedesk 800 g3'));
for (const [q, id] of [
  ['minipc elitedesk 800 g3', 'desktop'], ['optiplex 7050 micro', 'desktop'], ['hp proliant dl380 gen9', 'server'],
  ['synology ds220+', 'server'], ['hp zbook 15 g5', 'laptop'], ['samsung galaxy book 3', 'laptop'],
  ['galaxy watch 6', 'wearable'], ['redmi buds 5 pro', 'audio'], ['hp laserjet m1132', 'printer'],
  ['huawei modem e5577', 'network'], ['rog ally', 'console'], ['xiaomi tv a2', 'tv'],
  ['xiaomi cctv c300', 'iot'], ['tp-link tapo c200', 'iot'], ['smart plug tuya', 'iot'], ['sonoff basic r2', 'iot'],
  ['ip camera ezviz', 'iot'], ['raspberry pi 5 mini pc', 'board'], ['esp32 devkit', 'board'], ['orange pi zero 3', 'board'],
  ['intel celeron n4020', 'pc'], ['xeon e5 2680 v4', 'pc'], ['core ultra 7 155h', 'pc'], ['snapdragon 8 gen 2', 'pc'],
  ['macbook air m2', 'laptop'], ['intel nuc 11', 'desktop'],
  ['kamera canon eos m50', 'camera'], ['hp kamera bagus', 'phone'], ['laptop asus vivobook 14 oled', 'laptop'],
  ['hp pro tower 400 g9', 'desktop'], ['hp elite mini 800 g9', 'desktop'], ['hp z2 g9', 'desktop'],
  ['acer veriton x2690g', 'desktop'], ['asus expertcenter d500', 'desktop'], ['lenovo thinkstation p360', 'desktop'],
  ['lenovo ideacentre 3', 'desktop'], ['dell vostro 3020 sff', 'desktop'], ['dell precision 3660 tower', 'desktop'],
  ['iphone 13 pro mini', 'phone'], ['motor honda beat 2020', 'motorcycle'], ['mobil avanza 2015', 'car'], ['samsung galaxy tab s9', 'tablet'],
  ['xiaomi pad 6', 'tablet'], ['xiaomi monitor a24i', 'monitor'], ['xiaomi rice cooker', 'appliance'], ['ht motorola 328 uhf', 'radio'], ['baofeng uv-5r', 'radio'],
  ['motorola gp328 vhf', 'radio'], ['motorola edge 50 ultra', 'phone'], ['sharp kulkas 2 pintu', 'appliance'], ['hp motorola edge 50', 'phone'],
]) assert.strictEqual(cat(q), id, q);
assert.strictEqual(detect('elitedesk 800 g3').official, 'hp.com');
assert.strictEqual(detect('hp pro tower 400 g9').official, 'hp.com');
assert.strictEqual(detect('acer veriton x2690g').official, 'acer.com');
assert.strictEqual(detect('i5-12400 bekas').official, 'intel.com');
assert.strictEqual(detect('ryzen 5 5600x').official, 'amd.com');
assert.notStrictEqual(cat('xiaomi tower fan'), 'desktop');
assert.strictEqual(cat('how to watch movies'), undefined);

// GSMArena OS strings -> install-Android note.
const note = (name, os) => androidNote(name, os)?.split(/[:,]/)[0];
assert.strictEqual(androidNote('Samsung Galaxy A54', 'Android 13, One UI 5.1'), null);
assert.strictEqual(note('Apple iPhone 15', 'iOS 17, upgradable to iOS 18'), 'Perangkat Apple');
assert.strictEqual(note('Apple iPad Air', 'iPadOS 17'), 'Perangkat Apple');
assert.strictEqual(note('Huawei P60 Pro', 'HarmonyOS 3.1'), 'HarmonyOS');
assert.strictEqual(note('Huawei Mate 20', 'Android 9.0 (Pie), EMUI 9'), 'Huawei/Honor menutup layanan unlock bootloader sejak 2018');
assert.strictEqual(note('BlackBerry Q10', 'BlackBerry 10.1, upgradable to 10.3'), 'BlackBerry OS / BlackBerry 10');
assert.strictEqual(note('BlackBerry Bold 9900', 'BlackBerry OS 7'), 'BlackBerry OS / BlackBerry 10');
assert.strictEqual(note('Nokia N8', 'Symbian^3'), 'Symbian / Series 40');
assert.strictEqual(note('Microsoft Lumia 950', 'Microsoft Windows 10'), 'Windows Phone');
assert.strictEqual(note('Nokia Lumia 520', 'Microsoft Windows Phone 8'), 'Windows Phone');
assert.strictEqual(note('HTC HD2', 'Microsoft Windows Mobile 6.5 Professional'), 'Windows Mobile');
assert.strictEqual(note('Nokia N900', 'Maemo 5 OS'), 'Maemo/MeeGo (Nokia N900/N9)');
assert.strictEqual(androidNote('vivo S40', 'Android 15, Funtouch 15'), null); // name must not trigger OS notes
assert.strictEqual(note('Nokia 8110 4G', 'KaiOS'), 'OS ini bukan Android dan belum ada port Android yang dikenal. Coba cek XDA.');

const specs = parseSpecs(`
  <h1 class="t" data-spec="modelname">Samsung Galaxy A54</h1>
  <span data-spec="released-hl">Released 2023</span>
  <td class="nfo" data-spec="year">2023, March 15</td>
  <td class="nfo" data-spec="status">Available. Released 2023, March 24</td>
  <td class="nfo" data-spec="displaysize">6.4 inches, 100.5 cm<sup>2</sup></td>
  <td class="nfo" data-spec="os">Android 13, One UI</td>
  <td class="nfo" data-spec="chipset">Exynos 1380 (5 nm)</td>
  <td class="nfo" data-spec="sar-us">0.81 W/kg &nbsp; &amp; more</td>
  <td class="nfo" data-spec="nfc">Yes<br>market dependent</td>
  <td class="nfo" data-spec="price">&#36;&thinsp;161</td>`);
assert.deepStrictEqual(plain(specs), {
  name: 'Samsung Galaxy A54',
  android: true,
  note: null,
  rows: [
    ['Rilis', '2023, March 24'],
    ['Ukuran layar', '6.4 inches, 100.5 cm2'],
    ['OS', 'Android 13, One UI'],
    ['Chipset', 'Exynos 1380 (5 nm)'],
    ['NFC', 'Yes, market dependent'],
    ['Harga', '$ 161'],
  ],
});
assert.strictEqual(parseSpecs('<h1 data-spec="modelname">X</h1>').android, false);
const updates = os => plain(parseSpecs(`<td data-spec="os">${os}</td>`).rows).find(([k]) => k === 'Update OS')?.[1];
assert.strictEqual(updates('Android 9.0 (Pie), planned upgrade to Android 10, MIUI 12'), '1× update besar (Android 9 → 10, direncanakan)');
assert.strictEqual(updates('Android 13, upgradable to Android 17, One UI 9, up to 4 major OS updates'), '4× update besar (Android 13 → 17); dijanjikan hingga 4×');
assert.strictEqual(updates('Android 14, upgradable to Android 17, up to 7 major OS updates'), '3× update besar (Android 14 → 17); dijanjikan hingga 7×');
assert.strictEqual(updates('iOS 13, upgradable to iOS 27.2'), '7× update besar (iOS 13 → 27)'); // 14..18, 26, 27
assert.strictEqual(updates('Android 15, One UI 7'), undefined);
assert.strictEqual(updates('Proprietary OS'), undefined);
const rilis = html => plain(parseSpecs(html).rows).find(([k]) => k === 'Rilis')?.[1];
assert.strictEqual(rilis('<td data-spec="year">2020, May 11. Released 2020, May 22</td><td data-spec="status">Discontinued</td>'), '2020, May 22');
assert.strictEqual(rilis('<td data-spec="year">2010, February</td><td data-spec="status">Cancelled</td>'), '2010, February');
assert.strictEqual(rilis('<td data-spec="status">Coming soon. Exp. release 2027, January</td>'), 'Coming soon. Exp. release 2027, January');
assert.strictEqual(rilis('<td data-spec="status">Discontinued</td>'), undefined); // no date at all: row hidden

(async () => {
  // GSMArena name with brand prefix matches a LineageOS name split on "/".
  assert.deepStrictEqual(plain(await getRoms('Xiaomi Poco F3')), {
    codename: 'alioth',
    roms: [
      { name: 'LineageOS', version: '23.0 (Android 16)', by: 'someone, other', url: 'https://wiki.lineageos.org/devices/alioth' },
      { name: 'crDroid', version: 'v13.1 (Android 17)', by: 'ray', url: 'https://xdaforums.com/t/x' },
    ], // Evolution X skipped: no longer maintained
  });
  // "4G" suffix ignored; device without wiki/OTA data yields no ROMs.
  assert.deepStrictEqual(plain(await getRoms('Samsung Galaxy A52')), { codename: 'a52q', roms: [] });
  assert.deepStrictEqual(plain(await getRoms('Nokia 3310')), { codename: null, roms: [] });

  // GSMArena link cache: only valid device URLs are stored.
  const dev = 'https://www.gsmarena.com/samsung_galaxy_a54-12070.php';
  assert.strictEqual(await gsmLink('a54'), null);
  assert.strictEqual(await gsmLink('a54', dev), dev);
  assert.strictEqual(await gsmLink('a54'), dev);
  assert.strictEqual(await gsmLink('evil', 'https://evil.io/x-1.php'), null);

  // Security: device names that collide with Object.prototype keys find nothing.
  assert.deepStrictEqual(plain(await getRoms('constructor')), { codename: null, roms: [] });
  // Security: third-party ROM links only to trusted hosts.
  for (const bad of ['javascript:alert(1)', 'http://xdaforums.com/t/x', 'https://xdaforums.com.evil.io/t', 'https://evil.io/xdaforums.com/'])
    assert.strictEqual(rom('x', 'v', 'm', bad).url, null, bad);
  assert.strictEqual(rom('x', 'v', 'm', 'https://forum.xda-developers.com/t/1').url, 'https://forum.xda-developers.com/t/1');

  // STB: best alias wins; variant tokens the query lacks ("v5") rule a row out.
  const models = async q => (await getStb(q)).map(d => d.model).join(';');
  assert.strictEqual(await models('zte b860h'), 'B860H');
  assert.strictEqual(await models('b860h v5'), 'ZTE-B860H-V5');
  assert.strictEqual(await models('hg680p'), 'HG680P,BTV-9');
  assert.strictEqual(await models('indihome'), '');
  const [mini] = await getStb('x96 mini');
  assert.strictEqual(mini.chip, '4x Cortex-A53 · Mali-450');
  // No ready image -> ophub is "Sulit", so CoreELEC (Mudah) is listed first.
  assert.deepStrictEqual(plain(mini.images.map(i => [i.name, i.ease])),
    [['CoreELEC (Kodi)', 'Mudah'], ['Armbian (ophub)', 'Sulit'], ['OpenWrt (ophub)', 'Sulit']]);
  const [rk] = await getStb('h96 max m2');
  assert.deepStrictEqual(plain(rk.images.map(i => [i.name, i.ease])), [['Armbian (ophub)', 'Sedang'], ['OpenWrt (ophub)', 'Sedang']]);
  // Wikipedia: the exact model row wins over a sibling sharing its numbers ("EliteOne 800 G3");
  // rowspan/colspan expanded, footnotes and group-title rows dropped.
  assert.deepStrictEqual(plain(await getWiki('minipc elitedesk 800 g3')), {
    label: 'HP EliteDesk 800 G3', title: 'List of HP business desktops',
    url: 'https://en.wikipedia.org/wiki/List_of_HP_business_desktops',
    rows: [['RAM Type', 'DDR4, 4'], ['RAM Max', '64 GB'], ['Released', 'Q1 2017']],
  });
  assert.deepStrictEqual(plain((await getWiki('eliteone 800 g3')).rows),
    [['RAM Type', 'DDR4, 4'], ['RAM Max', '32 GB'], ['Released', 'Q2 2017, Q3 2017']]);
  assert.strictEqual(await getWiki('elitedesk 800 g9'), null); // numbers must match, no near miss
  // CPU rows: the full name wins ("12400F" not "12400"); "—N/a" cells dropped.
  const cpu = await getWiki('intel core i5 12400f');
  assert.strictEqual(cpu.label, 'Core i5 12400F');
  assert.deepStrictEqual(plain(cpu.rows), [['Cores', '6 (12)']]);
  assert.strictEqual((await getWiki('intel n100')).label, 'Intel Processor N100');
  // Infobox: exact title beats "Mark II"; header/image rows skipped; commas inside values kept.
  const cam = await getWiki('kamera canon eos m50');
  assert.strictEqual(cam.title, 'Canon EOS M50');
  assert.deepStrictEqual(plain(cam.rows), [['Sensor', 'APS-C'], ['ISO', '100 – 25,600']]);
  // Spelling variants: "450 d" is written "450D", "a6400" is "α6400".
  assert.strictEqual((await getWiki('kamera canon 450 d')).title, 'Canon EOS 450D');
  assert.strictEqual((await getWiki('sony a6400 kamera')).title, 'Sony α6400');
  // Chip makers: Google result URLs are normalized (locale, fragment) and checked against the query.
  const chip = async (q, ...urls) => plain(await getChip(q, urls));
  assert.deepStrictEqual(await chip('intel core i5 12400', 'https://evil.io/x',
    'https://www.intel.com/content/www/id/id/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html'), {
    name: 'Intel® Core™ i5-12400 Processor (18M Cache, up to 4.40 GHz)', url: INTEL,
    rows: [['Total Cores', '6'], ['Memory Types', 'DDR4 & DDR5']],
  });
  assert.strictEqual(await chip('i5 12400f', INTEL), false); // page is the 12400, not the 12400F (false = cached miss)
  assert.deepStrictEqual(await chip('ryzen 5 5600x',
    'https://www.amd.com/de/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600x.html#:~:text=x'),
  { name: 'AMD Ryzen™ 5 5600X Desktop Processors', rows: [['# of CPU Cores', '6']],
    url: 'https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600x.html' });
  assert.deepStrictEqual((await chip('dimensity 9400', 'https://www.mediatek.com/products/smartphones/mediatek-dimensity-9400')).rows,
    [['Processor', '1x Arm Cortex-X925, 3x Arm Cortex-X4']]);
  assert.deepStrictEqual(await chip('snapdragon x elite', 'https://www.qualcomm.com/laptops/products/snapdragon-x-elite'), {
    name: 'Snapdragon X Elite', rows: [['CPU number of cores', '12']], url: 'https://www.qualcomm.com/laptops/products/snapdragon-x-elite',
  });
  // Notebookcheck: pages are per variant, so "a455l" matches "A455LF-WX039D"; chip pages stay exact (above).
  const NBC = 'https://www.notebookcheck.net/Asus-A455LF-WX039D.141234.0.html';
  assert.deepStrictEqual(await chip('asus a455l', `${NBC}#specs`), {
    name: 'Asus A455LF-WX039D', url: NBC,
    rows: [['Prosesor', 'Intel Core i3-4030U 2c/4t 1.9 GHz, Haswell'], ['RAM', '4 GB, DDR3L']],
  });
  assert.strictEqual(await chip('asus a456u', NBC), false);
  // Security: only exact spec-page shapes are fetched; lookalike hosts, other paths and traversal are ignored.
  for (const bad of ['https://www.intel.com.evil.io/content/www/us/en/products/sku/1/x/', 'http://www.amd.com/en/products/processors/a.html',
    'https://www.amd.com/en/support/downloads/drivers.html/graphics/x.html', 'https://www.mediatek.com/products/../../evil/mediatek-x',
    'https://www.qualcomm.com/smartphones/products/8-series', 'javascript:alert(1)',
    'https://www.notebookcheck.net.evil.io/A.1.0.html', 'https://www.notebookcheck.net/../x/A.1.0.html'])
    assert.strictEqual(await chip('x 1', bad), null, bad); // null: nothing tried, so the caller searches on
  // AI fallback: the reply is untrusted; unknown categories, markup and fake domains are dropped.
  aiReply('```json\n{"category":"phone","name":"Samsung Galaxy A21s","brand":"www.samsung.com"}\n```\nnote {x}');
  assert.match(KINDS, /motorcycle \(Motor\), car \(Mobil\), tablet \(Tablet\), phone \(HP \/ smartphone\)/);
  const ai = await classify('samsung a21s 32gb', KINDS);
  assert.deepStrictEqual(plain(ai), { category: 'phone', name: 'Samsung Galaxy A21s', brand: 'samsung.com' });
  assert.deepStrictEqual([fromAi(ai).category.id, fromAi(ai).official], ['phone', 'samsung.com']);
  delete NET['https://ai.test/v1/chat/completions'];
  assert.strictEqual(await classify('endpoint down', KINDS), null); // failures aren't cached as answers
  assert.deepStrictEqual(plain(aiResult('{"category":"vehicle","name":"<img onerror=x> Honda Beat","brand":"evil.io/x"}')),
    { category: 'vehicle', name: 'img onerrorx Honda Beat', brand: null });
  assert.strictEqual(aiResult('{"category":null,"name":"resep"}'), false);
  assert.strictEqual(aiResult('not json'), false);
  assert.strictEqual(fromAi(aiResult('{"category":"../x","name":"a"}')), null);
  assert.strictEqual(fromAi({ category: 'spaceship', name: 'x', brand: null }), null);
  assert.strictEqual(fromAi(false), null);
  // AI spec rows: only short string pairs survive.
  assert.deepStrictEqual(plain(specRows('```json\n{"rows": [["Prosesor", " Intel Core i3-4030U "], ["RAM", 4], ["x"], ["Layar", "14 inci"]]}\n```')),
    [['Prosesor', 'Intel Core i3-4030U'], ['Layar', '14 inci']]);
  assert.strictEqual(specRows('{"rows": []}'), false);
  assert.strictEqual(specRows('{"rows": "x"}'), false);
  assert.strictEqual(specRows(undefined), null); // request failed: not cached
  assert.strictEqual(plain(specRows(JSON.stringify({ rows: [['a', 'b'.repeat(500)]] })))[0][1].length, 200);
  delete AI_CONFIG.aiUrl;
  assert.strictEqual(await classify('samsung a21s', KINDS), null); // off until configured
  // Options: only https, or plain http to this machine, with no credentials in the URL.
  const opts = vm.createContext({ document: { querySelector: () => ({ addEventListener() {} }), getElementById: () => ({ addEventListener() {} }) },
    chrome: { storage: { local: { get: async () => ({}) } } }, URL });
  vm.runInContext(fs.readFileSync(`${__dirname}/options.js`, 'utf8') + ';globalThis.endpoint = endpoint;', opts);
  for (const [u, ok] of [['https://api.x.com/v1', true], ['http://localhost:20128/v1', true], ['http://127.0.0.1:20128/v1', true],
    ['http://api.x.com/v1', false], ['http://localhost.evil.io/v1', false], ['https://u:p@api.x.com/v1', false], ['javascript:alert(1)', false], ['x', false]])
    assert.strictEqual(!!opts.endpoint(u), ok, u);
  console.log('ok');
})();
