'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ColMap, type Field, type Table, mergeRows, readTable, toRows, usable } from '@/lib/csv';
import { type Analysis, type Comparison, DAYS, analyze, byBranch, compareMonths, fmtDate, monthName, monthOf, monthsIn, rp, shareText, short } from '@/lib/insight';
import { sampleBook, sampleCsv } from '@/lib/sample';
import { type Book, emptyBook, readBook } from '@/lib/profit';
import { type SavedFile, loadFiles, readFile, saveFiles } from '@/lib/storage';
import { type License, verify } from '@/lib/license';
import { PUBLIC_KEY } from '@/lib/license-key';
import { SELLER } from '@/lib/config';
import Dashboard from './Dashboard';
import { Heat } from './Charts';
import { type NewTrial, ProfitTab, TrialTab } from './Profit';
import { OwnReport } from './Own';
import { Icon, Sheet } from './ui';

interface Brand { name: string; logo?: string }
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} } };
const THEME = 'cafesync-tema', SOURCE = 'cafesync-sumber';
const wantsDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
const isDark = () => document.documentElement.dataset.theme === 'dark';
/** Mengikuti tema HP sampai pengguna memilih sendiri. Tema awal dipasang skrip di layout.tsx agar layar tidak berkedip. */
function ThemeButton() {
  const [dark, setDark] = useState(false);
  const set = (d: boolean) => { document.documentElement.dataset.theme = d ? 'dark' : 'light'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', d ? '#101c27' : '#ffffff'); setDark(d); };
  useEffect(() => {
    set(isDark());
    const mq = matchMedia('(prefers-color-scheme: dark)'), follow = () => { if (!store.get(THEME)) set(mq.matches); };
    // Cetak selalu terang supaya hemat tinta dan mudah dibaca.
    let was = false;
    const before = () => { was = isDark(); document.documentElement.dataset.theme = 'light'; }, after = () => set(was);
    mq.addEventListener('change', follow); addEventListener('beforeprint', before); addEventListener('afterprint', after);
    return () => { mq.removeEventListener('change', follow); removeEventListener('beforeprint', before); removeEventListener('afterprint', after); };
  }, []);
  return <button className="icon-btn" aria-label={dark ? 'Pakai mode terang' : 'Pakai mode gelap'} onClick={() => {
    const d = !dark; set(d);
    // Pilihan yang sama dengan tema HP berarti kembali mengikuti HP.
    store.set(THEME, d === wantsDark() ? '' : d ? 'dark' : 'light');
  }}><Icon name={dark ? 'terang' : 'gelap'} /></button>;
}
type Tab = 'untung' | 'uji' | 'saran' | 'dashboard';
const TABS: [Tab, string][] = [['untung', 'Untung'], ['uji', 'Uji coba'], ['saran', 'Saran'], ['dashboard', 'Dashboard']];
type SheetName = null | 'files' | 'pro' | 'brand';
type Loaded = SavedFile & { branch?: string };

export default function App() {
  const [files, setFiles] = useState<Loaded[]>([]);
  const [sample, setSample] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [mapping, setMapping] = useState<Loaded | null>(null);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [license, setLicense] = useState<License | null>(null);
  const [brand, setBrand] = useState<Brand>({ name: '' });
  const [book, setBook] = useState<Book>(emptyBook), [demo, setDemo] = useState<Book>(sampleBook);
  /** `own`: data diketik sendiri, `csv`: laporan kasir, null: ikut data yang ada. */
  const [src, setSrc] = useState<null | 'own' | 'csv'>(null);
  const input = useRef<HTMLInputElement>(null);

  const activate = useCallback(async (code: string) => {
    const l = await verify(code, PUBLIC_KEY);
    if (!l) return 'Kode tidak dikenali. Salin seluruh link dari penjual.';
    if (l.expired) return `Kode ini sudah berakhir pada ${l.until}.`;
    store.set('cafesync-kode', code); setLicense(l);
    setBrand(b => { const n = b.name ? b : { ...b, name: l.name }; store.set('cafesync-toko', JSON.stringify(n)); return n; });
    return '';
  }, []);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(console.error);
    try { const b = JSON.parse(store.get('cafesync-toko') ?? 'null'); if (b) setBrand(b); } catch {}
    const saved = readBook(store.get('cafesync-modal')); if (saved) setBook(saved);
    if (store.get(SOURCE) === 'own') setSrc('own');
    const old = store.get('cafesync-kode');
    if (old) verify(old, PUBLIC_KEY).then(l => l && setLicense(c => c ?? l));
    const fromLink = async () => {
      if (!location.hash.startsWith('#kode=')) return;
      const code = location.hash; history.replaceState(null, '', location.pathname);
      setMsg((await activate(code)) || 'Pro aktif. Terima kasih!');
    };
    fromLink(); addEventListener('hashchange', fromLink);
    loadFiles().then(setFiles).catch(console.error).finally(() => setReady(true));
    return () => removeEventListener('hashchange', fromLink);
  }, [activate]);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 4500); return () => clearTimeout(t); }, [msg]);

  const choose = (s: null | 'own' | 'csv') => { setSrc(s); store.set(SOURCE, s ?? ''); scrollTo(0, 0); };
  const keep = async (next: Loaded[]) => {
    setSample(false); setFiles(next); choose('csv');
    try { await saveFiles(next); } catch { setMsg('Laporan tampil, tetapi tidak bisa disimpan di browser ini.'); }
  };
  const open = async (picked: File[]) => {
    setBusy(true); setError('');
    const next = [...files]; let same = 0, ask: Loaded | null = null; const errs: string[] = [];
    // Beri waktu browser menampilkan status sebelum file besar dibaca.
    await new Promise(r => setTimeout(r, 30));
    for (const f of picked) try {
      const text = await readFile(f), t = readTable(text);
      if (next.some(x => x.text === text)) { same++; continue; }
      const file: Loaded = { id: `${Date.now()}-${Math.random()}`, name: f.name, text, map: t.map };
      if (!usable(t.map)) { ask ??= file; continue; }
      if (!toRows(t).rows.length) throw new Error(`${f.name}: tidak ada baris penjualan yang bisa dibaca.`);
      next.push(file);
    } catch (e: any) { errs.push(e.message); }
    if (next.length > files.length) await keep(next);
    if (errs.length) setError(errs.join(' ')); else if (same) setMsg(`${same} file sudah pernah ditambahkan.`);
    if (ask) setMapping(ask);
    setBusy(false);
  };
  const pick = () => input.current!.click();
  const saveBook = (b: Book) => { setBook(b); store.set('cafesync-modal', JSON.stringify(b)); if (store.get('cafesync-modal') === null) setMsg('Modal tidak bisa disimpan di browser ini. Simpan cadangannya.'); };

  const sampleFile = useMemo<Loaded[]>(() => { if (!sample) return []; const text = sampleCsv(); return [{ id: 's', name: 'Data contoh', text, map: readTable(text).map }]; }, [sample]);
  const active = sample ? sampleFile : files;
  const isPro = !!license && !license.expired;
  const loaded = useMemo(() => {
    const parsed = active.map(f => { const t = readTable(f.text); const extra = f.map.channel === undefined && t.map.channel !== undefined && !Object.values(f.map).includes(t.map.channel) ? { channel: t.map.channel } : {}, r = toRows({ ...t, map: { ...f.map, ...extra } }); return { ...r, rows: r.rows.map(x => ({ ...x, branch: x.branch || f.branch || '' })) }; });
    return { rows: mergeRows(parsed.map(p => p.rows)), skipped: parsed.reduce((s, p) => s + p.skipped, 0) };
  }, [active]);

  return <>
    <input ref={input} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain,application/vnd.ms-excel" multiple hidden onChange={e => { const f = [...e.target.files!]; e.target.value = ''; if (f.length) open(f); }} />
    {!ready ? <div className="wait">Membuka…</div>
      : !sample && (src === 'own' || (!src && !files.length && book.own.menus.length > 0)) ? <OwnReport book={book} save={saveBook} brand={isPro ? brand : null} csv={files.length > 0} onCsv={() => (files.length ? choose('csv') : pick())} onHome={() => choose('csv')} theme={<ThemeButton />} error={error} />
      : loaded.rows.length ? <Report key={sample ? 's' : 'f'} {...loaded} sample={sample} pro={isPro || sample} brand={isPro ? brand : null} book={sample ? demo : book} saveBook={sample ? setDemo : saveBook} busy={busy} error={error} onAdd={pick} onExit={() => setSample(false)} show={setSheet} />
        : <Start busy={busy} error={error} onPick={pick} onDrop={open} onOwn={() => choose('own')} hasOwn={book.own.menus.length > 0} onSample={() => { setSample(true); scrollTo(0, 0); }} onPro={() => setSheet('pro')} />}
    {mapping && <MapSheet file={mapping} onClose={() => setMapping(null)} onSave={async f => { await keep(files.some(x => x.id === f.id) ? files.map(x => (x.id === f.id ? f : x)) : [...files, f]); setMapping(null); }} />}
    {sheet === 'files' && <FilesSheet files={files} pro={isPro} onClose={() => setSheet(null)} onChange={keep} onMap={f => { setSheet(null); setMapping(f); }} onAdd={() => { setSheet(null); pick(); }} onOwn={() => { setSheet(null); choose('own'); }} onPro={() => setSheet('pro')} />}
    {sheet === 'pro' && <ProSheet license={license} onClose={() => setSheet(null)} activate={activate} />}
    {sheet === 'brand' && <BrandSheet brand={brand} onClose={() => setSheet(null)} onSave={b => { setBrand(b); store.set('cafesync-toko', JSON.stringify(b)); setSheet(null); }} />}
    <div className="toast-wrap" role="status">{msg && <div className="toast">{msg}</div>}</div>
  </>;
}

