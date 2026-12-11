// Only exact GSMArena device pages may be fetched, so the worker is not an open proxy.
const DEVICE_URL = /^https:\/\/www\.gsmarena\.com\/[a-z0-9_]+-\d+\.php$/;

const LABELS = {
  status: 'Rilis',
  displaytype: 'Layar',
  displaysize: 'Ukuran layar',
  displayresolution: 'Resolusi',
  os: 'OS',
  updates: 'Update OS',
  chipset: 'Chipset',
  cpu: 'CPU',
  gpu: 'GPU',
  internalmemory: 'RAM / Memori',
  memoryslot: 'Slot microSD',
  cam1modules: 'Kamera belakang',
  cam2modules: 'Kamera depan',
  batdescription1: 'Baterai',
  wlan: 'Wi-Fi',
  nfc: 'NFC',
  usb: 'USB',
  bodyother: 'Bodi',
  weight: 'Berat',
  price: 'Harga',
};

const RAW = 'https://raw.githubusercontent.com';
// ROMs publishing one OTA JSON per device codename on their default branch (= currently maintained).
const OTA_ROMS = [
  ['crDroid', `${RAW}/crdroidandroid/android_vendor_crDroidOTA/HEAD/`],
  ['Evolution X', `${RAW}/Evolution-X/OTA/HEAD/builds/`],
];

chrome.runtime.onMessage.addListener(({ specs, rom: name, stb, wiki, chip, urls, gsm, url, ai, kinds, aispec, fields } = {}, _sender, reply) => {
  const job = typeof ai === 'string' && typeof kinds === 'string' ? classify(ai, kinds)
    : typeof aispec === 'string' && typeof fields === 'string' && fields.length < 500 ? aiSpecs(aispec, fields)
    : DEVICE_URL.test(specs) ? cached(specs, () => getSpecs(specs))
    : typeof name === 'string' ? cached(`rom:${name}`, () => getRoms(name))
    : typeof stb === 'string' ? getStb(stb)
    : typeof wiki === 'string' ? cached(`wiki:${wiki}`, () => getWiki(wiki))
    // Without urls this is only a cache lookup; the content script then sends candidates from a site: search.
    : typeof chip === 'string' ? cached(`chip:${chip}`, async () => (Array.isArray(urls) ? getChip(chip, urls) : null))
    : typeof gsm === 'string' ? gsmLink(gsm, url)
    : null;
  if (!job) return;
  job.then(reply, () => reply(null));
  return true;
});

async function cached(key, load) {
  const hit = (await chrome.storage.session.get(key))[key];
  if (hit != null) return hit;
  const value = await load();
  if (value != null) await chrome.storage.session.set({ [key]: value });
  return value;
}

// Search name -> GSMArena device URL found by the content script. Kept here, not in the
// page's sessionStorage, so google.com scripts can't read it. Stores url when valid, returns the cached one.
async function gsmLink(name, url) {
  const key = `gsm:${name}`;
  if (DEVICE_URL.test(url)) await chrome.storage.session.set({ [key]: url });
  return (await chrome.storage.session.get(key))[key] ?? null;
}

// AI fallback for queries detect.js can't place ("samsung a21s 32gb", "honda beat 2020").
// Any OpenAI-compatible endpoint the user set in options.html; off until configured.
// kinds: detect.js's category ids with labels, sent by content.js so the list lives in one place.
const aiPrompt = kinds => `Classify a Google search query (often Indonesian) for a product spec lookup.
Reply with JSON only: {"category": string|null, "name": string, "brand": string|null}.
category is one of: ${kinds}; null when the query is not about one specific product model.
name is the full product name with brand and series, without price, shopping, condition or storage words (e.g. "Samsung Galaxy A21s").
brand is the maker's official site domain (e.g. "samsung.com"), or null.`;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const classify = (query, kinds) => askModel('ai', aiPrompt(kinds), query, aiResult);

