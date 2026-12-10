const GSM_DEVICE = /https:\/\/www\.gsmarena\.com\/[a-z0-9_]+-\d+\.php/;

const CSS = `
:host { all: initial; display: block; margin: 0 0 16px; font: 14px/1.4 Arial, sans-serif; }
.box { --bg: #fff; --fg: #202124; --mute: #5f6368; --line: #dadce0; --link: #1a0dab;
  background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 8px; padding: 12px 16px; max-width: 600px; }
@media (prefers-color-scheme: dark) {
  .box { --bg: #202124; --fg: #e8eaed; --mute: #9aa0a6; --line: #3c4043; --link: #8ab4f8; }
}
h2 { font-size: 16px; margin: 0 0 8px; }
table + h2 { margin-top: 16px; }
a { color: var(--link); text-decoration: none; margin-right: 12px; }
a:hover { text-decoration: underline; }
p { color: var(--mute); margin: 8px 0 0; }
table { border-collapse: collapse; margin-top: 8px; width: 100%; }
th, td { text-align: left; vertical-align: top; padding: 4px 0; border-top: 1px solid var(--line); }
th { color: var(--mute); font-weight: normal; width: 34%; padding-right: 8px; }
`;

// content may be a string or a node; append() inserts strings as text, never HTML.
function el(tag, content, attrs) {
  const node = document.createElement(tag);
  if (content) node.append(content);
  return Object.assign(node, attrs);
}

function siteSearch(domain, name) {
  return `/search?q=${encodeURIComponent(`site:${domain} ${name}`)}`;
}

// Prefer a GSMArena link Google already shows; otherwise one same-origin site: search.
async function findGsmUrl(name) {
  for (const a of document.querySelectorAll('#search a[href*="gsmarena.com/"]')) {
    const m = a.href.match(GSM_DEVICE);
    if (m) return m[0];
  }
  const cached = await chrome.runtime.sendMessage({ gsm: name });
  if (cached) return cached;
  const res = await fetch(siteSearch('gsmarena.com', name));
  const url = res.ok ? (await res.text()).match(GSM_DEVICE)?.[0] : undefined;
  if (url) chrome.runtime.sendMessage({ gsm: name, url });
  return url;
}

async function main() {
  const query = new URLSearchParams(location.search).get('q');
  const anchor = document.getElementById('rhs') || document.getElementById('search');
  if (!query || !anchor) return;
  const hit = detect(query) ?? await askAi(query);
  if (!hit) return;

  const host = el('div');
  const box = el('div', '', { className: 'box' });
  const links = el('div');
  host.attachShadow({ mode: 'closed' }).append(el('style', CSS), box);
  box.append(el('h2', `Spesifikasi: ${hit.name}`), links);
  for (const [label, domain] of hit.category.sources) links.append(el('a', label, { href: siteSearch(domain, hit.name) }));
  if (hit.official) links.append(el('a', `Situs resmi (${hit.official})`, { href: siteSearch(hit.official, hit.name) }));
  anchor.id === 'rhs' ? anchor.prepend(host) : anchor.before(host);

  const { id } = hit.category;
  if (id === 'stb') return showStb(box, hit.name);
  if (id === 'pc' && CHIP_DOMAINS.includes(hit.official)) return showChip(box, hit.name, hit.official);
  if (id !== 'phone' && id !== 'wearable') return showWiki(box, hit.name);
  const status = el('p', 'Memuat spek dari GSMArena…');
  box.append(status);
  const url = await findGsmUrl(hit.name).catch(() => undefined);
  const specs = url && await chrome.runtime.sendMessage({ specs: url });
  if (!specs) return void (status.textContent = 'Spek GSMArena tidak ditemukan. Coba tautan di atas.');

  status.replaceWith(el('a', `${specs.name} — spek lengkap di GSMArena`, { href: url }), table(specs.rows));
  if (id === 'phone') await showRoms(box, specs);
}

// Only when the word lists miss, AI is set up, and the query is short enough to be a product name.
async function askAi(query) {
  if (query.split(/\s+/).length > 8 || !(await chrome.storage.local.get('aiUrl')).aiUrl) return null;
  return fromAi(await chrome.runtime.sendMessage({ ai: query, kinds: KINDS }));
}

