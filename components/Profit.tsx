'use client';
import { useMemo, useState } from 'react';
import type { Row } from '@/lib/csv';
import { addDays, fmtDate, rp, short } from '@/lib/insight';
import { type Book, type Kind, type Line, type Trial, about, costOf, decisions, evaluate, perMonth, profit, readBook, simulate } from '@/lib/profit';
import { PriceSheet } from './PriceUp';
import { Sheet } from './ui';

export const num = (n: number) => n.toLocaleString('id-ID');
const pct = (x: number) => `${Math.round(x * 100)}%`;
export const digits = (s: string) => { const d = s.replace(/\D/g, '').slice(0, 11); return d ? Number(d) : undefined; };
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dateOf = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
type Save = (b: Book) => void;

export function Money({ label, value, onChange, placeholder, hide }: { label: string; value?: number; onChange: (n?: number) => void; placeholder?: string; hide?: boolean }) {
  return <label className="field"><span className={hide ? 'sr' : ''}>{label}</span><span className="money"><i aria-hidden="true">Rp</i><input inputMode="numeric" autoComplete="off" value={value === undefined ? '' : num(value)} placeholder={placeholder} onChange={e => onChange(digits(e.target.value))} /></span></label>;
}

/** Baris isian modal. Untung per porsi langsung terlihat saat mengetik. */
function CostRows({ lines, book, draft, set, onRecipe }: { lines: Line[]; book: Book; draft: Record<string, number | undefined>; set: (k: string, n?: number) => void; onRecipe: (l: Line) => void }) {
  return <ul className="costs">{lines.map(l => {
    const own = !!book.recipes[l.key]?.length, c = own ? costOf(book, l.key) : draft[l.key], u = c === undefined ? null : l.price * (1 - l.fee) - c;
    return <li key={l.key}><div><b>{l.name}</b><small>Harga {rp(l.price)}{u !== null && <>, <span className={u < 0 ? 'neg' : 'pos'}>{u < 0 ? 'rugi' : 'untung'} {rp(Math.abs(u))}</span></>}</small></div>
      {own ? <b className="fixed-cost">{rp(c!)}</b> : <Money hide label={`Modal ${l.name}`} value={draft[l.key]} onChange={n => set(l.key, n)} placeholder="Modal" />}
      <button className="link" aria-label={`Hitung ${l.name} dari resep`} onClick={() => onRecipe(l)}>{own ? 'Ubah resep' : 'Hitung dari resep'}</button></li>;
  })}</ul>;
}
const useDraft = (book: Book) => { const [draft, setDraft] = useState<Record<string, number | undefined>>(book.costs); return [draft, (k: string, n?: number) => setDraft(d => ({ ...d, [k]: n }))] as const; };
const clean = (d: Record<string, number | undefined>) => Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) as Record<string, number>;

