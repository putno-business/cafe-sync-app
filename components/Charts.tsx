'use client';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { DAYS } from '@/lib/insight';

export type Fmt = (n: number) => string;
export interface Bar { id: number; label: string; tick: string; value: number }
type XY = { label: string; tick: string; value: number };

/** Lebar asli kotak, supaya teks grafik tidak ikut mengecil di HP. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(326);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => { if (e.contentRect.width > 0 && !matchMedia('print').matches) setW(Math.round(e.contentRect.width)); });
    o.observe(ref.current!); return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

export function ticks(lo: number, hi: number, n = 4): number[] {
  const raw = (hi - lo || 1) / n, p = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw)!);
  const a = Math.floor(lo / step) * step, out: number[] = [];
  for (let v = a; ; v += step) { out.push(v); if (v >= hi) return out; }
}
export const axis: Fmt = n => n >= 1e9 ? `${+(n / 1e9).toFixed(1)} M`.replace('.', ',') : n >= 1e6 ? `${+(n / 1e6).toFixed(1)} jt`.replace('.', ',') : n >= 1e4 ? `${+(n / 1e3).toFixed(1)} rb`.replace('.', ',') : n.toLocaleString('id-ID');

/** Judul, angka yang sedang dibaca, dan tombol untuk melihat data yang sama sebagai tabel. */
export function Card({ title, sub, head, rows, wide, children }: { title: string; sub?: string; head: string[]; rows: string[][]; wide?: boolean; children: ReactNode }) {
  const [table, setTable] = useState(false);
  return <section className={wide ? 'card wide-card' : 'card'}>
    <header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button className="link no-print" aria-label={`${title}: ${table ? 'tampilkan grafik' : 'tampilkan tabel'}`} onClick={() => setTable(!table)}>{table ? 'Grafik' : 'Tabel'}</button></header>
    {table ? <div className="scroll tall"><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j ? <td key={j}>{c}</td> : <th key={j} scope="row">{c}</th>))}</tr>)}</tbody></table></div> : children}
  </section>;
}
export const Read = ({ value, label }: { value: string; label: string }) => <p className="read"><b>{value}</b><span>{label}</span></p>;

