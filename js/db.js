// What the shop can do with its shared data. Every function here is one
// all-or-nothing commit to the private GitHub repository (see github.js).
import { FIRST_BILL_NO, GITHUB } from "./config.js";
import { today } from "./core.js";
import { connect, Rejected } from "./github.js";

export { GitHubError, Rejected } from "./github.js";

const TOKEN_KEY = "sahu.githubToken";
const API_KEY = "sahu.apiBase"; // only for testing against a fake GitHub
let conn = null;

export const hasToken = () => Boolean(localStorage.getItem(TOKEN_KEY));
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token.trim());
  else localStorage.removeItem(TOKEN_KEY);
  conn = null;
}

function gh() {
  conn ??= connect({
    ...GITHUB,
    api: localStorage.getItem(API_KEY) || GITHUB.api,
    token: localStorage.getItem(TOKEN_KEY),
    firstBillNo: FIRST_BILL_NO,
  });
  return conn;
}

export const monthOf = (date) => date.slice(0, 7);
export const thisMonth = () => monthOf(today());

export const refresh = (months = [thisMonth()]) => gh().refresh(months);
export const current = (months = [thisMonth()]) => gh().current(months);
export const changed = () => gh().changed();
export const months = () => gh().months();

// ---------- Bills ----------

/**
 * Gives the bill the next number, saves it and takes the items out of stock,
 * in one commit. Refuses if stock is short, unless allowShort.
 */
export function addBill(draft, { allowShort = false } = {}) {
  const month = monthOf(draft.date);
  return gh().transact(
    (bill) => `Bill ${bill.no}: ${bill.customer}`,
    [month],
    (d) => {
      const short = [];
      for (const line of draft.lines) {
        const item = line.code && d.stock.items[line.code];
        if (!item) continue;
        const wanted = draft.lines.filter((l) => l.code === line.code).reduce((s, l) => s + l.qty, 0);
        if (wanted > item.qty && !short.includes(item.name)) short.push(item.name);
      }
      if (short.length && !allowShort) throw Object.assign(new Rejected("short"), { short });
      const bill = { ...draft, no: d.meta.lastBillNo + 1 };
      d.meta.lastBillNo = bill.no;
      d.months.get(month).push(bill);
      for (const line of bill.lines) {
        const item = line.code && d.stock.items[line.code];
        if (item) item.qty = Math.round((item.qty - line.qty) * 100) / 100;
      }
      return bill;
    },
  );
}

function findBill(d, bill) {
  const found = d.months.get(monthOf(bill.date)).find((b) => b.no === bill.no);
  if (!found) throw new Rejected("बिल नहीं मिला · Bill not found");
  return found;
}

/** Marks a bill cancelled (its number is never reused) and puts its items back. */
export function cancelBill(bill, by) {
  return gh().transact(`Cancel bill ${bill.no}`, [monthOf(bill.date)], (d) => {
    const found = findBill(d, bill);
    if (found.cancelled) throw new Rejected("यह बिल पहले ही रद्द है · Already cancelled");
    found.cancelled = { at: Date.now(), by };
    for (const line of found.lines) {
      const item = line.code && d.stock.items[line.code];
      if (item) item.qty = Math.round((item.qty + line.qty) * 100) / 100;
    }
    return found;
  });
}

export function setBillPhone(bill, phone) {
  return gh().transact(`Bill ${bill.no}: phone`, [monthOf(bill.date)], (d) => {
    findBill(d, bill).phone = phone;
  });
}

// ---------- Stock ----------

const blobOf = (dataUrl) => dataUrl.slice(dataUrl.indexOf(",") + 1);

/**
 * Adds or changes an item. `original` is the item as it was when the form
 * opened: if someone changed it meanwhile (a sale, another edit), refuses
 * instead of overwriting their change.
 */
