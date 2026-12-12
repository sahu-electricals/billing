// Small helpers used by every page: elements, icons, toasts, bottom sheets
// and the short animations.

export const $ = (id) => document.getElementById(id);

export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Builds an element. Text is always set as text, never as HTML. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

// Line icons for this app: 24 × 24 grid, rounded 1.8 px strokes.
const ICONS = {
  bill: '<path d="M6 3.5h12v17l-2.5-1.6L13 20.5l-2.5-1.6L8 20.5 6 19.2z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>',
  box: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="m3.5 7.5 8.5 4 8.5-4M12 11.5v9"/>',
  list: '<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/>',
  logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="m9 8-4 4 4 4M5 12h10"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20c1.4-3.6 4.2-5.5 7.5-5.5s6.1 1.9 7.5 5.5"/>',
  camera: '<path d="M4 8h3.2l1.8-2.5h6L16.8 8H20v11H4z"/><circle cx="12" cy="13.2" r="3.4"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  upload: '<path d="M12 20V9M7.5 13.5 12 9l4.5 4.5M5 4h14"/>',
  share: '<circle cx="17.5" cy="5.5" r="2.5"/><circle cx="6.5" cy="12" r="2.5"/><circle cx="17.5" cy="18.5" r="2.5"/><path d="m8.7 10.8 6.6-4M8.7 13.2l6.6 4"/>',
  print: '<path d="M7 9V4h10v5M7 17H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 9h14a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 19 17h-2"/><path d="M7 14h10v6H7z"/>',
  chat: '<path d="M4.5 19.5 5.7 16A7.6 7.6 0 1 1 8.3 18.6z"/><path d="M9.4 8.6c-.2 2.6 2.6 5.4 5.4 5.6l1.2-1.4-1.8-1-1 .8a4 4 0 0 1-2-2l.8-1-1-1.8z"/>',
  eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.2"/><path d="M11 17.5h2"/>',
  laptop: '<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M3 19h18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2"/>',
};

export function icon(name, size = 20) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.8,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  })) {
    svg.setAttribute(k, v);
  }
  svg.innerHTML = ICONS[name];
  return svg;
}

/** Turns every <i data-icon="name"> in the page into its icon. */
export function setupIcons(root = document) {
  for (const n of root.querySelectorAll("i[data-icon]")) {
    n.replaceWith(icon(n.dataset.icon, Number(n.dataset.size) || 20));
  }
}

// ---------- Toast ----------

let toastTimer;

/** A short message at the bottom. It sits above open sheets (popover = top layer). */
export function toast(message, tone = "ok") {
  const box = $("toast");
  const popover = "showPopover" in box;
  box.textContent = message;
  box.dataset.tone = tone;
  clearTimeout(toastTimer);
  if (popover) {
    if (box.matches(":popover-open")) box.hidePopover();
    box.showPopover();
  }
  box.classList.remove("show");
  void box.offsetWidth;
  box.classList.add("show");
  toastTimer = setTimeout(
    () => {
      box.classList.remove("show");
      toastTimer = setTimeout(() => popover && box.hidePopover(), 300);
    },
    tone === "bad" ? 4200 : 3000,
  );
}

// ---------- Bottom sheets (dialogs) ----------

export function openSheet(d) {
  d.classList.remove("is-closing");
  if (!d.open) d.showModal();
}

/** Slides the sheet away, then closes it. */
export function closeSheet(d) {
  return new Promise((resolve) => {
    if (!d.open || d.classList.contains("is-closing")) return resolve();
    if (reduced()) {
      d.close();
      return resolve();
    }
    d.classList.add("is-closing");
    const done = () => {
      clearTimeout(timer);
      d.removeEventListener("animationend", onEnd);
      d.classList.remove("is-closing");
      d.close();
      resolve();
    };
    const onEnd = (e) => e.target === d && done();
    const timer = setTimeout(done, 400);
    d.addEventListener("animationend", onEnd);
  });
}

/** Escape, a tap outside and [data-close] buttons close sheets the same smooth way. */
export function setupSheets() {
  for (const d of document.querySelectorAll("dialog.sheet")) {
    const dismiss = () => {
      d.dispatchEvent(new Event("dismiss"));
      closeSheet(d);
    };
    d.addEventListener("cancel", (e) => {
      e.preventDefault();
      dismiss();
    });
    d.addEventListener("click", (e) => e.target === d && dismiss());
    for (const b of d.querySelectorAll("[data-close]")) b.addEventListener("click", dismiss);
  }
}

/**
 * Asks a question in a small sheet. Resolves true/false, or with an input,
 * the typed text (null if cancelled).
 */
export function ask(message, { ok = "हाँ · Yes", cancel = "रहने दें · Cancel", danger = false, input } = {}) {
  const d = $("ask");
  const form = $("ask-form");
  const field = $("ask-input");
  $("ask-text").textContent = message;
  $("ask-ok").textContent = ok;
  $("ask-ok").className = `btn ${danger ? "btn--danger" : "btn--primary"}`;
  $("ask-cancel").textContent = cancel;
  field.hidden = !input;
  field.value = "";
  if (input) Object.assign(field, input);
  openSheet(d);
  if (input) requestAnimationFrame(() => field.focus());
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      form.removeEventListener("submit", onSubmit);
      d.removeEventListener("dismiss", onNo);
      d.removeEventListener("close", onNo);
      resolve(value);
    };
    const onSubmit = (e) => {
      e.preventDefault();
      finish(input ? field.value : true);
      closeSheet(d);
    };
    const onNo = () => finish(input ? null : false);
    form.addEventListener("submit", onSubmit);
    d.addEventListener("dismiss", onNo);
    d.addEventListener("close", onNo);
  });
}

// ---------- Small animations ----------

/** Plays a CSS animation class once (e.g. "is-entering", "is-shake"). */
export function enter(node, cls = "is-entering") {
  if (reduced()) return;
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
  node.addEventListener("animationend", () => node.classList.remove(cls), { once: true });
}

/** Fades a node out, then removes it. */
export function leave(node) {
  return new Promise((resolve) => {
    if (reduced()) {
      node.remove();
      return resolve();
    }
    const done = () => {
      clearTimeout(timer);
      node.remove();
      resolve();
    };
    const timer = setTimeout(done, 320);
    node.classList.add("is-leaving");
    node.addEventListener("animationend", (e) => e.target === node && done());
  });
}

/** Counts a number up or down to its new value. */
export function animateNumber(node, value, format) {
  const from = node._shown ?? 0;
  cancelAnimationFrame(node._raf);
  if (reduced() || from === value) {
    node._shown = value;
    node.textContent = format(value);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 320);
    node._shown = from + (value - from) * (1 - (1 - t) ** 3);
    node.textContent = format(t === 1 ? value : Math.round(node._shown));
    if (t < 1) node._raf = requestAnimationFrame(step);
    else node._shown = value;
  };
  node._raf = requestAnimationFrame(step);
}

/** Shows a spinner on a button and stops double taps. */
export function busy(button, on) {
  if (on && !button.querySelector(".spinner")) {
    button.prepend(el("span", { className: "spinner", ariaHidden: "true" }));
  }
  button.classList.toggle("is-busy", on);
  button.disabled = on;
}
