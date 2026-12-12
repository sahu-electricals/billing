// How the bill looks. The defaults come from config.js; Settings saves only
// what was changed (data/settings.json → design), shared by every device.
import { SHOP } from "./config.js";

export const DEFAULT_DESIGN = Object.freeze({
  name: SHOP.name,
  address: SHOP.address,
  lines: [...SHOP.lines],
  extra: "", // e.g. GSTIN, printed under the address when filled
  contacts: SHOP.contacts.map((c) => ({ ...c })),
  title: "बिल · INVOICE",
  note: "भूल-चूक लेनी-देनी · E. & O.E.",
  thanks: "धन्यवाद, फिर पधारें · Thank you",
  sign: "हस्ताक्षर · Signature",
  main: "#12305c", // header box, table head
  accent: "#cf1620", // codes, total band
  stripe: "#ffcc33", // thin band under the header
  showCode: true,
  showUnit: true,
  showWords: true,
  logo: null, // { sha } of an uploaded logo; null = assets/logo.webp
});

export const COLOR_PRESETS = [
  { name: "दुकान · Shop", main: "#12305c", accent: "#cf1620", stripe: "#ffcc33" },
  { name: "हरा · Green", main: "#14532d", accent: "#b91c1c", stripe: "#facc15" },
  { name: "मैरून · Maroon", main: "#5b1a1a", accent: "#b45309", stripe: "#fbbf24" },
  { name: "काला · Black", main: "#1f2937", accent: "#111827", stripe: "#9ca3af" },
];

const KEYS = Object.keys(DEFAULT_DESIGN);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Defaults with the saved changes on top (unknown keys ignored). */
export function mergeDesign(changes = {}) {
  const d = structuredClone({ ...DEFAULT_DESIGN });
  for (const k of KEYS) if (changes?.[k] !== undefined) d[k] = structuredClone(changes[k]);
  return d;
}

/** Only the fields that differ from the defaults. */
export function designChanges(design, { withLogo = true } = {}) {
  const out = {};
  for (const k of KEYS) {
    if (!withLogo && k === "logo") continue;
    if (!same(design[k], DEFAULT_DESIGN[k])) out[k] = structuredClone(design[k]);
  }
  return out;
}
