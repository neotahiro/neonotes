import { test } from "node:test";
import assert from "node:assert/strict";
import { authorList, buildReferences, checkSource, formatEntry, referencesHtml, splitGiven, toHtml, toText } from "../src/lib/citations/apa.ts";
import { blankSource, parseAuthors, type Source, type SourceType } from "../src/lib/citations/source.ts";

const make = (type: SourceType, fields: Partial<Source>): Source => ({ ...blankSource("x1", type, 1000), ...fields });
const text = (s: Source, suffix = "") => toText(formatEntry(s, suffix));

test("given names become initials", () => {
  assert.deepEqual(splitGiven("Jane Anne"), { initials: ["J.", "A."], suffix: "" });
  assert.deepEqual(splitGiven("J.A."), { initials: ["J.", "A."], suffix: "" });
  assert.deepEqual(splitGiven("Jean-Paul"), { initials: ["J.-P."], suffix: "" });
  assert.deepEqual(splitGiven("J.-P."), { initials: ["J.-P."], suffix: "" });
  assert.deepEqual(splitGiven("Martin Luther, Jr."), { initials: ["M.", "L."], suffix: "Jr." });
  assert.deepEqual(splitGiven("Ram Prasad"), { initials: ["R.", "P."], suffix: "" });
});

test("author lists: 1, 2, 3 to 20, 21 or more", () => {
  const people = (n: number) => Array.from({ length: n }, (_, k) => ({ family: `Name${k + 1}`, given: "A", org: false }));
  assert.equal(authorList(people(1)), "Name1, A.");
  assert.equal(authorList(people(2)), "Name1, A., & Name2, A.");
  assert.equal(authorList(people(3)), "Name1, A., Name2, A., & Name3, A.");
  const twenty = authorList(people(20));
  assert.ok(twenty.endsWith(", & Name20, A."));
  const many = authorList(people(25));
  assert.ok(many.startsWith("Name1, A., Name2, A."));
  assert.ok(many.includes("Name19, A., . . . Name25, A."));
  assert.ok(!many.includes("Name20"));
});

test("journal article with DOI", () => {
  const s = make("journal", {
    authors: parseAuthors("Smith, Jane A.\nLee, Kim"), year: "2021", title: "Sleep and memory in adults",
    container: "Journal of Sleep Research", volume: "30", issue: "2", pages: "123-145", doi: "10.1000/jsr.2021.123",
  });
  assert.equal(text(s), "Smith, J. A., & Lee, K. (2021). Sleep and memory in adults. Journal of Sleep Research, 30(2), 123–145. https://doi.org/10.1000/jsr.2021.123");
  const e = formatEntry(s);
  assert.deepEqual(e.filter((r) => r.italic).map((r) => r.text), ["Journal of Sleep Research", "30"]);
  assert.equal(e[e.length - 1].link, "https://doi.org/10.1000/jsr.2021.123");
});

test("journal article without issue or doi", () => {
  const s = make("journal", { authors: parseAuthors("Rai, Sita"), year: "2019", title: "Terraces and soil", container: "Mountain Research", volume: "7", pages: "e0123" });
  assert.equal(text(s), "Rai, S. (2019). Terraces and soil. Mountain Research, 7, e0123.");
});

test("newspaper: online, print, and a full date", () => {
  const online = make("newspaper", { authors: parseAuthors("Carey, Benedict"), year: "2019", month: "3", day: "22", title: "Can we get better at forgetting?", container: "The New York Times", url: "https://www.nytimes.com/x" });
  assert.equal(text(online), "Carey, B. (2019, March 22). Can we get better at forgetting? The New York Times. https://www.nytimes.com/x");
  const print = make("newspaper", { authors: parseAuthors("Harlan, Chico"), year: "2013", month: "4", day: "2", title: "A town waits", container: "The Washington Post", pages: "A1, A4" });
  assert.equal(text(print), "Harlan, C. (2013, April 2). A town waits. The Washington Post, A1, A4.");
});

test("book with edition and publisher; first edition is left out", () => {
  const b = make("book", { authors: parseAuthors("Hardin, Garrett"), year: "2015", title: "Living within limits: Ecology, economics, and population taboos", edition: "2", publisher: "Oxford University Press" });
  assert.equal(text(b), "Hardin, G. (2015). Living within limits: Ecology, economics, and population taboos (2nd ed.). Oxford University Press.");
  assert.equal(text({ ...b, edition: "1st" }), "Hardin, G. (2015). Living within limits: Ecology, economics, and population taboos. Oxford University Press.");
  assert.equal(toHtml(formatEntry(b)).includes("<em>Living within limits: Ecology, economics, and population taboos</em> (2nd ed.)."), true);
});

