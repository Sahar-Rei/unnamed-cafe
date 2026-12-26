/**
 * Outbound HTTP for the admin-configured Product API, hardened against SSRF:
 * https only, public addresses only (checked at connect time, so DNS rebinding
 * cannot bypass it), no redirects, bounded size and time.
 */
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) blocked.addSubnet(net, prefix, "ipv4");

const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const special6 = new BlockList();
special6.addSubnet("2001:db8::", 32, "ipv6");
special6.addSubnet("2002::", 16, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return global6.check(address, "ipv6") && !special6.check(address, "ipv6");
  return false;
}

const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { all: true, family: options.family }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new Error("Host resolves to a private or reserved address"), "", 4);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

export interface SafeFetchOptions { method: "GET" | "POST"; headers: Record<string, string>; timeoutMs?: number; maxBytes?: number }

export function safeFetchJson(rawUrl: string, opts: SafeFetchOptions): Promise<unknown> {
  const url = new URL(rawUrl);
  // Development escape hatch; never honoured in production.
  const insecure = process.env.PRODUCT_API_ALLOW_INSECURE_LOCAL === "true" && process.env.NODE_ENV !== "production";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.username || url.password) return Promise.reject(new Error("Credentials in the URL are not allowed"));
  if (!insecure) {
    if (url.protocol !== "https:") return Promise.reject(new Error("Only https URLs are allowed"));
    if (isIP(host) && !isPublicAddress(host)) return Promise.reject(new Error("Private addresses are not allowed"));
  }
  const { timeoutMs = 4000, maxBytes = 1_000_000 } = opts;
  const client = url.protocol === "https:" ? https : http;

  return new Promise((resolve, reject) => {
    const req = client.request(url, {
      method: opts.method,
      headers: { accept: "application/json", ...opts.headers },
      lookup: insecure ? undefined : guardedLookup,
      agent: false,
    }, (res) => {
      if (res.statusCode !== 200) {
        req.destroy();
        return reject(new Error(`Upstream responded with HTTP ${res.statusCode}`));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) req.destroy(new Error("Response too large"));
        else chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
        catch { reject(new Error("Response is not valid JSON")); }
      });
    });
    const timer = setTimeout(() => req.destroy(new Error("Upstream timed out")), timeoutMs);
    req.on("close", () => clearTimeout(timer));
    req.on("error", reject);
    req.end();
  });
}
