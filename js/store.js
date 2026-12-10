import * as db from "./db.js";

/** Every stock item by code. Re-read from the database whenever a page opens. */
export let items = new Map();

export async function loadItems() {
  items = new Map((await db.allItems()).map((i) => [i.code, i]));
  return items;
}
