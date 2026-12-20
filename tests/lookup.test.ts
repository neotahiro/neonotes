import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyQuery, crossrefCandidates, decodeEntities, fromCrossref, fromDataCite, fromGoogleBooks, fromHtml, fromOpenLibrary, fromPdfLink,
  isbnValid, mergeLookups, parseDate, personFromFull, sentenceCase, splitByline, type Patch,
} from "../src/lib/citations/lookup.ts";
import { checkFetchUrl, isBlockedHostName, isPrivateAddress, tidyUrl } from "../src/lib/citations/netGuard.ts";
import { formatEntry, toText } from "../src/lib/citations/apa.ts";
import { blankSource, type Source } from "../src/lib/citations/source.ts";

const asText = (patch: Patch): string => toText(formatEntry({ ...blankSource("t1", patch.type ?? "journal", 1), ...patch } as Source));

test("what was typed: DOI, link, ISBN, title", () => {
  assert.deepEqual(classifyQuery("https://doi.org/10.1000/abc.1"), { kind: "doi", value: "10.1000/abc.1" });
  assert.deepEqual(classifyQuery("doi: 10.1000/abc.1"), { kind: "doi", value: "10.1000/abc.1" });
  assert.deepEqual(classifyQuery("https://www.who.int/news/item/x"), { kind: "url", value: "https://www.who.int/news/item/x" });
  assert.deepEqual(classifyQuery("www.who.int/health"), { kind: "url", value: "https://www.who.int/health" });
  assert.deepEqual(classifyQuery("ISBN 978-0-19-954-4  "), { kind: "title", value: "ISBN 978-0-19-954-4" }); // wrong check digit, so not taken as an ISBN
  assert.deepEqual(classifyQuery("ISBN 978-0-306-40615-7"), { kind: "isbn", value: "9780306406157" });
  assert.deepEqual(classifyQuery("0-306-40615-2"), { kind: "isbn", value: "0306406152" });
  assert.deepEqual(classifyQuery("The tragedy of the commons"), { kind: "title", value: "The tragedy of the commons" });
  assert.deepEqual(classifyQuery("  "), { kind: "none" });
  assert.deepEqual(classifyQuery("abc"), { kind: "none" });
});

test("ISBN check digits", () => {
  assert.equal(isbnValid("9780306406157"), true);
  assert.equal(isbnValid("0306406152"), true);
  assert.equal(isbnValid("080442957X"), true);
  assert.equal(isbnValid("9780306406158"), false);
  assert.equal(isbnValid("123"), false);
});

test("entities and tags", () => {
  assert.equal(decodeEntities("Tom &amp; Jerry &#8212; &#x2019;s &quot;x&quot; &unknown;"), "Tom & Jerry — ’s \"x\" &unknown;");
});

const crossrefArticle = {
  type: "journal-article",
  title: ["Sleep and memory in <i>adults</i>"],
  subtitle: ["a review"],
  author: [{ given: "Jane A.", family: "Smith", sequence: "first" }, { given: "Kim", family: "Lee", sequence: "additional" }],
  "container-title": ["Journal of Sleep Research"],
  volume: "30", issue: "2", page: "123-145", DOI: "10.1000/jsr.2021.123", publisher: "Wiley",
  issued: { "date-parts": [[2021, 3, 5]] },
};

test("Crossref journal article becomes a finished reference", () => {
  const r = fromCrossref(crossrefArticle);
  assert.ok(r);
  assert.equal(r.patch.type, "journal");
  assert.equal(r.patch.title, "Sleep and memory in adults: a review");
  assert.equal(r.patch.doi, "https://doi.org/10.1000/jsr.2021.123");
  assert.equal(asText(r.patch), "Smith, J. A., & Lee, K. (2021). Sleep and memory in adults: a review. Journal of Sleep Research, 30(2), 123–145. https://doi.org/10.1000/jsr.2021.123");
});

