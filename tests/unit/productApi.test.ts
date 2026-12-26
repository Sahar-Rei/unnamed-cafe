import http from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { toCsv } from "../../src/lib/server/analytics";
import { mapPayload } from "../../src/lib/server/product-api/mapper";
import { getCatalog } from "../../src/lib/server/product-api/providers";
import { isPublicAddress, safeFetchJson } from "../../src/lib/server/product-api/safeFetch";
import { ExternalConfigSchema } from "../../src/lib/shared/schemas";
import { fakeFirestore } from "../fakeFirestore";

let server: http.Server;
let url = "";
beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === "/slow") return;
    if (req.url === "/down") return void res.writeHead(500).end();
    if (req.url === "/redirect") return void res.writeHead(302, { location: "/ok" }).end();
    if (req.url === "/big") return void res.end(JSON.stringify("x".repeat(2_000_000)));
    res.end(req.url === "/garbage" ? "<html>" : JSON.stringify({ data: [{ sku: "a", title: "Mocha", cost: "4.5", type: "coffee" }] }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); vi.unstubAllEnvs(); });

const config = () => ExternalConfigSchema.parse({
  baseUrl: url, listPath: "ok", itemsPath: "data",
  fieldMap: { id: "sku", name: "title", price: "cost", category: "type" },
});

describe("mapper", () => {
  it("maps fields and converts to cents", () => {
    const out = mapPayload({ data: [{ sku: "a", title: "Mocha", cost: "4.5", type: "coffee" }] }, config());
    expect(out.products[0]).toMatchObject({ id: "a", priceCents: 450, available: true });
  });
  it("drops malformed and duplicate items", () => {
    const good = { sku: "a", title: "Mocha", cost: 4, type: "coffee" };
    const out = mapPayload({ data: [good, good, null, { ...good, sku: "../x" }, { ...good, sku: "b", cost: -1 }, { ...good, sku: "c", cost: null }] }, config());
    expect(out.products).toHaveLength(1);
    expect(out.rejected).toBe(5);
  });
  it("fails on a wrong items path and ignores prototype paths", () => {
    expect(() => mapPayload({}, config())).toThrow(/did not resolve/);
    expect(() => mapPayload({}, { ...config(), itemsPath: "constructor" })).toThrow(/did not resolve/);
  });
});

describe("outbound request guard", () => {
  it.each(["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.1", "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::1"])(
    "blocks %s", (ip) => expect(isPublicAddress(ip)).toBe(false));
  it("allows public addresses", () => {
    expect(isPublicAddress("8.8.8.8")).toBe(true);
    expect(isPublicAddress("2606:4700:4700::1111")).toBe(true);
  });
  it("refuses http and private targets by default", async () => {
    await expect(safeFetchJson(url, { method: "GET", headers: {} })).rejects.toThrow(/https/);
    await expect(safeFetchJson("https://127.0.0.1/x", { method: "GET", headers: {} })).rejects.toThrow(/Private/);
    await expect(safeFetchJson("https://[::1]/x", { method: "GET", headers: {} })).rejects.toThrow(/Private/);
    await expect(safeFetchJson("https://localhost/x", { method: "GET", headers: {} })).rejects.toThrow(/private/);
  });
  it("handles downtime, redirects, garbage, huge and slow responses", async () => {
    vi.stubEnv("PRODUCT_API_ALLOW_INSECURE_LOCAL", "true");
    const get = (path: string) => safeFetchJson(url + path, { method: "GET", headers: {}, timeoutMs: 300 });
    await expect(get("/down")).rejects.toThrow(/500/);
    await expect(get("/redirect")).rejects.toThrow(/302/);
    await expect(get("/garbage")).rejects.toThrow(/JSON/);
    await expect(get("/big")).rejects.toThrow(/too large|aborted/);
    await expect(get("/slow")).rejects.toThrow(/timed out/);
  });
  it("secret env refs are restricted to their prefix", () => {
    expect(() => ExternalConfigSchema.parse({ ...config(), authEnvRef: "FIREBASE_SERVICE_ACCOUNT_BASE64" })).toThrow();
  });
});

describe("fallback", () => {
  const db = (fallbackToInternal: boolean) => fakeFirestore({
    "system_config/product_api": { source: "external", fallbackToInternal, external: { ...config(), listPath: "down" } },
    "products/house": { id: "house", name: "House", category: "coffee", priceCents: 300 },
  }).db;
  it("serves the internal menu when the external API is down", async () => {
    vi.stubEnv("PRODUCT_API_ALLOW_INSECURE_LOCAL", "true");
    const result = await getCatalog(db(true));
    expect(result.degraded).toBe(true);
    expect(result.products.map((p) => p.id)).toEqual(["house"]);
    await expect(getCatalog(db(false))).rejects.toThrow(/unavailable/);
  });
});

it("neutralises CSV formula injection", () => {
  expect(toCsv([{ a: "=HYPERLINK(1)", b: 'x"y' }], ["a", "b"])).toBe('"a","b"\r\n"\'=HYPERLINK(1)","x""y"');
});
