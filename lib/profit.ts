import type { Row } from './csv.ts';
import { addDays, itemsOf, rp, startOfDay } from './insight.ts';

export interface Ingredient { name: string; price: number; size: number }
export type Kind = 'harga' | 'promo' | 'posisi' | 'resep' | 'lain';
export interface Trial { id: string; menu: string; name: string; kind: Kind; note: string; start: string; costBefore?: number }
/** Menu yang diketik sendiri oleh penjual tanpa file kasir. `sell` memakai nama kanal sebagai kunci. */
export interface OwnMenu { name: string; sell: Record<string, { price: number; week: number }> }
/** Semua kunci menu dan bahan memakai huruf kecil. */
export interface Book {
  costs: Record<string, number>;
  ingredients: Record<string, Ingredient>; recipes: Record<string, { id: string; use: number }[]>;
  /** Komisi per kanal dalam persen. */
  fees: Record<string, number>;
  fixed: number; target: number; trials: Trial[];
  own: { channels: string[]; menus: OwnMenu[] };
}
export const emptyBook = (): Book => ({ costs: {}, ingredients: {}, recipes: {}, fees: {}, fixed: 0, target: 40, trials: [], own: { channels: ['GoFood'], menus: [] } });
export const CHANNELS = ['GoFood', 'GrabFood', 'ShopeeFood', 'Langsung'];
const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);
/** Baca cadangan. Isi yang rusak dibuang, bukan membuat aplikasi macet. */
export function readBook(text: string | null): Book | null {
  let x: unknown; try { x = JSON.parse(text ?? 'null'); } catch { return null; }
  if (!isObj(x) || !isObj(x.costs)) return null;
  const nums = (o: unknown) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([, v]) => typeof v === 'number' && isFinite(v) && v >= 0)) as Record<string, number>;
  const b = emptyBook(), good = (v: unknown) => typeof v === 'number' && isFinite(v) && v >= 0;
  b.costs = nums(x.costs); b.fees = Object.fromEntries(Object.entries(nums(x.fees)).filter(([, v]) => v < 100));
  if (good(x.fixed)) b.fixed = x.fixed; if (good(x.target) && x.target > 0 && x.target < 100) b.target = x.target;
  if (isObj(x.ingredients)) for (const [k, i] of Object.entries(x.ingredients)) if (isObj(i) && typeof i.name === 'string' && good(i.price) && good(i.size)) b.ingredients[k] = { name: i.name, price: i.price, size: i.size };
  if (isObj(x.recipes)) for (const [k, r] of Object.entries(x.recipes)) if (Array.isArray(r)) b.recipes[k] = r.filter(l => isObj(l) && typeof l.id === 'string' && b.ingredients[l.id] && good(l.use)).map(l => ({ id: l.id, use: l.use }));
  if (Array.isArray(x.trials)) b.trials = x.trials.filter(t => isObj(t) && typeof t.menu === 'string' && typeof t.name === 'string' && /^\d{4}-\d\d-\d\d$/.test(t.start)).map(t => ({ id: String(t.id), menu: t.menu, name: t.name, kind: ['harga', 'promo', 'posisi', 'resep'].includes(t.kind) ? t.kind : 'lain', note: String(t.note ?? ''), start: t.start, ...(good(t.costBefore) && { costBefore: t.costBefore }) }));
  if (isObj(x.own)) {
    if (Array.isArray(x.own.channels)) b.own.channels = CHANNELS.filter(c => x.own.channels.includes(c));
    const seen = new Set<string>();
    if (Array.isArray(x.own.menus)) for (const m of x.own.menus) {
      if (!isObj(m) || typeof m.name !== 'string' || !m.name.trim() || seen.has(m.name.toLowerCase()) || !isObj(m.sell)) continue;
      seen.add(m.name.toLowerCase());
      b.own.menus.push({ name: m.name, sell: Object.fromEntries(CHANNELS.filter(c => isObj(m.sell[c]) && good(m.sell[c].price) && good(m.sell[c].week)).map(c => [c, { price: m.sell[c].price, week: m.sell[c].week }])) });
    }
  }
  return b;
}

