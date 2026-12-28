export type Field = 'menu' | 'total' | 'price' | 'qty' | 'date' | 'time' | 'cat' | 'customer' | 'trx' | 'status' | 'branch' | 'channel';
export type ColMap = Partial<Record<Field, number>>;
export interface Table { headers: string[]; rows: string[][]; map: ColMap }
export interface Row { at: number | null; hasTime: boolean; menu: string; cat: string; customer: string; trx: string; branch: string; channel: string; qty: number; total: number }

const NAMES: Record<Field, string[]> = {
  menu: ['nama menu', 'nama produk', 'nama item', 'nama barang', 'menu', 'produk', 'item', 'items', 'barang', 'product name', 'item name', 'product'],
  date: ['tanggal transaksi', 'tanggal order', 'tanggal', 'tgl', 'date', 'created at', 'waktu transaksi tanggal'],
  time: ['waktu transaksi', 'jam transaksi', 'waktu order', 'waktu', 'jam', 'pukul', 'time'],
  trx: ['no transaksi', 'nomor transaksi', 'id transaksi', 'kode transaksi', 'no nota', 'nomor nota', 'no struk', 'nomor struk', 'no order', 'order id', 'invoice', 'receipt number', 'receipt'],
  qty: ['jumlah terjual', 'jumlah produk', 'jumlah item', 'qty', 'kuantitas', 'quantity', 'item sold', 'jumlah', 'porsi', 'terjual', 'pcs'],
  total: ['total penjualan', 'penjualan bersih', 'net sales', 'total pendapatan', 'total harga', 'harga total', 'subtotal', 'sub total', 'omzet', 'pendapatan', 'penjualan kotor', 'gross sales', 'total', 'amount', 'sales'],
  price: ['harga satuan', 'harga jual', 'harga', 'unit price', 'price'],
  cat: ['kategori', 'nama kategori', 'category', 'jenis', 'kelompok'],
  customer: ['nama pelanggan', 'pelanggan', 'customer', 'customer name', 'pembeli', 'konsumen'],
  branch: ['nama outlet', 'outlet', 'nama cabang', 'cabang', 'nama toko', 'store', 'location'],
  channel: ['kanal', 'kanal penjualan', 'sales channel', 'channel', 'jenis order', 'jenis pesanan', 'tipe order', 'tipe pesanan', 'tipe penjualan', 'order type', 'sales type', 'platform'],
  status: ['status', 'status transaksi', 'event type'],
};
const FIELDS = Object.keys(NAMES) as Field[];
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function detect(headers: string[]): ColMap {
  const h = headers.map(norm), used = new Set<number>(), map: ColMap = {};
  // Nama persis didahulukan untuk semua kolom, supaya "total item" tidak merebut tempat "total".
  for (const exact of [true, false]) for (const f of FIELDS) {
    if (map[f] !== undefined) continue;
    for (const n of NAMES[f]) {
      const i = h.findIndex((c, j) => !used.has(j) && (exact ? c === n : ` ${c} `.includes(` ${n} `)));
      if (i >= 0) { map[f] = i; used.add(i); break; }
    }
  }
  return map;
}
export const usable = (m: ColMap) => m.menu !== undefined && (m.total !== undefined || m.price !== undefined);

function split(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  const end = () => { row.push(cell.trim()); cell = ''; if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') end();
    else if (c !== '\r') cell += c;
  }
  end();
  return rows;
}

/** Baca CSV dari aplikasi kasir apa pun: pemisah , ; tab |, dan boleh ada judul laporan di atas tabel. */
export function readTable(text: string): Table {
  text = text.replace(/^\uFEFF/, '').replace(/^sep=.\r?\n/i, '');
  const best = [',', ';', '\t', '|'].map(sep => {
    const head = split(text.slice(0, 20000), sep).slice(0, 20);
    const score = head.map(r => { const m = detect(r); return Object.keys(m).length + (usable(m) ? 5 : 0); });
    const at = score.indexOf(Math.max(...score));
    return { sep, at, score: score[at] ?? 0, width: Math.max(0, ...head.map(r => r.length)) };
  }).sort((a, b) => b.score - a.score || b.width - a.width)[0];
  const all = split(text, best.sep);
  if (all.length < 2 || best.width < 2) throw new Error('File ini tidak berisi tabel. Pastikan yang dipilih adalah laporan penjualan CSV.');
  const at = best.score > 0 ? best.at : 0;
  return { headers: all[at], rows: all.slice(at + 1), map: detect(all[at]) };
}

/** "Rp 28.000", "28,000", "28.000,50", "(5.000)" menjadi angka. */
export function parseMoney(v: string): number {
  const neg = /^\s*\(.*\)\s*$|-\s*(rp)?\s*\d/i.test(v);
  const s = v.replace(/^\D+/, '').replace(/[^\d.,]/g, '');
  const i = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  let n: number;
  if (i < 0) n = Number(s) || 0;
  else {
    const int = s.slice(0, i).replace(/[.,]/g, ''), dec = s.slice(i + 1);
    n = Number(dec.length === 3 ? int + dec : `${int || 0}.${dec || 0}`) || 0;
  }
  return neg ? -n : n;
}