const Grid = ({ ys, y, x0, x1, fmt }: { ys: number[]; y: (v: number) => number; x0: number; x1: number; fmt: Fmt }) => <>{ys.map(v => <g key={v}><line x1={x0} x2={x1} y1={y(v)} y2={y(v)} className={v ? 'grid' : 'base'} /><text x={x0 - 8} y={y(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}</>;
const L = 48, T = 14, B = 24;
const best = (a: number[]) => a.reduce((m, v, i) => (v > a[m] ? i : m), 0);
/** Label sumbu berjarak sama yang muat tanpa bertabrakan. */
const fit = (n: number, room: number) => { const step = Math.ceil(n / Math.max(1, Math.floor(room / 56))); return { has: (k: number) => k % step === 0 }; };

export function LineChart({ name, data, fmt, tick = axis, avg, h = 220 }: { name: string; data: XY[]; fmt: Fmt; tick?: Fmt; avg?: number; h?: number }) {
  const [ref, w] = useWidth(), [sel, setSel] = useState<number | null>(null);
  const top = best(data.map(d => d.value)), i = sel !== null && sel < data.length ? sel : top;
  const ys = ticks(0, data[top].value || 1), max = ys.at(-1)!, x1 = w - 10, y = (v: number) => h - B - (v / max) * (h - B - T);
  const x = (k: number) => L + 6 + (data.length > 1 ? (k / (data.length - 1)) * (x1 - L - 12) : (x1 - L) / 2);
  const at = (e: React.PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - b.left) / b.width) * w; setSel(Math.max(0, Math.min(data.length - 1, Math.round(((px - L - 6) / (x1 - L - 12)) * (data.length - 1))))); };
  const path = data.map((d, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${y(d.value).toFixed(1)}`).join(''), show = fit(data.length, x1 - L);
  return <div ref={ref}><Read value={fmt(data[i].value)} label={data[i].label + (i === top ? ' (tertinggi)' : '')} />
    <svg className="viz" viewBox={`0 0 ${w} ${h}`} role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={data.length - 1} aria-valuenow={i} aria-valuetext={`${data[i].label}: ${fmt(data[i].value)}`} style={{ cursor: 'crosshair', touchAction: 'pan-y' }}
      onPointerDown={at} onPointerMove={at} onKeyDown={e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); setSel(Math.max(0, Math.min(data.length - 1, i + d))); } }}>
      <Grid ys={ys} y={y} x0={L} x1={x1} fmt={tick} />
      <path d={`${path}L${x(data.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} className="area" /><line x1={x(i)} x2={x(i)} y1={T} y2={y(0)} className="cross" />
      {avg !== undefined && data.length > 2 && <line x1={L} x2={x1} y1={y(avg)} y2={y(avg)} className="ref" />}
      <path d={path} className="line" /><circle cx={x(i)} cy={y(data[i].value)} r={5} className="dot" />
      {data.map((d, k) => show.has(k) && <text key={k} x={x(k)} y={h - 6} textAnchor={k === 0 ? 'start' : k === data.length - 1 ? 'end' : 'middle'}>{d.tick}</text>)}
    </svg>
    {avg !== undefined && data.length > 2 && <p className="key"><svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" className="ref" /></svg>Rata-rata {fmt(avg)}</p>}</div>;
}

/** Batang tegak. Ketuk untuk menyaring; ketuk lagi untuk melepas. */
export function Columns({ name, data, fmt, sel, onPick, h = 200 }: { name: string; data: Bar[]; fmt: Fmt; sel?: number; onPick: (id: number) => void; h?: number }) {
  const [ref, w] = useWidth(), [over, setOver] = useState<number | null>(null);
  const top = best(data.map(d => d.value)), picked = data.findIndex(d => d.id === sel), i = over ?? (picked >= 0 ? picked : top);
  const ys = ticks(0, data[top].value || 1), max = ys.at(-1)!, y = (v: number) => h - B - (v / max) * (h - B - T), slot = (w - L) / data.length, bw = Math.min(24, slot - 2), every = Math.ceil(24 / slot), caps = slot >= 46;
  return <div ref={ref}><Read value={fmt(data[i].value)} label={data[i].label + (i === top ? ' (tertinggi)' : '')} />
    <svg className="viz" viewBox={`0 0 ${w} ${h}`} role="group" aria-label={name}><Grid ys={ys} y={y} x0={L} x1={w} fmt={axis} />
      {data.map((d, k) => { const cx = L + slot * (k + 0.5), t = y(d.value), hh = y(0) - t, r = Math.min(4, hh); return <g key={d.id} className="hit" role="button" tabIndex={0} aria-pressed={d.id === sel} aria-label={`${d.label}: ${fmt(d.value)}`} data-dim={sel !== undefined && d.id !== sel || undefined}
        onClick={() => onPick(d.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(d.id); } }} onPointerEnter={e => e.pointerType === 'mouse' && setOver(k)} onPointerLeave={() => setOver(null)}>
        <rect x={cx - slot / 2} y={0} width={slot} height={h} fill="transparent" />
        {hh > 0 && <path className="bar-fill" d={`M${cx - bw / 2} ${y(0)}V${t + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y(0)}Z`} />}
        {caps && d.value > 0 && <text x={cx} y={t - 5} textAnchor="middle" className="cap">{axis(Math.round(d.value))}</text>}
        {k % every === 0 && <text x={cx} y={h - 6} textAnchor="middle">{d.tick}</text>}</g>; })}
    </svg></div>;
}

export interface Part { name: string; value: number; pick: boolean }
const Legend = ({ parts, fmt, sel, onPick, share }: { parts: Part[]; fmt: Fmt; sel?: string; onPick: (n: string) => void; share: boolean }) => {
  const all = parts.reduce((s, p) => s + p.value, 0) || 1;
  return <ul className="parts">{parts.map((p, i) => <li key={p.name}><button disabled={!p.pick} aria-pressed={sel === p.name} data-dim={sel !== undefined && sel !== p.name || undefined} onClick={() => onPick(p.name)}><i style={{ background: color(p, i) }} /><span>{p.name}</span><b>{fmt(p.value)}</b>{share && <small>{Math.round((p.value / all) * 100)}%</small>}</button></li>)}</ul>;
};
const color = (p: { pick: boolean }, i: number) => `var(--c${p.pick ? i : 5})`;

export function Donut({ parts, fmt, short, sel, onPick }: { parts: Part[]; fmt: Fmt; short: Fmt; sel?: string; onPick: (n: string) => void }) {
  const all = parts.reduce((s, p) => s + p.value, 0) || 1; let a = -Math.PI / 2;
  const pt = (r: number, t: number) => `${(90 + r * Math.cos(t)).toFixed(2)} ${(90 + r * Math.sin(t)).toFixed(2)}`;
  const chosen = parts.find(p => p.name === sel);
  return <div className="donut"><svg className="viz" viewBox="0 0 180 180" role="img" aria-label={parts.map(p => `${p.name} ${Math.round((p.value / all) * 100)}%`).join(', ')}>
    {parts.map((p, i) => { const s = a, e = (a += Math.min(0.99999, p.value / all) * 2 * Math.PI), big = e - s > Math.PI ? 1 : 0; return p.value > 0 && <path key={p.name} className="slice" style={{ fill: color(p, i), cursor: p.pick ? 'pointer' : 'default' }} data-dim={sel !== undefined && sel !== p.name || undefined} onClick={() => p.pick && onPick(p.name)} d={`M${pt(86, s)}A86 86 0 ${big} 1 ${pt(86, e)}L${pt(56, e)}A56 56 0 ${big} 0 ${pt(56, s)}Z`} />; })}
    <text x="90" y="88" textAnchor="middle" className="mid">{chosen ? `${Math.round((chosen.value / all) * 100)}%` : short(all)}</text><text x="90" y="107" textAnchor="middle">{chosen ? (chosen.name.length > 15 ? chosen.name.slice(0, 14) + '…' : chosen.name) : 'Total'}</text></svg>
    <Legend parts={parts} fmt={fmt} sel={sel} onPick={onPick} share /></div>;
}

/** Komposisi dari waktu ke waktu. Keterangan warna sekaligus menampilkan nilai batang yang dipilih. */
export function Stacked({ name, data, names, pickable, fmt, sel, onPick, h = 220 }: { name: string; data: { label: string; tick: string; values: number[] }[]; names: string[]; pickable: (n: string) => boolean; fmt: Fmt; sel?: string; onPick: (n: string) => void; h?: number }) {
  const [ref, w] = useWidth(), [at, setAt] = useState<number | null>(null);
  const sums = data.map(d => d.values.reduce((s, v) => s + v, 0)), top = best(sums), i = at !== null && at < data.length ? at : top;
  const ys = ticks(0, sums[top] || 1), max = ys.at(-1)!, y = (v: number) => h - B - (v / max) * (h - B - T), slot = (w - L) / data.length, bw = Math.min(24, slot - 2), show = fit(data.length, w - L);
  const parts = names.map((n, k) => ({ name: n, value: data[i].values[k], pick: pickable(n) }));
  return <div ref={ref}><Read value={fmt(sums[i])} label={data[i].label + (i === top ? ' (tertinggi)' : '')} />
    <svg className="viz" viewBox={`0 0 ${w} ${h}`} role="group" aria-label={name}><Grid ys={ys} y={y} x0={L} x1={w} fmt={axis} />
      {data.map((d, k) => { const cx = L + slot * (k + 0.5); let acc = 0; const last = d.values.reduce((m, v, j) => (v > 0 ? j : m), -1);
        return <g key={k} className="hit" role="button" tabIndex={0} aria-pressed={k === i} aria-label={`${d.label}: ${fmt(sums[k])}`} onClick={() => setAt(k)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAt(k); } }} onPointerEnter={e => e.pointerType === 'mouse' && setAt(k)}>
          <rect x={cx - slot / 2} y={0} width={slot} height={h} fill="transparent" />{k === i && <rect x={cx - slot / 2} y={T - 6} width={slot} height={y(0) - T + 6} className="band" />}
          {d.values.map((v, j) => { const b = y(acc); acc += v; const t = y(acc), hh = b - t - (j === last ? 0 : 2); if (hh <= 0) return null; const r = j === last ? Math.min(4, hh) : 0, t2 = b - hh; return <path key={j} data-dim={sel !== undefined && sel !== names[j] || undefined} style={{ fill: color(parts[j], j) }} d={`M${cx - bw / 2} ${b}V${t2 + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${b}Z`} />; })}
          {show.has(k) && <text x={cx} y={h - 6} textAnchor={data.length > 1 && k === data.length - 1 && slot < 40 ? 'end' : 'middle'} dx={data.length > 1 && k === data.length - 1 && slot < 40 ? slot / 2 : 0}>{d.tick}</text>}</g>; })}
    </svg><Legend parts={parts} fmt={fmt} sel={sel} onPick={onPick} share={false} /></div>;
}

export interface Dot { id: string; name: string; x: number; y: number; note: string }
/** Satu titik satu menu. Garis putus-putus menandai nilai tengah. */
export function Scatter({ name, data, midX, midY, xName, yName, sel, onPick }: { name: string; data: Dot[]; midX: number; midY: number; xName: string; yName: string; sel?: string; onPick: (id: string) => void }) {
  const [ref, w] = useWidth(), [over, setOver] = useState<string | null>(null), h = w > 420 ? 400 : 300;
  const xs = ticks(Math.min(...data.map(d => d.x)), Math.max(...data.map(d => d.x)), w < 420 ? 3 : 5), ys = ticks(0, Math.max(...data.map(d => d.y)));
  const L2 = 44, x1 = w - 12, B2 = 42, T2 = 26, x = (v: number) => L2 + 8 + ((v - xs[0]) / (xs.at(-1)! - xs[0] || 1)) * (x1 - L2 - 16), y = (v: number) => h - B2 - (v / ys.at(-1)!) * (h - B2 - T2);
  const cur = data.find(d => d.id === (over ?? sel)) ?? data[0];
  const near = (e: React.PointerEvent | React.MouseEvent) => { const b = (e.currentTarget as Element).getBoundingClientRect(), k = w / b.width, px = (e.clientX - b.left) * k, py = (e.clientY - b.top) * k; const n = data.map(d => ({ d, r: Math.hypot(x(d.x) - px, y(d.y) - py) })).sort((a, b) => a.r - b.r)[0]; return n.r < 30 ? n.d.id : null; };
  // Beri nama sebanyak yang muat, mulai dari yang dipilih lalu omzet terbesar.
  const boxes: number[][] = data.map(d => [x(d.x) - 6, y(d.y) - 6, x(d.x) + 6, y(d.y) + 6]), labels: { d: Dot; lx: number; ly: number; end: boolean }[] = [];
  for (const d of [cur, ...data.filter(d => d !== cur)].slice(0, 12)) {
    const tw = d.name.length * 6.6, cx = x(d.x), cy = y(d.y);
    for (const [lx, ly, end] of [[cx + 9, cy + 4, false], [cx - 9, cy + 4, true], [cx + 5, cy - 9, false], [cx - 5, cy + 18, true]] as [number, number, boolean][]) {
      const b = [end ? lx - tw : lx, ly - 11, end ? lx : lx + tw, ly + 3];
      if (b[0] < L2 || b[2] > w || b[1] < T2 - 8 || b[3] > h - B2 || boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
      boxes.push(b); labels.push({ d, lx, ly, end }); break;
    }
  }
  return <div ref={ref}><Read value={cur.name} label={cur.note} />
    <svg className="viz" viewBox={`0 0 ${w} ${h}`} role="group" aria-label={name} onPointerMove={e => e.pointerType === 'mouse' && setOver(near(e))} onPointerLeave={() => setOver(null)} onClick={e => { const n = near(e); if (n) onPick(n); }}>
      <rect width={w} height={h} fill="transparent" /><text x={0} y={12}>{yName}</text><text x={x1} y={h - 4} textAnchor="end">{xName}</text>
      <Grid ys={ys} y={y} x0={L2} x1={x1} fmt={axis} />{xs.map(v => <text key={v} x={x(v)} y={h - B2 + 18} textAnchor="middle">{axis(v)}</text>)}
      <line x1={L2} x2={x1} y1={y(midY)} y2={y(midY)} className="ref" /><line x1={x(midX)} x2={x(midX)} y1={T2 - 6} y2={y(0)} className="ref" />
      {data.map(d => <circle key={d.id} cx={x(d.x)} cy={y(d.y)} r={d === cur ? 7 : 5} className="dot" role="button" tabIndex={0} aria-pressed={d.id === sel} aria-label={`${d.name}: ${d.note}`} data-dim={sel !== undefined && d.id !== sel || undefined} onFocus={() => setOver(d.id)} onBlur={() => setOver(null)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(d.id); } }} />)}
      {labels.map(l => <text key={l.d.id} x={l.lx} y={l.ly} textAnchor={l.end ? 'end' : 'start'} className="cap halo">{l.d.name}</text>)}
    </svg><p className="key"><svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" className="ref" /></svg>Nilai tengah semua menu</p></div>;
}

export function Heat({ heat, fmt, picked, onPick }: { heat: { hours: number[]; cells: number[][]; max: number }; fmt: Fmt; picked?: [number | undefined, number | undefined]; onPick?: (day: number, hour: number) => void }) {
  const order = [1, 2, 3, 4, 5, 6, 0], [sel, setSel] = useState<[number, number] | null>(null);
  let cur: [number, number] = [1, 0];
  for (const d of order) { const h = heat.cells[d].indexOf(heat.max); if (h >= 0) { cur = [d, h]; break; } }
  if (sel && heat.cells[sel[0]]?.[sel[1]] !== undefined) cur = sel;
  const [d, h] = cur, from = heat.hours[h], every = heat.hours.length > 12 ? 3 : 2, off = (x: number, hr: number) => !!picked && ((picked[0] !== undefined && picked[0] !== x) || (picked[1] !== undefined && picked[1] !== hr));
  return <div className="chart"><Read value={fmt(heat.cells[d][h])} label={`${DAYS[d]}, jam ${from}.00–${from + 1}.00`} />
    <div className="heat" role="group" aria-label="Penjualan menurut hari dan jam" style={{ gridTemplateColumns: `34px repeat(${heat.hours.length}, minmax(0,1fr))` }}>
      {order.map(x => [<span key={x}>{DAYS[x].slice(0, 3)}</span>, ...heat.hours.map((hr, k) => { const v = heat.cells[x][k]; return <button key={`${x}-${hr}`} tabIndex={-1} aria-label={`${DAYS[x]} jam ${hr}: ${fmt(v)}`} className={x === d && k === h ? 'on' : ''} data-dim={off(x, hr) || undefined} data-lv={v ? Math.min(5, 1 + Math.floor((v / heat.max) * 5)) : 0} onClick={() => { setSel([x, k]); onPick?.(x, hr); }} onPointerEnter={e => e.pointerType === 'mouse' && setSel([x, k])} />; })])}
      <span />{heat.hours.map((hr, k) => <small key={hr}>{k % every === 0 ? hr : ''}</small>)}</div>
    <p className="legend">Sepi {[1, 2, 3, 4, 5].map(l => <i key={l} data-lv={l} />)} Ramai</p></div>;
}
