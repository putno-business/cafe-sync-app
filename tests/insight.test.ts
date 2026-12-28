import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeRows, parseDate, parseMoney, readTable, toRows, usable } from '../lib/csv.ts';
import { analyze, byBranch, compareMonths, monthsIn, shareText } from '../lib/insight.ts';
import { verify } from '../lib/license.ts';
import { sampleCsv } from '../lib/sample.ts';

const read = (s: string) => toRows(readTable(s));
test('format uang', () => {
  for (const [s, n] of [['Rp 28.000', 28000], ['Rp. 28.000', 28000], ['28,000', 28000], ['1.250.000', 1250000], ['28.000,50', 28000.5], ['28000.00', 28000], ['(5.000)', -5000], ['-Rp5.000', -5000], ['', 0]] as const) assert.equal(parseMoney(s), n, s);
});
test('format tanggal', () => {
  assert.equal(parseDate('05/08/2026 08:30')!.at, new Date(2026, 7, 5, 8, 30).getTime());
  assert.equal(parseDate('2026-06-01T11:50:00')!.at, new Date(2026, 5, 1, 11, 50).getTime());
  assert.equal(parseDate('5 Agustus 2026', '2:05 PM')!.at, new Date(2026, 7, 5, 14, 5).getTime());
  assert.equal(parseDate('5-Agu-26')!.hasTime, false);
  assert.equal(parseDate('31/02/2026'), null);
});
test('bulan/hari dikenali dari isi kolom', () => {
  const { rows } = read('Date,Item,Total\n06/05/2026,A,1000\n06/25/2026,A,1000');
  assert.equal(new Date(rows[0].at!).getMonth(), 5); assert.equal(rows.length, 2);
});
test('pemisah pipa, titik koma, dan tab dengan judul laporan di atas', () => {
  for (const sep of ['|', ';', '\t', ',']) {
    const { rows, skipped } = read(['Laporan Penjualan', 'Periode: Juni', '', ['Tanggal', 'Nama Produk', 'Qty', 'Total'].join(sep), ['01/06/2026', 'Kopi', '2', '"30.000"'].join(sep), ['', 'Total', '2', '30.000'].join(sep)].join('\r\n'));
    assert.equal(rows.length, 1, sep); assert.equal(rows[0].total, 30000); assert.equal(skipped, 1);
  }
});
test('total nota yang diulang tidak menggandakan omzet', () => {
  const { rows } = read('No Transaksi,Tanggal,Item,Harga,Qty,Total\n1,01/06/2026,A,10000,1,25000\n1,01/06/2026,B,15000,1,25000');
  assert.equal(rows.reduce((s, r) => s + r.total, 0), 25000);
});
test('nota batal dilewati, qty 2.000 dibaca dua, nota kosong diteruskan', () => {
  const { rows } = read('No Transaksi,Tanggal,Item,Qty,Total,Status\n1,01/06/2026 10:00,A,2.000,20.000,Selesai\n,,B,1.000,5.000,Selesai\n2,01/06/2026 11:00,A,1.000,10.000,Batal');
  assert.deepEqual(rows.map(r => [r.menu, r.qty, r.trx]), [['A', 2, '1'], ['B', 1, '1']]);
});
test('gabung file: tumpang tindih sekali, kembar asli tetap', () => {
  const a = read('Tanggal,Menu,Total\n01/06/2026,A,1000\n01/06/2026,A,1000').rows, b = read('Tanggal,Menu,Total\n01/06/2026,A,1000\n02/06/2026,A,1000').rows;
  assert.equal(mergeRows([a, b]).length, 3); assert.equal(mergeRows([a, a]).length, 2);
});
test('kolom tak dikenal ditandai, rekap tanpa tanggal tetap bisa', () => {
  assert.equal(usable(readTable('x,y\n1,2').map), false);
  const a = analyze(read('Nama Produk,Terjual,Penjualan Bersih\nKopi,10,150000\nTeh,5,25000').rows);
  assert.equal(a.revenue, 175000); assert.equal(a.receipts, null); assert.equal(a.heat, null); assert.match(a.note, /tanggal/);
});
test('contoh menghasilkan insight yang memang ditanam', () => {
  const a = analyze(read(sampleCsv()).rows), id = a.insights.map(i => i.id);
  for (const x of ['tren', 'paket', 'hari', 'ramai']) assert.ok(id.includes(x), `${x} ada di ${id}`);
  assert.match(a.insights.find(i => i.id === 'paket')!.title, /Croissant.*Kopi Susu/);
  assert.match(a.insights.find(i => i.id === 'hari')!.title, /Senin paling lemah/);
  assert.equal(a.trend.reduce((s, t) => s + t.value, 0), a.revenue);
  assert.equal(a.heat!.cells.flat().reduce((s, v) => s + v, 0), a.revenue);
  assert.match(shareText(a), /Omzet/);
});
test('data acak tidak memunculkan pasangan palsu', () => {
  let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lines = ['Nota,Tanggal,Menu,Total'].map(x => x.replace('Nota', 'No Nota'));
  for (let i = 0; i < 600; i++) for (let j = 0; j < 3; j++) lines.push(`${i},${1 + (i % 28)}/06/2026,M${Math.floor(r() * 15)},10000`);
  assert.ok(!analyze(read(lines.join('\n')).rows).insights.some(i => i.id === 'paket'));
});
test('bulan dibandingkan pada rentang tanggal yang sama', () => {
  const { rows } = read('Tanggal,Menu,Total\n01/05/2026,A,100\n20/05/2026,A,900\n01/06/2026,A,150\n10/06/2026,B,50');
  const c = compareMonths(rows, new Date(2026, 5, 1).getTime())!;
  assert.deepEqual([c.lines[0].now, c.lines[0].prev], [200, 100]); assert.match(c.note, /1 sampai 10/);
  assert.equal(compareMonths(rows, new Date(2026, 4, 1).getTime()), null); assert.equal(monthsIn(rows).length, 2);
});
test('nomor nota sama di dua cabang tetap dua transaksi', () => {
  const { rows } = read('No Nota,Outlet,Tanggal,Menu,Total\n1,Barat,01/05/2026,A,100\n1,Timur,01/05/2026,A,300');
  assert.equal(analyze(rows).receipts, 2); assert.deepEqual(byBranch(rows).map(b => [b.name, b.revenue]), [['Timur', 300], ['Barat', 100]]);
});
test('kode aktivasi: sah, diubah, dan kedaluwarsa', async () => {
  const { sign, newKeys } = await import('../scripts/kode.mjs');
  const k = await newKeys(), code = await sign(k.privateKey, 'Kopi Pojok é', '2027-01-31');
  const ok = await verify(code, k.publicKey, new Date(2027, 0, 31, 20).getTime());
  assert.equal(ok?.name, 'Kopi Pojok é'); assert.equal(ok?.expired, false);
  assert.equal((await verify('https://x.id/#kode=' + code, k.publicKey, new Date(2027, 1, 1).getTime()))?.expired, true);
  const other = await sign(k.privateKey, 'Lain', '2099-01-01');
  assert.equal(await verify(other.split('.')[0] + '.' + code.split('.')[1], k.publicKey), null);
  assert.equal(await verify(code, (await newKeys()).publicKey), null); assert.equal(await verify('asal', k.publicKey), null);
});