const MONTH: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, ags: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
export function parseDate(date: string, time = '', monthFirst = false): { at: number; hasTime: boolean } | null {
  let y: number, m: number, d: number;
  let x = date.match(/(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/);
  if (x) [y, m, d] = [+x[1], +x[2] - 1, +x[3]];
  else if ((x = date.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/))) { const [a, b] = [+x[1], +x[2]]; [d, m, y] = monthFirst ? [b, a - 1, +x[3]] : [a, b - 1, +x[3]]; }
  else if ((x = date.match(/(\d{1,2})[\s-]+([a-z]+)[\s-]+(\d{4}|\d{2})(?!\d)/i))) [d, m, y] = [+x[1], MONTH[x[2].slice(0, 3).toLowerCase()] ?? -1, +x[3]];
  else return null;
  if (y < 100) y += 2000;
  const t = (time || date.replace(x[0], ' ')).match(/(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([ap]m)?/i);
  let h = t ? +t[1] : 12;
  if (t?.[3]) h = (h % 12) + (t[3].toLowerCase() === 'pm' ? 12 : 0);
  const r = new Date(y, m, d, h, t ? +t[2] : 0);
  return m >= 0 && h < 24 && r.getMonth() === m && r.getDate() === d ? { at: r.getTime(), hasTime: !!t } : null;
}

export function toRows({ rows, map }: Table): { rows: Row[]; skipped: number } {
  const get = (r: string[], f: Field) => (map[f] === undefined ? '' : r[map[f]!] ?? '');
  // 06/25/2026 hanya masuk akal sebagai bulan/hari. Selain itu dibaca hari/bulan seperti kebiasaan di Indonesia.
  const parts = rows.map(r => get(r, 'date').match(/^\D*(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/)).filter(Boolean) as RegExpMatchArray[];
  const monthFirst = parts.some(p => +p[2] > 12) && !parts.some(p => +p[1] > 12);
  // "2.000" di semua baris jumlah berarti 2 porsi, bukan dua ribu.
  const q = rows.map(r => get(r, 'qty')).filter(Boolean);
  const qtyDec = q.length > 0 && q.every(v => /^\d+[.,]000$/.test(v));
  const qtyOf = (r: string[]) => (map.qty === undefined ? 1 : parseMoney(qtyDec ? get(r, 'qty').slice(0, -4) : get(r, 'qty')));

  // Sebagian aplikasi mengulang total nota di tiap baris item; memakainya akan menggandakan omzet.
  let perReceipt = false;
  if (map.trx !== undefined && map.total !== undefined && map.price !== undefined) {
    const g = new Map<string, string[][]>();
    rows.forEach(r => { const k = get(r, 'trx'); if (k) g.set(k, [...(g.get(k) ?? []), r]); });
    const multi = [...g.values()].filter(x => x.length > 1);
    const same = multi.filter(x => x.every(r => get(r, 'total') === get(x[0], 'total')) && x.some(r => Math.abs(parseMoney(get(r, 'total')) - parseMoney(get(r, 'price')) * qtyOf(r)) > 1));
    perReceipt = multi.length > 0 && same.length / multi.length > 0.8;
  }
  const out: Row[] = [];
  let skipped = 0;
  // Nomor nota sering hanya ditulis di baris pertama tiap nota.
  let last: { trx: string; date: string; time: string } | null = null;
  for (const r of rows) {
    const menu = get(r, 'menu'), qty = qtyOf(r);
    let trx = get(r, 'trx'), date = get(r, 'date'), time = get(r, 'time');
    if (trx || date) last = { trx, date, time };
    else if (last && map.date !== undefined && menu) ({ trx, date, time } = last);
    const total = map.total !== undefined && !perReceipt ? parseMoney(get(r, 'total')) : parseMoney(get(r, 'price')) * qty;
    const t = map.date === undefined ? null : parseDate(date, time, monthFirst);
    if (!menu || /^(grand\s*)?(sub)?\s*total\b/i.test(menu) || qty <= 0 || total < 0 || (map.date !== undefined && !t) || /batal|void|cancel|refund|gagal/i.test(get(r, 'status'))) { skipped++; continue; }
    const clean = (s: string) => (/^[-–—]?$/.test(s) ? '' : s);
    out.push({ at: t?.at ?? null, hasTime: t?.hasTime ?? false, menu, cat: clean(get(r, 'cat')), customer: clean(get(r, 'customer')), trx: clean(trx), branch: clean(get(r, 'branch')), channel: clean(get(r, 'channel')), qty, total });
  }
  return { rows: out, skipped };
}

/** Gabung beberapa file. Baris yang sama di dua file (periode tumpang tindih) dihitung sekali; baris kembar dalam satu file tetap dihitung. */
export function mergeRows(files: Row[][]): Row[] {
  if (files.length < 2) return files[0] ?? [];
  const seen = new Map<string, number>(), out: Row[] = [];
  for (const rows of files) {
    const here = new Map<string, number>();
    for (const r of rows) {
      // Tanpa tanggal, dua periode berbeda tidak bisa dibedakan, jadi selalu dijumlahkan.
      if (r.at === null) { out.push(r); continue; }
      const k = [r.branch, r.at, r.trx, r.customer, r.menu, r.qty, r.total].join('|'), n = (here.get(k) ?? 0) + 1;
      here.set(k, n);
      if (n > (seen.get(k) ?? 0)) { seen.set(k, n); out.push(r); }
    }
  }
  return out;
}
