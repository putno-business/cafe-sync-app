import test from 'node:test';
import assert from 'node:assert/strict';
import { readTable, toRows } from '../lib/csv.ts';
import { sampleCsv } from '../lib/sample.ts';
import { OTHER, colorCats, dashboard } from '../lib/dashboard.ts';

const rows = toRows(readTable(sampleCsv())).rows, colors = colorCats(rows);
const sum = (a: { value: number }[]) => a.reduce((s, x) => s + x.value, 0);
const total = rows.reduce((s, r) => s + r.total, 0);

test('jumlah tiap grafik sama dengan total', () => {
  for (const g of ['hari', 'minggu', 'bulan'] as const) {
    const d = dashboard(rows, {}, 'omzet', g, colors);
    assert.equal(d.revenue, total); assert.equal(sum(d.trend), total); assert.equal(sum(d.cats), total); assert.equal(sum(d.hours), total); assert.equal(sum(d.branches), total);
    assert.equal(d.stack.flatMap(b => b.values).reduce((a, b) => a + b, 0), total);
    assert.equal(d.heat!.cells.flat().reduce((a, b) => a + b, 0), total);
    assert.equal(d.items.reduce((s, i) => s + i.revenue, 0), total);
    assert.equal(sum(d.notes), d.receipts);
  }
});

test('saringan memengaruhi grafik lain, bukan grafiknya sendiri', () => {
  const base = dashboard(rows, {}, 'omzet', 'hari', colors), cat = colors[0], d = dashboard(rows, { cat }, 'omzet', 'hari', colors);
  const want = rows.filter(r => r.cat === cat).reduce((s, r) => s + r.total, 0);
  assert.equal(d.revenue, want); assert.equal(sum(d.trend), want); assert.equal(sum(d.hours), want);
  assert.deepEqual(d.cats, base.cats); assert.deepEqual(d.stack, base.stack);
  assert.ok(d.items.every(i => i.cat === cat));
  const two = dashboard(rows, { cat, day: 6, hour: 10 }, 'omzet', 'hari', colors);
  const both = rows.filter(r => { const t = new Date(r.at!); return r.cat === cat && t.getDay() === 6 && t.getHours() === 10; });
  assert.equal(two.revenue, both.reduce((s, r) => s + r.total, 0));
  assert.equal(two.hours.find(h => h.id === 10)!.value, two.revenue);
});

test('rata-rata hari dibagi jumlah hari buka', () => {
  const csv = 'Tanggal;Menu;Total\n01/06/2026;Kopi;10.000\n08/06/2026;Kopi;30.000\n02/06/2026;Teh;5.000';
  const rs = toRows(readTable(csv)).rows, d = dashboard(rs, {}, 'omzet', 'minggu', colorCats(rs));
  assert.equal(d.days.find(x => x.id === 1)!.value, 20000); assert.equal(d.days.find(x => x.id === 2)!.value, 5000);
  assert.deepEqual(d.trend.map(t => t.value), [15000, 30000]); assert.match(d.trend[1].label, /belum penuh/); assert.doesNotMatch(d.trend[0].label, /belum penuh/);
  assert.equal(d.receipts, null); assert.deepEqual(d.hours, []); assert.equal(d.heat, null); assert.deepEqual(d.cats, []);
});

test('saringan hari hanya menampilkan hari itu dan rata-ratanya sama dengan ringkasan', () => {
  const d = dashboard(rows, { day: 6, cat: colors[0] }, 'omzet', 'hari', colors);
  assert.ok(d.trend.length > 5 && d.trend.every(t => t.label.startsWith('Sabtu')));
  assert.equal(sum(d.trend), d.revenue); assert.equal(d.trendAvg, d.perDay); assert.equal(d.notes.length, d.trend.length);
});

test('kategori ke-6 dan seterusnya digabung', () => {
  const csv = 'Menu,Kategori,Total\n' + Array.from({ length: 8 }, (_, i) => `M${i},K${i},${(9 - i) * 1000}`).join('\n');
  const rs = toRows(readTable(csv)).rows, d = dashboard(rs, {}, 'omzet', 'hari', colorCats(rs));
  assert.equal(d.cats.length, 6); assert.deepEqual(d.cats.at(-1), { name: OTHER, value: 9000 }); assert.deepEqual(d.trend, []);
});
