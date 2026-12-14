// The Settings page: bill design (with a live preview), the staff
// (secondary) password, and this device.
import { isKey, MIN_SECONDARY, secondaryRecord } from "./auth.js";
import { drawBill, preview } from "./bill-pdf.js";
import { today } from "./core.js";
import * as db from "./db.js";
import { COLOR_PRESETS, designChanges, mergeDesign } from "./design.js";
import { hasShopKey, publishAccess, publishProblem } from "./access.js";
import { deviceId, deviceLabel } from "./logins.js";
import { currentUser, explain, isOwner, logIn } from "./session.js";
import { look, snap, sync } from "./store.js";
import { $, busy, el, enter, icon, toast } from "./ui.js";

const form = $("design-form");
const field = (name) => form.elements.namedItem(name);
const TEXT = ["name", "address", "extra", "title", "note", "sign", "thanks", "main", "accent", "stripe"];
const CHECKS = ["showCode", "showUnit", "showWords"];
const MAX_CONTACTS = 6;

let dirty = false; // the form has changes not saved yet
let seenAt = null; // settings.designAt when the form was filled
let logo = { keep: null, data: "" }; // keep: saved {sha}; data: newly picked image

// ---------- Filling and reading the form ----------

function contactRow(c = { name: "", phone: "" }) {
  const remove = el("button", { type: "button", className: "icon-btn", ariaLabel: "Remove contact" }, icon("trash", 18));
  const row = el(
    "div",
    { className: "contact" },
    el("input", { value: c.name, placeholder: "नाम · Name", maxLength: 30, ariaLabel: "Contact name" }),
    el("input", { value: c.phone, placeholder: "मोबाइल · Mobile", maxLength: 14, inputMode: "tel", ariaLabel: "Contact phone" }),
    remove,
  );
  remove.addEventListener("click", () => {
    row.remove();
    changed();
  });
  return row;
}

function fill(d) {
  for (const k of TEXT) field(k).value = d[k] ?? "";
  for (const k of CHECKS) field(k).checked = Boolean(d[k]);
  field("line1").value = d.lines[0] ?? "";
  field("line2").value = d.lines[1] ?? "";
  $("contacts").replaceChildren(...d.contacts.map(contactRow));
  $("contact-add").disabled = d.contacts.length >= MAX_CONTACTS;
}

function read() {
  const d = mergeDesign();
  for (const k of TEXT) d[k] = field(k).value.trim();
  for (const k of CHECKS) d[k] = field(k).checked;
  d.lines = [field("line1").value.trim(), field("line2").value.trim()];
  d.contacts = [...$("contacts").children]
    .map((row) => {
      const [name, phone] = row.querySelectorAll("input");
      return { name: name.value.trim(), phone: phone.value.trim() };
    })
    .filter((c) => c.name || c.phone);
  d.logo = logo.data ? null : logo.keep;
  return d;
}

function logoUrl() {
  if (logo.data) return logo.data;
  return logo.keep ? db.photoUrl({ photo: logo.keep }) : null;
}

function showLogo() {
  $("logo-preview").src = logoUrl() || "assets/logo.webp";
  $("logo-reset").hidden = !logo.keep && !logo.data;
}

/** Loads the saved design into the form (unless the user is in the middle of editing). */
function load() {
  if (dirty) return;
  const s = snap?.settings ?? {};
  seenAt = s.designAt ?? null;
  const d = look().design;
  logo = { keep: d.logo, data: "" };
  fill(d);
  showLogo();
  $("design-meta").textContent = s.designAt
    ? `आखिरी बदलाव: ${new Date(s.designAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}${s.designBy ? ` · ${s.designBy}` : ""}`
    : "अभी शुरू वाला डिज़ाइन · Default design";
  drawPreview();
}

// ---------- Live preview ----------

const SAMPLE_LINES = [
  { code: "101", name: "सबमर्सिबल पंप 1HP", qty: 1, unit: "नग", rate: 7850 },
  { code: "205", name: "कॉपर वायर 1.5 mm", qty: 10, unit: "मीटर", rate: 40 },
  { code: "310", name: "MCB 32A डबल पोल", qty: 2, unit: "नग", rate: 450 },
];

let timer;
let drawing = 0;
function drawPreview() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const mine = ++drawing;
    const bill = {
      no: 123,
      date: today(),
      createdAt: Date.now(),
      customer: "नमूना ग्राहक · Sample",
      phone: "9876543210",
      lines: SAMPLE_LINES,
      discount: 50,
      payment: "cash",
      by: currentUser()?.name ?? "",
    };
    const [page] = await drawBill(bill, { design: read(), logoUrl: logoUrl() });
    if (mine === drawing) $("design-preview").replaceChildren(preview(page, 900));
  }, 250);
}

