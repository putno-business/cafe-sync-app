import type { Row } from './csv.ts';
import { type Item, DAYS, addDays, fmtDate, itemsOf, noteKey, startOfDay } from './insight.ts';

export type Metric = 'omzet' | 'porsi';
export type Gran = 'hari' | 'minggu' | 'bulan';
/** Pilihan pengguna. `menu` memakai huruf kecil supaya beda penulisan tetap satu menu. */
export interface Filter { menu?: string; cat?: string; day?: number; hour?: number; branch?: string }
export interface Point { label: string; tick: string; value: number }
export const NO_CAT = 'Tanpa kategori', OTHER = 'Kategori lain', MAX_CATS = 5;
const catOf = (r: Row) => r.cat || NO_CAT;

/** Kategori yang mendapat warna sendiri. Hitung dari semua data agar warnanya tidak berubah saat disaring. */
export function colorCats(rows: Row[]): string[] {
  const m = new Map<string, number>();
  rows.forEach(r => m.set(catOf(r), (m.get(catOf(r)) ?? 0) + r.total));
  if (m.size === 1 && m.has(NO_CAT)) return [];
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, MAX_CATS).map(([k]) => k);
}

function buckets(from: number, to: number, g: Gran) {
  const d = new Date(startOfDay(from)), end = startOfDay(to), out: { start: number; next: number; label: string; tick: string }[] = [];
  let t = g === 'minggu' ? addDays(d.getTime(), -((d.getDay() + 6) % 7)) : g === 'bulan' ? new Date(d.getFullYear(), d.getMonth(), 1).getTime() : d.getTime();
  while (t <= end) {
    const x = new Date(t), next = g === 'hari' ? addDays(t, 1) : g === 'minggu' ? addDays(t, 7) : new Date(x.getFullYear(), x.getMonth() + 1, 1).getTime();
    const part = t < startOfDay(from) || addDays(next, -1) > end ? ' (belum penuh)' : '';
    out.push({
      start: t, next,
      label: (g === 'hari' ? `${DAYS[x.getDay()]}, ${fmtDate(t)}` : g === 'minggu' ? `${fmtDate(t, false)} – ${fmtDate(addDays(next, -1))}` : x.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })) + part,
      tick: g === 'bulan' ? x.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' }) : fmtDate(t, false),
    });
    t = next;
  }
  return out;
}

export const autoGran = (days: number): Gran => (days <= 62 ? 'hari' : days <= 300 ? 'minggu' : 'bulan');

/**
 * Setiap grafik memakai semua saringan kecuali saringannya sendiri.
 * Jadi batang yang dipilih tetap bisa dibandingkan dengan tetangganya.
 */
