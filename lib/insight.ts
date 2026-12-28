import type { Row } from './csv';

export const rp = (n: number) => (n < 0 ? '-' : '') + 'Rp' + Math.abs(Math.round(n)).toLocaleString('id-ID');
export const short = (n: number) => n >= 1e9 ? `Rp${(n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M` : n >= 1e6 ? `Rp${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt` : n >= 1e4 ? `Rp${Math.round(n / 1e3)} rb` : rp(n);
export const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export const fmtDate = (t: number, year = true) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) });
export const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);
export const addDays = (t: number, n: number) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const dayDiff = (a: number, b: number) => Math.round((startOfDay(b) - startOfDay(a)) / 864e5);
const hh = (h: number) => String(h % 24).padStart(2, '0') + '.00';
const pct = (x: number) => `${Math.round(x * 100)}%`;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
const list = (a: string[]) => (a.length < 2 ? a[0] ?? '' : `${a.slice(0, -1).join(', ')} dan ${a.at(-1)}`);

export interface Item { name: string; cat: string; qty: number; revenue: number; price: number }
export interface Insight { id: string; kind: 'peluang' | 'waspada' | 'bagus'; title: string; detail: string; action: string }
export interface Analysis {
  revenue: number; qty: number; from: number | null; to: number | null; span: number;
  /** null bila data tidak cukup untuk mengenali satu nota. */
  receipts: number | null; avg: number | null;
  items: Item[]; cats: { name: string; revenue: number }[];
  trend: { label: string; value: number }[]; unit: 'hari' | 'minggu' | 'bulan';
  heat: { hours: number[]; cells: number[][]; max: number } | null;
  insights: Insight[]; note: string;
}

export function itemsOf(rows: Row[]): Item[] {
  const m = new Map<string, Item>();
  for (const r of rows) {
    const k = r.menu.toLowerCase(), i = m.get(k) ?? { name: r.menu, cat: r.cat, qty: 0, revenue: 0, price: 0 };
    i.qty += r.qty; i.revenue += r.total; m.set(k, i);
  }
  return [...m.values()].map(i => ({ ...i, price: i.revenue / i.qty })).sort((a, b) => b.revenue - a.revenue);
}

/** Satu nota = nomor nota, atau jam + pelanggan yang sama. */
export const noteKey = (r: Row) => r.branch + '|' + (r.trx ? `${r.at === null ? '' : startOfDay(r.at)}|${r.trx}` : `${r.at}|${r.customer}`);