export function ProfitTab({ rows, book, save, onTry, own = false }: { rows: Row[]; book: Book; save: Save; /** Kosong bila data diketik sendiri: uji coba butuh laporan bertanggal. */ onTry?: (menu: string, note?: string) => void; own?: boolean }) {
  const p = useMemo(() => profit(rows, book, own), [rows, book, own]), todo = useMemo(() => decisions(rows, p, book), [rows, p, book]);
  const [sheet, setSheet] = useState(false), [recipe, setRecipe] = useState<Line | null>(null), [draft, set] = useDraft(book), [sim, setSim] = useState<{ menu: string; price?: number; n: number }>({ menu: '', n: 0 }), [all, setAll] = useState(false), [rise, setRise] = useState(false);
  const known = p.lines.filter(l => l.cost !== undefined), missing = p.lines.filter(l => l.cost === undefined), top = p.lines.slice(0, 5);
  const saveCosts = (d = draft) => save({ ...book, costs: clean(d) });
  const ranked = [...known].sort((a, b) => b.profit! - a.profit!), topV = Math.max(1, ...ranked.map(l => Math.abs(l.profit!)));
  const sheets = <>{rise && <PriceSheet rows={rows} p={p} book={book} save={save} onClose={() => setRise(false)} />}{sheet && <CostSheet lines={p.lines} channels={p.channels} book={book} onClose={() => setSheet(false)} onSave={b => { save(b); setSheet(false); }} onRecipe={(l, b) => { save(b); setSheet(false); setRecipe(l); }} />}
    {recipe && <RecipeSheet line={recipe} book={book} onClose={() => setRecipe(null)} onSave={b => { save(b); setRecipe(null); }} />}</>;

  if (!known.length) return <>
    <section className="hero"><p>{own ? 'Perkiraan omzet per bulan' : 'Omzet Anda'}</p><strong>{rp(p.revenue)}</strong><p>Berapa untungnya? {own ? 'Isi dulu modal per porsinya.' : 'Belum ketahuan, karena laporan kasir ini tidak memuat modal.'}</p></section>
    <section><h2>Isi modal {top.length} menu teratas</h2><p className="muted">Modal per porsi: bahan dan kemasan saja. {top.length < p.lines.length && `Menu ini menyumbang ${pct(top.reduce((s, l) => s + l.revenue, 0) / (p.revenue || 1))} omzet. `}Perkiraan dulu tidak apa-apa.</p>
      <CostRows lines={top} book={book} draft={draft} set={set} onRecipe={l => { saveCosts(); setRecipe(l); }} />
      <button className="btn primary wide" disabled={!top.some(l => draft[l.key] !== undefined)} onClick={() => saveCosts()}>Hitung untung saya</button>
      <button className="link" onClick={() => setSheet(true)}>Isi semua menu, komisi, dan biaya bulanan</button></section>{sheets}</>;

  return <>
    <section className="hero"><p>{p.net !== null ? 'Untung bersih' : p.coverage > 0.995 ? 'Untung sebelum sewa dan gaji' : `Untung dari ${known.length} menu yang modalnya sudah diisi`}{own && ', perkiraan per bulan'}</p><strong>{rp(p.net ?? p.gross)}</strong>
      <dl><div><dt>Omzet{p.coverage <= 0.995 && ' menu itu'}</dt><dd>{rp(p.known)}</dd></div><div><dt>Modal menu</dt><dd>−{rp(p.cost)}</dd></div>{p.fees > 0 && <div><dt>Komisi aplikasi</dt><dd>−{rp(p.fees)}</dd></div>}{p.net !== null && <div><dt>Biaya bulanan</dt><dd>−{rp(p.fixed)}</dd></div>}</dl></section>
    <div className="row acts no-print"><button className="btn primary" onClick={() => setRise(true)}>Harga bahan naik</button><button className="btn" onClick={() => setSheet(true)}>Ubah modal dan biaya</button></div>
    {missing.length > 0 && <p className="note no-print">{missing.length} menu belum ada modalnya ({pct(1 - p.coverage)} omzet), jadi belum ikut dihitung. <button className="link" onClick={() => setSheet(true)}>Lengkapi</button></p>}
    {p.coverage > 0.995 && !book.fixed && <p className="note no-print">Sewa, gaji, dan listrik belum dipotong. <button className="link" onClick={() => setSheet(true)}>Isi biaya bulanan</button></p>}
    {p.channels.length > 1 && !p.channels.some(c => c.fee) && <p className="note no-print">Laporan ini punya kanal {p.channels.map(c => c.name || 'tanpa nama').slice(0, 3).join(', ')}. <button className="link" onClick={() => setSheet(true)}>Isi komisinya</button></p>}

    <section><h2>Keputusan yang paling berpengaruh</h2>
      {todo.length ? <ol className="insights">{todo.slice(0, all ? undefined : 4).map(d => <li key={d.id}><span className={`tag ${d.tone}`}>{d.tone === 'waspada' ? 'Rugi' : 'Tambah untung'}</span><h3>{d.title}</h3><p>{d.why}</p><p className="do">{d.action}</p>
        {d.menu && <div className="row no-print">{d.price && <button className="link" onClick={() => { setSim(s => ({ menu: d.menu!, price: d.price, n: s.n + 1 })); setTimeout(() => document.getElementById('simulasi')?.scrollIntoView({ behavior: 'smooth' }), 30); }}>Coba harga lain</button>}{onTry && <button className="link" onClick={() => onTry(d.menu!, d.title)}>Jadikan uji coba</button>}</div>}</li>)}</ol>
        : <p className="muted">Tidak ada menu rugi atau bermodal di atas {book.target}% harga jual.</p>}
      {todo.length > 4 && <button className="link no-print" onClick={() => setAll(!all)}>{all ? 'Ringkas' : `Lihat ${todo.length - 4} lainnya`}</button>}</section>

    <Simulator key={sim.n} lines={known} days={p.days} menu={sim.menu} price={sim.price} onTry={onTry} />

    <section><h2>Untung tiap menu</h2><p className="muted">Setelah modal{p.fees > 0 && ' dan komisi'}. Angka dalam kurung adalah peringkat omzetnya.</p>
      <ol className="hbars static">{ranked.map((l, i) => { const r = p.lines.indexOf(l) + 1; return <li key={l.key}><span>{i + 1}. {l.name} ({r})</span><b className={l.profit! < 0 ? 'neg' : ''}>{short(l.profit!)}</b><i><i className={l.profit! < 0 ? 'loss' : ''} style={{ width: `${(Math.abs(l.profit!) / topV) * 100}%` }} /></i><small>{rp(l.unit!)} per porsi, modal {pct(l.ratio!)} dari harga</small></li>; })}</ol></section>

    {p.channels.length > 1 && <section><h2>Untung per kanal</h2><div className="scroll"><table><thead><tr><th>Kanal</th><th>Omzet</th><th>Komisi</th><th>Untung</th></tr></thead><tbody>{p.channels.map(c => <tr key={c.name}><th scope="row">{c.name || 'Tanpa keterangan'}</th><td>{short(c.revenue)}</td><td>{c.fee ? `${num(c.fee)}%` : '–'}</td><td className={c.profit !== null && c.profit < 0 ? 'neg' : ''}>{c.profit === null ? 'Lengkapi modal' : `${short(c.profit)} (${pct(c.profit / (c.revenue || 1))})`}</td></tr>)}</tbody></table></div></section>}
    {sheets}</>;
}

