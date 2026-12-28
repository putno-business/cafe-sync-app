'use client';
import { useEffect, useId, useRef } from 'react';

const P = { tutup: 'M6 6l12 12M18 6L6 18', unggah: 'M12 16V4M7 9l5-5 5 5M4 20h16', cek: 'M5 13l4 4L19 7', gelap: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z', terang: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19' };
export const Icon = ({ name, size = 22 }: { name: keyof typeof P; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>;

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="sheet" aria-labelledby={id} onCancel={e => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }} onClick={e => e.target === ref.current && onClose()}><div className="sheet-in">
    <header><h2 id={id} tabIndex={-1} autoFocus>{title}</h2><button className="icon-btn" aria-label="Tutup" onClick={onClose}><Icon name="tutup" /></button></header><div className="sheet-body">{children}</div>{footer && <footer>{footer}</footer>}</div></dialog>;
}