export function dashboard(rows: Row[], f: Filter, metric: Metric, gran: Gran, colored: string[]) {
  const val = (r: Row) => (metric === 'omzet' ? r.total : r.qty);
  const sum = (rs: Row[]) => rs.reduce((s, r) => s + val(r), 0);
  const use = (...skip: (keyof Filter)[]) => {
    const on = (k: keyof Filter) => f[k] !== undefined && !skip.includes(k);
    const m = on('menu'), c = on('cat'), d = on('day'), h = on('hour'), b = on('branch');
    return rows.filter(r => (!m || r.menu.toLowerCase() === f.menu) && (!c || catOf(r) === f.cat) && (!b || r.branch === f.branch)
      && (!d || (r.at !== null && new Date(r.at).getDay() === f.day)) && (!h || (r.at !== null && r.hasTime && new Date(r.at).getHours() === f.hour)));
  };
  const all = use();
  const known = rows.length > 0 && rows.every(r => r.trx || r.hasTime);
  const revenue = all.reduce((s, r) => s + r.total, 0), qty = all.reduce((s, r) => s + r.qty, 0);
  const receipts = known ? new Set(all.map(noteKey)).size : null;

  let from = Infinity, to = -Infinity;
  const open = new Set<number>();
  for (const r of rows) if (r.at !== null) { from = Math.min(from, r.at); to = Math.max(to, r.at); open.add(startOfDay(r.at)); }
  const dated = open.size > 0;
  const openOn = DAYS.map((_, i) => [...open].filter(t => new Date(t).getDay() === i).length);
  const daysUsed = f.day === undefined ? open.size : openOn[f.day];

  // Waktu
  const split = (g: Gran) => {
    const bs = dated ? buckets(from, to, g) : [], groups: Row[][] = bs.map(() => []), index = new Map<number, number>();
    bs.forEach((b, i) => { for (let t = b.start; t < b.next; t = addDays(t, 1)) index.set(t, i); });
    return { bs, groups, put: (rs: Row[]) => { rs.forEach(r => { if (r.at !== null) groups[index.get(startOfDay(r.at))!].push(r); }); return groups; } };
  };
  const line = split(gran); line.put(all);
  const series = (fn: (rs: Row[]) => number): Point[] => line.bs.map((b, i) => ({ start: b.start, label: b.label, tick: b.tick, value: fn(line.groups[i]) }))
    // Saat disaring ke satu hari, hari lain pasti nol dan hanya merusak grafik harian.
    .filter(p => gran !== 'hari' || f.day === undefined || new Date(p.start).getDay() === f.day);
  const notesIn = (rs: Row[]) => new Set(rs.map(noteKey)).size;
  const trend = series(sum);
  // Rata-rata harian dibagi hari buka, sama dengan angka ringkasan.
  const trendAvg = trend.length ? sum(all) / (gran === 'hari' ? daysUsed || 1 : trend.length) : 0;

  // Kategori
  const names = [...colored, ...(rows.some(r => !colored.includes(catOf(r))) ? [OTHER] : [])];
  const slot = (r: Row) => { const i = colored.indexOf(catOf(r)); return i < 0 ? names.length - 1 : i; };
  const noCat = use('cat'), stackGran: Gran = gran === 'hari' && open.size > 14 ? 'minggu' : gran;
  const st = split(stackGran);
  const byCat = (rs: Row[]) => { const v: number[] = names.map(() => 0); rs.forEach(r => { v[slot(r)] += val(r); }); return v; };
  const hasCats = colored.length > 0 && names.length > 1;
  const cats = hasCats ? byCat(noCat).map((value, i) => ({ name: names[i], value })) : [];
  const stack = hasCats ? st.put(noCat).map((rs, i) => ({ label: st.bs[i].label, tick: st.bs[i].tick, values: byCat(rs) })) : [];

  // Hari dan jam
  const dayTotal = DAYS.map(() => 0); use('day').forEach(r => { if (r.at !== null) dayTotal[new Date(r.at).getDay()] += val(r); });
  const days = dated ? [1, 2, 3, 4, 5, 6, 0].map(d => ({ id: d, label: DAYS[d], tick: DAYS[d].slice(0, 3), value: openOn[d] ? dayTotal[d] / openOn[d] : 0 })) : [];
  const timed = rows.filter(r => r.at !== null && r.hasTime), hs = [...new Set(timed.map(r => new Date(r.at!).getHours()))].sort((a, b) => a - b);
  const hourly = timed.length > rows.length / 2;
  const hourIds = hourly ? Array.from({ length: hs.at(-1)! - hs[0] + 1 }, (_, i) => hs[0] + i) : [];
  const hourTotal: number[] = Array(24).fill(0), cells = DAYS.map(() => hourIds.map(() => 0));
  if (hourly) {
    use('hour').forEach(r => { if (r.at !== null && r.hasTime) hourTotal[new Date(r.at).getHours()] += val(r); });
    use('hour', 'day').forEach(r => { if (r.at !== null && r.hasTime) { const d = new Date(r.at); cells[d.getDay()][d.getHours() - hs[0]] += val(r); } });
  }
  const hours = hourIds.map(h => ({ id: h, label: `Jam ${h}.00–${h + 1}.00`, tick: String(h), value: hourTotal[h] }));
  const max = Math.max(0, ...cells.flat());

  // Menu dan cabang
  const items: Item[] = itemsOf(use('menu')).sort((a, b) => (metric === 'omzet' ? b.revenue - a.revenue : b.qty - a.qty));
  const bm = new Map<string, number>();
  use('branch').forEach(r => bm.set(r.branch, (bm.get(r.branch) ?? 0) + val(r)));
  const branches = [...bm].map(([id, value]) => ({ id, name: id || 'Tanpa nama cabang', value })).sort((a, b) => b.value - a.value);

  return {
    revenue, qty, receipts, perNote: receipts ? revenue / receipts : null, perDay: daysUsed ? revenue / daysUsed : null, openDays: open.size,
    trend, trendAvg, notes: known ? series(notesIn) : [], perNoteTrend: known ? series(rs => { const n = notesIn(rs); return n ? rs.reduce((s, r) => s + r.total, 0) / n : 0; }) : [],
    cats, stack, stackGran, days, hours, heat: hourly && max > 0 ? { hours: hourIds, cells, max } : null, items, branches,
  };
}
