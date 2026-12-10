// The Sales page: today's numbers, then every bill grouped by day.
import * as db from "./db.js";
import { addDays, billTotal, lineAmount, money, showDate, today } from "./core.js";
import { showBill } from "./billing.js";
import { loadItems } from "./store.js";
import { $, animateNumber, ask, el, icon, toast } from "./ui.js";

const PAGE = 60;
let bills = [];
let limit = PAGE;

export async function renderLog() {
  bills = (await db.allBills()).sort((a, b) => b.no - a.no);
  limit = PAGE;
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
  bill.createdAt
    ? new Date(bill.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    : "";

function billCard(bill) {
  const total = billTotal(bill.lines);
  const [first, ...rest] = bill.lines;
  const view = el("button", { type: "button", className: "btn btn--ghost" }, icon("share"), "देखें / भेजें · View");
  view.addEventListener("click", () => showBill(bill));
  const cancel = el("button", { type: "button", className: "btn btn--danger-ghost" }, icon("trash"), "रद्द · Cancel");
  cancel.addEventListener("click", async () => {
    const sure = await ask(
      `बिल क्र. ${bill.no} रद्द करें? सामान वापस स्टॉक में जुड़ जाएगा। · Cancel bill ${bill.no}? Its items go back to stock.`,
      { ok: "रद्द करें · Cancel bill", cancel: "रहने दें · Keep", danger: true },
    );
    if (!sure) return;
    await db.removeBill(bill);
    await loadItems();
    await renderLog();
    toast(`बिल क्र. ${bill.no} रद्द हुआ · Bill cancelled`);
  });

  return el(
    "details",
    { className: "bill-card" },
    el(
      "summary",
      {},
      el(
        "span",
        { className: "bill-card__who" },
        el("b", {}, bill.customer),
        el("small", {}, [timeOf(bill), bill.phone].filter(Boolean).join(" · ")),
      ),
      el(
        "span",
        { className: "bill-card__amt" },
        el("strong", { className: "num" }, `₹${money(total)}`),
        el("small", {}, `बिल ${bill.no}`),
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
            el("span", { className: "num" }, `${money(l.qty)} × ₹${money(l.rate)} = ₹${money(lineAmount(l))}`),
          ),
        ),
      ),
      el("div", { className: "row" }, view, cancel),
    ),
  );
}

function draw() {
  const t = today();
  const todays = bills.filter((b) => b.date === t);
  const month = bills.filter((b) => b.date.startsWith(t.slice(0, 7)));
  const rupees = (v) => `₹${money(v)}`;
  animateNumber($("t-today"), billTotal(todays.flatMap((b) => b.lines)), rupees);
  animateNumber($("t-count"), todays.length, String);
  animateNumber($("t-month"), billTotal(month.flatMap((b) => b.lines)), rupees);

  const q = $("log-search").value.trim().toLowerCase();
  const list = bills.filter(
    (b) =>
      !q ||
      [String(b.no), b.customer, b.phone, ...b.lines.flatMap((l) => [l.name, l.code])].some((v) =>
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
        el("p", {}, q ? "कुछ नहीं मिला · Nothing found" : "अभी कोई बिल नहीं बना · No bills yet"),
        q ? null : go,
      ),
    );
  }
  $("log-list").replaceChildren(...out);
}

export function initLog() {
  $("log-search").addEventListener("input", () => {
    limit = PAGE;
    draw();
  });
}