function Start({ busy, error, onPick, onDrop, onOwn, hasOwn, onSample, onPro }: { onOwn: () => void; hasOwn: boolean; busy: boolean; error: string; onPick: () => void; onDrop: (f: File[]) => void; onSample: () => void; onPro: () => void }) {
  const [over, setOver] = useState(false);
  return <main className="start">
    <header className="brand"><img src="/icon-192.png" alt="" width={40} height={40} />CafeSync<ThemeButton /></header>
    <h1>Laris belum tentu untung. Cek menu Anda.</h1>
    <p className="lead">Hitung untung tiap menu setelah modal dan komisi aplikasi. Saat harga bahan naik, langsung lihat menu mana yang harus naik harga dan berapa.</p>
    <div className={over ? 'drop over' : 'drop'} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; if (f.length) onDrop(f); }}>
      <button className="btn primary big" disabled={busy} onClick={onPick}><Icon name="unggah" />{busy ? 'Membaca file…' : 'Pilih file CSV'}</button>
      <button className="btn big" disabled={busy} onClick={onOwn}>{hasOwn ? 'Buka menu saya' : 'Isi sendiri, tanpa CSV'}</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="link" disabled={busy} onClick={onSample}>Lihat contoh hasil</button>
    <p className="muted">Tanpa daftar dan tanpa pengaturan. Data Anda tetap di HP ini dan tidak dikirim ke server.</p>
    <section className="how"><h2>Dari mana file CSV-nya?</h2><p>Buka aplikasi kasir Anda, cari menu Laporan Penjualan atau Detail Penjualan, lalu pilih Ekspor atau Unduh sebagai CSV. Kalau hanya ada Excel, buka di Google Sheets dan unduh sebagai CSV.</p>
      <p>Yang wajib ada hanya kolom nama menu dan total atau harga. Kolom tanggal, jam, nomor nota, dan jenis order membuat hasilnya lebih lengkap.</p></section>
    <button className="link" onClick={onPro}>Lihat fitur Pro atau masukkan kode</button>
  </main>;
}