function changed() {
  dirty = true;
  $("design-error").hidden = true;
  $("contact-add").disabled = $("contacts").children.length >= MAX_CONTACTS;
  drawPreview();
}

// ---------- Saving the design ----------

async function saveDesign(e) {
  e.preventDefault();
  const d = read();
  if (!d.name) {
    field("name").focus();
    return designError("दुकान का नाम लिखें · Enter the shop name");
  }
  const button = $("design-save");
  busy(button, true);
  try {
    await db.saveDesign(designChanges(d), { seenAt, newLogo: logo.data || null, by: currentUser()?.name ?? "" });
    dirty = false;
    await sync();
    load();
    toast("डिज़ाइन सेव हुआ, अब हर बिल ऐसा बनेगा · Design saved for everyone");
  } catch (err) {
    designError(explain(err));
  } finally {
    busy(button, false);
  }
}

function designError(message) {
  const box = $("design-error");
  box.textContent = message;
  box.hidden = false;
  enter(box, "is-shake");
}

/** Logos keep transparency (PNG) and are at most 800 px wide. */
async function shrinkLogo(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 800 / bitmap.width, 400 / bitmap.height);
  const c = el("canvas", { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

// ---------- Secondary password ----------

let wrongKeys = 0;
let lockedUntil = 0;

function showPwStatus() {
  const auth = snap?.settings?.auth;
  $("pw-status").textContent = auth
    ? `आखिरी बार बदला: ${new Date(auth.changedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}${auth.changedBy ? ` · ${auth.changedBy}` : ""}। बदलने के लिए पक्की चाबी चाहिए। बदलते ही बाकी सबको नए पासवर्ड से दोबारा लॉगिन करना होगा।`
    : "अभी स्टाफ का पासवर्ड नहीं बना है। पक्की चाबी से बनाएं, फिर स्टाफ को बताएं। · Not set yet.";
}

function pwError(message, input) {
  const box = $("pw-error");
  box.textContent = message;
  box.hidden = false;
  enter(box, "is-shake");
  input?.focus();
}

async function changePassword(e) {
  e.preventDefault();
  $("pw-error").hidden = true;
  const key = $("pw-key").value;
  const next = $("pw-new").value;
  if (Date.now() < lockedUntil) {
    return pwError(`कई बार गलत चाबी। ${Math.ceil((lockedUntil - Date.now()) / 1000)} सेकंड बाद कोशिश करें · Too many tries, wait.`);
  }
  if (!key.trim()) return pwError("पक्की चाबी लिखें · Enter the permanent key", $("pw-key"));
  if (next.length < MIN_SECONDARY) return pwError(`नया पासवर्ड कम से कम ${MIN_SECONDARY} अक्षर का हो · At least ${MIN_SECONDARY} characters`, $("pw-new"));
  if (next !== $("pw-again").value) return pwError("दोनों पासवर्ड एक जैसे नहीं हैं · The two passwords differ", $("pw-again"));

  const button = $("pw-save");
  busy(button, true);
  try {
    if (!(await isKey(key))) {
      wrongKeys += 1;
      if (wrongKeys >= 5) {
        lockedUntil = Date.now() + 60_000;
        wrongKeys = 0;
      }
      return pwError("चाबी गलत है · Wrong key", $("pw-key"));
    }
    wrongKeys = 0;
    const auth = await db.setSecondary(await secondaryRecord(next), currentUser()?.name ?? "");
    // Whoever changed it stays logged in.
    const user = currentUser();
    if (user?.via === "secondary") logIn({ ...user, stamp: auth.changedAt });
    $("pw-form").reset();
    await sync();
    showPwStatus();
    // New devices: the new password opens the token, the old one no longer does.
    if (hasShopKey()) {
      try {
        await publishAccess({ token: db.getToken(), staffPassword: next });
        toast("पासवर्ड बदल गया, नए डिवाइस पर भी यही चलेगा · Staff password changed (new devices too)");
      } catch (err) {
        toast(publishProblem(err), "bad");
      }
    } else {
      toast("पासवर्ड बदल गया। नए डिवाइस के लिए: मास्टर पासवर्ड से दोबारा लॉगिन करके एक बार फिर बदलें। · Changed. For new devices, log in with the master password and change it once more.");
    }
  } catch (err) {
    pwError(explain(err));
  } finally {
    busy(button, false);
  }
}

// ---------- Login history (owner only) ----------

const EVENTS = {
  login: "लॉगिन · Login",
  failed: "गलत पासवर्ड · Failed",
  logout: "लॉग आउट · Logout",
};
const VIA = { master: "मास्टर", secondary: "स्टाफ" };
const NO_PLACE = {
  denied: "लोकेशन की अनुमति नहीं दी · Location refused",
  timeout: "लोकेशन नहीं मिली · Location timed out",
  unavailable: "लोकेशन बंद है · Location off",
  "not supported": "लोकेशन नहीं · No location",
};

/** "📍 Open map · ±20 m", or why there is no location. */
function placeOf(loc) {
  if (!loc) return null;
  if (loc.error) return el("small", { className: "login-row__noplace" }, NO_PLACE[loc.error] ?? loc.error);
  return el(
    "small",
    {},
    el(
      "a",
      { href: `https://www.google.com/maps?q=${loc.lat},${loc.lon}`, target: "_blank", rel: "noopener" },
      `📍 नक्शे पर देखें · Map (${loc.lat}, ${loc.lon})`,
    ),
    ` ±${loc.acc} m`,
  );
}

async function showLogins() {
  const card = $("logins-card");
  card.hidden = !isOwner();
  if (card.hidden) return;
  const list = $("logins-list");
  try {
    const now = new Date();
    const month = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const [a, b] = await Promise.all([db.readLogs(month(now)), db.readLogs(month(last))]);
    const entries = [...b, ...a].sort((x, y) => y.at - x.at).slice(0, 100);
    const mine = deviceId();
    list.replaceChildren(
      ...(entries.length
        ? entries.map((e) =>
            el(
              "li",
              { className: `login-row is-${e.event}` },
              el("span", { className: "login-row__icon" }, icon(e.device?.type === "phone" ? "phone" : "laptop", 20)),
              el(
                "span",
                {},
                el("b", {}, `${e.name || "?"} · ${EVENTS[e.event] ?? e.event}${e.via ? ` (${VIA[e.via] ?? e.via})` : ""}`),
                el(
                  "small",
                  {},
                  deviceLabel(e.device ?? {}),
                  e.device?.id === mine ? el("span", { className: "this-device" }, "यह डिवाइस") : null,
                ),
                el("small", {}, [`ID ${e.device?.id ?? "?"}`, e.device?.screen, e.note].filter(Boolean).join(" · ")),
                placeOf(e.location),
              ),
              el(
                "time",
                { dateTime: new Date(e.at).toISOString() },
                new Date(e.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
              ),
            ),
          )
        : [el("li", { className: "set-text" }, "अभी कोई रिकॉर्ड नहीं · No logins recorded yet")]),
    );
  } catch (err) {
    list.replaceChildren(el("li", { className: "set-text" }, explain(err)));
  }
}

// ---------- Page ----------

export function renderSettings() {
  load();
  showPwStatus();
  const user = currentUser();
  $("device-who").textContent = user
    ? `${user.name} · ${user.via === "master" ? "मास्टर पासवर्ड से लॉगिन · Master login" : "स्टाफ पासवर्ड से लॉगिन · Staff login"}`
    : "";
  $("change-token").hidden = !isOwner();
  showLogins();
}

export function initSettings() {
  $("presets").replaceChildren(
    ...COLOR_PRESETS.map((p) => {
      const b = el(
        "button",
        { type: "button", className: "preset" },
        el("i", {}, ...[p.main, p.accent, p.stripe].map((c) => el("b", { style: `background:${c}` }))),
        p.name,
      );
      b.addEventListener("click", () => {
        field("main").value = p.main;
        field("accent").value = p.accent;
        field("stripe").value = p.stripe;
        changed();
      });
      return b;
    }),
  );
  form.addEventListener("input", changed);
  form.addEventListener("submit", saveDesign);
  $("contact-add").addEventListener("click", () => {
    if ($("contacts").children.length >= MAX_CONTACTS) return;
    const row = contactRow();
    $("contacts").append(row);
    row.querySelector("input").focus();
    changed();
  });
  $("design-default").addEventListener("click", () => {
    fill(mergeDesign());
    logo = { keep: null, data: "" };
    showLogo();
    changed();
    toast("शुरू वाला डिज़ाइन भरा, सेव करने पर लागू होगा · Default filled in, press Save");
  });
  $("logo-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      logo = { keep: null, data: await shrinkLogo(file) };
      showLogo();
      changed();
    } catch {
      toast("यह फोटो नहीं खुली · Could not open this image", "bad");
    }
  });
  $("logo-reset").addEventListener("click", () => {
    logo = { keep: null, data: "" };
    showLogo();
    changed();
  });
  $("pw-form").addEventListener("submit", changePassword);
  $("logins-refresh").addEventListener("click", showLogins);
  $("pw-form").addEventListener("input", () => ($("pw-error").hidden = true));
}

/** Another login saved something: refresh what this page shows. */
export function redrawSettings() {
  if (!dirty) load();
  showPwStatus();
}
