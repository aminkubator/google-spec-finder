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
  if (!query || !document.getElementById('search')) return;
  const hit = detect(query) ?? await askAi(query);
  if (!hit) return;
  let wait; // measuring the page takes ~15 ms, so only after resizing stops
  addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => shown && place(shown), 200); });
  await show(hit, query);
}

// Where the box goes: top of Google's right column (its ads move down); without one, into the empty
// space right of the results on wide screens; otherwise above the results.
let shown;
function place(host) {
  shown = host;
  const rhs = document.getElementById('rhs');
  const rcnt = document.getElementById('rcnt');
  const left = rcnt && contentRight(rcnt) + 32;
  const room = left && innerWidth - left - 24;
  if (!rhs && room >= 380) {
    host.style.cssText = `position:absolute;left:${left + scrollX}px;top:${rcnt.getBoundingClientRect().top + scrollY}px;width:${Math.min(room, 560)}px`;
    return document.body.append(host);
  }
  host.style.cssText = '';
  rhs ? rhs.prepend(host) : document.getElementById('search').before(host);
}

// Right edge of what Google actually draws in #rcnt (it is a grid as wide as the page).
function contentRight(rcnt) {
  const full = rcnt.getBoundingClientRect().width - 1;
  let right = 0;
  for (const e of rcnt.querySelectorAll('*')) {
    const r = e.getBoundingClientRect();
    if (r.height && r.width && r.width < full) right = Math.max(right, r.right);
  }
  return right;
}

// query is given only on the first render, so a re-classified box is never re-classified again.
async function show(hit, query) {
  const host = el('div');
  const box = el('div', '', { className: 'box' });
  const links = el('div');
  host.attachShadow({ mode: 'closed' }).append(el('style', CSS), box);
  box.append(el('h2', `${hit.category.label.split(' (')[0]} · ${hit.name}`), links);
  for (const [label, domain] of hit.category.sources) links.append(el('a', label, { href: siteSearch(domain, hit.name) }));
  if (hit.official) links.append(el('a', `Situs resmi (${hit.official})`, { href: siteSearch(hit.official, hit.name) }));
  place(host);
  if (await showDetails(box, hit, query, host) !== 'moved') await showUpgrade(box, hit);
}

// Spec sites rarely list free slots, so this always comes from the AI, after the main specs.
async function showUpgrade(box, { name, category: { upgrade } }) {
  if (!upgrade || !await aiOn()) return;
  const status = el('p', 'Memuat info slot & upgrade…');
  box.append(el('h2', 'Slot & upgrade'), status);
  const rows = await chrome.runtime.sendMessage({ aispec: name, fields: upgrade.join(', ') });
  if (!rows) return void (status.textContent = 'Info slot tidak ditemukan.');
  status.replaceWith(el('p', 'Ringkasan AI, bisa keliru. Cek manual servis sebelum membeli part.'), table(rows));
}

// Returns 'moved' when the query turned out to be another category and was shown in a new box.
async function showDetails(box, hit, query, host) {
  const { id, fields } = hit.category;
  if (id === 'stb') return showStb(box, hit.name);
  if (id === 'pc' && CHIP_DOMAINS.includes(hit.official)) return showChip(box, hit.name, hit.official, fields);
  if (id === 'laptop' || id === 'desktop') return showChip(box, hit.name, 'notebookcheck.net', fields);
  if (!['phone', 'tablet', 'wearable'].includes(id)) return showWiki(box, hit.name, fields);
  const status = el('p', 'Memuat spek dari GSMArena…');
  box.append(status);
  const url = await findGsmUrl(hit.name).catch(() => undefined);
  const specs = url && await chrome.runtime.sendMessage({ specs: url });
  if (!specs) {
    // A brand word alone ("motorola", "xiaomi") made this a phone; GSMArena not knowing it hints it's something else.
    const other = query && await askAi(query);
    if (other && !['phone', 'tablet', 'wearable'].includes(other.category.id)) {
      host.remove();
      await show(other);
      return 'moved';
    }
    return showAi(status, hit.name, fields, 'Spek GSMArena tidak ditemukan. Coba tautan di atas.');
  }

  status.replaceWith(el('a', `${specs.name} — spek lengkap di GSMArena`, { href: url }), table(specs.rows));
  if (id !== 'wearable') await showRoms(box, specs);
}

// Only when the word lists miss, AI is set up, and the query is short enough to be a product name.
async function askAi(query) {
  if (query.split(/\s+/).length > 8 || !await aiOn()) return null;
  return fromAi(await chrome.runtime.sendMessage({ ai: query, kinds: KINDS }));
}

const aiOn = async () => Boolean((await chrome.storage.local.get('aiUrl')).aiUrl);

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
// manifest's host_permissions); others go straight to Wikipedia. notebookcheck.net is there too, for laptops.
const CHIP_DOMAINS = ['intel.com', 'amd.com', 'mediatek.com', 'qualcomm.com'];

async function showChip(box, name, domain, fields) {
  const status = el('p', `Memuat spek dari ${domain}…`);
  box.append(status);
  // Cache first, then maker links Google already shows, then one site: search. null = keep looking, false = miss.
  const ask = urls => chrome.runtime.sendMessage({ chip: name, urls });
  const chip = await ask() ?? await ask(shownLinks(domain)) ?? await ask(await siteLinks(domain, name).catch(() => []));
  if (!chip) {
    status.remove();
    return showWiki(box, name, fields);
  }
  status.replaceWith(el('a', `${chip.name} — spek di ${domain}`, { href: chip.url }), table(chip.rows));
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

async function showWiki(box, name, fields) {
  const status = el('p', 'Memuat ringkasan dari Wikipedia…');
  box.append(status);
  const wiki = await chrome.runtime.sendMessage({ wiki: name });
  if (wiki) return void status.replaceWith(el('a', `${wiki.label} — ${wiki.title} (Wikipedia)`, { href: wiki.url }), table(wiki.rows));
  return showAi(status, name, fields, 'Ringkasan tidak ditemukan di Wikipedia. Coba tautan di atas.');
}

// Last resort when no spec site has the model: the AI fills this category's template (fields).
async function showAi(status, name, fields, miss) {
  status.textContent = miss;
  if (!fields || !await aiOn()) return;
  status.textContent = 'Tidak ada di sumber spek. Meminta ringkasan ke AI…';
  const rows = await chrome.runtime.sendMessage({ aispec: name, fields: fields.join(', ') });
  if (!rows) return void (status.textContent = miss);
  status.replaceWith(el('p', 'Ringkasan AI, bisa keliru. Cek ulang di tautan di atas.'), table(rows));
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
