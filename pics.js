// Exercise pictures, kept on this phone in IndexedDB so that they do not fill the log's own storage.
// `pics` holds them all in memory as data: URLs, keyed by exercise id.

export const pics = new Map();
const MAX_CHARS = 600_000;
const SIDE = 640;

export const okPic = p => typeof p === 'string' && p.length <= MAX_CHARS && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(p);

let opening;
const open = () =>
  (opening ??= new Promise((done, fail) => {
    const r = indexedDB.open('gymlog', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('pics');
    r.onsuccess = () => done(r.result);
    r.onerror = () => fail(r.error);
  }).catch(e => {
    opening = undefined;
    throw e;
  }));

const run = async (mode, act) => {
  const t = (await open()).transaction('pics', mode);
  act(t.objectStore('pics'));
  return new Promise((done, fail) => {
    t.oncomplete = done;
    t.onabort = t.onerror = () => fail(t.error);
  });
};

export const loadPics = () =>
  run('readonly', s => {
    s.openCursor().onsuccess = e => {
      const c = e.target.result;
      if (!c) return;
      if (okPic(c.value)) pics.set(c.key, c.value);
      c.continue();
    };
  });

/** Stores a picture, or removes it when `pic` is empty. */
export async function setPic(id, pic) {
  await run('readwrite', s => (pic ? s.put(pic, id) : s.delete(id)));
  if (pic) pics.set(id, pic);
  else pics.delete(id);
}

/** Adds a backup's pictures for exercises in `ex` that have none. Returns how many were added. */
export async function mergePics(from, ex) {
  if (from === null || typeof from !== 'object') return 0;
  const add = Object.entries(from).filter(([id, p]) => Object.hasOwn(ex, id) && !ex[id].gone && !pics.has(id) && okPic(p));
  await run('readwrite', s => add.forEach(([id, p]) => s.put(p, id)));
  for (const [id, p] of add) pics.set(id, p);
  return add.length;
}

/** Shrinks a photo the user picked to a small JPEG. */
export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const pic = c.toDataURL('image/jpeg', 0.82);
    if (!okPic(pic)) throw 0;
    return pic;
  } catch {
    throw new Error('That picture could not be opened. Try another one.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
