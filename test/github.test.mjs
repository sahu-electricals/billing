import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { connect, Rejected } from "../js/github.js";
import { startMock, TOKEN } from "../tools/mock-github.mjs";

let mock;
const client = () => connect({ api: mock.url, owner: "shop", repo: "data", token: TOKEN });

before(async () => {
  mock = await startMock({ delay: 30 });
});
after(() => mock.close());

/** The same "make a bill" step the app runs inside one commit. */
function sell(customer, code, qty) {
  return (d) => {
    const no = d.meta.lastBillNo + 1;
    d.meta.lastBillNo = no;
    d.stock.items[code].qty -= qty;
    d.months.get("2026-12").push({ no, customer, lines: [{ code, qty }] });
    return no;
  };
}

test("an empty repository is set up on first use", async () => {
  const snap = await client().refresh(["2026-12"]);
  assert.deepEqual(snap.meta, { lastBillNo: 0 });
  assert.deepEqual(mock.files(), ["data/meta.json"]);
});

test("12 bills from 3 logins at the same moment get numbers 1 to 12, each once", async () => {
  await client().transact("stock", [], (d) => {
    d.stock.items.P1 = { code: "P1", name: "Pump", price: 7850, qty: 100, unit: "नग" };
  });
  const logins = [client(), client(), client()];
  const numbers = await Promise.all(
    Array.from({ length: 12 }, (_, i) => logins[i % 3].transact("bill", ["2026-12"], sell(`c${i}`, "P1", 2))),
  );
  assert.deepEqual([...numbers].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(mock.read("data/meta.json").lastBillNo, 12);
  assert.equal(mock.read("data/stock.json").items.P1.qty, 100 - 24, "no sale lost");
  assert.equal(mock.read("bills/2026-12.json").length, 12);
  assert.ok(mock.stats.refRejections > 0, "the race really happened and was retried");
});

test("a refused change saves nothing", async () => {
  const before = mock.read("data/stock.json");
  await assert.rejects(
    client().transact("bad", [], (d) => {
      d.stock.items.P1.qty = -999;
      throw new Rejected("stock changed");
    }),
    Rejected,
  );
  assert.deepEqual(mock.read("data/stock.json"), before);
});

test("another login sees the change; nothing changed means no download", async () => {
  const a = client();
  const b = client();
  await b.refresh(["2026-12"]);
  assert.equal(await b.changed(), false);
  await a.transact("bill", ["2026-12"], sell("late", "P1", 1));
  assert.equal(await b.changed(), true);
  const snap = await b.refresh(["2026-12"]);
  assert.equal(snap.meta.lastBillNo, 13);
});

test("photos are stored as files and can be read back", async () => {
  const c = client();
  const sha = await c.uploadBlob(Buffer.from("fake jpeg").toString("base64"));
  await c.transact("photo", [], (d) => {
    d.stock.items.P1.photo = { sha };
    d.files.push({ path: `photos/${sha}.jpg`, sha });
  });
  assert.ok(mock.files().includes(`photos/${sha}.jpg`));
  assert.equal(await (await c.readBlob(sha)).text(), "fake jpeg");
});

test("a wrong token is reported, not retried", async () => {
  const bad = connect({ api: mock.url, owner: "shop", repo: "data", token: "nope" });
  await assert.rejects(bad.refresh(), (e) => e.status === 401);
});

test("login records from several devices at once are all kept", async () => {
  const path = "logs/2026-12.json";
  const log = (c, name) =>
    c.transact(`Login log: ${name}`, [], (d) => d.json.set(path, [...(d.json.get(path) ?? []), { name, at: Date.now() }]), { json: [path] });
  const devices = [client(), client(), client()];
  await Promise.all(devices.flatMap((c, i) => [log(c, `D${i}-a`), log(c, `D${i}-b`)]));
  const saved = await client().readJson(path);
  assert.equal(saved.length, 6);
  assert.deepEqual(saved.map((e) => e.name).sort(), ["D0-a", "D0-b", "D1-a", "D1-b", "D2-a", "D2-b"]);
});
