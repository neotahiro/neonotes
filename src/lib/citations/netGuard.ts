/**
 * Safety rules for the server fetching a web page on your behalf (the citation lookup).
 * A link must never be able to make the server reach something private: this machine, the hosting network, or a cloud
 * metadata address. Pure code, so it can be tested on its own.
 */

/** True for addresses that are not on the public internet. IPv4 as "1.2.3.4"; IPv6 in any usual spelling. Anything unrecognised counts as private. */
export function isPrivateAddress(raw: string): boolean {
  const ip = raw.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) {
    const [a, b, c] = [Number(v4[1]), Number(v4[2]), Number(v4[3])];
    if ([a, b, c, Number(v4[4])].some((n) => n > 255)) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // shared address space
    if (a === 169 && b === 254) return true; // link-local, incl. cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true; // multicast and reserved
    return false;
  }
  if (!ip.includes(":")) return true;
  // IPv4 written inside IPv6: ::ffff:1.2.3.4 or ::ffff:7f00:1
  const mappedDots = /^(?:0{0,4}:){0,5}ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip) ?? /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
  if (mappedDots) return isPrivateAddress(mappedDots[1]);
  const mappedHex = /^(?:0{0,4}:){0,5}ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip) ?? /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  // Only ordinary public addresses (2000::/3) are allowed, minus tunnelling, test and documentation ranges.
  if (!/^[23]/.test(ip)) return true;
  if (/^2002:/.test(ip) || /^2001:(0{0,4}:|db8:)/.test(ip)) return true;
  return false;
}

/** Names that never belong to the public internet. */
export function isBlockedHostName(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".localdomain") || h.endsWith(".lan") || h.endsWith(".home.arpa")) return true;
  if (h.startsWith("[") || /^[0-9.]+$/.test(h) || h.includes(":")) return isPrivateAddress(h);
  return !h.includes("."); // a bare name such as "intranet"
}

/**
 * The address as a URL if the server may fetch it: http or https, the usual ports, no password, and a host that is not private.
 * (The addresses a name points to are checked separately, because a name can point somewhere private.)
 */
export function checkFetchUrl(raw: string): URL | null {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "80" && url.port !== "443") return null;
  if (isBlockedHostName(url.hostname)) return null;
  return url;
}

const TRACKING = /^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|igshid|ref_src|ocid|cmpid|spm)$/i;

/** The address without tracking parameters and without the #fragment. */
export function tidyUrl(raw: string): string {
  try {
    const url = new URL(raw);
    for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
    url.hash = "";
    return url.toString();
  } catch {
    return raw;
  }
}