export function analyze(rows: Row[]): Analysis {
  const sum = (rs: Row[]) => rs.reduce((s, r) => s + r.total, 0);
  const revenue = sum(rows), qty = rows.reduce((s, r) => s + r.qty, 0), items = itemsOf(rows);
  const dated = rows.filter(r => r.at !== null) as (Row & { at: number })[];
  let from: number | null = null, to: number | null = null;
  for (const r of dated) { if (from === null || r.at < from) from = r.at; if (to === null || r.at > to) to = r.at; }
  const span = from === null ? 0 : dayDiff(from, to!) + 1;

  const catM = new Map<string, number>();
  rows.forEach(r => r.cat && catM.set(r.cat, (catM.get(r.cat) ?? 0) + r.total));
  const cats = [...catM].map(([name, revenue]) => ({ name, revenue })).sort((a, b) => b.revenue - a.revenue);

  // Satu nota = nomor nota, atau jam + pelanggan yang sama. Laporan rekap harian tidak punya keduanya.
  const groups = new Map<string, Row[]>();
  let known = rows.length > 0;
  for (const r of rows) {
    if (!r.trx && !r.hasTime) { known = false; break; }
    const k = noteKey(r);
    const g = groups.get(k); if (g) g.push(r); else groups.set(k, [r]);
  }
  const notes = known ? [...groups.values()] : [];
  const receipts = known ? notes.length : null;

  // Tren
  const byDay = new Map<number, number>();
  dated.forEach(r => { const d = startOfDay(r.at); byDay.set(d, (byDay.get(d) ?? 0) + r.total); });
  const unit = span <= 62 ? 'hari' : span <= 300 ? 'minggu' : 'bulan';
  const trend: Analysis['trend'] = [];
  if (from !== null) {
    const end = startOfDay(to!);
    for (let t = startOfDay(from); t <= end;) {
      const d = new Date(t);
      const next = unit === 'hari' ? addDays(t, 1) : unit === 'minggu' ? addDays(t, 7) : new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
      let value = 0;
      for (let x = t; x < next; x = addDays(x, 1)) value += byDay.get(x) ?? 0;
      const last = Math.min(addDays(next, -1), end);
      trend.push({ value, label: unit === 'hari' ? `${DAYS[d.getDay()]}, ${fmtDate(t)}` : unit === 'minggu' ? `${fmtDate(t, false)} – ${fmtDate(last)}` : d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) });
      t = next;
    }
  }

  // Hari x jam
  const timed = dated.filter(r => r.hasTime), hourRev: number[] = Array(24).fill(0);
  let heat: Analysis['heat'] = null;
  if (timed.length > dated.length / 2) {
    const c: number[][] = DAYS.map(() => Array(24).fill(0));
    timed.forEach(r => { const d = new Date(r.at); c[d.getDay()][d.getHours()] += r.total; hourRev[d.getHours()] += r.total; });
    const on = hourRev.map((v, h) => (v > 0 ? h : -1)).filter(h => h >= 0);
    const hours = Array.from({ length: on.at(-1)! - on[0] + 1 }, (_, i) => on[0] + i);
    const cells = c.map(row => hours.map(h => row[h]));
    heat = { hours, cells, max: Math.max(...cells.flat()) };
  }

  const out: (Insight & { score: number })[] = [];
  const add = (score: number, i: Insight) => out.push({ ...i, score });
  const enough = rows.length >= 50;

  // 1. Tren dua periode sama panjang, kelipatan 7 hari supaya akhir pekan tidak memengaruhi.
  const n = [84, 56, 28, 14, 7].find(x => x * 2 <= span);
  if (n) {
    const cut = addDays(startOfDay(to!), 1 - n), start = addDays(cut, -n);
    const now = dated.filter(r => r.at >= cut), prev = dated.filter(r => r.at >= start && r.at < cut);
    const a = sum(now), b = sum(prev), ch = b ? (a - b) / b : 0;
    if (Math.abs(ch) >= 0.05) {
      const old = new Map(itemsOf(prev).map(i => [i.name.toLowerCase(), i.revenue])), cur = new Map(itemsOf(now).map(i => [i.name.toLowerCase(), i.revenue]));
      const moved = items.map(i => ({ name: i.name, d: (cur.get(i.name.toLowerCase()) ?? 0) - (old.get(i.name.toLowerCase()) ?? 0) })).sort((x, y) => (ch < 0 ? x.d - y.d : y.d - x.d)).filter(x => Math.sign(x.d) === Math.sign(ch)).slice(0, 2);
      const why = moved.length ? ` Perubahan terbesar dari ${list(moved.map(x => `${x.name} (${x.d > 0 ? '+' : ''}${rp(x.d)})`))}.` : '';
      add(ch < 0 ? 100 : 60, {
        id: 'tren', kind: ch < 0 ? 'waspada' : 'bagus', title: `Omzet ${ch < 0 ? 'turun' : 'naik'} ${pct(Math.abs(ch))} dalam ${n} hari terakhir`,
        detail: `${rp(a)}, dibanding ${rp(b)} pada ${n} hari sebelumnya.${why}`,
        action: ch < 0 ? `Mulai dari ${moved[0]?.name ?? 'menu utama'}: cek apakah sempat kosong, berubah rasa, atau berubah harga.` : `Pastikan stok ${list(moved.map(x => x.name)) || 'menu utama'} aman, lalu ulangi hal yang Anda lakukan di periode ini.`,
      });
    }
  }

  // 2-3. Jam ramai dan sepi
  if (heat && enough && heat.hours.length >= 5) {
    const all = hourRev.reduce((s, v) => s + v, 0), hs = heat.hours;
    const win = (len: number) => hs.slice(0, hs.length - len + 1).map(h => ({ h, v: hourRev.slice(h, h + len).reduce((s, v) => s + v, 0) }));
    const top = win(3).sort((a, b) => b.v - a.v)[0], low = win(2).sort((a, b) => a.v - b.v)[0];
    if (top.v / all >= (3 / hs.length) * 1.2) add(80, {
      id: 'ramai', kind: 'peluang', title: `${pct(top.v / all)} omzet datang jam ${hh(top.h)}–${hh(top.h + 3)}`,
      detail: `Tiga jam itu menghasilkan ${rp(top.v)} dari total ${rp(all)}.`, action: `Siapkan bahan dan tambah orang sebelum jam ${hh(top.h)}. Hindari istirahat bergantian di jam ini.`,
    });
    if (low.v / all <= (2 / hs.length) * 0.6) add(50, {
      id: 'sepi', kind: 'peluang', title: `Jam ${hh(low.h)}–${hh(low.h + 2)} paling sepi`,
      detail: `Hanya ${pct(low.v / all)} omzet dari dua jam itu.`, action: 'Coba paket hemat khusus jam itu selama dua minggu, atau kurangi orang jaga bila biayanya lebih besar dari omzetnya.',
    });
  }

  // 4. Hari
  const wk = DAYS.map((name, i) => { const v = [...byDay].filter(([t]) => new Date(t).getDay() === i).map(([, x]) => x); return { name, n: v.length, avg: v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0 }; }).filter(d => d.n >= 2);
  if (wk.length >= 5) {
    const s = [...wk].sort((a, b) => b.avg - a.avg), hi = s[0], lo = s.at(-1)!;
    if (hi.avg / lo.avg >= 1.2) add(70, {
      id: 'hari', kind: 'peluang', title: `${lo.name} paling lemah, ${hi.name} paling kuat`,
      detail: `Rata-rata ${lo.name} ${rp(lo.avg)}, sedangkan ${hi.name} ${rp(hi.avg)}.`, action: `Taruh promo di ${lo.name}, bukan di ${hi.name} yang sudah ramai. Belanja bahan segar menjelang ${hi.name}.`,
    });
  }

  // 5-7. Menu
  if (items.length >= 6 && enough) {
    let acc = 0, k = 0;
    while (acc < revenue / 2) acc += items[k++].revenue;
    if (k / items.length <= 0.35) add(75, {
      id: 'andalan', kind: 'waspada', title: `Setengah omzet bergantung pada ${k} dari ${items.length} menu`,
      detail: `${list(items.slice(0, Math.min(k, 4)).map(i => i.name))}${k > 4 ? ' dan lainnya' : ''} menghasilkan ${rp(acc)}.`, action: 'Jangan sampai bahan menu ini kosong. Siapkan pemasok cadangan.',
    });
    const mq = median(items.map(i => i.qty)), mp = median(items.map(i => i.price));
    const slow = items.filter(i => i.qty < mq * 0.5 && i.revenue < median(items.map(x => x.revenue))).sort((a, b) => a.qty - b.qty);
    if (slow.length) add(65, {
      id: 'lambat', kind: 'waspada', title: `${slow.length} menu jarang dipesan`,
      detail: `${list(slow.slice(0, 3).map(i => `${i.name} (${i.qty} porsi)`))}. Menu lain umumnya terjual ${Math.round(mq)} porsi.`, action: 'Hapus dari daftar, atau ganti nama dan fotonya lalu beri waktu satu bulan. Bahan yang hanya dipakai menu ini rawan terbuang.',
    });
    const gem = items.filter(i => i.price >= mp * 1.2 && i.qty < mq && !slow.includes(i)).sort((a, b) => b.price - a.price)[0];
    if (gem) add(55, {
      id: 'tersembunyi', kind: 'peluang', title: `${gem.name} bernilai tinggi tetapi kurang dilirik`,
      detail: `Harganya sekitar ${rp(gem.price)}, terjual ${gem.qty} porsi. Menu lain umumnya ${rp(mp)} dan ${Math.round(mq)} porsi.`, action: `Pindahkan ke bagian atas daftar menu dan minta kasir menawarkannya. Tambahan 10 porsi berarti sekitar ${rp(gem.price * 10)}.`,
    });
    const cheap = items.filter(i => i.price <= mp && i.price >= 5000).sort((a, b) => b.qty - a.qty)[0];
    if (cheap && cheap.qty >= mq * 1.2) add(58, {
      id: 'harga', kind: 'peluang', title: `${cheap.name} laris dengan harga di bawah menu lain`,
      detail: `Terjual ${cheap.qty} porsi, sekitar ${rp(cheap.price)} per porsi.`, action: `Uji kenaikan Rp1.000. Kalau jumlah terjual tetap sama, tambahannya sekitar ${rp(cheap.qty * 1000)} untuk periode sepanjang ini.`,
    });
  }

  // 8-9. Isi nota
  if (notes.length >= 50) {
    const sets = notes.map(g => [...new Set(g.map(r => r.menu))].sort());
    const cnt = new Map<string, number>(), pair = new Map<string, number>();
    for (const s of sets) {
      s.forEach(x => cnt.set(x, (cnt.get(x) ?? 0) + 1));
      if (s.length <= 15) for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) { const p = s[i] + '\u0000' + s[j]; pair.set(p, (pair.get(p) ?? 0) + 1); }
    }
    // Ada ratusan pasangan, jadi hanya terima yang jauh di atas kebetulan (3 simpangan baku).
    const best = [...pair].map(([p, c]) => { const [a, b] = p.split('\u0000'), e = (cnt.get(a)! * cnt.get(b)!) / notes.length; return { a, b, c, e, z: (c - e) / Math.sqrt(e) }; })
      .filter(p => p.c >= Math.max(5, notes.length * 0.01) && p.c >= p.e * 1.5 && p.z >= 3).sort((x, y) => y.c - x.c)[0];
    if (best) add(85, {
      id: 'paket', kind: 'peluang', title: `${best.a} sering dibeli bersama ${best.b}`,
      detail: `Muncul bersama di ${best.c} nota, ${(best.c / best.e).toLocaleString('id-ID', { maximumFractionDigits: 1 })} kali lebih sering dari perkiraan kebetulan.`, action: 'Jadikan satu paket dengan potongan kecil, dan tawarkan pasangannya setiap kali salah satu dipesan.',
    });
    const single = notes.filter(g => g.reduce((s, r) => s + r.qty, 0) === 1).length;
    if (single / notes.length >= 0.35) {
      const extra = median(items.map(i => i.price)) * Math.round(single / 10);
      add(78, {
        id: 'satuan', kind: 'peluang', title: `${pct(single / notes.length)} pembeli hanya mengambil satu item`,
        detail: `${single} dari ${notes.length} nota berisi satu porsi saja.`, action: `Biasakan kasir menawarkan satu pelengkap. Kalau 1 dari 10 pembeli itu menambah satu menu, omzet naik sekitar ${rp(extra)}.`,
      });
    }
  }

  // 10. Pelanggan bernama
  if (known && to !== null && span >= 28) {
    const c = new Map<string, { n: number; last: number; total: number }>();
    notes.forEach(g => { const r = g[0]; if (!r.customer || r.at === null) return; const x = c.get(r.customer) ?? { n: 0, last: 0, total: 0 }; x.n++; x.last = Math.max(x.last, r.at); x.total += sum(g); c.set(r.customer, x); });
    const gone = [...c].filter(([, x]) => x.n >= 3 && dayDiff(x.last, to!) >= 14).sort((a, b) => b[1].total - a[1].total);
    if (c.size >= 5 && gone.length) add(72, {
      id: 'hilang', kind: 'waspada', title: `${gone.length} pelanggan tetap sudah 2 minggu tidak datang`,
      detail: `${list(gone.slice(0, 3).map(([k, x]) => `${k} (${x.n} kali, terakhir ${fmtDate(x.last, false)})`))}.`, action: 'Kirim pesan pribadi, misalnya menu baru atau potongan untuk kunjungan berikutnya.',
    });
  }

  // 11. Hari yang anjlok
  const odd = [...byDay].map(([t, v]) => { const d = wk.find(w => w.name === DAYS[new Date(t).getDay()]); return { t, v, avg: d && d.n >= 4 ? d.avg : 0 }; })
    .filter(x => x.avg && x.v < x.avg * 0.4 && x.t !== startOfDay(to!) && x.t !== startOfDay(from!)).sort((a, b) => b.t - a.t);
  if (odd.length) add(45, {
    id: 'anjlok', kind: 'waspada', title: `${odd.length === 1 ? 'Satu hari' : `${odd.length} hari`} jauh di bawah biasanya`,
    detail: `${list(odd.slice(0, 3).map(x => `${DAYS[new Date(x.t).getDay()]} ${fmtDate(x.t, false)} (${rp(x.v)}, biasanya ${rp(x.avg)})`))}.`, action: 'Ingat apa yang terjadi: hujan, tutup lebih awal, bahan habis, atau transaksi yang tidak dicatat.',
  });

  const note = from === null ? 'File ini tidak punya kolom tanggal, jadi tren dan jam ramai tidak bisa dihitung.'
    : span < 14 || rows.length < 100 ? `Datanya baru ${span} hari dan ${rows.length} baris. Anggap ini petunjuk awal, lalu tambah file agar lebih akurat.` : '';
  return { revenue, qty, from, to, span, receipts, avg: receipts ? revenue / receipts : null, items, cats, trend, unit, heat, note, insights: out.sort((a, b) => b.score - a.score).map(({ score, ...i }) => i) };
}

