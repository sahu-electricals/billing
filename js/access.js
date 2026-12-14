// Lets a new phone or laptop work with just a password, no token to paste.
//
// access.json (in this website's repository, so it loads before login):
//   token        the GitHub token, encrypted with a random 32-byte "shop key"
//   keys.master  the shop key, encrypted with the master password
//   keys.staff   the shop key, encrypted with the staff password
//
// The right password opens the shop key, the shop key opens the token. A
// wrong password opens nothing. When the staff password changes, keys.staff
// is replaced, so the old password stops working on new devices.
import {
  b64ToBytes,
  bytesToB64,
  lockText,
  lockWithPassword,
  normalizeCode,
  randomBytes,
  unlockText,
  unlockWithPassword,
} from "./auth.js";
import { GITHUB } from "./config.js";
import { GitHubError } from "./db.js";

const SHOP_KEY = "sahu.shopKey";
const FILE = "access.json";

const localKey = () => {
  const k = localStorage.getItem(SHOP_KEY);
  return k ? b64ToBytes(k) : null;
};
const keepKey = (bytes) => localStorage.setItem(SHOP_KEY, bytesToB64(bytes));
export const hasShopKey = () => Boolean(localStorage.getItem(SHOP_KEY));

const secretOf = (password, via) => (via === "master" ? normalizeCode(password) : password);

/** The published access.json (no login needed), or null. */
export async function loadAccess() {
  const url = localStorage.getItem("sahu.accessUrl") || FILE; // override only for testing
  try {
    const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`, { cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/**
 * The GitHub token, opened with a password ("master" or "secondary").
 * Null if there is no access file yet or the password doesn't open it.
 */
export async function unlockToken(password, via) {
  const access = await loadAccess();
  const box = access?.keys?.[via === "master" ? "master" : "staff"];
  if (!box || !access.token) return null;
  const shopKey = await unlockWithPassword(box, secretOf(password, via));
  if (!shopKey) return null;
  const token = await unlockText(shopKey, access.token);
  if (token) keepKey(shopKey);
  return token;
}

// ---------- Writing access.json (needs a token that can write to the website repo) ----------

function api(token) {
  const base = (localStorage.getItem("sahu.apiBase") || GITHUB.api).replace(/\/$/, "");
  const url = `${base}/repos/${GITHUB.owner}/${GITHUB.appRepo}/contents/${FILE}`;
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };
  return { url, headers };
}

const toBase64 = (text) => bytesToB64(new TextEncoder().encode(text));

async function readRemote(token) {
  const { url, headers } = api(token);
  let res;
  try {
    res = await fetch(`${url}?ref=${GITHUB.branch}&t=${Date.now()}`, { headers, cache: "no-store" });
  } catch {
    throw new GitHubError(0, "offline");
  }
  if (res.status === 404) return { sha: undefined, access: null };
  if (!res.ok) throw new GitHubError(res.status, "access.json");
  const file = await res.json();
  const text = new TextDecoder().decode(b64ToBytes(file.content.replace(/\s/g, "")));
  return { sha: file.sha, access: JSON.parse(text) };
}

/**
 * Updates access.json. Pass whichever passwords you know right now; the
 * other password's entry is kept as it is.
 */
export async function publishAccess({ token, masterPassword = null, staffPassword = null }) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { sha, access } = await readRemote(token);
    let shopKey = localKey();
    // The master password can always recover the shop key already in use.
    if (masterPassword && access?.keys?.master) {
      shopKey = (await unlockWithPassword(access.keys.master, normalizeCode(masterPassword))) ?? shopKey;
    }
    const fresh = !shopKey;
    if (fresh) {
      if (!masterPassword) throw new Error("needs master");
      shopKey = randomBytes(32);
    }
    const next = {
      v: 1,
      note: "Encrypted. Opens only with the shop's passwords.",
      token: await lockText(shopKey, token),
      keys: fresh ? {} : { ...(access?.keys ?? {}) },
      updatedAt: Date.now(),
    };
    if (masterPassword) next.keys.master = await lockWithPassword(shopKey, normalizeCode(masterPassword));
    if (staffPassword) next.keys.staff = await lockWithPassword(shopKey, staffPassword);

    const { url, headers } = api(token);
    let res;
    try {
      res = await fetch(url, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Update app access",
          content: toBase64(JSON.stringify(next, null, 1)),
          branch: GITHUB.branch,
          ...(sha ? { sha } : {}),
        }),
      });
    } catch {
      throw new GitHubError(0, "offline");
    }
    if (res.ok) {
      keepKey(shopKey);
      return;
    }
    if (res.status === 409 || res.status === 422) continue; // someone updated it meanwhile: read again
    throw new GitHubError(res.status, "access.json");
  }
  throw new GitHubError(409, "busy");
}

/** Plain message when access.json could not be written. */
export function publishProblem(err) {
  if (err instanceof GitHubError && [401, 403, 404].includes(err.status)) {
    return "नए डिवाइस बिना टोकन के नहीं चलेंगे: GitHub पर टोकन में `billing` रिपॉजिटरी भी जोड़ें (Contents: Read and write)। · Add the `billing` repository to the token so new devices work without it.";
  }
  if (err instanceof GitHubError && err.status === 0) return "इंटरनेट नहीं है, बाद में फिर होगा · Offline, will retry later";
  return "नए डिवाइस वाली सेटिंग सेव नहीं हुई · Could not save new-device access";
}
