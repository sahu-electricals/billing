// The Stock page: a photo grid of items, an add/edit sheet, backup and restore.
import * as db from "./db.js";
import { download } from "./bill-pdf.js";
import { LOW_STOCK } from "./config.js";
import { money, today } from "./core.js";
import { items, loadItems } from "./store.js";
import { $, ask, busy, closeSheet, el, enter, icon, openSheet, toast } from "./ui.js";

const BACKUP_KEY = "sahu.lastBackup";
const form = $("item-form");
const field = (name) => form.elements.namedItem(name);
let filter = "all";
let editing = null;
let photo = "";

const stockState = (item) => (item.qty <= 0 ? "out" : item.qty <= LOW_STOCK ? "low" : "ok");

function card(item) {
  const state = stockState(item);
  const img = el("img", { src: item.photo || "assets/icon.png", alt: "", loading: "lazy", decoding: "async" });
  if (!item.photo) img.className = "is-empty";
  const button = el(
    "button",
    { type: "button", className: "item-card", ariaLabel: `${item.name}, बदलें · Edit` },
    el(
      "span",
      { className: "item-card__media" },
      img,
      el("span", { className: "chip-code" }, `#${item.code}`),
      el(
        "span",
        { className: `stock-badge is-${state}` },
        state === "out" ? "खत्म · Out" : `स्टॉक ${money(item.qty)}`,
      ),
    ),
    el("span", { className: "item-card__name" }, item.name),
    el("strong", { className: "item-card__price num" }, `₹${money(item.price)}`),
  );
  button.addEventListener("click", () => openItem(item));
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
  backupNote();
}

// ---------- Add / edit sheet ----------

function setPhoto(data) {
  photo = data;
  const img = $("photo-preview");
  if (data) img.src = data;
  else img.removeAttribute("src");
  img.hidden = !data;
  $("photo-hint").hidden = Boolean(data);
  $("photo-remove").hidden = !data;
}

function openItem(item) {
  editing = item?.code ?? null;
  field("code").value = item?.code ?? "";
  field("name").value = item?.name ?? "";
  field("price").value = item?.price ?? "";
  field("qty").value = item?.qty ?? "";
  setPhoto(item?.photo ?? "");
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
    photo,
  };
  if (!item.code) return itemError("आइटम नंबर लिखें · Enter the item code", "code");
  if (!item.name) return itemError("सामान का नाम लिखें · Enter the item name", "name");
  if (field("price").value === "" || !(item.price >= 0)) return itemError("दर लिखें · Enter the price", "price");
  if (field("qty").value === "" || Number.isNaN(item.qty)) {
    return itemError("स्टॉक में कितने हैं, लिखें · Enter the quantity", "qty");
  }
  if (item.code !== editing && items.has(item.code)) {
    return itemError(`नंबर ${item.code} पहले से "${items.get(item.code).name}" का है · Code already used`, "code");
  }
  const button = $("item-save");
  busy(button, true);
  try {
    await db.saveItem(item);
    if (editing && editing !== item.code) await db.deleteItem(editing);
  } catch (err) {
    console.error(err);
    return itemError("सेव नहीं हुआ, फिर कोशिश करें · Could not save");
  } finally {
    busy(button, false);
  }
  await closeSheet($("item-sheet"));
  await loadItems();
  renderStock(item.code);
  toast(`सेव हो गया · Saved: ${item.name}`);
}

async function deleteItem() {
  const item = items.get(editing);
  if (!item) return;
  if (!(await ask(`"${item.name}" को हटाएं? · Delete this item?`, { ok: "हटाएं · Delete", danger: true }))) return;
  await db.deleteItem(item.code);
  await closeSheet($("item-sheet"));
  await loadItems();
  renderStock();
  toast(`हटा दिया · Deleted: ${item.name}`);
}

// ---------- Backup ----------

function backupNote() {
  const last = Number(localStorage.getItem(BACKUP_KEY)) || 0;
  const days = last ? Math.floor((Date.now() - last) / 86_400_000) : -1;
  $("backup-note").textContent =
    days < 0
      ? "अभी तक बैकअप नहीं लिया · No backup yet"
      : days === 0
        ? "आखिरी बैकअप: आज · Last backup: today"
        : `आखिरी बैकअप: ${days} दिन पहले · ${days} day${days === 1 ? "" : "s"} ago`;
  $("backup-card").classList.toggle("is-due", items.size > 0 && (days < 0 || days >= 7));
}

async function restore(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const sure = await ask("अभी का सारा डेटा इस बैकअप से बदल जाएगा। · This replaces all current data.", {
    ok: "हाँ, वापस लाएं · Restore",
    danger: true,
  });
  if (!sure) return;
  try {
    await db.restore(JSON.parse(await file.text()));
    await loadItems();
    renderStock();
    toast("डेटा वापस आ गया · Restored");
  } catch (err) {
    console.error(err);
    toast("यह बैकअप फाइल नहीं है · This is not a backup file", "bad");
  }
}

// ---------- Setup ----------

export function initStock() {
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
      setPhoto(await shrink(file));
    } catch {
      toast("यह फोटो नहीं खुली · Could not open this photo", "bad");
    }
  });
  $("photo-remove").addEventListener("click", () => setPhoto(""));
  for (const b of form.querySelectorAll("[data-step]")) {
    b.addEventListener("click", () => {
      const next = Math.round(((Number(field("qty").value) || 0) + Number(b.dataset.step)) * 100) / 100;
      if (next >= 0) field("qty").value = next;
    });
  }

  $("backup").addEventListener("click", async () => {
    const data = JSON.stringify(await db.backup());
    download(new Blob([data], { type: "application/json" }), `sahu-backup-${today()}.json`);
    localStorage.setItem(BACKUP_KEY, String(Date.now()));
    backupNote();
    toast("बैकअप फाइल डाउनलोड हो गई · Backup downloaded");
  });
  $("restore").addEventListener("change", restore);
}
