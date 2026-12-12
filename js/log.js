// The Sales page: one month at a time, today's numbers on top, bills by day.
// Bills come from the shared data, so every login sees every bill.
import * as db from "./db.js";
import { addDays, billAmount, lineAmount, money, showDate, today } from "./core.js";
import { showBill } from "./billing.js";
import { currentUser, explain } from "./session.js";
import { loadItems, snap } from "./store.js";
import { $, animateNumber, ask, busy, el, icon, toast } from "./ui.js";

const PAGE = 60;
let month = db.thisMonth();
let limit = PAGE;

export const shownMonth = () => month;

function monthLabel(m) {
  const [y, mm] = m.split("-").map(Number);
  return new Date(y, mm - 1, 1).toLocaleDateString("hi-IN", { month: "long", year: "numeric" });
}

function shiftMonth(m, by) {
  const [y, mm] = m.split("-").map(Number);
  const d = new Date(y, mm - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Loads this month (and the current one, for today's totals) and draws. */
export async function renderLog() {
  await loadItems([...new Set([month, db.thisMonth()])]);
  draw();
}

function dayLabel(date) {
  const t = today();
  if (date === t) return "आज · Today";
  if (date === addDays(t, -1)) return "कल · Yesterday";
  const [y, m, d] = date.split("-").map(Number);
  const weekday = new Date(y, m - 1, d).toLocaleDateString("hi-IN", { weekday: "long" });
  return `${weekday}, ${showDate(date)}`;
}

const timeOf = (bill) =>
  bill.createdAt ? new Date(bill.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "";

function billCard(bill) {
  const [first, ...rest] = bill.lines;
  const view = el("button", { type: "button", className: "btn btn--ghost" }, icon("share"), "देखें / भेजें · View");
  view.addEventListener("click", () => showBill(bill));
  const cancel = el("button", { type: "button", className: "btn btn--danger-ghost" }, icon("trash"), "रद्द · Cancel");
  cancel.addEventListener("click", async () => {
    const sure = await ask(
      `बिल क्र. ${bill.no} रद्द करें? सामान वापस स्टॉक में जुड़ जाएगा, नंबर दोबारा नहीं आएगा। · Cancel bill ${bill.no}? Items go back to stock.`,
      { ok: "रद्द करें · Cancel bill", cancel: "रहने दें · Keep", danger: true },
    );
    if (!sure) return;
    busy(cancel, true);
    try {
      await db.cancelBill(bill, currentUser()?.name ?? "");
      await renderLog();
      toast(`बिल क्र. ${bill.no} रद्द हुआ · Bill cancelled`);
    } catch (e) {
      busy(cancel, false);
      toast(explain(e), "bad");
    }
  });

  const who = [timeOf(bill), bill.phone, bill.by && `बनाया: ${bill.by}`].filter(Boolean).join(" · ");
  return el(
    "details",
    { className: `bill-card${bill.cancelled ? " is-cancelled" : ""}` },
    el(
      "summary",
      {},
      el("span", { className: "bill-card__who" }, el("b", {}, bill.customer), el("small", {}, who)),
      el(
        "span",
        { className: "bill-card__amt" },
        el("strong", { className: "num" }, `₹${money(billAmount(bill))}`),
        el("small", {}, bill.cancelled ? `बिल ${bill.no} · रद्द` : `बिल ${bill.no}`),
      ),
      el(
        "span",
        { className: "bill-card__items" },
        el("span", {}, rest.length ? `${first.name} + ${rest.length} और` : (first?.name ?? "")),
        icon("chevron", 18),
      ),
    ),
    el(
      "div",
      { className: "bill-card__body" },
      el(
        "ul",
        { className: "bill-lines" },
        ...bill.lines.map((l) =>
          el(
            "li",
            {},
            el("span", {}, l.code ? el("b", {}, `#${l.code} `) : null, l.name),
            el("span", { className: "num" }, `${money(l.qty)} ${l.unit || ""} × ₹${money(l.rate)} = ₹${money(lineAmount(l))}`),
          ),
        ),
        bill.discount ? el("li", {}, el("span", {}, "छूट · Discount"), el("span", { className: "num" }, `– ₹${money(bill.discount)}`)) : null,
      ),
      el("div", { className: "row" }, view, bill.cancelled ? null : cancel),
    ),
  );
}

function draw() {
  const t = today();
  const live = (b) => !b.cancelled;
  const sum = (bills) => bills.filter(live).reduce((s, b) => s + billAmount(b), 0);
  const thisMonthBills = snap?.months.get(db.thisMonth()) ?? [];
  const todays = thisMonthBills.filter((b) => b.date === t);
  const shown = [...(snap?.months.get(month) ?? [])].sort((a, b) => b.no - a.no);
  const rupees = (v) => `₹${money(v)}`;
  animateNumber($("t-today"), sum(todays), rupees);
  animateNumber($("t-count"), todays.filter(live).length, String);
  animateNumber($("t-month"), sum(shown), rupees);
  $("t-month-label").textContent = month === db.thisMonth() ? "इस महीने · This month" : monthLabel(month);
  $("month-name").textContent = monthLabel(month);
  $("month-next").disabled = month >= db.thisMonth();

  const q = $("log-search").value.trim().toLowerCase();
  const list = shown.filter(
    (b) =>
      !q ||
      [String(b.no), b.customer, b.phone, b.by, ...b.lines.flatMap((l) => [l.name, l.code])].some((v) =>
        String(v ?? "").toLowerCase().includes(q),
      ),
  );

  const out = [];
  let lastDate = "";
  for (const b of list.slice(0, limit)) {
    if (b.date !== lastDate) {
      out.push(el("h3", { className: "day" }, dayLabel(b.date)));
      lastDate = b.date;
    }
    out.push(billCard(b));
  }
  if (list.length > limit) {
    const more = el("button", { type: "button", className: "btn btn--ghost btn--block" }, `और दिखाएं · Show more (${list.length - limit})`);
    more.addEventListener("click", () => {
      limit += PAGE;
      draw();
    });
    out.push(more);
  }
  if (!list.length) {
    const go = el("a", { className: "btn btn--primary", href: "#bill" }, icon("bill"), "बिल बनाएं · Make a bill");
    out.push(
      el(
        "div",
        { className: "empty" },
        icon("list", 40),
        el("p", {}, q ? "कुछ नहीं मिला · Nothing found" : "इस महीने कोई बिल नहीं · No bills this month"),
        q || month !== db.thisMonth() ? null : go,
      ),
    );
  }
  $("log-list").replaceChildren(...out);
}

/** Redraws with the data already loaded (used when another login saves). */
export const redrawLog = () => draw();

export function initLog() {
  $("log-search").addEventListener("input", () => {
    limit = PAGE;
    draw();
  });
  const go = async (by) => {
    month = shiftMonth(month, by);
    limit = PAGE;
    try {
      await renderLog();
    } catch (e) {
      toast(explain(e), "bad");
    }
  };
  $("month-prev").addEventListener("click", () => go(-1));
  $("month-next").addEventListener("click", () => go(1));
}
