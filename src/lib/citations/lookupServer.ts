import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  classifyQuery, crossrefCandidates, fromCrossref, fromDataCite, fromGoogleBooks, fromHtml, fromOpenLibrary, fromPdfLink, mergeLookups,
  type Candidate, type Lookup,
} from "./lookup";
import { checkFetchUrl, isPrivateAddress, tidyUrl } from "./netGuard";

/**
 * Server only. Asks Crossref, DataCite, Open Library, Google Books or a web page about a source.
 * Web pages are fetched with care: only public addresses, a time limit, a size limit, and every redirect is checked again.
 */

export type LookupResponse =
  | { ok: true; kind: "source"; patch: Lookup["patch"]; notes: string[] }
  | { ok: true; kind: "candidates"; candidates: Candidate[] }
  | { ok: false; error: string };

const UA = "NeoNotes-citation-lookup/1.0 (personal notes app)";
const TIMEOUT_MS = 8_000;
const MAX_PAGE_BYTES = 700_000;
const MAX_API_BYTES = 2_000_000;
const MAX_REDIRECTS = 5;

class Fail extends Error {}

async function limited(res: Response, max: number): Promise<Uint8Array> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
    if (total >= max) { await reader.cancel().catch(() => {}); break; }
  }
  const out = new Uint8Array(Math.min(total, max));
  let at = 0;
  for (const c of chunks) { const take = Math.min(c.length, out.length - at); out.set(c.subarray(0, take), at); at += take; if (at >= out.length) break; }
  return out;
}

async function request(url: string, accept: string, signal: AbortSignal, redirect: RequestRedirect = "follow"): Promise<Response> {
  return fetch(url, { headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "en" }, redirect, signal, cache: "no-store" });
}

/** JSON from one of the fixed, trusted services. Returns null when it has no such record. */
async function getJson(url: string): Promise<unknown | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await request(url, "application/json", ctl.signal);
    if (res.status === 404) return null;
    if (!res.ok) throw new Fail("A lookup service didn’t answer. Try again in a moment.");
    return JSON.parse(new TextDecoder().decode(await limited(res, MAX_API_BYTES)));
  } catch (err) {
    if (err instanceof Fail) throw err;
    throw new Fail("Couldn’t reach the lookup service. Check the connection and try again.");
  } finally {
    clearTimeout(timer);
  }
}

/** Throws unless the web address, and every address its name points to, is on the public internet. */
async function assertPublic(raw: string): Promise<URL> {
  const url = checkFetchUrl(raw);
  if (!url) throw new Fail("That web address can’t be used.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return url; // already checked by checkFetchUrl
  let addresses: { address: string }[];
  try { addresses = await dnsLookup(host, { all: true }); } catch { throw new Fail("That web address wasn’t found."); }
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) throw new Fail("That web address can’t be used.");
  return url;
}

interface Page { html: string; url: string; pdf: boolean }

async function fetchPage(start: string): Promise<Page> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = await assertPublic(current);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await request(url.toString(), "text/html,application/xhtml+xml;q=0.9,application/pdf;q=0.5,*/*;q=0.1", ctl.signal, "manual");
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) throw new Fail("The page redirected nowhere.");
        current = new URL(loc, url).toString();
        continue;
      }
      if (res.status === 401 || res.status === 403 || res.status === 429) throw new Fail("That site refused the request (many sites block automatic reading). Fill the details in by hand.");
      if (!res.ok) throw new Fail("That page wasn’t found.");
      const type = (res.headers.get("content-type") ?? "").toLowerCase();
      if (type.includes("application/pdf") || /\.pdf(\?|$)/i.test(url.pathname + url.search)) { await res.body?.cancel().catch(() => {}); return { html: "", url: url.toString(), pdf: true }; }
      if (!/text\/html|application\/xhtml/.test(type) && type !== "") throw new Fail("That link isn’t a web page.");
      const bytes = await limited(res, MAX_PAGE_BYTES);
      const charset = /charset=([\w-]+)/i.exec(type)?.[1] ?? "utf-8";
      let html: string;
      try { html = new TextDecoder(charset).decode(bytes); } catch { html = new TextDecoder("utf-8").decode(bytes); }
      return { html, url: url.toString(), pdf: false };
    } catch (err) {
      if (err instanceof Fail) throw err;
      throw new Fail("Couldn’t read that page (it may be slow or blocking automatic reading). Fill the details in by hand.");
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Fail("The page redirected too many times.");
}

async function byDoi(doi: string): Promise<Lookup | null> {
  const encoded = encodeURIComponent(doi);
  const crossref = await getJson(`https://api.crossref.org/works/${encoded}`);
  const found = crossref ? fromCrossref((crossref as { message?: unknown }).message) : null;
  if (found) return found;
  const dataCite = await getJson(`https://api.datacite.org/dois/${encoded}`);
  return dataCite ? fromDataCite(dataCite) : null;
}

async function byIsbn(isbn: string): Promise<Lookup | null> {
  const crossref = await getJson(`https://api.crossref.org/works?filter=isbn:${isbn}&rows=1`);
  const items = (crossref as { message?: { items?: unknown[] } } | null)?.message?.items;
  const fromCr = items?.length ? fromCrossref(items[0]) : null;
  if (fromCr && fromCr.patch.authors?.length) return fromCr;
  const ol = await getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
  const record = (ol as Record<string, unknown> | null)?.[`ISBN:${isbn}`];
  const fromOl = record ? fromOpenLibrary(record) : null;
  if (fromOl) return fromOl;
  const gb = await getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1`);
  return (gb ? fromGoogleBooks(gb) : null) ?? fromCr;
}

async function byUrl(raw: string): Promise<Lookup | null> {
  const page = await fetchPage(raw);
  const final = tidyUrl(page.url);
  if (page.pdf) return fromPdfLink(final);
  const found = fromHtml(page.html, final);
  const doi = found.patch.doi;
  if (doi) {
    const better = await byDoi(doi.replace("https://doi.org/", "")).catch(() => null);
    if (better) return mergeLookups(found, better);
  }
  return found;
}

/** Works out what was typed and looks it up. */
export async function runLookup(input: string): Promise<LookupResponse> {
  const q = classifyQuery(input);
  try {
    if (q.kind === "none") return { ok: false, error: "Paste a DOI, a web address, an ISBN, or a title (at least a few words)." };
    if (q.kind === "title") {
      const body = await getJson(`https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(q.value)}&rows=5&select=DOI,title,author,issued,container-title`);
      const candidates = crossrefCandidates((body as { message?: { items?: unknown } } | null)?.message?.items);
      return candidates.length ? { ok: true, kind: "candidates", candidates } : { ok: false, error: "Nothing was found for that title. Try the DOI, or fill the form in by hand." };
    }
    const found = q.kind === "doi" ? await byDoi(q.value) : q.kind === "isbn" ? await byIsbn(q.value) : await byUrl(q.value);
    if (!found) {
      const what = q.kind === "doi" ? "That DOI wasn’t found." : q.kind === "isbn" ? "No book was found for that ISBN." : "Nothing could be read from that page.";
      return { ok: false, error: `${what} Fill the form in by hand.` };
    }
    return { ok: true, kind: "source", patch: found.patch, notes: found.notes };
  } catch (err) {
    return { ok: false, error: err instanceof Fail ? err.message : "The lookup failed. Try again, or fill the form in by hand." };
  }
}
