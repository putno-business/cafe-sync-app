'use client';
import { useMemo, useState } from 'react';
import type { Row } from '@/lib/csv';
import { DAYS, rp, short } from '@/lib/insight';
import { type Filter, type Gran, type Metric, autoGran, colorCats, dashboard } from '@/lib/dashboard';
import { Card, Columns, Donut, Heat, LineChart, Scatter, Stacked } from './Charts';

const num = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
const porsi = (n: number) => `${num(n)} porsi`;
const mid = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
type Sort = 'name' | 'qty' | 'price' | 'revenue';

/** `rows` sudah disaring periode; `everything` dipakai agar warna kategori tetap sama di semua periode. */
export default function Dashboard({ rows, everything, pro }: { rows: Row[]; everything: Row[]; pro: boolean }) {
  const [f, setF] = useState<Filter>({}), [metric, setMetric] = useState<Metric>('omzet'), [pickG, setG] = useState<Gran | null>(null);
  const [sort, setSort] = useState<[Sort, 1 | -1]>(['revenue', -1]), [all, setAll] = useState(false);
  const colors = useMemo(() => colorCats(everything), [everything]);
  const names = useMemo(() => new Map(everything.map(r => [r.menu.toLowerCase(), r.menu])), [everything]);
  const span = useMemo(() => { let a = Infinity, b = -Infinity; rows.forEach(r => { if (r.at !== null) { a = Math.min(a, r.at); b = Math.max(b, r.at); } }); return b > a ? (b - a) / 864e5 : 0; }, [rows]);
  const gran = pickG ?? autoGran(span);
  const d = useMemo(() => dashboard(rows, f, metric, gran, colors), [rows, f, metric, gran, colors]);

  const toggle = <K extends keyof Filter>(k: K, v: Filter[K]) => setF(o => ({ ...o, [k]: o[k] === v ? undefined : v }));
  const cat = (n: string) => toggle('cat', n), pickable = (n: string) => colors.includes(n);
  const money = metric === 'omzet', fmt = money ? rp : porsi, what = money ? 'Omzet' : 'Porsi', per = { hari: 'hari', minggu: 'minggu', bulan: 'bulan' };
  const chips = ([['cat', f.cat], ['menu', f.menu && names.get(f.menu)], ['day', f.day === undefined ? undefined : DAYS[f.day]], ['hour', f.hour === undefined ? undefined : `Jam ${f.hour}.00–${f.hour + 1}.00`], ['branch', f.branch === undefined ? undefined : f.branch || 'Tanpa nama cabang']] as [keyof Filter, string | undefined][]).filter(c => c[1] !== undefined);
  const total = d.items.reduce((s, i) => s + i.revenue, 0) || 1, ranked = d.items.slice(0, 10), topV = ranked[0] ? (money ? ranked[0].revenue : ranked[0].qty) || 1 : 1;
  const table = [...d.items].sort((a, b) => (sort[0] === 'name' ? a.name.localeCompare(b.name, 'id') : a[sort[0]] - b[sort[0]]) * sort[1]);
  const th = (k: Sort, label: string) => <th aria-sort={sort[0] === k ? (sort[1] === 1 ? 'ascending' : 'descending') : undefined}><button onClick={() => setSort(s => [k, s[0] === k ? (-s[1] as 1 | -1) : k === 'name' ? 1 : -1])}>{label}<span aria-hidden="true">{sort[0] === k ? (sort[1] === 1 ? ' ↑' : ' ↓') : ''}</span></button></th>;
  const part = f.menu !== undefined || f.cat !== undefined;

  return <div className="dash">
    <div className="tools no-print">
      <div className="seg" role="group" aria-label="Ukuran"><button aria-pressed={money} onClick={() => setMetric('omzet')}>Omzet</button><button aria-pressed={!money} onClick={() => setMetric('porsi')}>Porsi</button></div>
      {span > 7 && <div className="seg" role="group" aria-label="Kelompok waktu">{(['hari', 'minggu', 'bulan'] as Gran[]).map(g => <button key={g} aria-pressed={gran === g} onClick={() => setG(g)}>{g[0].toUpperCase() + g.slice(1)}</button>)}</div>}
    </div>
    {chips.length ? <div className="active"><span>Disaring:</span>{chips.map(([k, v]) => <button key={k} aria-label={`Hapus saringan ${v}`} onClick={() => setF(o => ({ ...o, [k]: undefined }))}>{v}<span aria-hidden="true" className="no-print"> ✕</span></button>)}{chips.length > 1 && <button className="link no-print" onClick={() => setF({})}>Hapus semua</button>}</div>
      : <p className="muted no-print">Ketuk batang, kategori, atau menu untuk menyaring semua grafik.</p>}

    <dl className="kpi">
      <div><dt>Omzet</dt><dd>{rp(d.revenue)}</dd></div>
      <div><dt>Porsi terjual</dt><dd>{num(d.qty)}</dd></div>
      {d.receipts !== null && <div><dt>Transaksi</dt><dd>{num(d.receipts)}</dd></div>}
      {d.receipts !== null && <div><dt>{part ? 'Omzet pilihan per nota' : 'Rata-rata nota'}</dt><dd>{d.perNote === null ? '–' : rp(d.perNote)}</dd></div>}
      {d.perDay !== null && <div><dt>Rata-rata per hari</dt><dd>{rp(d.perDay)}</dd></div>}
    </dl>
    {d.qty === 0 && <p className="note" role="status">Tidak ada penjualan untuk gabungan saringan ini. Hapus salah satunya.</p>}

    <div className="cards">
      {d.trend.length > 1 && <Card wide title={`${what} per ${per[gran]}`} head={['Waktu', what]} rows={d.trend.map(t => [t.label, fmt(t.value)])}><LineChart name={`${what} per ${per[gran]}`} data={d.trend} fmt={n => fmt(Math.round(n))} avg={d.trendAvg} h={240} /></Card>}
      {d.cats.length > 1 && <Card title="Pembagian kategori" head={['Kategori', what]} rows={d.cats.map(c => [c.name, fmt(c.value)])}><Donut parts={d.cats.map(c => ({ ...c, pick: pickable(c.name) }))} fmt={fmt} short={money ? short : num} sel={f.cat} onPick={cat} /></Card>}
      {d.stack.length > 1 && <Card title={`Kategori per ${per[d.stackGran]}`} head={['Waktu', ...d.cats.map(c => c.name)]} rows={d.stack.map(s => [s.label, ...s.values.map(fmt)])}><Stacked name="Kategori dari waktu ke waktu" data={d.stack} names={d.cats.map(c => c.name)} pickable={pickable} fmt={fmt} sel={f.cat} onPick={cat} /></Card>}
      <Card title={`${Math.min(10, d.items.length)} menu teratas`} sub={`Menurut ${what.toLowerCase()}`} head={['Menu', what]} rows={d.items.map(i => [i.name, fmt(money ? i.revenue : i.qty)])}>
        <ol className="hbars">{ranked.map(i => { const k = i.name.toLowerCase(), v = money ? i.revenue : i.qty; return <li key={k}><button aria-pressed={f.menu === k} data-dim={(f.menu !== undefined && f.menu !== k) || undefined} onClick={() => toggle('menu', k)}><span>{i.name}</span><b>{money ? short(v) : num(v)}</b><i><i style={{ width: `${(v / topV) * 100}%` }} /></i></button></li>; })}</ol></Card>
      {d.items.length >= 4 && <Card title="Harga dan jumlah terjual" sub="Kanan atas: mahal dan laris. Kanan bawah: mahal tetapi jarang dipesan, perlu promosi." head={['Menu', 'Harga rata-rata', 'Porsi']} rows={d.items.map(i => [i.name, rp(i.price), num(i.qty)])}>
        <Scatter name="Harga dan jumlah terjual tiap menu" data={d.items.map(i => ({ id: i.name.toLowerCase(), name: i.name, x: i.price, y: i.qty, note: `${rp(i.price)}, ${porsi(i.qty)}` }))} midX={mid(d.items.map(i => i.price))} midY={mid(d.items.map(i => i.qty))} xName="Harga (Rp)" yName="Porsi terjual" sel={f.menu} onPick={m => toggle('menu', m)} /></Card>}
      {d.openDays > 1 && <Card title={`Rata-rata ${what.toLowerCase()} per hari buka`} head={['Hari', `Rata-rata ${what.toLowerCase()}`]} rows={d.days.map(x => [x.label, fmt(x.value)])}><Columns name="Rata-rata menurut hari" data={d.days} fmt={fmt} sel={f.day} onPick={v => toggle('day', v)} /></Card>}
      {d.hours.length > 1 && <Card title={`${what} per jam`} head={['Jam', what]} rows={d.hours.map(x => [x.label, fmt(x.value)])}><Columns name="Menurut jam" data={d.hours} fmt={fmt} sel={f.hour} onPick={v => toggle('hour', v)} /></Card>}
      {d.heat && <Card wide title="Hari dan jam ramai" head={['Hari', ...d.heat.hours.map(h => `${h}.00`)]} rows={[1, 2, 3, 4, 5, 6, 0].map(x => [DAYS[x], ...d.heat!.cells[x].map(fmt)])}><Heat heat={d.heat} fmt={fmt} picked={[f.day, f.hour]} onPick={(day, hour) => setF(o => (o.day === day && o.hour === hour ? { ...o, day: undefined, hour: undefined } : { ...o, day, hour }))} /></Card>}
      {d.notes.length > 1 && <Card title={`Transaksi per ${per[gran]}`} head={['Waktu', 'Transaksi']} rows={d.notes.map(t => [t.label, num(t.value)])}><LineChart name="Jumlah transaksi" data={d.notes} fmt={n => `${num(Math.round(n))} transaksi`} h={190} /></Card>}
      {d.perNoteTrend.length > 1 && <Card title={part ? 'Omzet pilihan per nota' : 'Rata-rata nota'} head={['Waktu', 'Rata-rata']} rows={d.perNoteTrend.map(t => [t.label, rp(t.value)])}><LineChart name="Rata-rata nota" data={d.perNoteTrend} fmt={rp} h={190} /></Card>}
      {pro && d.branches.length > 1 && <Card wide title={`${what} per cabang`} head={['Cabang', what]} rows={d.branches.map(b => [b.name, fmt(b.value)])}>
        <ol className="hbars">{d.branches.map(b => <li key={b.id}><button aria-pressed={f.branch === b.id} data-dim={(f.branch !== undefined && f.branch !== b.id) || undefined} onClick={() => toggle('branch', b.id)}><span>{b.name}</span><b>{fmt(b.value)}</b><i><i style={{ width: `${(b.value / (d.branches[0].value || 1)) * 100}%` }} /></i></button></li>)}</ol></Card>}
      <section className="card wide-card"><header><h2>Rincian semua menu</h2></header>
        <div className="scroll"><table className="detail"><thead><tr>{th('name', 'Menu')}{th('revenue', 'Omzet')}<th>Bagian</th>{th('qty', 'Porsi')}{th('price', 'Harga')}</tr></thead>
          <tbody>{table.slice(0, all ? undefined : 10).map(i => <tr key={i.name}><th scope="row">{i.name}</th><td>{rp(i.revenue)}</td><td>{num((i.revenue / total) * 100)}%</td><td>{num(i.qty)}</td><td>{rp(i.price)}</td></tr>)}</tbody></table></div>
        {table.length > 10 && <button className="link no-print" onClick={() => setAll(!all)}>{all ? 'Ringkas' : `Lihat semua ${table.length} menu`}</button>}</section>
    </div>
  </div>;
}
