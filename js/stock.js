// The Stock page: a photo grid of items, an add/edit sheet, backup.
// Every save is a commit to the shared data, so all logins see it.
import * as db from "./db.js";
import { download } from "./bill-pdf.js";
import { LOW_STOCK, UNITS } from "./config.js";
import { money, today } from "./core.js";
import { explain } from "./session.js";
import { items, loadItems } from "./store.js";
import { $, ask, busy, closeSheet, el, enter, icon, openSheet, toast } from "./ui.js";

const form = $("item-form");
const field = (name) => form.elements.namedItem(name);
let filter = "all";
let original = null; // the item as it was when the sheet opened
let photo = { keep: null, data: "" }; // keep: existing {sha}; data: a newly taken photo

const stockState = (item) => (item.qty <= 0 ? "out" : item.qty <= LOW_STOCK ? "low" : "ok");

function card(item) {
  const state = stockState(item);
  const url = db.photoUrl(item);
  const img = el("img", { src: url || "assets/icon.png", alt: "", loading: "lazy", decoding: "async" });
  if (!url) img.className = "is-empty";
  const button = el(
    "button",
    { type: "button", className: "item-card", ariaLabel: `${item.name}, बदलें · Edit` },
    el(
      "span",
      { className: "item-card__media" },
      img,
      el("span", { className: "chip-code" }, `#${item.code}`),
      el("span", { className: `stock-badge is-${state}` }, state === "out" ? "खत्म · Out" : `${money(item.qty)} ${item.unit || ""}`),
    ),
    el("span", { className: "item-card__name" }, item.name),
    el("strong", { className: "item-card__price num" }, `₹${money(item.price)}`, el("small", {}, ` / ${item.unit || "नग"}`)),
  );
  button.addEventListener("click", () => openItem(items.get(item.code)));
  const li = el("li", {}, button);
  li.dataset.code = item.code;
  return li;
}

