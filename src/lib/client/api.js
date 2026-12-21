// All browser requests are same-origin. No Cloudflare credentials are bundled.
export async function request(path, method = 'GET', data, user = '') {
  const headers = { 'X-ListenLab': '1', 'X-ListenLab-User': user || '' };
  let body;
  if (data instanceof File) {
    headers['Content-Type'] = data.type || 'application/octet-stream';
    headers['X-Audio-Name'] = encodeURIComponent(data.name);
    body = data;
  } else if (data !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(data);
  }
  let response;
  try {
    response = await fetch('/api' + path, {
      method, headers, body, credentials: 'same-origin', cache: 'no-store',
      signal: AbortSignal.timeout(90000)
    });
  } catch {
    throw new Error('Koneksi terputus. Periksa jaringan lalu coba lagi.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.message || 'API ListenLab belum bisa diakses. Periksa layanan lalu coba lagi.');
    error.status = response.status;
    throw error;
  }
  return result;
}

// One key per attempt prevents unrelated tabs from overwriting a pending result.
export function outbox() {
  const prefix = id => 'listenlab.pending.' + id + '.';
  const memory = new Map();
  function remove(user, id) {
    const key = prefix(user) + id;
    memory.delete(key);
    try { localStorage.removeItem(key); } catch {}
  }
  function put(user, attempt) {
    const key = prefix(user) + attempt.id;
    try {
      localStorage.setItem(key, JSON.stringify(attempt));
      memory.delete(key);
      return true;
    } catch {
      memory.set(key, attempt);
      return false;
    }
  }
  function list(user) {
    if (!user) return [];
    const entries = new Map(memory);
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith(prefix(user))) {
          try {
            const value = JSON.parse(localStorage.getItem(key));
            if (value && prefix(user) + value.id === key) entries.set(key, value);
          } catch {}
        }
      }
    } catch {}
    return [...entries].filter(([key]) => key.startsWith(prefix(user))).map(([,v])=>v)
      .sort((a,b) => a.id.localeCompare(b.id));
  }
  return { list, put, remove, get unsaved() { return memory.size > 0; } };
}

// Offline drafts retain the selected File in IndexedDB. D1 remains authoritative.
export async function draftStore(key, op = 'get', value) {
  const open = indexedDB.open('listenlab-drafts', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('drafts');
  const db = await new Promise((resolve, reject) => {
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const readOnly = op === 'get' || op === 'getAllKeys';
      const tx = db.transaction('drafts', readOnly ? 'readonly' : 'readwrite');
      const store = tx.objectStore('drafts');
      let req;
      if (op === 'getAllKeys') req = store.getAllKeys();
      else if (op === 'put') req = store.put(value, key);
      else req = store[op](key);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
