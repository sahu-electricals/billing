// Passwords. No password is written here, only salted PBKDF2-SHA256 hashes:
// a one-way scramble, so reading this file does not reveal them.
//
// - Master password: fixed, built into the app, opens it any time. Never shown.
// - Permanent key:   fixed, needed to change the secondary password.
// - Secondary password: the one staff use. Set and changed in Settings (with
//   the key); its hash is kept in the shared data (data/settings.json).
//
// To replace the master password or the key, a developer makes new hashes
// (same settings as below) and changes them here.

const ITER = 150000;

const MASTER = { salt: "6I0dl1OUNaOnW3wpUM3xVg==", hash: "bK/xuou+51EMc8UN6OvhbcNXAuoyE6Bq2weES2ABLAg=" };
const KEY = { salt: "DkBTLzo0xECGPhazx6YdSw==", hash: "GGWXjNHCoNLnIuw2BKjft+mnTSxIRhiXFjUWse/wsNg=" };

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** The master password and the key may be typed in any case, with or without dashes. */
export const normalizeCode = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function hashSecret(secret, salt, iter = ITER) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromB64(salt), iterations: iter },
    material,
    256,
  );
  return toB64(bits);
}

/** Compares without stopping at the first different character. */
function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function matches(secret, record) {
  if (!record?.salt || !record?.hash) return false;
  return same(await hashSecret(secret, record.salt, record.iter ?? ITER), record.hash);
}

export const isMaster = (password) => matches(normalizeCode(password), MASTER);
export const isKey = (key) => matches(normalizeCode(key), KEY);

/** A stored record for a new secondary password (random salt each time). */
export async function secondaryRecord(password) {
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await hashSecret(password, salt), iter: ITER };
}

export const MIN_SECONDARY = 6;