// Last resort when no spec site has the model. The box labels these rows as AI-written.
const SPECS_PROMPT = `List the specs of the product the user names, as JSON only: {"rows": [["label", "value"], ...]}.
Use exactly the labels the user gives, in that order; skip a label you are not sure of. Values short, in Indonesian
where natural, with units. If the model has variants, list the common options in one value.
If you do not know this exact model, reply {"rows": []}.`;
const aiSpecs = (name, fields) => askModel('aispec', SPECS_PROMPT, `Product: ${name}\nLabels: ${fields}`, specRows);

// One chat call to the endpoint set in options.html, its reply checked by parse and cached;
// endpoint and model are in the key, so changing either in options stops old answers matching.
async function askModel(kind, system, user, parse) {
  const { aiUrl, aiModel, aiKey } = await chrome.storage.local.get(['aiUrl', 'aiModel', 'aiKey']);
  if (!aiUrl || !aiModel) return null;
  return cached(`${kind}:${aiModel}@${aiUrl}:${user}`, async () => parse((await get(`${aiUrl}/chat/completions`, 'json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(aiKey && { Authorization: `Bearer ${aiKey}` }) },
    body: JSON.stringify({ model: aiModel, stream: false, temperature: 0, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    signal: AbortSignal.timeout(20000),
  }))?.choices?.[0]?.message?.content));
}

// Untrusted reply: only short [string, string] pairs; false (cached) when there are none.
function specRows(content) {
  if (content == null) return null;
  let rows;
  try { rows = JSON.parse(String(content).match(/\{[\s\S]*\}/)?.[0]).rows; } catch { return false; }
  const ok = Array.isArray(rows) && rows.filter(r => Array.isArray(r) && r.length === 2 && r.every(c => typeof c === 'string' && c.trim()))
    .slice(0, 15).map(r => r.map(c => c.trim().slice(0, 200)));
  return ok?.length ? ok : false;
}

// The model's reply is untrusted: keep only a known-shaped category, a short plain name and a bare domain.
// false (not null) so a "not a product" answer is cached too.
function aiResult(content) {
  if (content == null) return null; // request failed: retry next search
  let out;
  // First flat {...}: models wrap it in ``` fences and add prose after it.
  try { out = JSON.parse(String(content).match(/\{[^{}]*\}/)?.[0]); } catch { return false; }
  const name = typeof out?.name === 'string' && out.name.replace(/[^\p{L}\p{N} +.\-()/]/gu, '').trim().slice(0, 80);
  if (typeof out.category !== 'string' || !name) return false; // fromAi() keeps only known categories
  const brand = typeof out.brand === 'string' && out.brand.toLowerCase().replace(/^www\./, '');
  return { category: out.category, name, brand: DOMAIN.test(brand) ? brand : null };
}

// Memory layer over cached() for indexes read on every lookup, kept while the worker lives.
const memory = {};
async function memo(key, load) {
  return memory[key] ??= await cached(key, load);
}

// null on any failure; a 404 just means that source doesn't cover the device.
function get(url, type, init) {
  return fetch(url, init).then(res => (res.ok ? res[type]() : null)).catch(() => null);
}

async function getSpecs(url) {
  const specs = parseSpecs(await get(url, 'text') ?? '');
  return specs.name ? specs : null; // no name = error or bot-check page
}

// "Galaxy A52 4G" and "Samsung Galaxy A52" must meet on the same key; "Phone (1)" keeps its number.
const norm = s => s.toLowerCase().replace(/\b(4g|5g|lte|wi-?fi)\b|[^a-z0-9]/g, '');

// LineageOS device list (~16 KB) is the name -> codename index.
function codenameIndex() {
  return memo('los-index', async () => {
    const oems = await get('https://download.lineageos.org/api/v2/oems', 'json');
    if (!oems) return null;
    const map = {};
    for (const oem of oems) {
      for (const d of oem.devices) {
        for (const part of d.name.split('/')) {
          map[norm(part)] ??= d.model;
          map[norm(`${oem.name} ${part}`)] ??= d.model;
        }
      }
    }
    return map;
  });
}

async function getRoms(name) {
  const index = (await codenameIndex()) ?? {};
  const key = norm(name);
  const codename = Object.hasOwn(index, key) ? index[key] : null; // not "constructor" etc. from the prototype
  if (!/^[\w-]+$/.test(codename ?? '')) return { codename: null, roms: [] };

  const wikiUrl = `${RAW}/LineageOS/lineage_wiki/HEAD/_data/devices/${codename}`;
  const [wiki, ...otas] = await Promise.all([
    // Multi-variant devices (e.g. POCO F3 / Redmi K40) only have <codename>_variantN.yml.
    get(`${wikiUrl}.yml`, 'text').then(y => y ?? get(`${wikiUrl}_variant1.yml`, 'text')),
    ...OTA_ROMS.map(([romName, base]) => get(`${base}${codename}.json`, 'json').then(ota => [romName, ota])),
  ]);

  const roms = [];
  const branch = wiki?.match(/^current_branch: *([\d.]+)/m)?.[1];
  if (branch) {
    // LineageOS N = Android N-7 since LineageOS 17.
    roms.push(rom('LineageOS', `${branch} (Android ${parseInt(branch) - 7})`,
      wiki.match(/^maintainers: *\[(.*)\]/m)?.[1], `https://wiki.lineageos.org/devices/${codename}`));
  }
  for (const [romName, ota] of otas) {
    const build = ota?.response?.[0];
    if (!build || build.currently_maintained === false) continue;
    const android = build.filename?.match(/-(\d+)\.\d+-/)?.[1];
    roms.push(rom(romName, `v${build.version}${android ? ` (Android ${android})` : ''}`, build.maintainer, build.forum));
  }
  return { codename, roms };
}

// ROM JSON is third-party data: only link to hosts we trust, never javascript:/http:/lookalike domains.
const TRUSTED_LINK = /^https:\/\/((forum\.)?xda-developers\.com|xdaforums\.com|github\.com|wiki\.lineageos\.org)\//;

function rom(name, version, by, url) {
  return { name, version, by: by || '-', url: TRUSTED_LINK.test(url) ? url : null };
}

// STB / TV box: ophub's device database (one row per supported box, ~160 KB, fetched once per session).
const OPHUB = 'https://github.com/ophub/amlogic-s9xxx-';
const STB_DB = `${RAW}/ophub/amlogic-s9xxx-armbian/HEAD/build-armbian/armbian-files/common-files/etc/model_database.conf`;
const EASE = ['Mudah', 'Sedang', 'Sulit'];
// CPU · GPU -> SoCs using it.
const SOCS = Object.fromEntries(Object.entries({
  '4x Cortex-A53 · Mali-450': 's905 s905x s905d s905w s905l s905l2 s905l3 s905l3b rk3318 rk3328 rk3528',
  '4x Cortex-A53 · Mali-G31 MP2': 's905l3a s905x2 h616 h618',
  '4x Cortex-A55 · Mali-G31 MP2': 's905x3 s905d3 s905x4',
  '8x Cortex-A53 · Mali-T820 MP3': 's912',
  '4x Cortex-A73 + 2x Cortex-A53 · Mali-G52 MP6': 's922x',
  '4x Cortex-A73 + 2x Cortex-A53 · Mali-G52 MP4': 'a311d',
  '2x Cortex-A72 + 4x Cortex-A53 · Mali-T860 MP4': 'rk3399',
  '4x Cortex-A55 · Mali-G52': 'rk3566 rk3568',
  '4x Cortex-A72 + 4x Cortex-A53 · Mali-G52': 'rk3576',
  '4x Cortex-A76 + 4x Cortex-A55 · Mali-G610 MP4': 'rk3588 rk3588s',
  '4x Cortex-A53 · Mali-T720': 'h6',
}).flatMap(([chip, socs]) => socs.split(' ').map(soc => [soc, chip])));
// [ease index, how to install a ready-made image] per platform.
const FLASH_HOW = {
  amlogic: [0, 'Tulis ke USB/SD (balenaEtcher/Rufus), boot lewat tombol reset (tusuk gigi), lalu bisa dipasang ke eMMC dengan armbian-install. Android asli bisa dikembalikan via USB Burning Tool.'],
  allwinner: [0, 'Tulis ke kartu SD lalu boot; bisa dipasang ke eMMC dengan armbian-install.'],
  rockchip: [1, 'Umumnya di-flash ke eMMC lewat RKDevTool (mode maskrom); boot dari SD bila didukung.'],
};

const tokens = s => s.toLowerCase().replace(/α/g, 'a').replace(/\+/g, ' plus ').match(/[a-z0-9]+/g) ?? [];
const isModelToken = t => /\d/.test(t) && /[a-z]/.test(t) && !/^\d+(gb?|mb)$/.test(t);

function stbIndex() {
  return memo('stb-index', async () => {
    const text = await get(STB_DB, 'text');
    if (!text) return null;
    return text.split('\n')
      .filter(line => !line.startsWith('#'))
      .map(line => line.split(':').map(s => s.trim()))
      .filter(cols => cols.length === 15)
      .map(([, model, soc, , , , , desc, , platform, , , by, board, build]) =>
        ({ model, aliases: model.split(',').map(tokens), soc, desc, platform, by, board, build: build === 'yes' }));
  });
}

// Longest run of alias tokens found contiguously in the query q (" tok tok "), with a model number in it.
// Alias tokens the query lacks cost points: a lot for variant tokens ("v5": "zte b860h" is not
// "ZTE-B860H-V5"), a little for the rest ("4gb": "x96 max" still means "X96-Max-4GB").
function matchScore(q, a) {
  let best = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = a.length; j > i; j--) {
      const run = a.slice(i, j);
      const text = run.join(' ');
      if (run.some(isModelToken) && q.includes(` ${text} `)) {
        const missing = [...a.slice(0, i), ...a.slice(j)];
        best = Math.max(best, text.length * 10 - missing.reduce((p, t) => p + (isModelToken(t) ? 100 : 1), 0));
        break;
      }
    }
  }
  return best;
}

