'use client';
import { useMemo, useState } from 'react';
import type { Row } from '@/lib/csv';
import { rp } from '@/lib/insight';
import { type Book, type Hit, type Profit, about, costOf, impact } from '@/lib/profit';
import { Money } from './Profit';
import { Sheet } from './ui';

const pct = (x: number) => `${Math.floor(x * 100)}%`;
const at = (channel: string) => channel || 'Harga jual';
function message(hits: Hit[], loss: number, per: string, changes: string[]) {
  const up = loss > 0, lines = hits.slice(0, 8).map(h => `- ${h.name}: modal ${rp(h.costBefore)} jadi ${rp(h.costAfter)}${h.moves.filter(m => m.suggest).map(m => `\n  ${at(m.channel)}: ${rp(m.price)} → ${rp(m.suggest!)}`).join('')}`);
  return [`Harga bahan berubah: ${changes.join(', ')}`, `Untung ${up ? 'turun' : 'naik'} sekitar ${about(Math.abs(loss))} ${per} kalau harga jual tetap.`, '', up ? 'Harga jual yang disarankan:' : 'Menu yang terpengaruh:', ...lines, ...(hits.length > 8 ? [`dan ${hits.length - 8} menu lain`] : []), '', 'Dihitung dengan CafeSync'].join('\n');
}

/** Coba harga bahan baru tanpa mengubah resep sampai pengguna menekan Simpan. */
export function PriceSheet({ rows, p, book, save, onClose }: { rows: Row[]; p: Profit; book: Book; save: (b: Book) => void; onClose: () => void }) {
  const [price, setPrice] = useState<Record<string, number | undefined>>({}), [cost, setCost] = useState<Record<string, number | undefined>>({}), [every, setEvery] = useState(false), [more, setMore] = useState(false);
  const used = useMemo(() => { const n = new Map<string, number>(); p.lines.forEach(l => new Set(book.recipes[l.key]?.map(x => x.id)).forEach(id => n.set(id, (n.get(id) ?? 0) + 1))); return [...n].sort((a, b) => b[1] - a[1]); }, [p, book]);
  const direct = p.lines.filter(l => !book.recipes[l.key]?.length && l.cost !== undefined);
  const next = useMemo<Book>(() => ({
    ...book,
    ingredients: Object.fromEntries(Object.entries(book.ingredients).map(([k, i]) => [k, price[k] === undefined ? i : { ...i, price: price[k]! }])),
    costs: { ...book.costs, ...Object.fromEntries(Object.entries(cost).filter(([, v]) => v !== undefined)) as Record<string, number> },
  }), [book, price, cost]);
  const x = useMemo(() => impact(rows, book, next, p), [rows, book, next, p]);
  const per = p.days ? 'per bulan' : 'untuk periode ini', up = x.loss > 0, any = x.hits.length > 0;
  const changes = [...used.filter(([k]) => price[k] !== undefined && price[k] !== book.ingredients[k].price).map(([k]) => `${book.ingredients[k].name} ${rp(book.ingredients[k].price)} → ${rp(price[k]!)}`), ...direct.filter(l => cost[l.key] !== undefined && cost[l.key] !== l.cost).map(l => `modal ${l.name}`)];
  const summary = !any ? 'Isi harga baru untuk melihat dampaknya.' : `Untung ${up ? 'turun' : 'naik'} sekitar ${about(Math.abs(x.loss))} ${per}${x.losing ? `, ${x.losing} menu jadi rugi` : ''}.`;
  return <Sheet title="Harga bahan naik" onClose={onClose} footer={<><p className={any && up ? 'sum neg' : 'sum'} role="status">{summary}</p>
    <div className="pair"><button className="btn primary" disabled={!any} onClick={() => { save(next); onClose(); }}>Simpan harga baru</button>{any && <a className="btn" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(message(x.hits, x.loss, per, changes))}`}>Kirim ke WhatsApp</a>}</div></>}>
    <p className="muted">Boleh coba-coba. Resep dan modal baru berubah setelah Anda menekan Simpan harga baru.</p>
    {used.length > 0 && <div><h3>Harga beli bahan</h3><ul className="costs up">{used.map(([k, n]) => { const i = book.ingredients[k]; return <li key={k}><div><b>{i.name}</b><small>Sekarang {rp(i.price)} isi {i.size.toLocaleString('id-ID')}, dipakai {n} menu</small></div><Money hide label={`Harga baru ${i.name}`} value={price[k]} onChange={v => setPrice(o => ({ ...o, [k]: v }))} placeholder="Baru" /></li>; })}</ul></div>}
    {direct.length > 0 && <div><h3>{used.length ? 'Modal yang diketik langsung' : 'Modal per porsi'}</h3>{!used.length && <p className="muted">Menu Anda belum memakai resep, jadi isi modal barunya per menu. Dengan resep, satu harga bahan mengubah semua menu sekaligus.</p>}
      <ul className="costs up">{direct.slice(0, every ? undefined : 5).map(l => <li key={l.key}><div><b>{l.name}</b><small>Sekarang {rp(l.cost!)}</small></div><Money hide label={`Modal baru ${l.name}`} value={cost[l.key]} onChange={v => setCost(o => ({ ...o, [l.key]: v }))} placeholder="Baru" /></li>)}</ul>
      {direct.length > 5 && !every && <button className="link" onClick={() => setEvery(true)}>Lihat {direct.length - 5} menu lainnya</button>}</div>}
    {any && <div className="hits"><h3>{up ? 'Yang sebaiknya dilakukan' : 'Menu yang terpengaruh'}</h3><ol className="insights">{x.hits.slice(0, more ? undefined : 6).map(h => <li key={h.key}><h3>{h.name}</h3><p>Modal {rp(h.costBefore)} jadi {rp(h.costAfter)}. Untung {h.loss > 0 ? 'turun' : 'naik'} sekitar {about(Math.abs(h.loss))} {per}.</p>
      {h.moves.map(m => <div className="do" key={m.channel}>{m.suggest ? <><b>{at(m.channel)}: {rp(m.price)} → {rp(m.suggest)}</b><span>{m.after < 0 ? <span className="neg">Dengan harga lama, rugi {rp(-m.after)} per porsi.</span> : m.drop === null ? 'Dengan harga lama, tidak ada untung.' : <>Harga baru lebih untung selama penjualan turun kurang dari {pct(m.drop)}.</>}</span></> : <><b>{at(m.channel)}: tetap {rp(m.price)}</b><span>Untung {rp(m.after)} per porsi, sebelumnya {rp(m.before)}.</span></>}</div>)}</li>)}</ol>
      {x.hits.length > 6 && !more && <button className="link" onClick={() => setMore(true)}>Lihat {x.hits.length - 6} menu lainnya</button>}
      {up && <p className="muted">Harga saran mengembalikan untung per porsi seperti sebelum bahan naik. Potongan tetap per pesanan dan promo belum dihitung.</p>}</div>}
  </Sheet>;
}