export async function saveItem(item, { original = null, newPhoto = null } = {}) {
  const photoSha = newPhoto ? await gh().uploadBlob(blobOf(newPhoto)) : null;
  return gh().transact(`Stock: ${item.code} ${item.name}`, [], (d) => {
    const items = d.stock.items;
    if (original) {
      const now = items[original.code];
      if (!now) throw new Rejected("यह सामान किसी ने हटा दिया · Someone deleted this item");
      if (now.qty !== original.qty || now.price !== original.price || now.name !== original.name) {
        throw new Rejected("इसी बीच किसी ने यह सामान बदला या बेचा। दोबारा खोलें। · Changed by someone else, open it again.");
      }
    }
    if (item.code !== original?.code && items[item.code]) {
      throw new Rejected(`नंबर ${item.code} पहले से "${items[item.code].name}" का है · Code already used`);
    }
    const old = original ? items[original.code] : null;
    if (old && original.code !== item.code) delete items[original.code];
    let photo = item.photo === undefined ? (old?.photo ?? null) : item.photo;
    if (photoSha) {
      photo = { sha: photoSha };
      d.files.push({ path: `photos/${photoSha}.jpg`, sha: photoSha });
    }
    if (old?.photo && old.photo.sha !== photo?.sha) dropPhoto(d, old.photo.sha);
    items[item.code] = { code: item.code, name: item.name, price: item.price, qty: item.qty, unit: item.unit, photo };
    return items[item.code];
  });
}

function dropPhoto(d, sha) {
  const used = Object.values(d.stock.items).some((i) => i.photo?.sha === sha);
  if (!used) d.files.push({ path: `photos/${sha}.jpg`, sha: null });
}

export function deleteItem(original) {
  return gh().transact(`Stock: delete ${original.code}`, [], (d) => {
    const now = d.stock.items[original.code];
    if (!now) return;
    if (now.qty !== original.qty) {
      throw new Rejected("इसी बीच इसका स्टॉक बदला। दोबारा देखें। · Stock changed meanwhile, check again.");
    }
    delete d.stock.items[original.code];
    if (now.photo) dropPhoto(d, now.photo.sha);
  });
}

// ---------- Settings: bill design and the secondary password ----------

/**
 * Saves the bill design (only what differs from the defaults). Refuses if
 * someone else saved the design after `seenAt` (when this screen loaded it).
 */
export async function saveDesign(changes, { seenAt, newLogo = null, by }) {
  const logoSha = newLogo ? await gh().uploadBlob(blobOf(newLogo)) : null;
  return gh().transact("Settings: bill design", [], (d) => {
    const s = d.settings;
    if ((s.designAt ?? null) !== (seenAt ?? null)) {
      throw new Rejected("इसी बीच किसी और ने डिज़ाइन बदला। पेज दोबारा खोलें। · Someone else changed the design, open it again.");
    }
    const design = structuredClone(changes);
    if (logoSha) {
      design.logo = { sha: logoSha };
      d.files.push({ path: `photos/${logoSha}.png`, sha: logoSha });
    }
    const old = s.design?.logo?.sha;
    if (old && old !== design.logo?.sha) d.files.push({ path: `photos/${old}.png`, sha: null });
    s.design = design;
    s.designAt = Date.now();
    s.designBy = by;
    return s.designAt;
  });
}

/** Stores a new secondary-password record (the caller has checked the key). */
export function setSecondary(record, by) {
  return gh().transact("Settings: staff password changed", [], (d) => {
    d.settings.auth = { ...record, changedAt: Date.now(), changedBy: by };
    return d.settings.auth;
  });
}

// ---------- Login history ----------

