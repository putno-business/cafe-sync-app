'use client';
import { useMemo, useState } from 'react';
import { rp } from '@/lib/insight';
import { type Book, type OwnMenu, CHANNELS, about, costOf, ownRows, profit } from '@/lib/profit';
import { Money, ProfitTab, RecipeSheet, digits, num } from './Profit';
import { Sheet } from './ui';

type Save = (b: Book) => void;
const key = (s: string) => s.trim().toLowerCase();

/** Untuk penjual yang tidak punya laporan kasir: menu, harga, dan perkiraan porsi diketik sendiri. */
export function OwnReport({ book, save, brand, csv, onCsv, onHome, theme, error }: { book: Book; save: Save; brand: { name: string; logo?: string } | null; csv: boolean; onCsv: () => void; onHome: () => void; theme: React.ReactNode; error: string }) {
  const rows = useMemo(() => ownRows(book), [book]), p = useMemo(() => profit(rows, book, true), [rows, book]);
  const [pick, setTab] = useState<'untung' | 'menu'>(rows.length ? 'untung' : 'menu'), tab = rows.length ? pick : 'menu';
  const go = (t: 'untung' | 'menu') => { setTab(t); scrollTo(0, 0); };
  const known = p.lines.filter(l => l.cost !== undefined);
  const text = [`Perkiraan untung per bulan: ${about(p.net ?? p.gross)}`, `Omzet ${about(p.known)}, modal ${about(p.cost)}, komisi ${about(p.fees)}${p.net !== null ? `, biaya bulanan ${about(p.fixed)}` : ''}`, '', ...[...known].sort((a, b) => b.profit! - a.profit!).slice(0, 5).map(l => `- ${l.name}: ${rp(l.unit!)} per porsi`), '', 'Dihitung dengan CafeSync'].join('\n');
  return <div className="report">
    <header className="top no-print"><button className="brand" aria-label="CafeSync, halaman awal" onClick={onHome}><img src="/icon-192.png" alt="" width={32} height={32} /><span>CafeSync</span></button>{theme}<button className="btn small" onClick={onCsv}>{csv ? 'Laporan CSV' : 'Pakai CSV'}</button></header>
    <div className="print-head"><div>{brand?.logo && <img src={brand.logo} alt="" />}<b>{brand?.name || 'Perkiraan untung'}</b></div><span>Per bulan</span></div>
    <main>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="tabs no-print" role="tablist" aria-label="Tampilan"><button role="tab" aria-selected={tab === 'untung'} disabled={!rows.length} onClick={() => go('untung')}>Untung</button><button role="tab" aria-selected={tab === 'menu'} onClick={() => go('menu')}>Menu saya</button></div>
      {tab === 'untung' ? <ProfitTab own rows={rows} book={book} save={save} /> : <OwnMenus book={book} save={save} />}
      {!brand && <p className="print-foot">Dibuat dengan CafeSync</p>}
    </main>
    <footer className="bar no-print">{tab === 'menu' ? <button className="btn primary" disabled={!rows.length} onClick={() => go('untung')}>Lihat untung saya</button>
      : <>{known.length > 0 && <a className="btn primary" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(text)}`}>Kirim ke WhatsApp</a>}<button className="btn" onClick={() => print()}>Simpan PDF</button></>}</footer>
  </div>;
}

function OwnMenus({ book, save }: { book: Book; save: Save }) {
  const { channels, menus } = book.own, [edit, setEdit] = useState<number | 'baru' | null>(null), [recipe, setRecipe] = useState<string | null>(null);
  const toggle = (c: string) => save({ ...book, own: { ...book.own, channels: CHANNELS.filter(x => (x === c ? !channels.includes(c) : channels.includes(x))) } });
  const line = (name: string) => ({ key: key(name), name });
  return <>
    <section><h2>Jualan lewat mana?</h2><div className="picks" role="group" aria-label="Kanal penjualan">{CHANNELS.map(c => <button key={c} aria-pressed={channels.includes(c)} onClick={() => toggle(c)}>{c}</button>)}</div>
      {channels.some(c => c !== 'Langsung') && <div className="fees">{channels.filter(c => c !== 'Langsung').map(c => <Fee key={c} name={c} value={book.fees[key(c)]} onChange={v => { const { [key(c)]: _, ...fees } = book.fees; save({ ...book, fees: v === undefined ? fees : { ...fees, [key(c)]: v } }); }} />)}<p className="muted">Lihat persennya di aplikasi merchant Anda. Tanpa komisi, untungnya terlihat lebih besar dari kenyataan.</p></div>}</section>
    <section><h2>Menu dan penjualan</h2>
      {menus.length ? <ul className="own">{menus.map((m, i) => { const c = costOf(book, key(m.name)), sell = channels.filter(x => m.sell[x]?.price && m.sell[x]?.week); return <li key={m.name}><div><b>{m.name}</b><small>{sell.length ? sell.map(x => `${x} ${rp(m.sell[x].price)}, ${num(m.sell[x].week)} porsi/minggu`).join(' · ') : 'Belum ada harga dan porsi untuk kanal ini'}</small><small>{c === undefined ? 'Modal belum diisi' : `Modal ${rp(c)}`}</small></div>
        <div className="row"><button className="link" aria-label={`Ubah ${m.name}`} onClick={() => setEdit(i)}>Ubah</button><button className="link" aria-label={`Resep ${m.name}`} onClick={() => setRecipe(m.name)}>{book.recipes[key(m.name)]?.length ? 'Ubah resep' : 'Hitung dari resep'}</button></div></li>; })}</ul>
        : <p className="lead">Mulai dari 3 menu terlaris. Perkiraan dulu tidak apa-apa.</p>}
      <button className={menus.length ? 'btn' : 'btn primary'} disabled={!channels.length} onClick={() => setEdit('baru')}>Tambah menu</button>{!channels.length && <p className="muted">Pilih dulu tempat Anda berjualan.</p>}</section>
    {edit !== null && <MenuSheet key={`${edit}-${menus.length}`} book={book} index={edit === 'baru' ? null : edit} onClose={() => setEdit(null)} onSave={(b, again) => { save(b); setEdit(again ? 'baru' : null); }} />}
    {recipe !== null && <RecipeSheet line={line(recipe)} book={book} onClose={() => setRecipe(null)} onSave={b => { save(b); setRecipe(null); }} />}</>;
}

function Fee({ name, value, onChange }: { name: string; value?: number; onChange: (v?: number) => void }) {
  const [s, setS] = useState(value === undefined ? '' : String(value).replace('.', ',')), n = Number(s.replace(',', '.')), bad = s.trim() !== '' && !(n >= 0 && n < 100);
  return <><label><span>Komisi {name}</span><input inputMode="decimal" value={s} aria-invalid={bad} placeholder="0" onChange={e => { const v = e.target.value, x = Number(v.replace(',', '.')); setS(v); if (!v.trim()) onChange(undefined); else if (x >= 0 && x < 100) onChange(x); }} /><i>%</i></label>{bad && <p className="error" role="alert">Isi angka antara 0 dan 99.</p>}</>;
}

function MenuSheet({ book, index, onClose, onSave }: { book: Book; index: number | null; onClose: () => void; onSave: (b: Book, again: boolean) => void }) {
  const { channels, menus } = book.own, old = index === null ? null : menus[index], was = old ? key(old.name) : '', fromRecipe = !!book.recipes[was]?.length;
  const [name, setName] = useState(old?.name ?? ''), [sell, setSell] = useState<Record<string, { price?: number; week?: number }>>(old?.sell ?? {}), [cost, setCost] = useState<number | undefined>(book.costs[was]);
  const k = key(name), twin = menus.some((m, i) => i !== index && key(m.name) === k), full = channels.filter(c => sell[c]?.price && sell[c]?.week), half = channels.some(c => !full.includes(c) && (sell[c]?.price || sell[c]?.week));
  const why = !k ? 'Isi nama menu.' : twin ? 'Menu dengan nama ini sudah ada.' : half ? 'Lengkapi harga dan porsi di setiap kanal yang diisi.' : !full.length ? 'Isi harga dan porsi di minimal satu kanal.' : '';
  const done = (again: boolean) => {
    const item: OwnMenu = { name: name.trim(), sell: Object.fromEntries(Object.entries(sell).filter(([, s]) => s.price && s.week)) as OwnMenu['sell'] };
    const costs = { ...book.costs }, recipes = { ...book.recipes };
    if (was && was !== k) { delete costs[was]; if (recipes[was]) { recipes[k] = recipes[was]; delete recipes[was]; } }
    if (cost === undefined) delete costs[k]; else costs[k] = cost;
    onSave({ ...book, costs, recipes, own: { ...book.own, menus: old ? menus.map((m, i) => (i === index ? item : m)) : [...menus, item] } }, again);
  };
  return <Sheet title={old ? 'Ubah menu' : 'Tambah menu'} onClose={onClose} footer={<>{why && (k || full.length > 0) && <p className="sum" role="status">{why}</p>}<div className="pair"><button className="btn primary" disabled={!!why} onClick={() => done(false)}>Simpan</button>{!old && <button className="btn" disabled={!!why} onClick={() => done(true)}>Simpan, tambah lagi</button>}</div></>}>
    <label className="field"><span>Nama menu</span><input value={name} maxLength={50} autoComplete="off" placeholder="Contoh: Ayam Geprek" onChange={e => setName(e.target.value)} /></label>
    {channels.map(c => <fieldset className="sell" key={c}><legend>{c}</legend><Money label="Harga jual" value={sell[c]?.price} onChange={price => setSell(s => ({ ...s, [c]: { ...s[c], price } }))} /><label className="field"><span>Porsi per minggu</span><input inputMode="numeric" autoComplete="off" value={sell[c]?.week === undefined ? '' : num(sell[c].week!)} onChange={e => { const week = digits(e.target.value.slice(0, 7)); setSell(s => ({ ...s, [c]: { ...s[c], week } })); }} /></label></fieldset>)}
    {fromRecipe ? <p className="note">Modal {rp(costOf(book, was)!)} dihitung dari resep.</p> : <><Money label="Modal per porsi (bahan dan kemasan)" value={cost} onChange={setCost} placeholder="Boleh perkiraan" /><p className="muted">Belum tahu? Kosongkan dulu, lalu pakai Hitung dari resep.</p></>}
    {old && <button className="link neg" onClick={() => confirm(`Hapus ${old.name} dari daftar?`) && onSave({ ...book, own: { ...book.own, menus: menus.filter((_, i) => i !== index) } }, false)}>Hapus menu ini</button>}
  </Sheet>;
}