/** Ubah isian per minggu menjadi penjualan satu bulan (30 hari) supaya memakai perhitungan yang sama dengan CSV. */
export const ownRows = (b: Book): Row[] => b.own.menus.flatMap(m => b.own.channels.flatMap(channel => {
  const s = m.sell[channel]; if (!s || !s.price || !s.week) return [];
  const qty = Math.max(1, Math.round((s.week * 30) / 7));
  return [{ at: null, hasTime: false, menu: m.name, cat: '', customer: '', trx: '', branch: '', channel, qty, total: qty * s.price }];
}));

export function costOf(b: Book, menu: string): number | undefined {
  const k = menu.toLowerCase(), r = b.recipes[k];
  if (r?.length) return r.reduce((s, l) => { const i = b.ingredients[l.id]; return s + (i && i.size ? (i.price / i.size) * l.use : 0); }, 0);
  return b.costs[k];
}
const feeOf = (b: Book, r: Row) => (b.fees[r.channel.toLowerCase()] ?? 0) / 100;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
/** Perkiraan tidak perlu terlihat presisi sampai satuan rupiah. */
export const about = (n: number) => rp(Math.round(n / 1000) * 1000);
/** Harga jual terbaru: nilai tengah 15 penjualan terakhir. */
const latest = (rs: Row[]) => { const s = rs.filter(r => r.total > 0 && r.qty > 0).sort((x, y) => (y.at ?? 0) - (x.at ?? 0)).slice(0, 15); return s.length ? Math.round(median(s.map(r => r.total / r.qty))) : 0; };
export const up500 = (n: number) => Math.ceil(n / 500 - 1e-9) * 500;

export interface Line {
  key: string; name: string; qty: number; revenue: number;
  /** Harga jual terbaru, bukan rata-rata, supaya kenaikan harga tidak tersamar. */
  price: number; fee: number; cost?: number; unit?: number; profit?: number; ratio?: number;
}
export interface Profit {
  lines: Line[]; revenue: number; known: number; coverage: number; cost: number; fees: number; gross: number; fixed: number; net: number | null; days: number;
  channels: { name: string; revenue: number; fee: number; profit: number | null }[];
}
export const perMonth = (p: { days: number }) => (p.days ? 30 / p.days : 1);

/** `month`: baris berasal dari `ownRows`, jadi sudah mewakili satu bulan penuh. */
export function profit(rows: Row[], b: Book, month = false): Profit {
  const by = new Map<string, Row[]>();
  rows.forEach(r => { const k = r.menu.toLowerCase(), g = by.get(k); if (g) g.push(r); else by.set(k, [r]); });
  const lines = itemsOf(rows).map((i): Line => {
    const key = i.name.toLowerCase(), rs = by.get(key)!, cost = costOf(b, key);
    const price = latest(rs);
    const cut = rs.reduce((s, r) => s + r.total * feeOf(b, r), 0), fee = i.revenue ? cut / i.revenue : 0;
    const base = { key, name: i.name, qty: i.qty, revenue: i.revenue, price, fee };
    return cost === undefined ? base : { ...base, cost, unit: price * (1 - fee) - cost, profit: i.revenue - cut - cost * i.qty, ratio: price ? cost / price : Infinity };
  });
  const ok = lines.filter(l => l.cost !== undefined), revenue = lines.reduce((s, l) => s + l.revenue, 0), known = ok.reduce((s, l) => s + l.revenue, 0);
  const cost = ok.reduce((s, l) => s + l.cost! * l.qty, 0), fees = ok.reduce((s, l) => s + l.revenue * l.fee, 0), gross = known - cost - fees, coverage = revenue ? known / revenue : 0;

  let from = Infinity, to = -Infinity; rows.forEach(r => { if (r.at !== null) { from = Math.min(from, r.at); to = Math.max(to, r.at); } });
  let days = 0, fixed = 0;
  // Biaya bulanan dibagi rata per hari kalender, jadi periode sebagian tetap adil.
  if (to >= from) for (let t = startOfDay(from); t <= to; t = addDays(t, 1)) { const d = new Date(t); days++; fixed += b.fixed / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }

  if (month) { days = 30; fixed = b.fixed; }

  const ch = new Map<string, Row[]>(); rows.forEach(r => { const g = ch.get(r.channel); if (g) g.push(r); else ch.set(r.channel, [r]); });
  const channels = [...ch].map(([name, rs]) => {
    const rev = rs.reduce((s, r) => s + r.total, 0), full = rs.every(r => costOf(b, r.menu) !== undefined);
    return { name, revenue: rev, fee: b.fees[name.toLowerCase()] ?? 0, profit: full ? rs.reduce((s, r) => s + r.total * (1 - feeOf(b, r)) - costOf(b, r.menu)! * r.qty, 0) : null };
  }).sort((x, y) => y.revenue - x.revenue);
  return { lines, revenue, known, coverage, cost, fees, gross, fixed, net: coverage > 0.995 && days && b.fixed ? gross - fixed : null, days, channels };
}