export const monthOf = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
export const monthName = (t: number) => new Date(t).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
export const monthsIn = (rows: Row[]) => [...new Set(rows.filter(r => r.at !== null).map(r => monthOf(r.at!)))].sort((a, b) => b - a);

export interface Comparison {
  now: number; prev: number; note: string;
  lines: { label: string; now: number; prev: number; money: boolean }[];
  up: { name: string; diff: number }[]; down: { name: string; diff: number }[];
}
/** Bandingkan satu bulan dengan bulan sebelumnya pada rentang tanggal yang sama. */
export function compareMonths(rows: Row[], now: number): Comparison | null {
  const d = new Date(now), prev = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
  const at = (m: number) => rows.filter(r => r.at !== null && monthOf(r.at) === m);
  let a = at(now), b = at(prev);
  if (!a.length || !b.length) return null;
  const days = (rs: Row[]) => rs.map(r => new Date(r.at!).getDate()), size = (m: number) => { const x = new Date(m); return new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); };
  const ends = rows.reduce((m, r) => Math.max(m, r.at ?? 0), 0), begins = rows.reduce((m, r) => Math.min(m, r.at ?? Infinity), Infinity);
  // Hanya ujung data yang mungkin terpotong; hari tanpa penjualan di tengah tetap dihitung.
  const hi = monthOf(ends) === now ? new Date(ends).getDate() : 31, lo = monthOf(begins) === prev ? new Date(begins).getDate() : 1;
  const cutHi = hi < size(now), cut = cutHi || lo > 1;
  if (cut) { const keep = (r: Row) => { const x = new Date(r.at!).getDate(); return x >= lo && (!cutHi || x <= hi); }; a = a.filter(keep); b = b.filter(keep); }
  if (!a.length || !b.length || !days(a).length) return null;
  const A = analyze(a), B = analyze(b), old = new Map(B.items.map(i => [i.name.toLowerCase(), i.revenue]));
  const diff = A.items.map(i => { const k = i.name.toLowerCase(), v = old.get(k) ?? 0; old.delete(k); return { name: i.name, diff: i.revenue - v }; })
    .concat(B.items.filter(i => old.has(i.name.toLowerCase())).map(i => ({ name: i.name, diff: -i.revenue }))).sort((x, y) => y.diff - x.diff);
  return {
    now, prev, note: cut ? `Dihitung dari tanggal ${lo} sampai ${cutHi ? hi : 'akhir bulan'} di kedua bulan, karena datanya belum sebulan penuh.` : '',
    lines: [{ label: 'Omzet', now: A.revenue, prev: B.revenue, money: true }, ...(A.receipts && B.receipts ? [{ label: 'Transaksi', now: A.receipts, prev: B.receipts, money: false }, { label: 'Rata-rata nota', now: A.avg!, prev: B.avg!, money: true }] : []), { label: 'Porsi terjual', now: A.qty, prev: B.qty, money: false }],
    up: diff.filter(x => x.diff > 0).slice(0, 3), down: diff.filter(x => x.diff < 0).slice(-3).reverse(),
  };
}

