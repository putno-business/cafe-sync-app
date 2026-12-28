export interface License { name: string; until: string; expired: boolean }
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/** Kode ditandatangani penjual (scripts/kode.mjs) dan diperiksa di HP tanpa internet. */
export async function verify(input: string, publicKey: JsonWebKey, now = Date.now()): Promise<License | null> {
  try {
    const [body, sig] = input.trim().split('kode=').pop()!.split('.');
    const key = await crypto.subtle.importKey('jwk', publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(sig), new TextEncoder().encode(body)))) return null;
    const { n, e } = JSON.parse(new TextDecoder().decode(bytes(body)));
    const [y, m, d] = e.split('-').map(Number);
    return { name: n, until: e, expired: now >= new Date(y, m - 1, d + 1).getTime() };
  } catch { return null; }
}