/** Dampak harga baru untuk satu menu, dihitung per bulan. */
export function simulate(l: Line, price: number, month: number) {
  const now = l.price * (1 - l.fee) - l.cost!, next = price * (1 - l.fee) - l.cost!, qty = l.qty * month;
  const at = (change: number) => next * qty * (1 + change) - now * qty;
  // Titik impas: berapa besar penjualan boleh turun (atau harus naik) agar untung tetap sama.
  const even = next > 0 && now > 0 ? now / next - 1 : null;
  return { now, next, qty, same: at(0), at, even };
}

export interface Decision { id: string; tone: 'waspada' | 'peluang'; title: string; why: string; action: string; value: number; menu?: string; price?: number }
const pct = (x: number) => `${Math.floor(Math.abs(x) * 100)}%`;
export function decisions(rows: Row[], p: Profit, b: Book): Decision[] {
  const out: Decision[] = [], m = perMonth(p), per = p.days ? 'per bulan' : 'untuk periode ini', t = b.target / 100, ok = p.lines.filter(l => l.cost !== undefined && l.price > 0);
  for (const l of ok) {
    const fair = up500(l.cost! / t / (1 - l.fee));
    if (l.unit! <= 0) {
      out.push({ id: 'rugi-' + l.key, tone: 'waspada', menu: l.key, price: up500(l.cost! / (1 - l.fee) + 500), value: -l.unit! * l.qty * m, title: `${l.name} rugi ${rp(-l.unit!)} setiap porsi`,
        why: `Harga ${rp(l.price)}, modal ${rp(l.cost!)}${l.fee ? `, komisi rata-rata ${Math.round(l.fee * 100)}%` : ''}. Makin laris, makin rugi.`,
        action: `Jual minimal ${rp(up500(l.cost! / (1 - l.fee) + 500))}, kecilkan porsinya, atau hapus dari menu.` });
    } else if (l.ratio! > t) {
      const price = Math.min(fair, Math.max(l.price + 500, up500(l.price * 1.1))), s = simulate(l, price, m);
      out.push({ id: 'tipis-' + l.key, tone: 'peluang', menu: l.key, price, value: s.same, title: `Naikkan ${l.name} ke ${rp(price)}`,
        why: `Modalnya ${Math.round(l.ratio! * 100)}% dari harga, di atas batas ${b.target}% yang Anda pasang. Untungnya hanya ${rp(l.unit!)} per porsi.`,
        action: `Tambahan sekitar ${about(s.same)} ${per} kalau penjualan tetap. Anda tetap lebih untung selama penjualannya turun kurang dari ${pct(s.even!)}.` });
    }
  }
  // Menu yang untung di tempat tetapi rugi setelah komisi aplikasi.
  for (const c of p.channels) if (c.fee > 0) for (const l of ok) {
    const rs = rows.filter(r => r.channel === c.name && r.menu.toLowerCase() === l.key && r.total > 0); if (!rs.length || l.unit! <= 0) continue;
    const qty = rs.reduce((s, r) => s + r.qty, 0), price = rs.reduce((s, r) => s + r.total, 0) / qty, unit = price * (1 - c.fee / 100) - l.cost!;
    if (unit < 0) { const need = up500(l.price / (1 - c.fee / 100)); out.push({ id: `kanal-${c.name}-${l.key}`, tone: 'waspada', value: -unit * qty * m, title: `${l.name} rugi ${rp(-unit)} per porsi di ${c.name}`,
      why: `Harga di sana ${rp(price)}, tetapi komisi ${c.fee}% dan modal ${rp(l.cost!)} menghabiskannya.`, action: `Pasang harga khusus ${rp(need)} di ${c.name} agar hasilnya setara dengan pembeli langsung.` }); }
  }
  if (ok.length >= 5) {
    const mu = median(ok.map(l => l.unit!)), mq = median(ok.map(l => l.qty));
    const gem = ok.filter(l => l.unit! >= mu * 1.2 && l.qty < mq && l.ratio! <= t).sort((x, y) => y.unit! - x.unit!)[0];
    if (gem) out.push({ id: 'promosi-' + gem.key, tone: 'peluang', menu: gem.key, value: gem.unit! * gem.qty * m * 0.2, title: `Tawarkan ${gem.name} lebih sering`,
      why: `Untungnya ${rp(gem.unit!)} per porsi, termasuk yang tertinggi, tetapi baru terjual ${gem.qty} porsi.`, action: `Kalau penjualannya naik 20%, untung bertambah sekitar ${about(gem.unit! * gem.qty * m * 0.2)} ${per}.` });
  }
  return out.sort((x, y) => Number(y.tone === 'waspada') - Number(x.tone === 'waspada') || y.value - x.value);
}

