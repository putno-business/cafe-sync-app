import { type Book, emptyBook } from './profit.ts';

const MENU: [string, string, number, number][] = [['Kopi Susu Gula Aren', 'Kopi', 18000, 10], ['Americano', 'Kopi', 15000, 5], ['Cappuccino', 'Kopi', 22000, 4], ['Matcha Latte', 'Non-Kopi', 24000, 4], ['Es Teh Manis', 'Non-Kopi', 6000, 7], ['Cokelat Panas', 'Non-Kopi', 20000, 1], ['Croissant', 'Camilan', 20000, 2], ['Kentang Goreng', 'Camilan', 15000, 4], ['Nasi Goreng', 'Makanan', 28000, 4], ['Rice Bowl Ayam', 'Makanan', 32000, 2]];
/** CSV rekaan untuk tombol contoh. Angkanya tetap sama setiap kali dibuka. */
export function sampleCsv(): string {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pick = () => { let x = rnd() * MENU.reduce((a, m) => a + m[3], 0); return MENU.find(m => (x -= m[3]) < 0) ?? MENU[0]; };
  const out = ['No Nota,Outlet,Tanggal,Waktu,Nama Menu,Kategori,Kanal,Harga Satuan,Jumlah,Total'];
  let no = 1000;
  for (let d = 0; d < 61; d++) {
    const t = new Date(2026, 9, 1 + d), wd = t.getDay();
    const n = Math.round((wd === 0 || wd === 6 ? 24 : wd === 1 ? 10 : 15) * (d >= 33 ? 0.8 : 1) * (0.85 + rnd() * 0.3));
    for (let i = 0; i < n; i++) {
      const h = [8, 9, 10, 11, 12, 13, 15, 16, 16, 17, 17, 18, 19][Math.floor(rnd() * 13)], first = pick(), buy = [first];
      if (first[0] === 'Kopi Susu Gula Aren' && rnd() < 0.35) buy.push(MENU[6]); else if (rnd() < 0.35) { const x = pick(); if (x !== first) buy.push(x); }
      const outlet = rnd() < 0.62 ? 'Pusat' : 'Cabang Barat';
      no++;
      const m = String(Math.floor(rnd() * 60)).padStart(2, '0');
      const via = (no * 37) % 100 < 28 ? 'GoFood' : 'Langsung';
      // Es Teh naik harga mulai 2 November, dipakai sebagai contoh uji coba.
      for (const [name, cat, base] of buy) { const price = name === 'Es Teh Manis' && d >= 32 ? 8000 : base, q = rnd() < 0.2 ? 2 : 1; out.push(`${no},${outlet},${t.getDate()}/${t.getMonth() + 1}/${t.getFullYear()},${h}:${m},${name},${cat},${via},${price},${q},${price * q}`); }
    }
  }
  return out.join('\n');
}

export const sampleBook = (): Book => ({
  ...emptyBook(), fixed: 5500000, fees: { gofood: 20 },
  costs: { americano: 4000, 'matcha latte': 11500, 'es teh manis': 2000, 'cokelat panas': 7500, croissant: 11000, 'kentang goreng': 6000 },
  ingredients: {
    'susu segar': { name: 'Susu segar', price: 20000, size: 1000 }, 'biji kopi': { name: 'Biji kopi', price: 160000, size: 1000 }, 'gula aren': { name: 'Gula aren', price: 56000, size: 1000 }, gelas: { name: 'Gelas', price: 81000, size: 50 },
    'ayam fillet': { name: 'Ayam fillet', price: 60000, size: 1000 }, beras: { name: 'Beras', price: 16000, size: 1000 }, telur: { name: 'Telur', price: 32000, size: 16 }, bumbu: { name: 'Bumbu', price: 43000, size: 10 }, saus: { name: 'Saus', price: 50000, size: 10 }, kemasan: { name: 'Kemasan', price: 36000, size: 10 },
  },
  recipes: {
    'kopi susu gula aren': [{ id: 'susu segar', use: 150 }, { id: 'biji kopi', use: 18 }, { id: 'gula aren', use: 20 }],
    cappuccino: [{ id: 'susu segar', use: 200 }, { id: 'biji kopi', use: 18 }, { id: 'gelas', use: 1 }],
    'nasi goreng': [{ id: 'beras', use: 150 }, { id: 'ayam fillet', use: 80 }, { id: 'telur', use: 1 }, { id: 'bumbu', use: 1 }],
    'rice bowl ayam': [{ id: 'ayam fillet', use: 250 }, { id: 'beras', use: 150 }, { id: 'saus', use: 1 }, { id: 'kemasan', use: 1 }],
  },
  trials: [{ id: 'contoh', menu: 'es teh manis', name: 'Es Teh Manis', kind: 'harga', note: 'Naik dari Rp6.000 ke Rp8.000', start: '2026-11-02' }],
});