async function getStb(query) {
  const q = ` ${tokens(query).join(' ')} `;
  let top = 0;
  let hits = [];
  for (const row of (await stbIndex()) ?? []) {
    const score = Math.max(...row.aliases.map(a => matchScore(q, a)));
    if (score > top) [top, hits] = [score, []];
    if (score && score === top) hits.push(row);
  }
  return hits
    .sort((a, b) => b.build - a.build) // ready-made images first
    .slice(0, 3)
    .map(({ aliases, ...row }) => ({ ...row, chip: SOCS[row.soc], images: stbImages(row) }));
}

// Images for one box, easiest install first.
function stbImages({ platform, build, board, soc }) {
  const [readyEase, how = ''] = FLASH_HOW[platform] ?? [1];
  const ease = build ? readyEase : 2;
  const note = build
    ? `Image siap unduh: pilih file berisi "${board}". ${how}`
    : `Belum ada image siap pakai; perlu build sendiri untuk board "${board}" (lihat README ophub).`;
  const images = [
    { name: 'Armbian (ophub)', ease, note, url: `${OPHUB}armbian/releases` },
    { name: 'OpenWrt (ophub)', ease, note: build ? `Board "${board}", cara pasang sama seperti Armbian.` : note, url: `${OPHUB}openwrt/releases` },
  ];
  if (platform === 'amlogic') {
    images.push({ name: 'CoreELEC (Kodi)', ease: 0, note: `Media center. Tulis ke SD/USB lalu boot; Android di eMMC tetap utuh. Pastikan ${soc.toUpperCase()} ada di daftar dukungan.`, url: 'https://coreelec.org' });
  }
  return images.sort((a, b) => a.ease - b.ease).map(img => ({ ...img, ease: EASE[img.ease] }));
}