export interface Move { channel: string; price: number; fee: number; before: number; after: number; suggest: number | null; restored: number; drop: number | null }
export interface Hit { key: string; name: string; costBefore: number; costAfter: number; loss: number; moves: Move[] }
/**
 * Dampak harga bahan baru. `loss` positif berarti untung berkurang (per bulan bila `month` diketahui).
 * Harga saran mengembalikan untung per porsi seperti semula. `drop` adalah batas penurunan penjualan
 * sebelum menaikkan harga menjadi lebih buruk daripada membiarkan harga lama.
 */
export function impact(rows: Row[], b: Book, next: Book, p: Profit) {
  const m = perMonth(p), hits: Hit[] = [];
  for (const l of p.lines) {
    const c0 = costOf(b, l.key), c1 = costOf(next, l.key); if (c0 === undefined || c1 === undefined || Math.abs(c1 - c0) < 0.5) continue;
    const by = new Map<string, Row[]>(); for (const r of rows) if (r.menu.toLowerCase() === l.key) { const g = by.get(r.channel); if (g) g.push(r); else by.set(r.channel, [r]); }
    const moves = [...by].map(([channel, rs]): Move & { qty: number } => {
      const price = latest(rs), fee = feeOf(b, rs[0]), before = price * (1 - fee) - c0, after = price * (1 - fee) - c1;
      const suggest = c1 > c0 && price ? up500((Math.max(before, 500) + c1) / (1 - fee)) : null, restored = suggest === null ? after : suggest * (1 - fee) - c1;
      return { channel, price, fee, before, after, suggest, restored, drop: suggest !== null && after > 0 ? 1 - after / restored : null, qty: rs.reduce((s, r) => s + r.qty, 0) };
    }).filter(x => x.price > 0).sort((x, y) => y.qty - x.qty).map(({ qty, ...x }) => x);
    hits.push({ key: l.key, name: l.name, costBefore: c0, costAfter: c1, loss: (c1 - c0) * l.qty * m, moves });
  }
  hits.sort((x, y) => y.loss - x.loss);
  return { hits, loss: hits.reduce((s, h) => s + h.loss, 0), losing: hits.filter(h => h.moves.some(x => x.after < 0 && x.before >= 0)).length };
}

