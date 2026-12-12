// The newest copy of the shared data, and a signal when it changes.
import * as db from "./db.js";
import { mergeDesign } from "./design.js";

/** Every stock item by code. */
export let items = new Map();
/** The newest snapshot: { sha, meta, stock, months }. */
export let snap = null;

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);

function use(next) {
  const changedNow = snap?.sha !== next.sha || snap?.months.size !== next.months.size;
  snap = next;
  items = new Map(Object.entries(next.stock.items));
  if (changedNow) for (const fn of listeners) fn();
  // Photos arrive a moment later; tell the screens again when they do.
  const logo = { photo: next.settings?.design?.logo };
  db.loadPhotos([...items.values(), logo]).then((loaded) => loaded && listeners.forEach((fn) => fn()));
  return next;
}

/** The bill design in use, and the uploaded logo (if any, and loaded). */
export function look() {
  const design = mergeDesign(snap?.settings?.design);
  return { design, logoUrl: design.logo ? db.photoUrl({ photo: design.logo }) : null };
}

/** Data we already have, fetching only what's missing. */
export const loadItems = async (months) => use(await db.current(months));

/** The newest data from GitHub. */
export const sync = async (months) => use(await db.refresh(months));
