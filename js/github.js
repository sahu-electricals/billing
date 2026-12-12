// Shared shop data kept in a private GitHub repository.
//
//   data/meta.json        { lastBillNo }
//   data/stock.json       { items: { CODE: { code, name, price, qty, unit, photo } } }
//   data/settings.json    { design, auth }  bill design, secondary password hash
//   logs/YYYY-MM.json     [ login record, … ]  who logged in, when, on which device
//   bills/YYYY-MM.json    [ bill, … ]   one file per month
//   photos/<blob-sha>.jpg
//
// Every change is ONE commit, built on the snapshot it was computed from.
// The branch is moved with force:false, which GitHub refuses if anybody else
// committed in the meantime (compare-and-swap). We then re-read the newest
// data and apply the change again. So each change is all-or-nothing, works
// on one consistent snapshot, and two people billing at the same moment get
// consecutive bill numbers, never the same one.
//
// No DOM here: the tests run this file in Node against a fake GitHub.

export class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** A shop rule refused the change (for example: someone edited this item meanwhile). */
export class Rejected extends Error {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (value) => JSON.stringify(value, null, 1);
const base64 = (s) => {
  let bin = "";
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
};

export function connect({ api = "https://api.github.com", owner, repo, branch = "main", token, firstBillNo = 1 }) {
  const root = `${api.replace(/\/$/, "")}/repos/${owner}/${repo}`;
  const freshMeta = () => ({ lastBillNo: firstBillNo - 1 });
  let cache = null; // newest snapshot we know: { sha, tree, meta, stock, months: Map }
  let etag = null;

  async function call(path, { method = "GET", body, accept = "application/vnd.github+json", headers = {}, mode = "no-store" } = {}) {
    try {
      return await fetch(root + path, {
        method,
        cache: mode,
        headers: {
          Accept: accept,
          Authorization: `Bearer ${token}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new GitHubError(0, "offline");
    }
  }

  async function ok(res) {
    if (res.ok) return res;
    let message = res.statusText;
    try {
      message = (await res.json()).message || message;
    } catch {
      // not JSON
    }
    throw new GitHubError(res.status, message);
  }
  const json = async (res) => (await ok(res)).json();

  /** The branch's newest commit, or null for a brand-new empty repository. */
  async function headSha() {
    const res = await call(`/git/ref/heads/${branch}`);
    if (res.status === 404 || res.status === 409) return null;
    const ref = await json(res);
    etag = res.headers.get("ETag") ?? etag;
    return ref.object.sha;
  }

  /** A JSON file as it was at a given commit (never changes, so it may be cached). */
  async function readFile(path, sha) {
    const res = await call(`/contents/${path}?ref=${sha}`, { accept: "application/vnd.github.raw", mode: "default" });
    if (res.status === 404) return null;
    return JSON.parse(await (await ok(res)).text());
  }

  /** A new, empty repository has no branch yet: the first file creates it. */
  async function bootstrap() {
    const res = await call(`/contents/data/meta.json`, {
      method: "PUT",
      body: { message: "Start shop data", content: base64(text(freshMeta())), branch },
    });
    if (res.status !== 422 && res.status !== 409) await ok(res); // 422/409: someone else just did it
  }

  async function snapshot(sha, months) {
    if (cache?.sha !== sha) {
      const [commit, meta, stock, settings] = await Promise.all([
        call(`/git/commits/${sha}`, { mode: "default" }).then(json),
        readFile("data/meta.json", sha),
        readFile("data/stock.json", sha),
        readFile("data/settings.json", sha),
      ]);
      cache = {
        sha,
        tree: commit.tree.sha,
        meta: meta ?? freshMeta(),
        stock: stock ?? { items: {} },
        settings: settings ?? {},
        months: new Map(),
      };
    }
    const snap = cache;
    await Promise.all(
      months
        .filter((m) => !snap.months.has(m))
        .map(async (m) => snap.months.set(m, (await readFile(`bills/${m}.json`, snap.sha)) ?? [])),
    );
    return snap;
  }

  async function latestSha() {
    let sha = await headSha();
    if (!sha) {
      await bootstrap();
      sha = await headSha();
    }
    return sha;
  }

  /** Newest data from GitHub, with the given months of bills loaded. */
  async function refresh(months = []) {
    return snapshot(await latestSha(), months);
  }

  /** Data we already have (no network call unless something is missing). */
  async function current(months = []) {
    return cache ? snapshot(cache.sha, months) : refresh(months);
  }

  /**
   * Runs `work(draft)` on a copy of the data and saves the result as one
   * commit. If someone else saved first, starts again on their data.
   * `work` may set draft.files = [{ path, sha }] to add (or, with sha null,
   * remove) other files such as photos. Other JSON files named in `json`
   * are read into draft.json (a Map of path → value, null if missing) and
   * written back if changed.
   */
  async function transact(message, months, work, { json: jsonFiles = [] } = {}) {
    for (let attempt = 0; ; attempt++) {
      const snap = attempt === 0 ? await current(months) : await refresh(months);
      const draft = {
        meta: structuredClone(snap.meta),
        stock: structuredClone(snap.stock),
        settings: structuredClone(snap.settings),
        months: new Map([...snap.months].map(([m, bills]) => [m, structuredClone(bills)])),
        files: [],
        json: new Map(),
      };
      const extra = new Map(await Promise.all(jsonFiles.map(async (p) => [p, await readFile(p, snap.sha)])));
      for (const [p, v] of extra) draft.json.set(p, structuredClone(v));
      const value = await work(draft);

      const files = [];
      const write = (path, before, after) => {
        if (text(before) !== text(after)) files.push({ path, mode: "100644", type: "blob", content: text(after) });
      };
      write("data/meta.json", snap.meta, draft.meta);
      write("data/stock.json", snap.stock, draft.stock);
      write("data/settings.json", snap.settings, draft.settings);
      for (const [m, bills] of draft.months) write(`bills/${m}.json`, snap.months.get(m), bills);
      for (const [p, v] of draft.json) if (v !== null && v !== undefined) write(p, extra.get(p), v);
      for (const f of draft.files) files.push({ mode: "100644", type: "blob", ...f });
      if (!files.length) return value;

      const tree = await call(`/git/trees`, { method: "POST", body: { base_tree: snap.tree, tree: files } }).then(json);
      const commit = await call(`/git/commits`, {
        method: "POST",
        body: { message: typeof message === "function" ? message(value) : message, tree: tree.sha, parents: [snap.sha] },
      }).then(json);
      const moved = await call(`/git/refs/heads/${branch}`, { method: "PATCH", body: { sha: commit.sha, force: false } });
      if (moved.status === 422 || moved.status === 409) {
        // Someone else saved first. Wait a moment, then redo the change on their data.
        if (attempt >= 20) throw new GitHubError(409, "busy");
        await sleep(Math.min(2500, 100 + Math.random() * 250 * (attempt + 1)));
        continue;
      }
      await ok(moved);
      cache = {
        sha: commit.sha,
        tree: tree.sha,
        meta: draft.meta,
        stock: draft.stock,
        settings: draft.settings,
        months: new Map([...snap.months, ...draft.months]),
      };
      return value;
    }
  }

  /** True if somebody saved since our last read. Cheap: GitHub answers 304 for free. */
  async function changed() {
    const res = await call(`/git/ref/heads/${branch}`, { headers: etag ? { "If-None-Match": etag } : {} });
    if (res.status === 304 || res.status === 404 || res.status === 409) return false;
    const ref = await json(res);
    etag = res.headers.get("ETag") ?? etag;
    return ref.object.sha !== cache?.sha;
  }

  /** Stores a file's bytes (base64) and returns its sha; transact() then adds it to the tree. */
  async function uploadBlob(contentBase64) {
    return (await call(`/git/blobs`, { method: "POST", body: { content: contentBase64, encoding: "base64" } }).then(json)).sha;
  }

  async function readBlob(sha) {
    const res = await call(`/git/blobs/${sha}`, { accept: "application/vnd.github.raw", mode: "force-cache" });
    return (await ok(res)).blob();
  }

  /** Every month that has a bills file, newest first. */
  async function months() {
    const sha = cache?.sha ?? (await latestSha());
    const res = await call(`/contents/bills?ref=${sha}`, { mode: "default" });
    if (res.status === 404) return [];
    return (await json(res))
      .map((f) => f.name.match(/^(\d{4}-\d{2})\.json$/)?.[1])
      .filter(Boolean)
      .sort()
      .reverse();
  }

  /** Any JSON file at the newest commit (null if missing). */
  async function readJson(path) {
    return readFile(path, await latestSha());
  }

  return { refresh, current, transact, readJson, changed, uploadBlob, readBlob, months, get sha() { return cache?.sha; } };
}