function Simulator({ lines, days, menu, price, onTry }: { lines: Line[]; days: number; menu: string; price?: number; onTry?: (menu: string, note?: string) => void }) {
  const usable = lines.filter(l => l.price > 0), [key, setKey] = useState(menu), l = usable.find(x => x.key === key) ?? usable[0], [to, setTo] = useState(price);
  if (!l) return null;
  const month = perMonth({ days }), step = l.price < 10000 ? 500 : 1000, lo = Math.max(step, Math.round((l.price * 0.7) / 500) * 500), hi = Math.ceil((l.price * 1.5) / 500) * 500, now = to ?? l.price + step, s = simulate(l, now, month);
  const same = now === l.price, up = now > l.price;
  return <section id="simulasi" className="card sim no-print"><h2>Coba ubah harga</h2>
    <label className="field"><span>Menu</span><select value={l.key} onChange={e => { setKey(e.target.value); setTo(undefined); }}>{usable.map(x => <option key={x.key} value={x.key}>{x.name}</option>)}</select></label>
    <label className="field"><span>Harga baru: {rp(now)}</span><input type="range" min={lo} max={hi} step={500} value={now} onChange={e => setTo(Number(e.target.value))} /></label>
    <p className="muted">Sekarang {rp(l.price)}, untung {rp(s.now)} per porsi. Harga baru: {s.next < 0 ? 'rugi' : 'untung'} {rp(Math.abs(s.next))}.</p>
    {!same && <><p className="verdict">{s.now <= 0 ? (s.next > 0 ? 'Harga ini mengubah menu rugi menjadi untung.' : 'Harga ini masih rugi setiap porsi.') : s.next <= 0 ? 'Harga ini rugi, sebanyak apa pun terjual.' : up ? <>Aman selama penjualan turun kurang dari <b>{Math.floor(-s.even! * 100)}%</b>.</> : <>Baru lebih untung kalau penjualan naik lebih dari <b>{Math.ceil(s.even! * 100)}%</b>.</>}</p>
      <table><thead><tr><th>Kalau penjualan</th><th>Perubahan untung{days > 0 && ' per bulan'}</th></tr></thead><tbody>{(up ? [0, -0.1, -0.2, -0.3] : [0, 0.1, 0.25, 0.5]).map(c => { const v = s.at(c); return <tr key={c}><th scope="row">{c === 0 ? 'Tetap' : `${c > 0 ? 'Naik' : 'Turun'} ${Math.abs(c * 100)}%`}</th><td className={v < 0 ? 'neg' : 'pos'}>{v > 0 && '+'}{about(v)}</td></tr>; })}</tbody></table>
      {onTry && <button className="btn wide" onClick={() => onTry(l.key, `Harga ${rp(l.price)} menjadi ${rp(now)}`)}>Jadikan uji coba</button>}</>}
  </section>;
}