function table(rows) {
  const t = el('table');
  for (const [head, value] of rows) {
    const tr = el('tr');
    tr.append(el('th', head), el('td', value));
    t.append(tr);
  }
  return t;
}

async function showRoms(box, { name, android, note }) {
  const xda = el('a', 'Cari di XDA', { href: siteSearch('xdaforums.com', `${name} ${android ? 'custom rom' : 'android port'}`) });
  box.append(el('h2', 'Custom ROM & Android'));
  if (note) box.append(el('p', note));
  if (!android) return void box.append(xda);

  const status = el('p', 'Memuat info custom ROM…');
  box.append(status);
  const info = await chrome.runtime.sendMessage({ rom: name });
  if (!info?.roms.length) return void status.replaceWith(el('p', 'Belum ada ROM resmi yang terdeteksi. '), xda);

  const rows = info.roms.map(r => [r.url ? el('a', r.name, { href: r.url }) : r.name, `${r.version} · oleh ${r.by}`]);
  status.replaceWith(el('p', `Codename: ${info.codename}`), table(rows), xda);
}

// Chip makers whose spec pages background.js can read (keep in sync with its CHIP_SITES and the
// manifest's host_permissions); others go straight to Wikipedia.
const CHIP_DOMAINS = ['intel.com', 'amd.com', 'mediatek.com', 'qualcomm.com'];

async function showChip(box, name, domain) {
  const status = el('p', `Memuat spek resmi dari ${domain}…`);
  box.append(status);
  // Cache first, then maker links Google already shows, then one site: search. null = keep looking, false = miss.
  const ask = urls => chrome.runtime.sendMessage({ chip: name, urls });
  const chip = await ask() ?? await ask(shownLinks(domain)) ?? await ask(await siteLinks(domain, name).catch(() => []));
  if (!chip) {
    status.remove();
    return showWiki(box, name);
  }
  status.replaceWith(el('a', `${chip.name} — spek resmi di ${domain}`, { href: chip.url }), table(chip.rows));
}

function shownLinks(domain) {
  return [...document.querySelectorAll(`#search a[href^="https://www.${domain}/"]`)].map(a => a.href);
}

// Result URLs of a same-origin site: search, in Google's order; background.js picks the valid ones.
async function siteLinks(domain, name) {
  const res = await fetch(siteSearch(domain, name));
  const re = new RegExp(`https://www\\.${domain.replace('.', '\\.')}/[^"'&<>\\s#%]+`, 'g');
  return res.ok ? [...new Set((await res.text()).match(re))] : [];
}

async function showWiki(box, name) {
  const status = el('p', 'Memuat ringkasan dari Wikipedia…');
  box.append(status);
  const wiki = await chrome.runtime.sendMessage({ wiki: name });
  if (!wiki) return void (status.textContent = 'Ringkasan tidak ditemukan di Wikipedia. Coba tautan di atas.');
  status.replaceWith(el('a', `${wiki.label} — ${wiki.title} (Wikipedia)`, { href: wiki.url }), table(wiki.rows));
}

async function showStb(box, name) {
  const status = el('p', 'Mencari model di database ophub…');
  box.append(status);
  const boxes = await chrome.runtime.sendMessage({ stb: name });
  if (!boxes?.length) return void (status.textContent = 'Model belum ada di database ophub. Coba tautan di atas.');

  status.remove();
  const list = s => s.replaceAll(',', ', ');
  for (const d of boxes) {
    const hw = [['SoC', d.soc.toUpperCase()], ['CPU · GPU', d.chip], ['Hardware', list(d.desc)], ['Kontributor', list(d.by)]];
    box.append(
      el('h2', d.model.replaceAll(',', ' / ')),
      table(hw.filter(([, v]) => v && v !== 'NA')),
      el('p', 'Image tersedia (termudah dulu):'),
      table(d.images.map(i => [el('a', i.name, { href: i.url }), `${i.ease} · ${i.note}`])),
    );
  }
}

main();
