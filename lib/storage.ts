import type { ColMap } from './csv';
export interface SavedFile { id: string; name: string; text: string; map: ColMap; branch?: string }
const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open('cafesync-insight', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
export async function loadFiles(): Promise<SavedFile[]> {
  const db = await open();
  return new Promise((res, rej) => { const q = db.transaction('files').objectStore('files').getAll(); q.onsuccess = () => { db.close(); res(q.result); }; q.onerror = () => rej(q.error); });
}
export async function saveFiles(files: SavedFile[]): Promise<void> {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction('files', 'readwrite'), s = tx.objectStore('files');
    s.clear(); files.forEach(f => s.put(f));
    tx.oncomplete = () => { db.close(); res(); }; tx.onabort = () => rej(tx.error);
  });
}
export async function readFile(f: File): Promise<string> {
  const b = new Uint8Array(await f.arrayBuffer());
  if (b[0] === 0x50 && b[1] === 0x4b || b[0] === 0xd0 && b[1] === 0xcf) throw new Error(`${f.name} adalah file Excel. Buka di Excel atau Google Sheets, lalu simpan atau unduh sebagai CSV.`);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