/** Draws the grid. `flash` briefly highlights a card that was just saved. */
export function renderStock(flash) {
  const q = $("stock-search").value.trim().toLowerCase();
  const all = [...items.values()];
  const low = all.filter((i) => stockState(i) !== "ok");
  $("c-all").textContent = all.length;
  $("c-low").textContent = low.length;
  const list = (filter === "low" ? low : all)
    .filter((i) => !q || i.code.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  if (list.length) {
    $("stock-list").replaceChildren(...list.map(card));
  } else {
    const first = !all.length;
    const add = el("button", { type: "button", className: "btn btn--primary" }, icon("plus"), "पहला सामान जोड़ें · Add item");
    add.addEventListener("click", () => openItem(null));
    $("stock-list").replaceChildren(
      el(
        "li",
        { className: "empty" },
        icon("box", 40),
        el("p", {}, first ? "अभी कोई सामान नहीं जोड़ा · No items yet" : "कुछ नहीं मिला · Nothing found"),
        first ? add : null,
      ),
    );
  }
  if (flash) {
    const node = $("stock-list").querySelector(`[data-code="${CSS.escape(flash)}"] .item-card`);
    if (node) {
      node.scrollIntoView({ block: "nearest" });
      enter(node, "is-flash");
    }
  }
}

// ---------- Add / edit sheet ----------

function showPhoto(url) {
  const img = $("photo-preview");
  if (url) img.src = url;
  else img.removeAttribute("src");
  img.hidden = !url;
  $("photo-hint").hidden = Boolean(url);
  $("photo-remove").hidden = !url;
}

function openItem(item) {
  original = item ? structuredClone(item) : null;
  field("code").value = item?.code ?? "";
  field("name").value = item?.name ?? "";
  field("price").value = item?.price ?? "";
  field("qty").value = item?.qty ?? "";
  field("unit").value = item?.unit ?? UNITS[0];
  photo = { keep: item?.photo ?? null, data: "" };
  showPhoto(db.photoUrl(item));
  $("item-title").textContent = item ? "सामान बदलें · Edit item" : "नया सामान · New item";
  $("item-delete").hidden = !item;
  $("item-error").hidden = true;
  openSheet($("item-sheet"));
  // On a computer start typing at once; on a phone the keyboard would hide the photo box.
  if (!item && matchMedia("(pointer: fine)").matches) field("code").focus();
}

/** Phone photos are huge: keep a copy of at most 600 px. */
async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
  const c = el("canvas", { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}

function itemError(message, name) {
  const box = $("item-error");
  box.textContent = message;
  box.hidden = false;
  enter(box, "is-shake");
  if (name) field(name).focus();
}

async function saveItem(e) {
  e.preventDefault();
  const item = {
    code: field("code").value.trim().toUpperCase(),
    name: field("name").value.trim(),
    price: Number(field("price").value),
    qty: Number(field("qty").value),
    unit: field("unit").value.trim() || UNITS[0],
    photo: photo.data ? undefined : photo.keep,
  };
  if (!item.code) return itemError("मटेरियल कोड लिखें · Enter the material code", "code");
  if (!item.name) return itemError("सामान का नाम लिखें · Enter the item name", "name");
  if (field("price").value === "" || !(item.price >= 0)) return itemError("दर लिखें · Enter the price", "price");
  if (field("qty").value === "" || Number.isNaN(item.qty)) {
    return itemError("स्टॉक में कितने हैं, लिखें · Enter the quantity", "qty");
  }
  if (item.code !== original?.code && items.has(item.code)) {
    return itemError(`नंबर ${item.code} पहले से "${items.get(item.code).name}" का है · Code already used`, "code");
  }
  const button = $("item-save");
  busy(button, true);
  try {
    await db.saveItem(item, { original, newPhoto: photo.data || null });
  } catch (err) {
    return itemError(explain(err));
  } finally {
    busy(button, false);
  }
  await closeSheet($("item-sheet"));
  await loadItems();
  renderStock(item.code);
  toast(`सेव हो गया, सबको दिखेगा · Saved for everyone: ${item.name}`);
}

async function deleteItem() {
  if (!original) return;
  if (!(await ask(`"${original.name}" को हटाएं? · Delete this item?`, { ok: "हटाएं · Delete", danger: true }))) return;
  try {
    await db.deleteItem(original);
  } catch (err) {
    return itemError(explain(err));
  }
  await closeSheet($("item-sheet"));
  await loadItems();
  renderStock();
  toast(`हटा दिया · Deleted: ${original.name}`);
}

// ---------- Backup and moving old data online ----------

async function restore(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const count = await db.importData(JSON.parse(await file.text()));
    await loadItems();
    renderStock();
    toast(`${count} सामान ऑनलाइन आ गए · Restored`);
  } catch (err) {
    toast(err instanceof SyntaxError ? "यह बैकअप फाइल नहीं है · Not a backup file" : explain(err), "bad");
  }
}

/** The first, offline version kept data on this device. Offer to put it online once. */
export async function offerOldData() {
  const old = await db.oldLocalData();
  if (!old || localStorage.getItem("sahu.oldDataDone")) return;
  const go = await ask(
    `इस फोन/कंप्यूटर में पुराने ${old.items.length} सामान और ${old.bills.length} बिल हैं। इन्हें ऑनलाइन भेजें? · Move this device's old data online?`,
    { ok: "हाँ, भेजें · Move online", cancel: "नहीं · No" },
  );
  localStorage.setItem("sahu.oldDataDone", "1");
  if (!go) return;
  try {
    await db.importData(old);
    await loadItems();
    toast("पुराना डेटा ऑनलाइन आ गया · Old data is online now");
  } catch (err) {
    toast(explain(err), "bad");
  }
}

// ---------- Setup ----------

export function initStock() {
  $("unit-list").replaceChildren(...UNITS.map((u) => el("option", { value: u })));
  $("new-item").addEventListener("click", () => openItem(null));
  $("stock-search").addEventListener("input", () => renderStock());
  for (const chip of document.querySelectorAll("#stock-chips .chip")) {
    chip.addEventListener("click", () => {
      filter = chip.dataset.f;
      for (const c of document.querySelectorAll("#stock-chips .chip")) {
        c.setAttribute("aria-pressed", String(c === chip));
      }
      renderStock();
    });
  }

  form.addEventListener("submit", saveItem);
  form.addEventListener("input", () => ($("item-error").hidden = true));
  $("item-delete").addEventListener("click", deleteItem);
  $("photo").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      photo.data = await shrink(file);
      showPhoto(photo.data);
    } catch {
      toast("यह फोटो नहीं खुली · Could not open this photo", "bad");
    }
  });
  $("photo-remove").addEventListener("click", () => {
    photo = { keep: null, data: "" };
    showPhoto("");
  });
  for (const b of form.querySelectorAll("[data-step]")) {
    b.addEventListener("click", () => {
      const next = Math.round(((Number(field("qty").value) || 0) + Number(b.dataset.step)) * 100) / 100;
      if (next >= 0) field("qty").value = next;
    });
  }

  $("backup").addEventListener("click", async (e) => {
    const button = e.currentTarget;
    busy(button, true);
    try {
      const data = JSON.stringify(await db.backup());
      download(new Blob([data], { type: "application/json" }), `sahu-backup-${today()}.json`);
      toast("बैकअप फाइल डाउनलोड हो गई · Backup downloaded");
    } catch (err) {
      toast(explain(err), "bad");
    } finally {
      busy(button, false);
    }
  });
  $("restore").addEventListener("change", restore);
}
