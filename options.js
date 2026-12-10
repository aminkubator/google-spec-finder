const form = document.querySelector('form');
const status = document.getElementById('status');

// https anywhere; plain http only for a router on this machine.
function endpoint(raw) {
  try {
    const url = new URL(raw.trim());
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if ((url.protocol === 'https:' || local) && !url.username && !url.password) return url;
  } catch {}
  return null;
}

const origin = u => `${u.protocol}//${u.hostname}/*`;

chrome.storage.local.get(['aiUrl', 'aiModel', 'aiKey']).then(saved => {
  for (const [k, v] of Object.entries(saved)) form.elements[k].value = v;
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  const url = endpoint(form.elements.aiUrl.value);
  const aiModel = form.elements.aiModel.value.trim();
  if (!url || !aiModel) return void (status.textContent = 'Isi Base URL (https, atau http://localhost) dan model.');
  // Host access only for this one endpoint, asked at save time.
  if (!await chrome.permissions.request({ origins: [origin(url)] }))
    return void (status.textContent = 'Izin akses ke endpoint ditolak.');
  await chrome.storage.local.set({ aiUrl: url.href.replace(/\/+$/, ''), aiModel, aiKey: form.elements.aiKey.value.trim() });
  status.textContent = 'Tersimpan.';
});

document.getElementById('clear').addEventListener('click', async () => {
  const { aiUrl } = await chrome.storage.local.get('aiUrl');
  await chrome.storage.local.remove(['aiUrl', 'aiModel', 'aiKey']);
  if (aiUrl) await chrome.permissions.remove({ origins: [origin(new URL(aiUrl))] }).catch(() => {});
  form.reset();
  status.textContent = 'AI dimatikan.';
});
