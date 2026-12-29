import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { loadSignInWorkspace, resetSignInWorkspace } from "../lib/auth/workspace";

afterEach(resetSignInWorkspace);

function fetcher(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: string[] = [];
  const fn = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const route = routes[url];
    if (!route) throw new Error(`unexpected ${url}`);
    return route();
  }) as typeof fetch;
  return { fn, calls };
}

test("company address carries its name and logo flag", async () => {
  const { fn } = fetcher({
    "/api/workspace": () => Response.json({ kind: "company", hostname: "acme.gembapms.tech" }),
    "/api/auth/branding": () => Response.json({ name: "Acme Manufacturing", hasLogo: true }),
  });
  assert.deepEqual(await loadSignInWorkspace(fn), {
    kind: "company", hostname: "acme.gembapms.tech", name: "Acme Manufacturing", hasLogo: true,
  });
});

test("branding failure still gives a usable, unbranded company screen", async () => {
  const { fn } = fetcher({
    "/api/workspace": () => Response.json({ kind: "company", hostname: "acme.gembapms.tech" }),
    "/api/auth/branding": () => new Response(null, { status: 500 }),
  });
  assert.deepEqual(await loadSignInWorkspace(fn), {
    kind: "company", hostname: "acme.gembapms.tech", name: null, hasLogo: false,
  });
});

test("platform address skips branding and builds company addresses", async () => {
  const { fn, calls } = fetcher({
    "/api/workspace": () => Response.json({ kind: "platform", hostname: "gembapms.tech", baseDomain: "gembapms.tech" }),
  });
  assert.deepEqual(await loadSignInWorkspace(fn), {
    kind: "platform", hostname: "gembapms.tech", addressSuffix: ".gembapms.tech",
  });
  assert.deepEqual(calls, ["/api/workspace"]);
});

test("local ports are kept in company addresses", async () => {
  const { fn } = fetcher({
    "/api/workspace": () => Response.json({ kind: "platform", hostname: "localhost", baseDomain: "localhost", port: "3000" }),
  });
  const workspace = await loadSignInWorkspace(fn);
  assert.equal(workspace.kind === "platform" ? workspace.addressSuffix : null, ".localhost:3000");
});

test("one request per page load, and a failure can be retried", async () => {
  let attempts = 0;
  const { fn } = fetcher({
    "/api/workspace": () => (++attempts === 1 ? new Response(null, { status: 503 }) : Response.json({ kind: "platform", hostname: "gembapms.tech" })),
  });
  await assert.rejects(loadSignInWorkspace(fn));
  await Promise.all([loadSignInWorkspace(fn), loadSignInWorkspace(fn)]);
  assert.equal(attempts, 2);
});