// Everything else: Wikipedia. Spec lists ("List of HP business desktops", "GeForce RTX 40 series") have
// one table row per model; product articles ("Steam Deck") have an infobox.
const WIKI_API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&';
const WIKI_INIT = { headers: { 'Api-User-Agent': 'SpecFinderExtension/0.1' } }; // Wikimedia asks clients to identify

// Device-type words the user adds ("minipc elitedesk 800 g3") make Wikipedia's AND search find nothing.
const TYPE_WORDS = /\b(mini ?pc|komputer|desktop|laptop|notebook|kamera|camera|micro|tiny|u?sff|tower)\b/g;

async function getWiki(query) {
  const name = query.replace(/\b(\d+) ([a-z])\b/g, '$1$2'); // "450 d" -> "450d", as Wikipedia writes it
  const q = tokens(name);
  const term = name.replace(TYPE_WORDS, ' ').trim() || name;
  const found = await get(`${WIKI_API}action=query&list=search&srlimit=2&srprop=redirecttitle&srsearch=${encodeURIComponent(term)}`, 'json', WIKI_INIT);
  let best = null;
  for (const { title, redirecttitle = '' } of found?.query?.search ?? []) {
    const page = await get(`${WIKI_API}action=parse&prop=text&disableeditsection=1&disabletoc=1&page=${encodeURIComponent(title)}`, 'json', WIKI_INIT);
    const hit = bestWikiMatch(q, `${title} ${redirecttitle}`, page?.parse?.text ?? '');
    if (hit && hit.score > (best?.score ?? 0)) best = { ...hit, title };
  }
  if (!best) return null;
  const { label, title, rows } = best;
  return { label, title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`, rows: rows.slice(0, 15) };
}

// Chip makers' own spec pages. Candidate URLs come from a Google results page, so only these exact
// shapes are fetched, rebuilt from the matched parts (no open proxy, no locale variants or fragments).
const CHIP_SITES = [
  { // Intel ARK: one th/td row per spec; the copy button carries clean key and value.
    re: /^https:\/\/www\.intel\.com\/content\/www\/[a-z]{2}\/[a-z]{2}\/products\/sku\/(\d+)\/([a-z0-9-]+)[/.]/,
    page: m => `https://www.intel.com/content/www/us/en/products/sku/${m[1]}/${m[2]}/specifications.html`,
    parse: html => htmlSpecs(html, /data-copy-text="(?<v>[^"]*)"[^>]*aria-label="Copy (?<k>[^"]*)"/g),
  },
  {
    re: /^https:\/\/www\.amd\.com\/[a-z]{2}(?:-[a-z]{2})?\/products\/((?:processors|graphics)\/[a-z0-9/-]+\.html)/,
    page: m => `https://www.amd.com/en/products/${m[1]}`,
    parse: html => htmlSpecs(html, /<dt>(?<k>[\s\S]*?)<\/dt>\s*<dd>(?<v>[\s\S]*?)<\/dd>/g),
  },
  {
    re: /^https:\/\/www\.mediatek\.com\/(?:[a-z]{2}\/)?products\/([a-z0-9-]+\/mediatek-[a-z0-9-]+)/,
    page: m => `https://www.mediatek.com/products/${m[1]}`,
    parse: html => htmlSpecs(html, /<h3 class="sub_title">(?<k>[\s\S]*?)<\/h3>\s*<div class="prod_det">(?<v>[\s\S]*?)<\/div>/g),
  },
  { // Qualcomm renders client-side; the page model holds schema.org JSON-LD with the spec list.
    re: /^https:\/\/www\.qualcomm\.com\/([a-z-]+\/products\/(?:[a-z0-9-]+\/)?snapdragon-[a-z0-9-]+)/,
    page: m => `https://www.qualcomm.com/${m[1]}`,
    data: page => `${page}.model.json`,
    parse: qualcommSpecs,
  },
  { // Notebookcheck (laptops, desktops): model and review pages share one spec block. Its pages are
    // per variant, so the query's "a455l" may match "A455LF-WX039D" (prefix).
    re: /^https:\/\/www\.notebookcheck\.net\/([A-Za-z0-9-]+\.\d+\.0\.html)(?:[?#]|$)/,
    page: m => `https://www.notebookcheck.net/${m[1]}`,
    prefix: true,
    parse: notebookcheckSpecs,
  },
];

// First candidate URL whose page names every number in the query ("i5 12400f" is not the 12400 page).
// null = no candidate was a spec page (caller may try more URLs); false = a tried miss, which
// cached() keeps so the search isn't repeated this session.
async function getChip(query, urls) {
  const q = tokens(query);
  const tried = new Set();
  for (const url of urls.slice(0, 10)) {
    if (tried.size >= 3) break;
    for (const site of CHIP_SITES) {
      const m = String(url).match(site.re);
      if (!m) continue;
      const page = site.page(m);
      if (tried.has(page)) break;
      tried.add(page);
      const specs = site.parse(await get(site.data?.(page) ?? page, 'text') ?? '');
      const named = tokens(specs.name);
      const has = site.prefix ? [...named, ...q.filter(t => named.some(n => n.startsWith(t)))] : named;
      if (specs.rows.length && labelScore(q, [], has) > 0) return { ...specs, url: page, rows: specs.rows.slice(0, 20) };
      break;
    }
  }
  return tried.size ? false : null;
}

// Name from <title> ("MediaTek Dimensity 9400 | Flagship 5G Chipset"), rows from regex groups k and v.
function htmlSpecs(html, re) {
  const name = clean(html.match(/<title>([^<]*)/)?.[1] ?? '').split(/ [|-] /)[0];
  const rows = [...html.matchAll(re)].map(({ groups: { k, v } }) => [wikiText(k), wikiText(v)]);
  return { name, rows: rows.filter(([k, v]) => k && v) };
}

function notebookcheckSpecs(html) {
  const name = clean(html.match(/<div class="specs_header">([\s\S]*?)<\/div>/)?.[1] ?? '');
  const { rows } = htmlSpecs(html.replace(/(?:\s|&nbsp;)*<div class="specs_indicator">(?:<div[^>]*><\/div>)*<\/div>/g, ''), // RAM bar graphic
    /<div class="specs">(?<k>[^<]*)<\/div><div class="specs_details">(?<v>[\s\S]*?)<\/div><\/div>/g);
  return { name, rows: rows.filter(([k]) => k !== 'Links').map(([k, v]) => [NBC_LABELS[k] ?? k, v]) };
}
const NBC_LABELS = {
  Processor: 'Prosesor', 'Graphics adapter': 'Grafis', Memory: 'RAM', Display: 'Layar', Storage: 'Penyimpanan',
  Connections: 'Port', Networking: 'Jaringan', 'Optical drive': 'Drive optik', Size: 'Dimensi', Battery: 'Baterai',
  Weight: 'Berat', 'Operating System': 'OS', Camera: 'Kamera', Soundcard: 'Audio', 'Additional features': 'Fitur lain',
};

function qualcommSpecs(text) {
  try {
    const ld = JSON.parse(JSON.parse(text).geoArtifactsData.schemaJson);
    const rows = ld.hasPart.flatMap(part => part.additionalProperty ?? []).map(p => [String(p.name), String(p.value)]);
    return { name: String(ld.about?.name ?? ''), rows };
  } catch {
    return { name: '', rows: [] }; // page model changed or missing
  }
}

const NA = /^[—–-]?\s*n\/?a$/i; // "—N/a" cells (Wikipedia's {{N/a}})

// Best infobox (labelled by the page title) or table row (labelled by its leading name cells) for query tokens q.
// The title counts as context: an "OptiPlex" table row is labelled just "7050".
function bestWikiMatch(q, title, html) {
  let best = null;
  const context = tokens(title);
  const consider = (label, rows) => {
    const score = labelScore(q, tokens(label), context);
    if (score > (best?.score ?? 0) && rows.length) best = { score, label, rows };
  };
  // shortcut: lazy match stops at the first </table>, so nested tables get cut; fine for spec tables and infoboxes.
  for (const [table, cls] of html.matchAll(/<table class="([^"]*)"[\s\S]*?<\/table>/g)) {
    const grid = tableGrid(table);
    if (/\binfobox\b/.test(cls)) {
      consider(title, grid.filter(([a, b]) => a?.th && b && !b.th).map(([a, b]) => [a.text, b.text]));
    } else if (/\bwikitable\b/.test(cls)) {
      const head = grid.findIndex(row => !row.every(c => c.th));
      if (head < 1) continue; // no header row, or no data rows
      const heads = grid.slice(0, head).filter(row => row.some(c => c !== row[0])); // not full-width group titles
      const header = c => [...new Set(heads.map(row => row[c]?.text))].join(' ').trim();
      for (const row of grid.slice(head)) {
        // Leading header or model/branding cells name the row together: "Core i5 | 12400F", "Ryzen 5 | 5600X".
        const n = Math.max(1, row.findIndex((c, i) => !c?.th && !/\b(model|branding)\b/i.test(header(i)))); // rows may have holes
        const label = [...new Set(row.slice(0, n))].map(c => c?.text).join(' ');
        const rows = row
          .map((cell, i) => [header(i), cell, row[i - 1]])
          .slice(n)
          .filter(([h, cell, prev]) => h && cell.text && !NA.test(cell.text) && cell !== prev) // skip colspan repeats
          .map(([h, cell]) => [h, cell.text]);
        consider(label, rows);
      }
    }
  }
  return best;
}

// Every digit token of the query must be in label or context ("800 g3" is not "800 g4"), plus one with
// letters. Matched tokens score; extra label tokens cost a little ("eos m50" over "eos m50 mark ii").
function labelScore(q, label, context = []) {
  const has = new Set([...label, ...context]);
  if (!q.filter(t => /\d/.test(t)).every(t => has.has(t))) return 0;
  const common = q.filter(t => has.has(t));
  if (!common.some(t => /[a-z]/.test(t))) return 0;
  return common.length * 10 - label.filter(t => !q.includes(t)).length;
}

// Table HTML -> grid of { th, text } cells, rowspan/colspan expanded (spanned slots share the cell object).
function tableGrid(table) {
  const grid = [];
  table.split(/<tr\b/).slice(1).forEach((tr, r) => {
    const row = grid[r] ??= [];
    let c = 0;
    for (const [, tag, attrs, raw] of tr.matchAll(/<(t[hd])\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
      while (row[c]) c++;
      const cell = { th: tag === 'th', text: wikiText(raw) };
      const span = k => Math.min(+(attrs.match(new RegExp(`${k}="?(\\d+)`))?.[1] ?? 1), 50);
      for (let i = 0; i < span('rowspan'); i++) {
        for (let j = 0; j < span('colspan'); j++) (grid[r + i] ??= [])[c + j] = cell;
      }
      c += span('colspan');
    }
  });
  return grid;
}

// Cell HTML -> text; list items / paragraphs joined by ", " (via \u0001, which clean() keeps).
function wikiText(raw) {
  const text = raw
    .replace(/<(style|sup)\b[\s\S]*?<\/\1>/g, '') // CSS, [1] footnotes
    .replace(/<br\b[^>]*>/g, ' ') // line wraps ("GeForce RTX<br>4060")
    .replace(/<\/?(p|li)\b[^>]*>/g, '\u0001');
  return clean(text).split('\u0001').map(s => s.trim()).filter(Boolean).join(', ');
}

// Can Android be installed? Matched in order against GSMArena's OS string only.
const OS_NOTES = [
  [/\b(ios|ipados)\b/i, 'Perangkat Apple: bootloader terkunci, Android tidak bisa dipasang. Pengecualian: Project Sandcastle (iPhone 7/7 Plus, iPod touch 7), yang eksperimental, sangat terbatas dan sudah tidak dikembangkan.'],
  [/harmonyos/i, 'HarmonyOS: bootloader Huawei/Honor tidak bisa di-unlock resmi, jadi Android/custom ROM tidak bisa dipasang. HarmonyOS 2–4 masih bisa menjalankan aplikasi Android; HarmonyOS NEXT tidak.'],
  [/blackberry (os|\d)/i, 'BlackBerry OS / BlackBerry 10: tidak ada port Android yang layak pakai. BlackBerry 10 hanya bisa menjalankan sebagian aplikasi Android lewat runtime bawaan.'],
  [/symbian|series 40/i, 'Symbian / Series 40: tidak ada port Android.'],
  [/windows (phone|10)/i, 'Windows Phone: beberapa Lumia punya port Android/Linux eksperimental setelah bootloader di-unlock (WPinternals). Tidak layak untuk harian; cek XDA.'],
  [/windows mobile/i, 'Windows Mobile: beberapa perangkat (paling terkenal HTC HD2) punya port Android tidak resmi dari komunitas XDA.'],
  [/maemo|meego/i, 'Maemo/MeeGo (Nokia N900/N9): ada port Android lawas NITDroid, eksperimental.'],
  [/webos/i, 'webOS (mis. HP TouchPad): ada port CyanogenMod/LineageOS tidak resmi dari komunitas.'],
  [/\bbada\b/i, 'Bada (Samsung Wave): ada port Android eksperimental (BadaDroid).'],
];
const NON_ANDROID_NOTE = 'OS ini bukan Android dan belum ada port Android yang dikenal. Coba cek XDA.';
const HUAWEI_NOTE = 'Huawei/Honor menutup layanan unlock bootloader sejak 2018, jadi custom ROM praktis hanya untuk model lama yang sudah di-unlock.';

function androidNote(name, os) {
  const note = OS_NOTES.find(([re]) => re.test(os))?.[1];
  if (note || !/android/i.test(os)) return note ?? NON_ANDROID_NOTE;
  return /^(huawei|honor)\b/i.test(name) ? HUAWEI_NOTE : null;
}

function parseSpecs(html) {
  const found = {};
  for (const [, , key, raw] of html.matchAll(/<(\w+)[^>]*\sdata-spec="([\w-]+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
    if (key === 'modelname' || key === 'year' || key in LABELS) found[key] ??= clean(raw);
  }
  // Rilis = first release date. It is in status ("Available. Released 2023, March 24") or, once
  // status is a bare "Discontinued", in year ("2020, May 11. Released 2020, May 22"; announce date if no release).
  const released = `${found.status}. ${found.year}`.match(/Released (\d{4}[^.]*)/)?.[1];
  if (released || /^\D+$/.test(found.status ?? '1')) found.status = released ?? found.year?.split('.')[0];
  found.updates = osUpdates(found.os ?? '');
  const rows = Object.keys(LABELS).filter(k => found[k]).map(k => [LABELS[k], found[k]]);
  const os = found.os ?? '';
  return { name: found.modelname, android: /android/i.test(os), note: androidNote(found.modelname ?? '', os), rows };
}

// "Android 13, upgradable to Android 17, One UI 9, up to 4 major OS updates"
//   -> "4× update besar (Android 13 → 17); dijanjikan hingga 4×"
function osUpdates(os) {
  const from = os.match(/^(Android|iOS|iPadOS) (\d+)/);
  const to = from && os.match(new RegExp(`(upgradable|planned upgrade) to ${from[1]} (\\d+)`));
  const promised = os.match(/up to (\d+) major OS updates?/)?.[1];
  // Apple went from 18 straight to 26 in 2025 (renamed after the year), so 26 is one update after 18.
  const major = v => (from[1] !== 'Android' && v >= 26 ? v - 7 : +v);
  const parts = [
    to && `${major(to[2]) - major(from[2])}× update besar (${from[1]} ${from[2]} → ${to[2]}${to[1] === 'planned upgrade' ? ', direncanakan' : ''})`,
    promised && `dijanjikan hingga ${promised}×`,
  ].filter(Boolean);
  return parts.join('; ') || undefined;
}

function clean(raw) {
  return raw
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n))
    .replace(/&(nbsp|thinsp);/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}
