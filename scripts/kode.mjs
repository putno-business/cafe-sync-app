// Membuat link aktivasi Pro.  Contoh: npm run kode -- "Kopi Pojok" 12 https://situs-anda.com
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
const SECRET = new URL('../kunci-penjual.json', import.meta.url), PUBLIC = new URL('../lib/license-key.ts', import.meta.url);

export async function newKeys() {
  const k = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', k.publicKey);
  return { privateKey: await crypto.subtle.exportKey('jwk', k.privateKey), publicKey: { kty, crv, x, y } };
}
export async function sign(jwk, name, until) {
  const key = await crypto.subtle.importKey('jwk', jwk, ALG, false, ['sign']);
  const body = Buffer.from(JSON.stringify({ n: name, e: until })).toString('base64url');
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
  return `${body}.${Buffer.from(sig).toString('base64url')}`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name, months, site = 'http://localhost:3000'] = process.argv.slice(2);
  if (!fs.existsSync(SECRET)) {
    // Kunci publik sudah ada berarti sudah ada pelanggan; kunci baru akan mematikan semua kode mereka.
    if (fs.existsSync(PUBLIC)) { console.error('kunci-penjual.json tidak ditemukan. Kembalikan dari cadangan Anda. Membuat kunci baru akan mematikan semua kode yang sudah terjual.'); process.exit(1); }
    const k = await newKeys();
    fs.writeFileSync(SECRET, JSON.stringify(k.privateKey));
    fs.writeFileSync(PUBLIC, `// Kunci publik, aman dibagikan. Pasangannya ada di kunci-penjual.json (rahasia).\nexport const PUBLIC_KEY = ${JSON.stringify(k.publicKey)};\n`);
    console.log('Kunci dibuat. Cadangkan kunci-penjual.json dan jangan dibagikan.');
  }
  if (name) {
    const n = Number(months);
    if (!Number.isInteger(n) || n < 1 || n > 120) { console.error('Pakai: npm run kode -- "Nama Toko" <jumlah bulan> <alamat situs>'); process.exit(1); }
    const t = new Date(), last = new Date(t.getFullYear(), t.getMonth() + n + 1, 0).getDate();
    const d = new Date(t.getFullYear(), t.getMonth() + n, Math.min(t.getDate(), last));
    const until = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const key = JSON.parse(fs.readFileSync(SECRET, 'utf8'));
    console.log(`Pro untuk ${name}, berlaku sampai ${until}:\n${site.replace(/\/$/, '')}/#kode=${await sign(key, name, until)}`);
  }
}