test("book by an organisation drops the publisher when it is the same", () => {
  const b = make("book", { authors: parseAuthors("American Psychological Association"), year: "2020", title: "Publication manual of the American Psychological Association", edition: "7th", publisher: "American Psychological Association" });
  assert.equal(text(b), "American Psychological Association. (2020). Publication manual of the American Psychological Association (7th ed.).");
});

test("chapter in an edited book", () => {
  const c = make("chapter", {
    authors: parseAuthors("Ostrom, Elinor"), year: "2010", title: "Beyond markets and states", container: "Rethinking institutions",
    editors: parseAuthors("Jones, Alan B.\nPatel, Rina"), edition: "2", pages: "10-34", publisher: "Routledge", doi: "10.4324/abc123",
  });
  assert.equal(text(c), "Ostrom, E. (2010). Beyond markets and states. In A. B. Jones & R. Patel (Eds.), Rethinking institutions (2nd ed., pp. 10–34). Routledge. https://doi.org/10.4324/abc123");
  const one = make("chapter", { authors: parseAuthors("Ostrom, Elinor"), year: "2010", title: "Beyond markets", container: "Rethinking institutions", editors: parseAuthors("Jones, Alan"), pages: "12", publisher: "Routledge" });
  assert.equal(text(one), "Ostrom, E. (2010). Beyond markets. In A. Jones (Ed.), Rethinking institutions (p. 12). Routledge.");
  const three = make("chapter", { authors: parseAuthors("A, B"), year: "2010", title: "T", container: "B", editors: parseAuthors("Jones, Alan\nPatel, Rina\nQuinn, Pat"), publisher: "P" });
  assert.ok(text(three).includes("In A. Jones, R. Patel, & P. Quinn (Eds.), B."));
});

test("agency report: group author, report number, publisher omitted when the same", () => {
  const r = make("agency", { authors: parseAuthors("National Institute of Mental Health"), year: "2018", title: "Anxiety disorders", number: "18-3879", publisher: "National Institute of Mental Health", url: "https://www.nimh.nih.gov/x" });
  assert.equal(text(r), "National Institute of Mental Health. (2018). Anxiety disorders (Report No. 18-3879). https://www.nimh.nih.gov/x");
  const withParent = make("agency", { authors: parseAuthors("Ministry of Urban Development"), year: "2016", title: "Post-earthquake reconstruction progress", publisher: "Government of Nepal", url: "https://example.org/r.pdf" });
  assert.equal(text(withParent), "Ministry of Urban Development. (2016). Post-earthquake reconstruction progress. Government of Nepal. https://example.org/r.pdf");
  const labelled = make("report", { authors: parseAuthors("Lee, Kim"), year: "2020", title: "Local costs", number: "Technical Report 12", publisher: "City Press" });
  assert.equal(text(labelled), "Lee, K. (2020). Local costs (Technical Report 12). City Press.");
});

test("website: site name, group author as site, retrieval date, news website", () => {
  const w = make("website", { authors: parseAuthors("Mantel, Barbara"), year: "2025", month: "5", day: "3", title: "Caring for aging parents", site: "AARP", url: "https://www.aarp.org/a" });
  assert.equal(text(w), "Mantel, B. (2025, May 3). Caring for aging parents. AARP. https://www.aarp.org/a");
  const who = make("website", { authors: parseAuthors("World Health Organization"), year: "2022", month: "10", day: "12", title: "Mental health: Strengthening our response", site: "World Health Organization", url: "https://www.who.int/m" });
  assert.equal(text(who), "World Health Organization. (2022, October 12). Mental health: Strengthening our response. https://www.who.int/m");
  const clock = make("website", { authors: parseAuthors("U.S. Census Bureau"), title: "U.S. and world population clock", site: "", url: "https://www.census.gov/popclock/", retrieved: "2020-01-09" });
  assert.equal(text(clock), "U.S. Census Bureau. (n.d.). U.S. and world population clock. Retrieved January 9, 2020, from https://www.census.gov/popclock/");
  const news = make("news", { authors: parseAuthors("Khan, Amira"), year: "2024", month: "2", day: "8", title: "Floods displace thousands", site: "BBC News", url: "https://www.bbc.com/n" });
  assert.equal(text(news), "Khan, A. (2024, February 8). Floods displace thousands. BBC News. https://www.bbc.com/n");
});

test("no author: the title moves to the front", () => {
  const article = make("newspaper", { year: "2020", month: "6", day: "1", title: "Rain returns to the valley", container: "The Himalayan Times", url: "https://thehimalayantimes.com/r" });
  assert.equal(text(article), "Rain returns to the valley. (2020, June 1). The Himalayan Times. https://thehimalayantimes.com/r");
  const book = make("book", { year: "2001", title: "Merriam-Webster’s collegiate dictionary", edition: "10", publisher: "Merriam-Webster" });
  assert.equal(text(book), "Merriam-Webster’s collegiate dictionary (10th ed.). (2001). Merriam-Webster.");
});