test("Crossref book chapter with editors, and a report with an institution", () => {
  const chapter = fromCrossref({
    type: "book-chapter", title: ["Beyond markets and states"], author: [{ given: "Elinor", family: "Ostrom" }],
    editor: [{ given: "Alan B.", family: "Jones" }, { given: "Rina", family: "Patel" }], "container-title": ["Rethinking institutions"],
    page: "10-34", publisher: "Routledge", "edition-number": "2", DOI: "10.4324/abc123", issued: { "date-parts": [[2010]] },
  });
  assert.ok(chapter);
  assert.equal(asText(chapter.patch), "Ostrom, E. (2010). Beyond markets and states. In A. B. Jones & R. Patel (Eds.), Rethinking institutions (2nd ed., pp. 10–34). Routledge. https://doi.org/10.4324/abc123");
  const report = fromCrossref({ type: "report", title: ["Global health estimates"], author: [{ name: "World Health Organization" }], institution: [{ name: "World Health Organization" }], publisher: "WHO Press", DOI: "10.1000/who.1", issued: { "date-parts": [[2020, 12]] } });
  assert.ok(report);
  assert.deepEqual(report.patch.authors, [{ family: "World Health Organization", given: "", org: true }]);
  assert.equal(report.patch.publisher, "World Health Organization");
  assert.equal(asText(report.patch), "World Health Organization. (2020). Global health estimates. https://doi.org/10.1000/who.1");
});

test("Crossref: unknown or empty records", () => {
  assert.equal(fromCrossref({}), null);
  assert.equal(fromCrossref(null), null);
  const odd = fromCrossref({ type: "peer-review", title: ["A review"], "container-title": ["Some journal"], issued: { "date-parts": [[null]] } });
  assert.equal(odd?.patch.type, "journal");
  assert.equal(odd?.patch.year, "");
  assert.ok(odd?.notes.some((n) => n.includes("couldn’t be told")));
});

test("Crossref title search candidates", () => {
  const list = crossrefCandidates([
    { DOI: "10.1126/science.162.3859.1243", title: ["The tragedy of the commons"], author: [{ given: "Garrett", family: "Hardin" }], issued: { "date-parts": [[1968]] }, "container-title": ["Science"] },
    { DOI: "10.1234/a", title: ["Many"], author: [{ family: "A" }, { family: "B" }, { family: "C" }, { family: "D" }] },
    { title: ["No doi"] },
  ]);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], { doi: "10.1126/science.162.3859.1243", title: "The tragedy of the commons", authors: "Hardin", year: "1968", container: "Science" });
  assert.equal(list[1].authors, "A, B, C et al.");
});

test("DataCite", () => {
  const r = fromDataCite({ data: { attributes: { doi: "10.5281/zenodo.1", titles: [{ title: "Terrace survey report" }], creators: [{ name: "Rai, Sita", givenName: "Sita", familyName: "Rai", nameType: "Personal" }, { name: "ICIMOD", nameType: "Organizational" }], publisher: "Zenodo", publicationYear: 2022, types: { resourceTypeGeneral: "Report" } } } });
  assert.ok(r);
  assert.equal(asText(r.patch), "Rai, S., & ICIMOD. (2022). Terrace survey report. Zenodo. https://doi.org/10.5281/zenodo.1");
});

test("books: Open Library and Google Books", () => {
  const ol = fromOpenLibrary({ title: "Living within limits", subtitle: "Ecology, economics, and population taboos", authors: [{ name: "Garrett Hardin" }], publishers: [{ name: "Oxford University Press" }], publish_date: "March 1995" });
  assert.ok(ol);
  assert.equal(asText(ol.patch), "Hardin, G. (1995). Living within limits: Ecology, economics, and population taboos. Oxford University Press.");
  const gb = fromGoogleBooks({ items: [{ volumeInfo: { title: "Silent spring", authors: ["Rachel Carson"], publisher: "Houghton Mifflin", publishedDate: "2002-10-22" } }] });
  assert.ok(gb);
  assert.equal(asText(gb.patch), "Carson, R. (2002). Silent spring. Houghton Mifflin.");
  assert.equal(fromGoogleBooks({ totalItems: 0 }), null);
});

