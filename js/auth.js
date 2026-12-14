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

export const MIN_SECONDARY = 8;

// ---------- Encryption for the shared token (see access.js) ----------
// AES-256-GCM. A wrong password or key fails the GCM check, so nothing
// half-decrypted ever comes out.

const WRAP_ITER = 600000;

export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
export const bytesToB64 = (bytes) => toB64(bytes);
export const b64ToBytes = (s) => fromB64(s);

async function passwordKey(password, salt, iter) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: iter },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

const rawKey = (bytes) => crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);

async function seal(key, bytes) {
  const iv = randomBytes(12);
  return { iv: toB64(iv), ct: toB64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes)) };
}

async function open(key, box) {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(box.iv) }, key, fromB64(box.ct)));
  } catch {
    return null; // wrong key or tampered
  }
}

/** Encrypts bytes with a password. */
export async function lockWithPassword(bytes, password) {
  const salt = randomBytes(16);
  return { salt: toB64(salt), iter: WRAP_ITER, ...(await seal(await passwordKey(password, salt, WRAP_ITER), bytes)) };
}

/** The bytes, or null if the password is wrong. */
export async function unlockWithPassword(box, password) {
  if (!box?.salt) return null;
  return open(await passwordKey(password, fromB64(box.salt), box.iter ?? WRAP_ITER), box);
}

export const lockText = async (keyBytes, text) => seal(await rawKey(keyBytes), new TextEncoder().encode(text));

export async function unlockText(keyBytes, box) {
  const bytes = box && (await open(await rawKey(keyBytes), box));
  return bytes ? new TextDecoder().decode(bytes) : null;
}