/** Adds login records to logs/YYYY-MM.json (one commit for all of them). */
export function addLogs(entries) {
  const month = (at) => {
    const d = new Date(at); // the shop's own (local) month, like the bill files
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  const byFile = Map.groupBy(entries, (e) => `logs/${month(e.at)}.json`);
  const first = entries[0];
  return gh().transact(
    `Login log: ${first.event} ${first.name}${entries.length > 1 ? ` (+${entries.length - 1})` : ""}`,
    [],
    (d) => {
      for (const [path, list] of byFile) d.json.set(path, [...(d.json.get(path) ?? []), ...list]);
    },
    { json: [...byFile.keys()] },
  );
}

export const readLogs = async (month) => (await gh().readJson(`logs/${month}.json`)) ?? [];

// ---------- Photos ----------

const photoUrls = new Map(); // blob sha -> object URL

export const photoUrl = (item) => (item?.photo ? (photoUrls.get(item.photo.sha) ?? null) : null);

/** Downloads photos we haven't got yet (kept in the browser's cache between visits). */
export async function loadPhotos(items) {
  const cache = "caches" in globalThis ? await caches.open("sahu-photos") : null;
  const missing = [...items].filter((i) => i.photo && !photoUrls.has(i.photo.sha));
  await Promise.all(
    missing.map(async ({ photo: { sha } }) => {
      try {
        const key = `/photo/${sha}`;
        let blob = await (await cache?.match(key))?.blob();
        if (!blob) {
          blob = new Blob([await (await gh().readBlob(sha)).arrayBuffer()], { type: "image/jpeg" });
          await cache?.put(key, new Response(blob));
        }
        photoUrls.set(sha, URL.createObjectURL(blob));
      } catch (e) {
        console.warn("photo", sha, e);
      }
    }),
  );
  return missing.length > 0;
}

// ---------- Backup and moving old data online ----------

export async function backup() {
  const list = await months();
  const snap = await refresh(list);
  return {
    app: "sahu-billing",
    version: 2,
    meta: snap.meta,
    items: Object.values(snap.stock.items),
    bills: list.flatMap((m) => snap.months.get(m)),
  };
}

/**
 * Puts a backup (or the old on-this-phone data) online. Only into an empty
 * shop, so nothing that others saved can be overwritten.
 */
export async function importData(data) {
  if (data?.app !== "sahu-billing" || !Array.isArray(data.items) || !Array.isArray(data.bills)) {
    throw new Rejected("यह बैकअप फाइल नहीं है · Not a backup file");
  }
  const existing = await refresh([]);
  if (Object.keys(existing.stock.items).length || existing.meta.lastBillNo >= FIRST_BILL_NO) {
    throw new Rejected("ऑनलाइन पहले से डेटा है, इसलिए वापस नहीं लाया · Online data already exists");
  }
  const items = [];
  const files = [];
  for (const i of data.items) {
    let photo = i.photo && typeof i.photo === "object" ? i.photo : null;
    if (typeof i.photo === "string" && i.photo.startsWith("data:")) {
      const sha = await gh().uploadBlob(blobOf(i.photo));
      photo = { sha };
      files.push({ path: `photos/${sha}.jpg`, sha });
    }
    items.push({ code: i.code, name: i.name, price: i.price, qty: i.qty, unit: i.unit || "नग", photo });
  }
  const byMonth = Map.groupBy(data.bills, (b) => monthOf(b.date));
  return gh().transact("Import data", [...byMonth.keys()], (d) => {
    if (Object.keys(d.stock.items).length) throw new Rejected("ऑनलाइन पहले से डेटा है · Online data already exists");
    for (const i of items) d.stock.items[i.code] = i;
    for (const [m, bills] of byMonth) d.months.set(m, [...bills].sort((a, b) => a.no - b.no));
    d.meta.lastBillNo = Math.max(d.meta.lastBillNo, ...data.bills.map((b) => b.no));
    d.files.push(...files);
    return items.length;
  });
}

/** Stock and bills saved on this device by the earlier, offline version of the app. */
export function oldLocalData() {
  return new Promise((resolve) => {
    const req = indexedDB.open("sahu-billing");
    req.onerror = () => resolve(null);
    req.onupgradeneeded = () => req.transaction.abort(); // no old data here
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("items")) return resolve(null);
      const t = db.transaction(["items", "bills"], "readonly");
      const items = t.objectStore("items").getAll();
      const bills = t.objectStore("bills").getAll();
      t.oncomplete = () => resolve(items.result.length || bills.result.length ? { app: "sahu-billing", items: items.result, bills: bills.result } : null);
      t.onerror = () => resolve(null);
    };
  });
}