test("names from web pages", () => {
  assert.deepEqual(personFromFull("Jane A. Smith"), { family: "Smith", given: "Jane A.", org: false });
  assert.deepEqual(personFromFull("Ludwig van Beethoven"), { family: "van Beethoven", given: "Ludwig", org: false });
  assert.deepEqual(personFromFull("Martin Luther King Jr."), { family: "King", given: "Martin Luther Jr.", org: false });
  assert.deepEqual(personFromFull("Smith, Jane"), { family: "Smith", given: "Jane", org: false });
  assert.deepEqual(personFromFull("Reuters"), { family: "Reuters", given: "", org: true });
  assert.deepEqual(splitByline("By Jane Smith and John Doe").map((a) => a.family), ["Smith", "Doe"]);
  assert.deepEqual(splitByline("Smith, Jane; Doe, John").map((a) => `${a.family}|${a.given}`), ["Smith|Jane", "Doe|John"]);
  assert.deepEqual(splitByline("Jane Smith, John Doe, Amy Lee").map((a) => a.family), ["Smith", "Doe", "Lee"]);
  assert.deepEqual(splitByline("Smith, Jane").map((a) => `${a.family}|${a.given}`), ["Smith|Jane"]);
  assert.deepEqual(splitByline("World Health Organization"), [{ family: "World Health Organization", given: "", org: true }]);
});

test("dates", () => {
  assert.deepEqual(parseDate("2021-03-05T10:00:00Z"), { year: "2021", month: "3", day: "5" });
  assert.deepEqual(parseDate("2021/03"), { year: "2021", month: "3", day: "" });
  assert.deepEqual(parseDate("2021"), { year: "2021", month: "", day: "" });
  assert.deepEqual(parseDate("March 5, 2021"), { year: "2021", month: "3", day: "5" });
  assert.equal(parseDate("soon"), null);
});

test("sentence case", () => {
  assert.equal(sentenceCase("Effects Of Sleep On Memory In Adults"), "Effects of sleep on memory in adults");
  assert.equal(sentenceCase("Living Within Limits: Ecology, Economics, And Population Taboos"), "Living within limits: Ecology, economics, and population taboos");
  assert.equal(sentenceCase("COVID-19 And The Role Of WHO In iPhone Studies"), "COVID-19 and the role of WHO in iPhone studies");
  assert.equal(sentenceCase("SLEEP AND MEMORY"), "Sleep and memory");
  assert.equal(sentenceCase("Post-Earthquake Reconstruction — Lessons Learned"), "Post-earthquake reconstruction — Lessons learned");
  assert.equal(sentenceCase("Already fine"), "Already fine");
});

const journalPage = `<html><head><title>Sleep | Wiley Online Library</title>
<meta name="citation_title" content="Sleep and memory in adults">
<meta name="citation_author" content="Smith, Jane A.">
<meta name="citation_author" content="Lee, Kim">
<meta name="citation_journal_title" content="Journal of Sleep Research">
<meta name="citation_volume" content="30"><meta name="citation_issue" content="2">
<meta name="citation_firstpage" content="123"><meta name="citation_lastpage" content="145">
<meta name="citation_publication_date" content="2021/03/05">
<meta name="citation_doi" content="10.1000/jsr.2021.123"></head><body></body></html>`;

const newsPage = `<html><head><title>Floods displace thousands | BBC News</title>
<meta property="og:site_name" content="BBC News"><meta property="og:title" content="Floods displace thousands | BBC News">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"NewsArticle","headline":"Floods displace thousands","datePublished":"2024-02-08T09:30:00Z","author":[{"@type":"Person","name":"Amira Khan"}],"publisher":{"@type":"Organization","name":"BBC News"}}]}</script>
</head><body></body></html>`;