test("in press, n.d., and entries with nothing else", () => {
  assert.equal(text(make("book", { authors: parseAuthors("Tamang, Dawa"), year: "in press", title: "Forest voices", publisher: "Mountain Press" })), "Tamang, D. (in press). Forest voices. Mountain Press.");
  assert.equal(text(make("book", { authors: parseAuthors("Tamang, Dawa"), title: "Forest voices" })), "Tamang, D. (n.d.). Forest voices.");
});

test("html is escaped, italic marked, links kept", () => {
  const s = make("website", { authors: parseAuthors("A & B Ltd"), year: "2020", title: "Tom <b>&</b> Jerry", site: "Site", url: "https://example.org/?a=1&b=2" });
  const html = toHtml(formatEntry(s));
  assert.ok(html.includes("A &amp; B Ltd."));
  assert.ok(html.includes("<em>Tom &lt;b&gt;&amp;&lt;/b&gt; Jerry</em>."));
  assert.ok(html.includes('<a href="https://example.org/?a=1&amp;b=2">https://example.org/?a=1&amp;b=2</a>'));
});

test("list order: letter by letter, fewer authors first, oldest first, no author by title", () => {
  const list = [
    make("journal", { id: "a", authors: parseAuthors("Smith, J.\nLee, K."), year: "2020", title: "Two authors", container: "J" }),
    make("journal", { id: "b", authors: parseAuthors("Smith, J."), year: "2022", title: "Later", container: "J" }),
    make("journal", { id: "c", authors: parseAuthors("Smith, J."), year: "2018", title: "Earlier", container: "J" }),
    make("journal", { id: "d", authors: parseAuthors("Smith, J.\nAbbott, Z."), year: "2019", title: "Abbott second", container: "J" }),
    make("book", { id: "e", title: "The zebra book", year: "2000" }),
    make("book", { id: "f", authors: parseAuthors("Van der Berg, Anna"), title: "Vandals", year: "2000" }),
    make("book", { id: "g", authors: parseAuthors("Vance, Paul"), title: "Vance", year: "2000" }),
    make("agency", { id: "h", authors: parseAuthors("Åberg Institute"), title: "Aberg", year: "2000" }),
  ];
  assert.deepEqual(buildReferences(list).map((e) => e.source.id), ["h", "c", "b", "d", "a", "g", "f", "e"]);
});

test("same author, same year: a and b by title; n.d. gets n.d.-a", () => {
  const list = [
    make("journal", { id: "p", authors: parseAuthors("Rai, S."), year: "2020", title: "The second one", container: "J" }),
    make("journal", { id: "q", authors: parseAuthors("Rai, S."), year: "2020", title: "A first one", container: "J" }),
    make("website", { id: "r", authors: parseAuthors("WHO"), title: "Beta", site: "x" }),
    make("website", { id: "s", authors: parseAuthors("WHO"), title: "Alpha", site: "x" }),
  ];
  const out = buildReferences(list);
  const byId = Object.fromEntries(out.map((e) => [e.source.id, toText(e.entry)]));
  assert.ok(byId.q.startsWith("Rai, S. (2020a)."));
  assert.ok(byId.p.startsWith("Rai, S. (2020b)."));
  assert.ok(byId.s.startsWith("WHO. (n.d.-a)."));
  assert.ok(byId.r.startsWith("WHO. (n.d.-b)."));
  assert.equal(out[0].source.id, "q");
});

test("reference list html: centred heading and hanging indents", () => {
  const html = referencesHtml(buildReferences([make("book", { authors: parseAuthors("Rai, Sita"), year: "2020", title: "Hills", publisher: "P" })]));
  assert.ok(html.startsWith('<p style="text-align: center"><strong>References</strong></p>'));
  assert.ok(html.includes('<p data-indent-style="hanging">Rai, S. (2020). <em>Hills</em>. P.</p>'));
});

test("checks give gentle warnings", () => {
  const warns = checkSource(make("journal", { authors: parseAuthors("Jane Smith"), title: "Effects Of Sleep On Memory In Adults" }));
  assert.ok(warns.some((w) => w.includes("treated as an organisation")));
  assert.ok(warns.some((w) => w.includes("Title Case")));
  assert.ok(warns.some((w) => w.includes("n.d.")));
  assert.ok(warns.some((w) => w.includes("journal’s name")));
  assert.deepEqual(checkSource(make("agency", { authors: parseAuthors("World Health Organization"), year: "2020", title: "Report on things", url: "https://who.int/a" })), []);
  assert.ok(checkSource(make("website", { authors: parseAuthors("Rai, S."), year: "2020", title: "Hills", doi: "nonsense" })).some((w) => w.includes("DOI")));
});