export interface Verdict {
  state: 'tunggu' | 'kurang' | 'belum' | 'naik' | 'turun'; days: number;
  /** Tanggal laporan yang dibutuhkan agar hasil pertama bisa dibaca. */
  until: number; money: 'untung' | 'omzet';
  before: number; after: number; expected: number; effect: number; qtyBefore: number; qtyAfter: number; priceBefore: number; priceAfter: number; others: number;
}
/**
 * Bandingkan menu sebelum dan sesudah perubahan pada jumlah hari yang sama.
 * Perubahan pada menu lain dipakai sebagai patokan, supaya bulan yang memang sepi tidak menyalahkan uji coba.
 */
export function evaluate(rows: Row[], t: Trial, b: Book): Verdict {
  const [y, mo, d] = t.start.split('-').map(Number), start = new Date(y, mo - 1, d).getTime();
  let from = Infinity, to = -Infinity; rows.forEach(r => { if (r.at !== null) { from = Math.min(from, r.at); to = Math.max(to, r.at); } });
  const span = (a: number, z: number) => Math.round((startOfDay(z) - startOfDay(a)) / 864e5);
  const have = to >= start ? span(start, to) + 1 : 0, prior = from < start ? span(from, start) : 0, n = Math.min(28, Math.floor(have / 7) * 7, Math.floor(prior / 7) * 7);
  const now = costOf(b, t.menu), old = t.costBefore ?? now;
  const zero = { days: n, until: addDays(start, 6), money: (now === undefined ? 'omzet' : 'untung') as Verdict['money'], before: 0, after: 0, expected: 0, effect: 0, qtyBefore: 0, qtyAfter: 0, priceBefore: 0, priceAfter: 0, others: 0 };
  if (have < 7) return { ...zero, state: 'tunggu' };
  if (n < 7) return { ...zero, state: 'kurang' };
  const a0 = addDays(start, -n), a1 = addDays(start, n), sum = { q: [0, 0], v: [0, 0], g: [0, 0], oq: [0, 0], ov: [0, 0] };
  for (const r of rows) {
    if (r.at === null || r.at < a0 || r.at >= a1) continue;
    const i = r.at < start ? 0 : 1;
    if (r.menu.toLowerCase() === t.menu) { sum.q[i] += r.qty; sum.g[i] += r.total; sum.v[i] += now === undefined ? r.total : r.total * (1 - feeOf(b, r)) - (i ? now : old!) * r.qty; }
    else { sum.oq[i] += r.qty; sum.ov[i] += r.total; }
  }
  const [q0, q1] = sum.q, [v0, v1] = sum.v, ratio = sum.oq[0] && sum.oq[1] ? sum.oq[1] / sum.oq[0] : 1, expected = v0 * ratio, effect = v1 - expected;
  const u0 = q0 ? v0 / q0 : 0, u1 = q1 ? v1 / q1 : u0, noise = Math.sqrt(q1 * u1 ** 2 + q0 * u0 ** 2 * ratio ** 2 + (sum.oq[0] && sum.oq[1] ? expected ** 2 * (1 / sum.oq[0] + 1 / sum.oq[1]) : 0));
  // Penjualan harian memang naik turun. Hanya selisih di atas dua simpangan baku yang disebut hasil.
  const clear = q0 + q1 >= 20 && Math.abs(effect) > 2 * noise;
  return { ...zero, state: !clear ? 'belum' : effect > 0 ? 'naik' : 'turun', before: v0, after: v1, expected, effect, qtyBefore: q0, qtyAfter: q1, priceBefore: q0 ? sum.g[0] / q0 : 0, priceAfter: q1 ? sum.g[1] / q1 : 0, others: ratio - 1 };
}
