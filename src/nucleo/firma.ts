/** Firma ECDSA P-256 con SHA-256. La app solo lleva la clave pública. */
import type { Bytes } from './hash.ts';

const CURVA = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const FIRMA = { name: 'ECDSA', hash: 'SHA-256' } as const;

export async function firmaValida(datos: Bytes, firma: Bytes, publica: JsonWebKey): Promise<boolean> {
  try {
    const clave = await crypto.subtle.importKey('jwk', publica, CURVA, false, ['verify']);
    return await crypto.subtle.verify(FIRMA, clave, firma, datos);
  } catch {
    return false;
  }
}

export async function firmar(datos: Bytes, privada: CryptoKey): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.sign(FIRMA, privada, datos));
}