function Report({ rows, skipped, sample, pro, brand, book, saveBook, busy, error, onAdd, onExit, show }: { book: Book; saveBook: (b: Book) => void; rows: ReturnType<typeof mergeRows>; skipped: number; sample: boolean; pro: boolean; brand: Brand | null; busy: boolean; error: string; onAdd: () => void; onExit: () => void; show: (s: SheetName) => void }) {
  const months = useMemo(() => monthsIn(rows), [rows]);
  const [pickM, setMonth] = useState<number | null>(null);
  const month = pickM !== null && months.includes(pickM) ? pickM : null;
  const shown = useMemo(() => (month === null ? rows : rows.filter(r => r.at !== null && monthOf(r.at) === month)), [rows, month]);
  const a = useMemo(() => analyze(shown), [shown]);
  const cmp = useMemo(() => (pro && months.length ? compareMonths(rows, month ?? months[0]) : null), [pro, rows, month, months]);
  const branches = useMemo(() => (pro ? byBranch(shown) : []), [pro, shown]);
  const [all, setAll] = useState(false), [tab, setTab] = useState<Tab>('untung'), [trial, setTrial] = useState<NewTrial | null>(null);
  const go = (t: Tab) => { setTab(t); scrollTo(0, 0); };
  const tryIt = (menu: string, note = '') => { go('uji'); if (pro || !book.trials.length) setTrial({ menu, note }); else show('pro'); };

  return <div className={tab === 'dashboard' ? 'report on-dash' : 'report'}>
    <header className="top no-print"><button className="brand" aria-label="CafeSync" onClick={() => (sample ? onExit() : show('files'))}><img src="/icon-192.png" alt="" width={32} height={32} /><span>CafeSync</span></button><ThemeButton />
      {sample ? <button className="btn small" onClick={onExit}>Tutup contoh</button> : <><button className="btn small" onClick={() => show('files')}>File</button><button className="btn small" disabled={busy} onClick={onAdd}>{busy ? 'Membaca…' : 'Tambah'}</button></>}</header>
    <div className="print-head"><div>{brand?.logo && <img src={brand.logo} alt="" />}<b>{brand?.name || 'Laporan penjualan'}</b></div>{a.from !== null && <span>{fmtDate(a.from)} – {fmtDate(a.to!)}</span>}</div>
    <main>
      {sample && <p className="note no-print">Ini data rekaan, termasuk fitur Pro. <button className="link" onClick={onAdd}>Pakai file saya</button></p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="tabs no-print" role="tablist" aria-label="Tampilan">{TABS.map(([t, label]) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{label}</button>)}</div>
      {months.length > 1 && tab !== 'uji' && <div className="chips no-print" role="group" aria-label="Periode"><button aria-pressed={month === null} onClick={() => setMonth(null)}>Semua</button>{months.map(m => <button key={m} aria-pressed={m === month} onClick={() => setMonth(m)}>{monthName(m)}</button>)}</div>}
      {tab === 'untung' ? <ProfitTab key={sample ? 's' : 'f'} rows={shown} book={book} save={saveBook} onTry={tryIt} />
        : tab === 'uji' ? <TrialTab rows={rows} book={book} save={saveBook} pro={pro} onPro={() => show('pro')} open={trial} setOpen={setTrial} />
        : tab === 'dashboard' ? <Dashboard rows={shown} everything={rows} pro={pro} /> : <>
      <section className="hero"><p>Omzet{a.from !== null && ` ${fmtDate(a.from, false)} – ${fmtDate(a.to!)}`}</p><strong>{rp(a.revenue)}</strong>
        <dl>{a.receipts !== null && <><div><dt>Transaksi</dt><dd>{a.receipts.toLocaleString('id-ID')}</dd></div><div><dt>Rata-rata nota</dt><dd>{rp(a.avg!)}</dd></div></>}<div><dt>Porsi terjual</dt><dd>{a.qty.toLocaleString('id-ID')}</dd></div></dl></section>
      <section><h2>Yang perlu Anda lakukan</h2>{a.note && <p className="note">{a.note}</p>}
        {a.insights.length ? <ol className="insights">{a.insights.map(i => <li key={i.id}><span className={`tag ${i.kind}`}>{{ peluang: 'Peluang', waspada: 'Perlu dicek', bagus: 'Kabar baik' }[i.kind]}</span><h3>{i.title}</h3><p>{i.detail}</p><p className="do">{i.action}</p></li>)}</ol>
          : <p className="muted">Belum ada pola yang cukup jelas. Tambahkan laporan minggu atau bulan lain.</p>}</section>
      {a.trend.length > 1 && <section><h2>Omzet per {a.unit}</h2><Bars data={a.trend} /></section>}
      {a.heat && <section><h2>Kapan pembeli datang</h2><Heat heat={a.heat} fmt={rp} /></section>}
      <section><h2>Menu penghasil omzet</h2><Rank data={a.items.slice(0, all ? undefined : 8).map(i => ({ name: i.name, value: i.revenue, sub: `${i.qty.toLocaleString('id-ID')} porsi` }))} max={a.items[0].revenue} />
        {a.items.length > 8 && <button className="link no-print" onClick={() => setAll(!all)}>{all ? 'Ringkas' : `Lihat semua ${a.items.length} menu`}</button>}</section>
      {a.cats.length > 1 && <section><h2>Kategori</h2><Rank data={a.cats.map(c => ({ name: c.name, value: c.revenue, sub: `${Math.round((c.revenue / a.revenue) * 100)}%` }))} max={a.cats[0].revenue} /></section>}
      {pro ? <>
        <section className={cmp ? '' : 'no-print'}><h2>Dibanding bulan sebelumnya</h2>{cmp ? <Compare c={cmp} /> : <p className="muted">Perlu data dua bulan berurutan. Tambahkan laporan bulan sebelumnya.</p>}</section>
        <section className={branches.length > 1 ? '' : 'no-print'}><h2>Perbandingan cabang</h2>{branches.length > 1 ? <div className="scroll"><table><thead><tr><th>Cabang</th><th>Omzet</th><th>Rata-rata nota</th><th>Menu teratas</th></tr></thead><tbody>{branches.map(b => <tr key={b.name}><th scope="row">{b.name}</th><td>{rp(b.revenue)}</td><td>{b.avg === null ? '–' : rp(b.avg)}</td><td>{b.top}</td></tr>)}</tbody></table></div>
          : <p className="muted">Semua data berasal dari satu cabang. Beri nama cabang pada tiap file lewat tombol File.</p>}</section>
      </> : <section className="lock no-print"><h2>Fitur Pro</h2><ul><li>Uji coba tanpa batas, untuk tahu perubahan mana yang menambah untung</li><li>Bandingkan dengan bulan sebelumnya, lengkap dengan menu yang naik dan turun</li><li>Bandingkan omzet antar cabang</li><li>Laporan PDF dengan nama dan logo toko</li></ul><button className="btn" onClick={() => show('pro')}>Lihat harga Pro</button></section>}
      </>}
      {skipped > 0 && <p className="muted">{skipped.toLocaleString('id-ID')} baris tidak dihitung karena kosong, baris total, dibatalkan, atau tanggalnya tidak terbaca.</p>}
      {!brand && <p className="print-foot">Dibuat dengan CafeSync</p>}
    </main>
    <footer className="bar no-print"><a className="btn primary" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shareText(a))}`}>Kirim ke WhatsApp</a><button className="btn" onClick={() => print()}>Simpan PDF</button>{brand && <button className="btn" onClick={() => show('brand')}>Logo</button>}</footer>
  </div>;
}

/** Satu seri, satu warna. Geser jari atau tekan panah untuk membaca nilai tiap batang. */
function Bars({ data }: { data: Analysis['trend'] }) {
  const top = data.reduce((m, d, i) => (d.value > data[m].value ? i : m), 0);
  const [sel, setSel] = useState<number | null>(null);
  const i = sel !== null && sel < data.length ? sel : top, max = data[top].value || 1;
  const at = (e: React.PointerEvent) => { const b = e.currentTarget.getBoundingClientRect(); setSel(Math.max(0, Math.min(data.length - 1, Math.floor(((e.clientX - b.left) / b.width) * data.length)))); };
  return <div className="chart">
    <p className="read"><b>{rp(data[i].value)}</b><span>{data[i].label}{i === top && ' (tertinggi)'}</span></p>
    <div className="plot" role="slider" tabIndex={0} aria-label="Omzet per periode" aria-valuemin={0} aria-valuemax={data.length - 1} aria-valuenow={i} aria-valuetext={`${data[i].label}: ${rp(data[i].value)}`}
      onPointerDown={at} onPointerMove={at} onKeyDown={e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); setSel(Math.max(0, Math.min(data.length - 1, i + d))); } }}>
      {data.map((d, k) => <span key={k} className={k === i ? 'on' : ''}><i style={{ height: `${(d.value / max) * 100}%` }} /></span>)}</div>
    <p className="ends"><span>{data[0].label.replace(/^\w+, /, '')}</span><span>{data.at(-1)!.label.replace(/^\w+, /, '')}</span></p>
  </div>;
}

const Rank = ({ data, max }: { data: { name: string; value: number; sub: string }[]; max: number }) => <ol className="rank">{data.map(d => <li key={d.name}><span>{d.name}</span><b>{rp(d.value)}</b><i><i style={{ width: `${(d.value / max) * 100}%` }} /></i><small>{d.sub}</small></li>)}</ol>;

function Compare({ c }: { c: Comparison }) {
  const f = (n: number, m: boolean) => (m ? short(n) : Math.round(n).toLocaleString('id-ID'));
  const s = (n: number) => new Date(n).toLocaleDateString('id-ID', { month: 'short' });
  return <><div className="scroll"><table><thead><tr><th /><th>{s(c.prev)}</th><th>{s(c.now)}</th><th>Ubah</th></tr></thead><tbody>{c.lines.map(l => { const x = l.prev ? Math.round(((l.now - l.prev) / l.prev) * 100) : 0; return <tr key={l.label}><th scope="row">{l.label}</th><td>{f(l.prev, l.money)}</td><td>{f(l.now, l.money)}</td><td className={x < 0 ? 'neg' : x > 0 ? 'pos' : ''}>{x > 0 ? '+' : ''}{x}%</td></tr>; })}</tbody></table></div>
    {c.note && <p className="muted">{c.note}</p>}
    <div className="two">{([['Naik paling banyak', c.up], ['Turun paling banyak', c.down]] as const).map(([t, l]) => l.length > 0 && <div key={t}><h3>{t}</h3><ul>{l.map(x => <li key={x.name}><span>{x.name}</span><b>{x.diff > 0 ? '+' : '-'}{short(Math.abs(x.diff))}</b></li>)}</ul></div>)}</div></>;
}

const FIELD: [Field, string][] = [['menu', 'Nama menu (wajib)'], ['total', 'Total harga'], ['price', 'Harga satuan'], ['qty', 'Jumlah terjual'], ['date', 'Tanggal'], ['time', 'Jam'], ['trx', 'Nomor nota'], ['cat', 'Kategori'], ['customer', 'Nama pelanggan'], ['channel', 'Kanal (GoFood, kasir, dan lain-lain)'], ['branch', 'Cabang']];
function MapSheet({ file, onClose, onSave }: { file: Loaded; onClose: () => void; onSave: (f: Loaded) => void }) {
  const t = useMemo<Table>(() => readTable(file.text), [file]);
  const [map, setMap] = useState<ColMap>(file.map);
  const count = useMemo(() => (usable(map) ? toRows({ ...t, map }).rows.length : 0), [t, map]);
  const eg = (i: number) => t.rows.find(r => r[i])?.[i] ?? '';
  return <Sheet title="Cocokkan kolom" onClose={onClose} footer={<button className="btn primary wide" disabled={!count} onClick={() => onSave({ ...file, map })}>{count ? `Pakai ${count.toLocaleString('id-ID')} baris` : 'Pilih nama menu dan total atau harga'}</button>}>
    <p>Pilih kolom di {file.name} yang berisi data berikut. Yang tidak ada biarkan kosong.</p>
    {FIELD.map(([f, l]) => <label className="field" key={f}><span>{l}</span><select value={map[f] ?? ''} onChange={e => setMap(m => ({ ...m, [f]: e.target.value === '' ? undefined : Number(e.target.value) }))}><option value="">Tidak ada</option>{t.headers.map((h, i) => <option key={i} value={i}>{h || `Kolom ${i + 1}`}{eg(i) && ` (contoh: ${eg(i).slice(0, 24)})`}</option>)}</select></label>)}
  </Sheet>;
}

function FilesSheet({ files, pro, onClose, onChange, onMap, onAdd, onOwn, onPro }: { onOwn: () => void; files: Loaded[]; pro: boolean; onClose: () => void; onChange: (f: Loaded[]) => void; onMap: (f: Loaded) => void; onAdd: () => void; onPro: () => void }) {
  return <Sheet title="File laporan" onClose={onClose} footer={<button className="btn primary wide" onClick={onAdd}>Tambah file CSV</button>}>
    <ul className="files">{files.map(f => <li key={f.id}><b>{f.name}</b>
      {pro && <label className="field"><span>Nama cabang</span><input defaultValue={f.branch} maxLength={30} placeholder="Contoh: Cabang Barat" onBlur={e => { const branch = e.target.value.trim(); if (branch !== (f.branch ?? '')) onChange(files.map(x => (x.id === f.id ? { ...x, branch } : x))); }} /></label>}
      <div><button className="link" onClick={() => onMap(f)}>Cocokkan kolom</button><button className="link neg" onClick={() => onChange(files.filter(x => x.id !== f.id))}>Hapus</button></div></li>)}</ul>
    <p className="muted">Baris yang sama di beberapa file hanya dihitung sekali. Semua file tersimpan di browser ini saja.</p>
    <button className="link" onClick={onOwn}>Buka menu yang diisi sendiri</button>
    <button className="link" onClick={onPro}>{pro ? 'Status Pro' : 'Lihat fitur Pro atau masukkan kode'}</button>
    {files.length > 1 && <button className="link neg" onClick={() => confirm('Hapus semua file laporan dari browser ini?') && onChange([])}>Hapus semua file</button>}
  </Sheet>;
}

function ProSheet({ license, onClose, activate }: { license: License | null; onClose: () => void; activate: (c: string) => Promise<string> }) {
  const [code, setCode] = useState(''), [err, setErr] = useState(''), [shop, setShop] = useState(license?.name ?? '');
  const [plan, setPlan] = useState(SELLER.plans.at(-1)!);
  const on = license && !license.expired;
  return <Sheet title="CafeSync Pro" onClose={onClose}>
    {license && <p className={on ? 'note' : 'error'}>{on ? 'Aktif' : 'Sudah berakhir'} untuk <b>{license.name}</b>, sampai {fmtDate(new Date(license.until + 'T12:00').getTime())}.</p>}
    <ul className="checks">{['Uji coba tanpa batas: tahu perubahan mana yang menambah untung', 'Perbandingan dengan bulan sebelumnya', 'Perbandingan omzet antar cabang', 'Laporan PDF dengan nama dan logo toko'].map(x => <li key={x}><Icon name="cek" />{x}</li>)}</ul>
    <fieldset className="plans"><legend>{on ? 'Perpanjang' : 'Pilih paket'}</legend>{SELLER.plans.map(p => <label key={p.id}><input type="radio" name="plan" checked={p === plan} onChange={() => setPlan(p)} /><span>{p.label}</span><b>{rp(p.price)}</b></label>)}</fieldset>
    <label className="field"><span>Nama toko</span><input value={shop} maxLength={60} onChange={e => setShop(e.target.value)} placeholder="Contoh: Kopi Pojok" /></label>
    <a className="btn primary wide" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${SELLER.whatsapp}?text=${encodeURIComponent(`Halo, saya mau beli CafeSync Pro.\nPaket: ${plan.label} (${rp(plan.price)})\nNama toko: ${shop.trim() || '-'}\n\nMohon info cara pembayarannya.`)}`}>Pesan dan bayar lewat WhatsApp</a>
    <p className="muted">Setelah pembayaran diterima, penjual mengirim link aktivasi. Buka link itu di HP ini.</p>
    <form onSubmit={async e => { e.preventDefault(); const x = await activate(code); setErr(x); if (!x) setCode(''); }}><label className="field"><span>Sudah punya kode?</span><input value={code} onChange={e => setCode(e.target.value)} placeholder="Tempel link atau kode" autoComplete="off" /></label>{err && <p className="error" role="alert">{err}</p>}<button className="btn wide" disabled={!code.trim()}>Aktifkan</button></form>
  </Sheet>;
}

function BrandSheet({ brand, onClose, onSave }: { brand: Brand; onClose: () => void; onSave: (b: Brand) => void }) {
  const [b, setB] = useState(brand), [err, setErr] = useState('');
  const logo = async (f: File) => {
    try {
      const img = await createImageBitmap(f), k = Math.min(1, 320 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k; c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      setB(x => ({ ...x, logo: c.toDataURL('image/png') })); setErr('');
    } catch { setErr('Gambar tidak bisa dibuka. Coba file PNG atau JPG lain.'); }
  };
  return <Sheet title="Nama dan logo di PDF" onClose={onClose} footer={<button className="btn primary wide" onClick={() => onSave(b)}>Simpan</button>}>
    <label className="field"><span>Nama toko</span><input value={b.name} maxLength={60} onChange={e => setB({ ...b, name: e.target.value })} /></label>
    {b.logo && <img className="logo" src={b.logo} alt="Logo toko" />}
    <label className="btn wide file">{b.logo ? 'Ganti logo' : 'Pilih logo'}<input type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; if (f) logo(f); }} /></label>{err && <p className="error">{err}</p>}
    {b.logo && <button className="link neg" onClick={() => setB({ ...b, logo: undefined })}>Hapus logo</button>}
  </Sheet>;
}