const govPage = `<html><head><title>Mental health - World Health Organization</title>
<meta property="og:site_name" content="World Health Organization"><meta property="article:published_time" content="2022-06-17"></head></html>`;

test("web page: journal article by Highwire tags", () => {
  const r = fromHtml(journalPage, "https://onlinelibrary.example.com/doi/10.1000/jsr.2021.123");
  assert.equal(r.patch.type, "journal");
  assert.equal(asText(r.patch), "Smith, J. A., & Lee, K. (2021). Sleep and memory in adults. Journal of Sleep Research, 30(2), 123–145. https://doi.org/10.1000/jsr.2021.123");
});

test("web page: news article from structured data, site name taken off the title", () => {
  const r = fromHtml(newsPage, "https://www.bbc.com/news/x");
  assert.equal(r.patch.type, "news");
  assert.equal(asText(r.patch), "Khan, A. (2024, February 8). Floods displace thousands. BBC News. https://www.bbc.com/news/x");
  assert.ok(r.notes.some((n) => n.includes("Newspaper article")));
});

test("web page with no author uses the organisation and skips the repeated site name", () => {
  const r = fromHtml(govPage, "https://www.who.int/health-topics/mental-health");
  assert.equal(r.patch.type, "website");
  assert.equal(r.patch.title, "Mental health");
  assert.equal(asText(r.patch), "World Health Organization. (2022, June 17). Mental health. https://www.who.int/health-topics/mental-health");
  assert.ok(r.notes.some((n) => n.includes("No person is named")));
  const bare = fromHtml("<html><head><title>Hello</title></head></html>", "https://www.example.org/a");
  assert.equal(bare.patch.site, "example.org");
  assert.ok(bare.notes.some((n) => n.includes("No date")));
});

test("PDF link and merging a page with Crossref", () => {
  const pdf = fromPdfLink("https://example.org/files/Post-Earthquake_Reconstruction_Progress.pdf?x=1");
  assert.equal(pdf.patch.type, "agency");
  assert.equal(pdf.patch.title, "Post earthquake reconstruction progress");
  const page = fromHtml(journalPage.replace("Smith, Jane A.", "J. Smith"), "https://onlinelibrary.example.com/x");
  const better = fromCrossref(crossrefArticle);
  assert.ok(better);
  const merged = mergeLookups(page, better);
  assert.equal(merged.patch.authors?.[0].given, "Jane A.");
  assert.equal(merged.patch.url, "https://onlinelibrary.example.com/x");
  assert.equal(merged.notes[0], "Filled in from Crossref.");
});

test("addresses the server must never fetch", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "224.0.0.1", "::1", "::", "fe80::1", "fc00::1", "fd12::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "2002:7f00:1::", "2001:db8::1", "999.1.1.1", "nonsense"]) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "93.184.216.34", "2606:4700:4700::1111", "2a00:1450:4001::200e"]) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test("web addresses the server may fetch", () => {
  assert.ok(checkFetchUrl("https://www.who.int/a?b=1"));
  assert.ok(checkFetchUrl("http://example.org:80/"));
  for (const bad of ["ftp://example.org/", "file:///etc/passwd", "javascript:1", "https://user:pw@example.org/", "https://example.org:8080/", "http://localhost/", "http://127.0.0.1/", "http://2130706433/", "http://0x7f.0.0.1/", "http://[::1]/", "http://intranet/", "http://printer.local/", "http://metadata.google.internal/", "http://169.254.169.254/latest/meta-data/", "not a url"]) {
    assert.equal(checkFetchUrl(bad), null, bad);
  }
  assert.equal(isBlockedHostName("example.org"), false);
});

test("tracking parts are taken off links", () => {
  assert.equal(tidyUrl("https://example.org/a?utm_source=x&id=7&fbclid=abc#top"), "https://example.org/a?id=7");
});
