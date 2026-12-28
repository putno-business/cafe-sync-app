import test from 'node:test';
import assert from 'node:assert/strict';
import { type Book, decisions, emptyBook, impact, ownRows, profit, readBook } from '../lib/profit.ts';
import { sampleBook, sampleCsv } from '../lib/sample.ts';
import { readTable, toRows } from '../lib/csv.ts';

const shop = (x: Partial<Book> = {}): Book => ({
  ...emptyBook(), fees: { gofood: 20 }, costs: { teh: 2000 },
  ingredients: { ayam: { name: 'Ayam', price: 40000, size: 1000 } }, recipes: { geprek: [{ id: 'ayam', use: 200 }] },
  own: { channels: ['GoFood', 'Langsung'], menus: [{ name: 'Geprek', sell: { GoFood: { price: 20000, week: 70 }, Langsung: { price: 15000, week: 7 } } }, { name: 'Teh', sell: { GoFood: { price: 5000, week: 7 } } }] }, ...x,
});
const rise = (b: Book, price: number): Book => ({ ...b, ingredients: { ayam: { ...b.ingredients.ayam, price } } });
const run = (b: Book, n: Book) => { const r = ownRows(b); return impact(r, b, n, profit(r, b, true)); };

test('isian per minggu dihitung sebagai satu bulan', () => {
  const b = shop({ fixed: 1000000 }), r = ownRows(b), p = profit(r, b, true);
  assert.equal(r.find(x => x.menu === 'Geprek' && x.channel === 'GoFood')!.qty, 300);
  // GoFood 300 x (16000 - 8000), Langsung 30 x (15000 - 8000), Teh 30 x (4000 - 2000)
  assert.equal(p.gross, 2400000 + 210000 + 60000); assert.equal(p.net, p.gross - 1000000); assert.equal(p.days, 30);
  assert.ok(decisions(r, p, b).every(d => !/periode ini/.test(d.action)));
});
test('kanal yang dimatikan tidak dihitung, isiannya tetap ada', () => {
  const b = shop(); b.own.channels = ['Langsung'];
  assert.deepEqual(ownRows(b).map(r => r.channel), ['Langsung']); assert.ok(readBook(JSON.stringify(b))!.own.menus[0].sell.GoFood);
});
test('harga bahan naik: kerugian, harga saran, dan batas aman', () => {
  const b = shop(), x = run(b, rise(b, 50000));
  assert.deepEqual(x.hits.map(h => h.name), ['Geprek']); assert.equal(x.loss, 2000 * 330); assert.equal(x.losing, 0);
  const go = x.hits[0].moves.find(m => m.channel === 'GoFood')!;
  assert.equal(go.before, 8000); assert.equal(go.after, 6000); assert.equal(go.suggest, 22500); assert.equal(go.restored, 8000); assert.equal(go.drop, 0.25);
  // Pada batas itu, untung harga baru sama dengan untung harga lama.
  assert.equal(go.restored * 300 * (1 - go.drop!), go.after * 300);
});
test('menu yang berubah menjadi rugi ditandai, harga sarannya untung', () => {
  const b = shop(), x = run(b, rise(b, 90000)), go = x.hits[0].moves.find(m => m.channel === 'GoFood')!;
  assert.equal(x.losing, 1); assert.ok(go.after < 0); assert.equal(go.drop, null); assert.ok(go.restored >= 8000);
});
test('harga saran selalu mengembalikan untung semula di semua kombinasi', () => {
  for (const fee of [0, 12.5, 20, 30]) for (const price of [41000, 47300, 66000, 120000]) {
    const b = shop({ fees: { gofood: fee } }); for (const m of run(b, rise(b, price)).hits[0].moves) { assert.ok(m.restored >= m.before - 1e-6, `${fee} ${price}`); assert.ok(m.restored - m.before <= 500); assert.equal(m.suggest! % 500, 0); }
  }
});
test('harga turun menambah untung tanpa saran naik harga', () => {
  const b = shop(), x = run(b, rise(b, 30000)); assert.equal(x.loss, -660000); assert.ok(x.hits[0].moves.every(m => m.suggest === null));
});
test('modal yang diketik langsung juga bisa diubah, tanpa mengubah buku asli', () => {
  const b = shop(), x = run(b, { ...b, costs: { teh: 3000 } });
  assert.deepEqual(x.hits.map(h => h.key), ['teh']); assert.equal(x.loss, 30000); assert.equal(b.costs.teh, 2000); assert.equal(run(b, b).hits.length, 0);
});
test('cadangan lama tanpa menu sendiri tetap terbaca, isi rusak dibuang', () => {
  const { own, ...old } = emptyBook(); assert.deepEqual(readBook(JSON.stringify(old)), emptyBook());
  assert.deepEqual(readBook(JSON.stringify(shop())), shop());
  const b = readBook(JSON.stringify({ costs: {}, own: { channels: ['GoFood', 'Lain'], menus: [null, { name: 'A', sell: { GoFood: { price: 'x', week: 1 } } }, { name: 'a', sell: {} }, { name: '' }] } }))!;
  assert.deepEqual(b.own, { channels: ['GoFood'], menus: [{ name: 'A', sell: {} }] });
});
test('data contoh: ayam naik membuat rice bowl rugi di GoFood', () => {
  const t = readTable(sampleCsv()), rows = toRows(t).rows, b = sampleBook(), p = profit(rows, b);
  const n = { ...b, ingredients: { ...b.ingredients, 'ayam fillet': { ...b.ingredients['ayam fillet'], price: 70000 } } }, x = impact(rows, b, n, p);
  assert.deepEqual(x.hits.map(h => h.name).sort(), ['Nasi Goreng', 'Rice Bowl Ayam']); assert.ok(x.loss > 0);
});
