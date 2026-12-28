import test from 'node:test';
import assert from 'node:assert/strict';
import { type Row, detect, readTable, toRows } from '../lib/csv.ts';
import { sampleBook, sampleCsv } from '../lib/sample.ts';
import { type Book, costOf, decisions, emptyBook, evaluate, profit, readBook, simulate } from '../lib/profit.ts';

const row = (menu: string, day: number, qty: number, price: number, channel = ''): Row => ({ at: new Date(2026, 5, day, 12).getTime(), hasTime: true, menu, cat: '', customer: '', trx: '', branch: '', channel, qty, total: qty * price });
const book = (x: Partial<Book>): Book => ({ ...emptyBook(), ...x });

test('untung memotong modal, komisi, dan biaya bulanan', () => {
  const rows = Array.from({ length: 30 }, (_, i) => row('Kopi', i + 1, 10, 20000, i % 2 ? 'GoFood' : 'Langsung'));
  const p = profit(rows, book({ costs: { kopi: 8000 }, fees: { gofood: 20 }, fixed: 1500000 }));
  assert.equal(p.revenue, 6000000); assert.equal(p.cost, 2400000); assert.equal(Math.round(p.fees), 600000); assert.equal(Math.round(p.gross), 3000000);
  assert.equal(p.days, 30); assert.equal(Math.round(p.fixed), 1500000); assert.equal(Math.round(p.net!), 1500000);
  assert.deepEqual(p.channels.map(c => Math.round(c.profit!)).sort(), [1200000, 1800000]);
});
test('menu tanpa modal tidak dianggap untung penuh', () => {
  const p = profit([row('Kopi', 1, 1, 20000), row('Teh', 1, 1, 5000)], book({ costs: { kopi: 8000 }, fixed: 1000 }));
  assert.equal(p.gross, 12000); assert.equal(p.coverage, 0.8); assert.equal(p.net, null); assert.equal(p.lines.find(l => l.key === 'teh')!.profit, undefined);
});
test('harga terbaru dipakai setelah harga naik', () => {
  const p = profit([...Array.from({ length: 28 }, (_, i) => row('Kopi', i + 1, 1, i < 10 ? 18000 : 20000))], book({ costs: { kopi: 9000 } }));
  assert.equal(p.lines[0].price, 20000); assert.equal(p.gross, 10 * 9000 + 18 * 11000);
});
test('titik impas kenaikan harga benar', () => {
  const l = profit([row('Kopi', 1, 100, 20000)], book({ costs: { kopi: 12000 } })).lines[0], s = simulate(l, 22000, 1);
  assert.equal(s.now, 8000); assert.equal(s.next, 10000); assert.equal(s.same, 200000); assert.ok(Math.abs(s.even! + 0.2) < 1e-9); assert.ok(Math.abs(s.at(s.even!)) < 1e-6);
});
test('resep: harga bahan naik mengubah modal semua menu yang memakainya', () => {
  const b = book({ costs: { a: 1 }, ingredients: { susu: { name: 'Susu', price: 20000, size: 1000 } }, recipes: { a: [{ id: 'susu', use: 150 }], b: [{ id: 'susu', use: 200 }] } });
  assert.equal(costOf(b, 'A'), 3000); assert.equal(costOf(b, 'b'), 4000); b.ingredients.susu.price = 30000; assert.equal(costOf(b, 'a'), 4500); assert.equal(costOf(b, 'c'), undefined);
});
test('menu rugi didahulukan dan harga sarannya tidak rugi', () => {
  const rows = [row('Mie', 1, 50, 10000), row('Kopi', 1, 50, 20000)], b = book({ costs: { mie: 11000, kopi: 12000 } }), d = decisions(rows, profit(rows, b), b);
  assert.equal(d[0].menu, 'mie'); assert.ok(d[0].price! > 11000); assert.match(d[1].title, /Naikkan Kopi ke Rp22\.000/);
});
test('uji coba: bulan sepi tidak menyalahkan perubahan', () => {
  // Semua menu turun 40%, dan menu uji ikut turun 40% tanpa pengaruh lain.
  const rows: Row[] = []; for (let d = 1; d <= 28; d++) { const k = d <= 14 ? 20 : 12; rows.push(row('Uji', d, k, 10000), row('Lain', d, k * 5, 10000)); }
  const v = evaluate(rows, { id: '1', menu: 'uji', name: 'Uji', kind: 'promo', note: '', start: '2026-06-15' }, book({ costs: { uji: 4000 } }));
  assert.equal(v.state, 'belum'); assert.equal(v.days, 14); assert.ok(Math.abs(v.effect) < 1); assert.ok(Math.abs(v.others + 0.4) < 1e-9);
});
test('uji coba: naik, turun, menunggu, dan data kurang', () => {
  const make = (after: number) => { const rows: Row[] = []; for (let d = 1; d <= 28; d++) rows.push(row('Uji', d, d < 15 ? 20 : after, 10000), row('Lain', d, 100, 10000)); return rows; };
  const t = { id: '1', menu: 'uji', name: 'Uji', kind: 'promo' as const, note: '', start: '2026-06-15' }, b = book({ costs: { uji: 4000 } });
  assert.equal(evaluate(make(32), t, b).state, 'naik'); assert.equal(evaluate(make(10), t, b).state, 'turun'); assert.equal(evaluate(make(21), t, b).state, 'belum');
  assert.equal(evaluate(make(32), { ...t, start: '2026-06-25' }, b).state, 'tunggu'); assert.equal(evaluate(make(32), { ...t, start: '2026-06-04' }, b).state, 'kurang');
  assert.equal(evaluate(make(32), t, emptyBook()).money, 'omzet');
});
test('acak tanpa pengaruh jarang disebut berhasil atau gagal', () => {
  let s = 11, bad = 0; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, pois = (m: number) => { let k = 0, p = 1; const e = Math.exp(-m); while ((p *= rnd()) > e) k++; return k; };
  for (let i = 0; i < 400; i++) { const rows: Row[] = []; for (let d = 1; d <= 28; d++) { const q = pois(5), o = pois(40); if (q) rows.push(row('Uji', d, q, 10000)); if (o) rows.push(row('Lain', d, o, 10000)); } if (evaluate(rows, { id: '1', menu: 'uji', name: 'Uji', kind: 'lain', note: '', start: '2026-06-15' }, book({ costs: { uji: 4000 } })).state !== 'belum') bad++; }
  assert.ok(bad / 400 < 0.08, `${bad} dari 400`);
});
test('kanal dikenali tanpa merebut kategori', () => {
  assert.deepEqual(detect(['Menu', 'Total', 'Jenis Order', 'Kategori']), { menu: 0, total: 1, channel: 2, cat: 3 });
  assert.equal(detect(['Menu', 'Total', 'Jenis']).cat, 2);
});
test('data contoh memperlihatkan semua fitur', () => {
  const rows = toRows(readTable(sampleCsv())).rows, b = sampleBook(), p = profit(rows, b), d = decisions(rows, p, b);
  assert.equal(p.coverage, 1); assert.ok(p.net !== null && p.net > 0 && p.net < p.gross); assert.ok(d.some(x => /GoFood/.test(x.title)) && d.some(x => /Naikkan/.test(x.title)));
  assert.equal(evaluate(rows, b.trials[0], b).state, 'naik');
});
test('cadangan rusak tidak membuat macet', () => {
  assert.equal(readBook('{'), null); assert.equal(readBook('[]'), null); assert.equal(readBook(null), null);
  const b = readBook('{"costs":{"kopi":5000,"x":"abc","y":-1},"fees":{"a":150},"recipes":{"kopi":[{"id":"tidakada","use":1}]},"trials":[{"menu":1}]}')!;
  assert.deepEqual(b.costs, { kopi: 5000 }); assert.deepEqual(b.fees, {}); assert.deepEqual(b.recipes.kopi, []); assert.deepEqual(b.trials, []);
  assert.deepEqual(readBook(JSON.stringify(sampleBook())), sampleBook());
});
