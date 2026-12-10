// Everything is saved inside this browser (IndexedDB). No server needed.
// Take a backup from the Stock page now and then.
import { FIRST_BILL_NO } from "./config.js";

let opening;
function open() {
  return (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("sahu-billing", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("items", { keyPath: "code" });
      req.result.createObjectStore("bills", { keyPath: "no" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

const ask = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** Runs `work` in one transaction: either every change is saved or none. */
async function tx(stores, mode, work) {
  const db = await open();
  const t = db.transaction(stores, mode);
  const done = new Promise((resolve, reject) => {
    t.oncomplete = resolve;
    t.onabort = t.onerror = () => reject(t.error);
  });
  const result = await work(...stores.map((s) => t.objectStore(s)));
  await done;
  return result;
}

export const allItems = () => tx(["items"], "readonly", (items) => ask(items.getAll()));
export const saveItem = (item) => tx(["items"], "readwrite", (items) => ask(items.put(item)));
export const deleteItem = (code) => tx(["items"], "readwrite", (items) => ask(items.delete(code)));
export const saveBill = (bill) => tx(["bills"], "readwrite", (bills) => ask(bills.put(bill)));
export const allBills = () => tx(["bills"], "readonly", (bills) => ask(bills.getAll()));

async function moveStock(items, lines, sign) {
  for (const line of lines) {
    if (!line.code) continue;
    const item = await ask(items.get(line.code));
    if (!item) continue;
    item.qty = Math.round((item.qty + sign * line.qty) * 100) / 100;
    await ask(items.put(item));
  }
}

/** Gives the bill the next number, saves it and takes the items out of stock. */
export function addBill(draft) {
  return tx(["bills", "items"], "readwrite", async (bills, items) => {
    const last = await ask(bills.openCursor(null, "prev"));
    const bill = { ...draft, no: last ? last.key + 1 : FIRST_BILL_NO };
    await ask(bills.add(bill));
    await moveStock(items, bill.lines, -1);
    return bill;
  });
}

/** Deletes a wrong bill and puts its items back in stock. */
export function removeBill(bill) {
  return tx(["bills", "items"], "readwrite", async (bills, items) => {
    await ask(bills.delete(bill.no));
    await moveStock(items, bill.lines, 1);
  });
}

export async function backup() {
  return { app: "sahu-billing", items: await allItems(), bills: await allBills() };
}

export function restore(data) {
  if (data?.app !== "sahu-billing" || !Array.isArray(data.items) || !Array.isArray(data.bills)) {
    throw new Error("not a backup file");
  }
  return tx(["items", "bills"], "readwrite", async (items, bills) => {
    await ask(items.clear());
    await ask(bills.clear());
    for (const i of data.items) await ask(items.put(i));
    for (const b of data.bills) await ask(bills.put(b));
  });
}