function CostSheet({ lines, channels, book, onClose, onSave, onRecipe }: { lines: Line[]; channels: { name: string }[]; book: Book; onClose: () => void; onSave: Save; onRecipe: (l: Line, b: Book) => void }) {
  const [draft, set] = useDraft(book), [fixed, setFixed] = useState<number | undefined>(book.fixed || undefined), [target, setTarget] = useState(String(book.target)), [fees, setFees] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(book.fees).map(([k, v]) => [k, String(v).replace('.', ',')]))), [err, setErr] = useState('');
  const per = (s: string) => { const n = Number(s.replace(',', '.')); return isFinite(n) && n >= 0 && n < 100 ? n : null; };
  const build = (): Book | null => {
    const t = per(target), f = Object.entries(fees).filter(([, v]) => v.trim()).map(([k, v]) => [k, per(v)] as const);
    if (!t || f.some(([, v]) => v === null)) { setErr('Persen harus antara 0 dan 99.'); return null; }
    return { ...book, costs: clean(draft), fixed: fixed ?? 0, target: t, fees: Object.fromEntries(f) as Record<string, number> };
  };
  const restore = async (f: File) => { const b = readBook(await f.text().catch(() => null)); if (!b) setErr('File ini bukan cadangan CafeSync.'); else if (confirm('Ganti semua modal, resep, menu, dan uji coba di HP ini dengan isi cadangan?')) onSave(b); };
  const backup = () => { const b = build(); if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: 'application/json' })); a.download = `cafesync-modal-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  return <Sheet title="Modal dan biaya" onClose={onClose} footer={<>{err && <p className="error" role="alert">{err}</p>}<button className="btn primary wide" onClick={() => { const b = build(); if (b) onSave(b); }}>Simpan</button></>}>
    <Money label="Biaya bulanan (sewa, gaji, listrik)" value={fixed} onChange={setFixed} placeholder="Contoh: 6.000.000" />
    {channels.some(c => c.name) && <fieldset className="fees"><legend>Komisi tiap kanal</legend>{channels.filter(c => c.name).map(c => { const k = c.name.toLowerCase(); return <label key={k}><span>{c.name}</span><input inputMode="decimal" value={fees[k] ?? ''} placeholder="0" onChange={e => setFees(f => ({ ...f, [k]: e.target.value }))} /><i>%</i></label>; })}<p className="muted">Lihat angkanya di aplikasi merchant Anda. Isi 0 kalau laporan kasir sudah dipotong komisi.</p></fieldset>}
    <label className="field"><span>Batas modal dari harga jual (%)</span><input inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} /></label>
    <div><h3>Modal per porsi</h3><p className="muted">Bahan dan kemasan. Kosongkan kalau belum tahu.</p><CostRows lines={lines} book={book} draft={draft} set={set} onRecipe={l => { const b = build(); if (b) onRecipe(l, b); }} /></div>
    <div className="backup"><h3>Cadangan</h3><p className="muted">Data ini hanya ada di browser ini. Simpan salinannya sebelum ganti HP atau membersihkan browser.</p><div className="row"><button className="btn small" onClick={backup}>Simpan cadangan</button><label className="btn small file">Pulihkan<input type="file" accept=".json,application/json" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) restore(f); }} /></label></div></div>
  </Sheet>;
}

interface Part { name: string; price?: number; size?: number; use: string }
export function RecipeSheet({ line, book, onClose, onSave }: { line: Pick<Line, 'key' | 'name'>; book: Book; onClose: () => void; onSave: Save }) {
  const [parts, setParts] = useState<Part[]>(() => { const r = (book.recipes[line.key] ?? []).map(l => { const i = book.ingredients[l.id]; return { name: i.name, price: i.price, size: i.size, use: String(l.use).replace('.', ',') }; }); return r.length ? r : [{ name: '', use: '' }]; });
  const set = (i: number, x: Partial<Part>) => setParts(ps => ps.map((p, k) => (k === i ? { ...p, ...x } : p)));
  const val = (p: Part) => Number(p.use.replace(',', '.')) || 0, ok = parts.filter(p => p.name.trim() && p.price !== undefined && p.size && val(p) > 0), sum = ok.reduce((s, p) => s + (p.price! / p.size!) * val(p), 0);
  const shared = (n: string) => Object.entries(book.recipes).filter(([k, r]) => k !== line.key && r.some(l => l.id === n.trim().toLowerCase())).length;
  const half = parts.some(p => !ok.includes(p) && (p.name.trim() || p.price !== undefined || p.size || p.use));
  return <Sheet title={line.name} onClose={onClose} footer={<button className="btn primary wide" disabled={!ok.length || half} onClick={() => {
    const ingredients = { ...book.ingredients }; ok.forEach(p => { ingredients[p.name.trim().toLowerCase()] = { name: p.name.trim(), price: p.price!, size: p.size! }; });
    onSave({ ...book, ingredients, recipes: { ...book.recipes, [line.key]: ok.map(p => ({ id: p.name.trim().toLowerCase(), use: val(p) })) } });
  }}>{ok.length ? `Pakai modal ${rp(sum)}` : 'Isi bahan dulu'}</button>}>
    <p className="muted">Contoh: susu dibeli Rp20.000 isi 1.000 ml, dipakai 150 ml. Isi dan pemakaian harus satuan yang sama.</p>
    <datalist id="bahan">{Object.values(book.ingredients).map(i => <option key={i.name} value={i.name} />)}</datalist>
    <ol className="recipe">{parts.map((p, i) => { const n = shared(p.name); return <li key={i}>
      <label className="field"><span>Bahan {i + 1}</span><input list="bahan" value={p.name} maxLength={40} onChange={e => { const name = e.target.value, old = book.ingredients[name.trim().toLowerCase()]; set(i, { name, ...(old && p.price === undefined && { price: old.price, size: old.size }) }); }} /></label>
      <div className="three"><Money label="Harga beli" value={p.price} onChange={price => set(i, { price })} /><label className="field"><span>Isi</span><input inputMode="numeric" value={p.size === undefined ? '' : num(p.size)} onChange={e => set(i, { size: digits(e.target.value) })} /></label><label className="field"><span>Dipakai</span><input inputMode="decimal" value={p.use} onChange={e => set(i, { use: e.target.value })} /></label></div>
      {n > 0 && <p className="muted">Dipakai juga di {n} menu lain. Harga baru ikut mengubah modalnya.</p>}
      {parts.length > 1 && <button className="link neg" onClick={() => setParts(ps => ps.filter((_, k) => k !== i))}>Hapus bahan {i + 1}</button>}</li>; })}</ol>
    <button className="btn" onClick={() => setParts(ps => [...ps, { name: '', use: '' }])}>Tambah bahan</button>
    {!!book.recipes[line.key]?.length && <button className="link neg" onClick={() => { const { [line.key]: _, ...recipes } = book.recipes; onSave({ ...book, recipes }); }}>Hapus resep dan isi modal langsung</button>}
  </Sheet>;
}

const KIND: Record<Kind, string> = { harga: 'Harga', promo: 'Promo atau paket', posisi: 'Posisi menu atau foto', resep: 'Resep atau bahan', lain: 'Lainnya' };
export interface NewTrial { menu: string; note: string }
export function TrialTab({ rows, book, save, pro, onPro, open, setOpen }: { rows: Row[]; book: Book; save: Save; pro: boolean; onPro: () => void; open: NewTrial | null; setOpen: (t: NewTrial | null) => void }) {
  const lines = useMemo(() => profit(rows, book).lines, [rows, book]), res = useMemo(() => book.trials.map(t => ({ t, v: evaluate(rows, t, book) })), [rows, book]);
  const full = !pro && book.trials.length >= 1, dated = rows.some(r => r.at !== null);
  const start = () => (full ? onPro() : setOpen({ menu: '', note: '' }));
  return <>
    <section><h2>Apakah perubahan Anda berhasil?</h2><p className="lead">Catat apa yang Anda ubah. Setelah 7 hari, unggah laporan baru dan lihat apakah untungnya benar-benar bertambah.</p>
      {!dated ? <p className="note">Laporan ini tidak punya kolom tanggal, jadi hasil uji coba tidak bisa dihitung.</p> : <button className="btn primary no-print" onClick={start}>Catat perubahan</button>}
      {full && <p className="muted no-print">Versi gratis bisa menyimpan satu uji coba. <button className="link" onClick={onPro}>Lihat Pro</button></p>}</section>
    {res.map(({ t, v }) => <section key={t.id} className="card trial">
      <span className={`tag ${v.state === 'naik' ? 'bagus' : v.state === 'turun' ? 'waspada' : 'netral'}`}>{{ naik: 'Berhasil', turun: 'Merugikan', belum: 'Belum jelas', tunggu: 'Menunggu data', kurang: 'Data awal kurang' }[v.state]}</span>
      <h3>{t.name}</h3><p className="muted">{KIND[t.kind]}{t.note && `: ${t.note}`}. Mulai {fmtDate(dateOf(t.start))}.</p>
      {v.state === 'tunggu' ? <p>Unggah laporan sampai {fmtDate(v.until)} untuk melihat hasil pertama.</p>
        : v.state === 'kurang' ? <p>Perlu laporan minimal 7 hari sebelum {fmtDate(dateOf(t.start))} sebagai pembanding.</p>
          : <><p className="big">{v.state === 'belum' ? 'Selisihnya masih sebesar naik turun harian biasa.' : <>{v.effect > 0 ? '+' : '−'}{about(Math.abs(v.effect))} {v.money} dalam {v.days} hari</>}</p>
            <table><thead><tr><th>{v.days} hari</th><th>Sebelum</th><th>Sesudah</th></tr></thead><tbody><tr><th scope="row">Porsi</th><td>{num(v.qtyBefore)}</td><td>{num(v.qtyAfter)}</td></tr><tr><th scope="row">Harga rata-rata</th><td>{rp(v.priceBefore)}</td><td>{rp(v.priceAfter)}</td></tr><tr><th scope="row">{v.money === 'untung' ? 'Untung' : 'Omzet'}</th><td>{rp(v.before)}</td><td>{rp(v.after)}</td></tr></tbody></table>
            <p className="muted">Penjualan menu lain {Math.abs(v.others) < 0.005 ? 'tetap' : `${v.others > 0 ? 'naik' : 'turun'} ${pct(Math.abs(v.others))}`} di periode yang sama. Tanpa perubahan ini, {v.money}nya diperkirakan {about(v.expected)}.{v.state === 'belum' && v.days < 28 && ' Tambahkan laporan minggu berikutnya agar lebih pasti.'}{v.money === 'omzet' && ' Isi modal menu ini di tab Untung untuk menghitung untungnya.'}</p></>}
      <button className="link neg no-print" onClick={() => confirm(`Hapus catatan uji coba ${t.name}?`) && save({ ...book, trials: book.trials.filter(x => x.id !== t.id) })}>Hapus</button></section>)}
    {!!res.length && <p className="muted">Hasil ini petunjuk, bukan bukti pasti. Ubah satu hal dalam satu waktu supaya penyebabnya jelas.</p>}
    {open && <TrialSheet lines={lines} init={open} onClose={() => setOpen(null)} onSave={t => { save({ ...book, trials: [t, ...book.trials] }); setOpen(null); }} />}
  </>;
}

function TrialSheet({ lines, init, onClose, onSave }: { lines: Line[]; init: NewTrial; onClose: () => void; onSave: (t: Trial) => void }) {
  const [menu, setMenu] = useState(init.menu || lines[0]?.key || ''), [kind, setKind] = useState<Kind>('harga'), [note, setNote] = useState(init.note), [start, setStart] = useState(today()), [old, setOld] = useState<number | undefined>(() => { const c = lines.find(l => l.key === init.menu)?.cost; return c === undefined ? undefined : Math.round(c); });
  const l = lines.find(x => x.key === menu);
  return <Sheet title="Catat perubahan" onClose={onClose} footer={<button className="btn primary wide" disabled={!l || !start} onClick={() => onSave({ id: `${Date.now()}`, menu, name: l!.name, kind, note: note.trim(), start, ...(kind === 'resep' && old !== undefined && { costBefore: old }) })}>Mulai uji coba</button>}>
    <label className="field"><span>Menu</span><select value={menu} onChange={e => setMenu(e.target.value)}>{lines.map(x => <option key={x.key} value={x.key}>{x.name}</option>)}</select></label>
    <label className="field"><span>Yang diubah</span><select value={kind} onChange={e => setKind(e.target.value as Kind)}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    {kind === 'resep' && <><Money label="Modal sebelum diubah" value={old} onChange={setOld} /><p className="muted">Setelah itu perbarui modal barunya di tab Untung.</p></>}
    <label className="field"><span>Catatan</span><input value={note} maxLength={80} onChange={e => setNote(e.target.value)} placeholder="Contoh: naik dari Rp18.000 ke Rp20.000" /></label>
    <label className="field"><span>Mulai berlaku</span><input type="date" value={start} onChange={e => setStart(e.target.value)} /></label>
    <p className="muted">Ubah juga harga atau promonya di aplikasi kasir Anda. CafeSync hanya mencatat dan menilai hasilnya sekitar {fmtDate(addDays(dateOf(start || today()), 6))}.</p>
  </Sheet>;
}
