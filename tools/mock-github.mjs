// A small stand-in for the parts of GitHub's API the app uses, for tests.
// Like GitHub, moving a branch with force:false is refused unless the new
// commit builds on the branch's current commit.
//
//   node tools/mock-github.mjs 4600     (for trying the app in a browser)
import { createHash } from "node:crypto";
import { createServer } from "node:http";

export const TOKEN = "test-token";

export function startMock({ port = 0, delay = 0 } = {}) {
  const blobs = new Map(); // sha -> Buffer
  const site = new Map(); // the website repo: file -> { text, sha }
  const trees = new Map(); // sha -> Map(path -> blob sha)
  const commits = new Map(); // sha -> { tree, parents, message }
  let head = null; // null = empty repository
  let etagN = 0;
  const stats = { refUpdates: 0, refRejections: 0 };

  const hash = (kind, data) => createHash("sha1").update(kind).update(data).digest("hex");
  const putBlob = (buf) => {
    const sha = hash("blob", buf);
    blobs.set(sha, buf);
    return sha;
  };
  const putTree = (entries) => {
    const sha = hash("tree", JSON.stringify([...entries].sort()));
    trees.set(sha, entries);
    return sha;
  };
  const putCommit = (c) => {
    const sha = hash("commit", JSON.stringify(c) + Math.random());
    commits.set(sha, c);
    return sha;
  };
  const isAncestor = (anc, sha) => {
    const seen = [sha];
    while (seen.length) {
      const s = seen.pop();
      if (s === anc) return true;
      seen.push(...(commits.get(s)?.parents ?? []));
    }
    return false;
  };

  const server = createServer(async (req, res) => {
    const send = (status, body, headers = {}) => {
      res.writeHead(status, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "*",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,OPTIONS",
        "Access-Control-Expose-Headers": "ETag",
        ...headers,
      });
      res.end(body === undefined ? undefined : Buffer.isBuffer(body) || typeof body === "string" ? body : JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return send(204);
    // The website itself (GitHub Pages): public, no token.
    if (req.url.startsWith("/site/")) {
      const f = site.get(req.url.slice(6).split("?")[0]);
      return f ? send(200, f.text, { "Content-Type": "application/json" }) : send(404, "Not Found");
    }
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { message: "Bad credentials" });
    if (delay) await new Promise((r) => setTimeout(r, Math.random() * delay));

    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    const url = new URL(req.url, "http://x");
    const m = url.pathname.match(/^\/repos\/[^/]+\/([^/]+)\/(.*)$/);
    if (!m) return send(404, { message: "Not Found" });
    const path = m[2];

    // The website's repository ("billing"): only plain file reads and writes.
    if (m[1] === "billing") {
      const file = decodeURIComponent(path.replace(/^contents\//, ""));
      const cur = site.get(file);
      if (req.method === "PUT") {
        if (cur && body.sha !== cur.sha) return send(409, { message: "sha does not match" });
        const text = Buffer.from(body.content, "base64").toString();
        const sha = createHash("sha1").update(text + Date.now()).digest("hex");
        site.set(file, { text, sha });
        return send(cur ? 200 : 201, { content: { sha } });
      }
      return cur ? send(200, { sha: cur.sha, content: Buffer.from(cur.text).toString("base64") }) : send(404, { message: "Not Found" });
    }
    const raw = (req.headers.accept ?? "").includes("raw");

    if (path === "git/ref/heads/main" && req.method === "GET") {
      if (!head) return send(409, { message: "Git Repository is empty." });
      const tag = `"${head}"`;
      if (req.headers["if-none-match"] === tag) return send(304);
      return send(200, { object: { sha: head } }, { ETag: tag });
    }
    if (path === "git/refs/heads/main" && req.method === "PATCH") {
      if (!commits.has(body.sha)) return send(422, { message: "Object does not exist" });
      if (!body.force && head && !isAncestor(head, body.sha)) {
        stats.refRejections++;
        return send(422, { message: "Update is not a fast forward" });
      }
      head = body.sha;
      stats.refUpdates++;
      etagN++;
      return send(200, { object: { sha: head } });
    }
    let g;
    if ((g = path.match(/^git\/commits\/(\w+)$/)) && req.method === "GET") {
      const c = commits.get(g[1]);
      return c ? send(200, { sha: g[1], tree: { sha: c.tree }, parents: c.parents.map((sha) => ({ sha })) }) : send(404, { message: "Not Found" });
    }
    if (path === "git/commits" && req.method === "POST") {
      if (!trees.has(body.tree)) return send(422, { message: "Tree not found" });
      return send(201, { sha: putCommit({ tree: body.tree, parents: body.parents, message: body.message }) });
    }
    if (path === "git/trees" && req.method === "POST") {
      const entries = new Map(body.base_tree ? trees.get(body.base_tree) : []);
      for (const e of body.tree) {
        if (e.sha === null) entries.delete(e.path);
        else if (e.content !== undefined) entries.set(e.path, putBlob(Buffer.from(e.content)));
        else if (blobs.has(e.sha)) entries.set(e.path, e.sha);
        else return send(422, { message: "Blob not found" });
      }
      return send(201, { sha: putTree(entries) });
    }
    if (path === "git/blobs" && req.method === "POST") {
      return send(201, { sha: putBlob(Buffer.from(body.content, body.encoding === "base64" ? "base64" : "utf8")) });
    }
    if ((g = path.match(/^git\/blobs\/(\w+)$/)) && req.method === "GET") {
      const b = blobs.get(g[1]);
      return b ? send(200, b, { "Content-Type": "application/octet-stream" }) : send(404, { message: "Not Found" });
    }
    if ((g = path.match(/^contents\/(.+)$/))) {
      const file = decodeURIComponent(g[1]);
      if (req.method === "PUT") {
        if (head) return send(422, { message: "sha wasn't supplied" });
        const tree = putTree(new Map([[file, putBlob(Buffer.from(body.content, "base64"))]]));
        head = putCommit({ tree, parents: [], message: body.message });
        return send(201, { commit: { sha: head } });
      }
      const ref = url.searchParams.get("ref") ?? head;
      const entries = trees.get(commits.get(ref)?.tree);
      if (!entries) return send(404, { message: "Not Found" });
      if (entries.has(file)) {
        const b = blobs.get(entries.get(file));
        return raw ? send(200, b) : send(200, { name: file.split("/").pop(), content: b.toString("base64") });
      }
      const listing = [...entries.keys()].filter((p) => p.startsWith(file + "/")).map((p) => ({ name: p.slice(file.length + 1), path: p }));
      return listing.length ? send(200, listing) : send(404, { message: "Not Found" });
    }
    send(404, { message: "Not Found" });
  });

  return new Promise((resolve) =>
    server.listen(port, "127.0.0.1", () =>
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        stats,
        files: () => (head ? [...trees.get(commits.get(head).tree).keys()] : []),
        read: (file) => {
          const entries = trees.get(commits.get(head).tree);
          return JSON.parse(blobs.get(entries.get(file)).toString());
        },
        close: () => new Promise((r) => server.close(r)),
      }),
    ),
  );
}

if (process.argv[1]?.endsWith("mock-github.mjs")) {
  const mock = await startMock({ port: Number(process.argv[2]) || 4600 });
  console.log(`fake GitHub at ${mock.url}  (token: ${TOKEN})`);
}