export function byBranch(rows: Row[]) {
  const m = new Map<string, Row[]>();
  rows.forEach(r => { const g = m.get(r.branch); if (g) g.push(r); else m.set(r.branch, [r]); });
  return [...m].map(([name, rs]) => { const a = analyze(rs); return { name: name || 'Tanpa nama cabang', revenue: a.revenue, receipts: a.receipts, avg: a.avg, top: a.items[0]?.name ?? '' }; }).sort((a, b) => b.revenue - a.revenue);
}

export function shareText(a: Analysis): string {
  return ['*Laporan penjualan*', ...(a.from !== null ? [`${fmtDate(a.from)} – ${fmtDate(a.to!)}`] : []), '', `Omzet: *${rp(a.revenue)}*`,
    ...(a.receipts ? [`Transaksi: ${a.receipts.toLocaleString('id-ID')} (rata-rata ${rp(a.avg!)})`] : []), `Porsi terjual: ${a.qty.toLocaleString('id-ID')}`,
    '', '*Menu teratas*', ...a.items.slice(0, 5).map((i, n) => `${n + 1}. ${i.name}: ${rp(i.revenue)}`),
    ...(a.insights.length ? ['', '*Yang perlu dilakukan*', ...a.insights.slice(0, 4).flatMap((i, n) => [`${n + 1}. *${i.title}*`, i.action])] : [])].join('\n');
}
