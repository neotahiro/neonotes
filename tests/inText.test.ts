import { test } from "node:test";
import assert from "node:assert/strict";
import { yearSuffixes } from "../src/lib/citations/apa.ts";
import { citationLabel, fmtLocator, inTextTitle, labelText, planSync, snapshotOf, type CiteNodeInfo, type CiteOptions } from "../src/lib/citations/inText.ts";
import { blankSource, parseAuthors, type Source, type SourceType } from "../src/lib/citations/source.ts";

let n = 0;
const src = (type: SourceType, authors: string, year: string, title: string, extra: Partial<Source> = {}): Source =>
  ({ ...blankSource(`s${++n}`, type, 1), authors: parseAuthors(authors), year, title, ...extra });
const paren: CiteOptions = { mode: "paren", locator: "", prefix: "" };
const narr: CiteOptions = { mode: "narr", locator: "", prefix: "" };
const label = (list: Source[], o: CiteOptions = paren) => labelText(citationLabel(list, yearSuffixes(list), o));

test("one, two, three or more authors; group authors; years", () => {
  assert.equal(label([src("journal", "Smith, Jane", "2021", "A")]), "(Smith, 2021)");
  assert.equal(label([src("journal", "Smith, Jane\nLee, Kim", "2021", "A")]), "(Smith & Lee, 2021)");
  assert.equal(label([src("journal", "Smith, Jane\nLee, Kim\nRai, Sita", "2021", "A")]), "(Smith et al., 2021)");
  assert.equal(label([src("agency", "World Health Organization", "2020", "A")]), "(World Health Organization, 2020)");
  assert.equal(label([src("book", "Rai, Sita", "", "A")]), "(Rai, n.d.)");
  assert.equal(label([src("book", "Rai, Sita", "in press", "A")]), "(Rai, in press)");
});

test("narrative citations", () => {
  assert.equal(label([src("journal", "Smith, Jane", "2021", "A")], narr), "Smith (2021)");
  assert.equal(label([src("journal", "Smith, Jane\nLee, Kim", "2021", "A")], narr), "Smith and Lee (2021)");
  assert.equal(label([src("journal", "Smith, Jane\nLee, Kim\nRai, Sita", "2021", "A")], narr), "Smith et al. (2021)");
  assert.equal(label([src("journal", "Smith, Jane", "2021", "A")], { ...narr, locator: "15" }), "Smith (2021, p. 15)");
});

test("page numbers and words before", () => {
  const one = [src("journal", "Smith, Jane", "2021", "A")];
  assert.equal(label(one, { ...paren, locator: "15" }), "(Smith, 2021, p. 15)");
  assert.equal(label(one, { ...paren, locator: "15-17" }), "(Smith, 2021, pp. 15–17)");
  assert.equal(label(one, { ...paren, locator: "para. 4" }), "(Smith, 2021, para. 4)");
  assert.equal(label(one, { ...paren, prefix: "see" }), "(see Smith, 2021)");
  assert.equal(label(one, { ...paren, prefix: "e.g.,", locator: "3" }), "(e.g., Smith, 2021, p. 3)");
  assert.equal(fmtLocator(" 12 , 15 "), "pp. 12, 15");
  assert.equal(fmtLocator(""), "");
});

test("several sources together: alphabetical, same author joined, locator ignored", () => {
  const a = src("journal", "Wong, Amy\nLee, Kim", "2019", "W");
  const b = src("journal", "Smith, Jane", "2020", "S2");
  const c = src("journal", "Smith, Jane", "2018", "S1");
  assert.equal(label([a, b, c]), "(Smith, 2018, 2020; Wong & Lee, 2019)");
  assert.equal(label([a, b, c], { ...paren, locator: "5" }), "(Smith, 2018, 2020; Wong & Lee, 2019)");
  assert.equal(label([a, b], narr), "Smith (2020) and Wong and Lee (2019)"); // alphabetical, not by year
});

test("same author and year get a, b", () => {
  const x = src("journal", "Rai, Sita", "2020", "Beta study");
  const y = src("journal", "Rai, Sita", "2020", "Alpha study");
  assert.equal(label([x]), "(Rai, 2020)"); // alone, no letter
  const both = [x, y];
  const suffixes = yearSuffixes(both);
  assert.equal(labelText(citationLabel([x], suffixes, paren)), "(Rai, 2020b)");
  assert.equal(labelText(citationLabel(both, suffixes, paren)), "(Rai, 2020a, 2020b)");
});

test("no author: a short title in quotes or in italics", () => {
  assert.equal(label([src("journal", "", "2020", "sleep and the memory of long-term adults in the city")]), "(“Sleep and the Memory,” 2020)");
  const book = citationLabel([src("book", "", "2001", "the collegiate dictionary")], new Map(), paren);
  assert.equal(labelText(book), "(The Collegiate Dictionary, 2001)");
  assert.deepEqual(book.filter((r) => r.italic).map((r) => r.text), ["The Collegiate Dictionary"]);
  assert.equal(label([src("news", "", "2020", "Floods hit the valley")], narr), "Floods Hit the Valley (2020)");
  assert.equal(label([src("newspaper", "", "2020", "Floods hit")], narr), "“Floods Hit” (2020)");
});

test("short titles", () => {
  assert.equal(inTextTitle("Effects of sleep on memory in adults: a review"), "Effects of Sleep on Memory");
  assert.equal(inTextTitle("What is it?"), "What Is It?");
  assert.equal(inTextTitle("COVID-19 and the iPhone"), "COVID-19 and the iPhone");
});

// ---------- keeping a note up to date ----------

const info = (ids: string[], over: Partial<CiteNodeInfo> = {}): CiteNodeInfo => ({ ids, mode: "paren", locator: "", prefix: "", label: [{ text: "(old)" }], ...over });

test("sync: labels follow the library", () => {
  const a = src("journal", "Smith, Jane", "2021", "A");
  const lib = { [a.id]: a };
  const plan = planSync([info([a.id])], [], lib);
  assert.equal(plan.labels.length, 1);
  assert.equal(labelText(plan.labels[0].label), "(Smith, 2021)");
  // already right: nothing to do
  assert.deepEqual(planSync([info([a.id], { label: plan.labels[0].label })], [], lib), { labels: [], lists: [] });
  // the author's name is corrected in the library
  const fixed = { ...a, authors: parseAuthors("Smyth, Jane") };
  assert.equal(labelText(planSync([info([a.id], { label: plan.labels[0].label })], [], { [a.id]: fixed }).labels[0].label), "(Smyth, 2021)");
});

test("sync: the reference list gets only cited sources, as notes copies", () => {
  const a = src("journal", "Smith, Jane", "2021", "A");
  const b = src("journal", "Lee, Kim", "2019", "B");
  const unused = src("journal", "Rai, Sita", "2018", "C");
  const lib = { [a.id]: a, [b.id]: b, [unused.id]: unused };
  const plan = planSync([info([a.id]), info([b.id, a.id])], [[]], lib);
  assert.equal(plan.lists.length, 1);
  assert.deepEqual(plan.lists[0].sources.map((s) => s.id).sort(), [a.id, b.id].sort());
  assert.ok(plan.lists[0].sources.every((s) => s.t === 0 && s.gone === false));
});

test("sync: a source missing from the library falls back to the note's own copy; with none, nothing changes", () => {
  const a = src("journal", "Smith, Jane", "2021", "A");
  const kept = [snapshotOf(a)].sort((p, q) => (p.id < q.id ? -1 : 1));
  const plan = planSync([info([a.id])], [kept], {}); // library not loaded here
  assert.equal(labelText(plan.labels[0].label), "(Smith, 2021)");
  assert.deepEqual(plan.lists, []); // the list still has what it had
  const none = planSync([info([a.id])], [], {});
  assert.deepEqual(none, { labels: [], lists: [] });
  const gone = { ...a, gone: true };
  assert.equal(planSync([info([a.id])], [kept], { [a.id]: gone }).labels.length, 1); // removed from library: the note's copy is used
});

test("sync: a list with nothing cited becomes empty; a partly found citation is left alone", () => {
  const a = src("journal", "Smith, Jane", "2021", "A");
  const plan = planSync([], [[snapshotOf(a)]], { [a.id]: a });
  assert.deepEqual(plan.lists, [{ index: 0, sources: [] }]);
  const b = src("journal", "Lee, Kim", "2019", "B");
  assert.deepEqual(planSync([info([a.id, b.id])], [], { [a.id]: a }).labels, []);
});

test("sync settles: applying the plan (and reading it back from the saved note) leaves nothing more to do", () => {
  const a = src("journal", "Smith, Jane", "2021", "A");
  const b = src("book", "", "2001", "the collegiate dictionary");
  const lib = { [a.id]: a, [b.id]: b };
  let cites = [info([a.id]), info([b.id, a.id], { mode: "narr" })];
  let lists: Source[][] = [[]];
  const plan = planSync(cites, lists, lib);
  cites = cites.map((c, i) => { const u = plan.labels.find((l) => l.index === i); return u ? { ...c, label: u.label } : c; });
  lists = lists.map((l, i) => { const u = plan.lists.find((x) => x.index === i); return u ? u.sources : l; });
  // what the note keeps is written out and read back
  const reloaded = JSON.parse(JSON.stringify({ cites, lists })) as { cites: CiteNodeInfo[]; lists: Source[][] };
  assert.deepEqual(planSync(reloaded.cites, reloaded.lists, lib), { labels: [], lists: [] });
});

test("possessive and year-only forms", () => {
  const one = [src("journal", "Rieger, Anna", "2021", "A")];
  assert.equal(label(one, { ...narr, possessive: true }), "Rieger’s (2021)");
  assert.equal(label(one, { ...narr, possessive: true, locator: "4" }), "Rieger’s (2021, p. 4)");
  assert.equal(label([src("journal", "Smith, Jane\nLee, Kim", "2021", "A")], { ...narr, possessive: true }), "Smith and Lee’s (2021)");
  assert.equal(label([src("journal", "Smith, Jane\nLee, Kim\nRai, Sita", "2021", "A")], { ...narr, possessive: true }), "Smith et al.’s (2021)");
  assert.equal(label([src("agency", "World Health Organization", "2020", "A")], { ...narr, possessive: true }), "World Health Organization’s (2020)");
  assert.equal(label(one, { ...paren, possessive: true }), "(Rieger, 2021)"); // only narrative takes it
  assert.equal(label(one, { mode: "year", locator: "", prefix: "" }), "(2021)");
  assert.equal(label(one, { mode: "year", locator: "15-17", prefix: "see" }), "(2021, pp. 15–17)");
  const a = src("journal", "Rai, Sita", "2020", "Alpha study");
  const b = src("journal", "Rai, Sita", "2020", "Beta study");
  assert.equal(label([a, b], { mode: "year", locator: "", prefix: "" }), "(2020a, 2020b)");
  assert.equal(label([src("book", "", "2001", "the collegiate dictionary")], { ...narr, possessive: true }), "The Collegiate Dictionary’s (2001)");
});

test("sync keeps the possessive form", () => {
  const a = src("journal", "Rieger, Anna", "2021", "A");
  const plan = planSync([info([a.id], { mode: "narr", possessive: true })], [], { [a.id]: a });
  assert.equal(labelText(plan.labels[0].label), "Rieger’s (2021)");
});

// ---------- step 36: short names of organisations, "et al." that tells works apart, initials ----------

const labelsOf = (cites: CiteNodeInfo[], items: Source[]): string[] => {
  const lib = Object.fromEntries(items.map((s) => [s.id, s]));
  const plan = planSync(cites, [], lib);
  return cites.map((c, i) => { const u = plan.labels.find((l) => l.index === i); return labelText(u ? u.label : c.label); });
};
const blank = (ids: string[], o: Partial<CiteNodeInfo> = {}): CiteNodeInfo => ({ ids, mode: "paren", locator: "", prefix: "", label: [], ...o });

test("organisation short name: full name first, short name after", () => {
  const who = src("agency", "World Health Organization", "2020", "A", { abbr: "WHO" });
  const out = labelsOf([blank([who.id]), blank([who.id]), blank([who.id], { mode: "narr" })], [who]);
  assert.deepEqual(out, ["(World Health Organization [WHO], 2020)", "(WHO, 2020)", "WHO (2020)"]);
  // narrative first, then anything
  const out2 = labelsOf([blank([who.id], { mode: "narr" }), blank([who.id], { mode: "narr", possessive: true }), blank([who.id])], [who]);
  assert.deepEqual(out2, ["World Health Organization (WHO, 2020)", "WHO’s (2020)", "(WHO, 2020)"]);
});

test("organisation short name: year-only citations do not count as the first mention, and order is the note's order", () => {
  const who = src("agency", "World Health Organization", "2020", "A", { abbr: "WHO" });
  const out = labelsOf([blank([who.id], { mode: "year" }), blank([who.id]), blank([who.id])], [who]);
  assert.deepEqual(out, ["(2020)", "(World Health Organization [WHO], 2020)", "(WHO, 2020)"]);
});

test("organisation short name: needs a short name and a lone organisation; two works together", () => {
  const plain = src("agency", "World Bank", "2020", "A");
  assert.deepEqual(labelsOf([blank([plain.id]), blank([plain.id])], [plain]), ["(World Bank, 2020)", "(World Bank, 2020)"]);
  const a = src("agency", "World Health Organization", "2019", "A", { abbr: "WHO" });
  const b = src("agency", "World Health Organization", "2021", "B", { abbr: "WHO" });
  assert.deepEqual(labelsOf([blank([a.id, b.id]), blank([a.id])], [a, b]), ["(World Health Organization [WHO], 2019, 2021)", "(WHO, 2019)"]);
  const twoOrgs = src("agency", "WHO\nUNICEF", "2020", "C", { abbr: "X" });
  assert.deepEqual(labelsOf([blank([twoOrgs.id])], [twoOrgs]), ["(WHO & UNICEF, 2020)"]);
  // a note saved before the short name existed
  const old = { ...a } as Partial<Source>;
  delete old.abbr;
  assert.deepEqual(labelsOf([blank([a.id])], [old as Source]), ["(World Health Organization, 2019)"]);
});

test("et al. lists enough names to tell works apart", () => {
  const a = src("journal", "Kapoor, A\nBloom, B\nMontez, C\nSmith, D", "2017", "A");
  const b = src("journal", "Kapoor, A\nBloom, B\nZucker, E\nLee, F", "2017", "B");
  assert.deepEqual(labelsOf([blank([a.id]), blank([b.id])], [a, b]), ["(Kapoor, Bloom, Montez, et al., 2017)", "(Kapoor, Bloom, Zucker, et al., 2017)"]);
  assert.deepEqual(labelsOf([blank([a.id], { mode: "narr" }), blank([b.id])], [a, b]), ["Kapoor, Bloom, Montez, et al. (2017)", "(Kapoor, Bloom, Zucker, et al., 2017)"]);
  // different years: nothing changes
  const c = src("journal", "Kapoor, A\nBloom, B\nZucker, E\nLee, F", "2018", "C");
  assert.deepEqual(labelsOf([blank([a.id]), blank([c.id])], [a, c]), ["(Kapoor et al., 2017)", "(Kapoor et al., 2018)"]);
  // differ at the second name
  const d = src("journal", "Kapoor, A\nBloom, B\nMontez, C", "2019", "D");
  const e = src("journal", "Kapoor, A\nChen, G\nMontez, C", "2019", "E");
  assert.deepEqual(labelsOf([blank([d.id]), blank([e.id])], [d, e]), ["(Kapoor, Bloom, et al., 2019)", "(Kapoor, Chen, et al., 2019)"]);
  // the same authors twice is a job for 2017a / 2017b, not for more names
  const f = src("journal", "Kapoor, A\nBloom, B\nMontez, C", "2020", "F1");
  const g = src("journal", "Kapoor, A\nBloom, B\nMontez, C", "2020", "F2");
  assert.deepEqual(labelsOf([blank([f.id]), blank([g.id])], [f, g]), ["(Kapoor et al., 2020a)", "(Kapoor et al., 2020b)"]);
});

test("et al.: when the names run out, all of them are written", () => {
  const a = src("journal", "Kapoor, A\nBloom, B\nMontez, C", "2017", "A");
  const b = src("journal", "Kapoor, A\nBloom, B\nMontez, C\nSmith, D", "2017", "B");
  assert.deepEqual(labelsOf([blank([a.id]), blank([b.id])], [a, b]), ["(Kapoor, Bloom, & Montez, 2017)", "(Kapoor, Bloom, Montez, & Smith, 2017)"]);
  assert.deepEqual(labelsOf([blank([a.id], { mode: "narr" }), blank([b.id])], [a, b]), ["Kapoor, Bloom, and Montez (2017)", "(Kapoor, Bloom, Montez, & Smith, 2017)"]);
});

test("initials only when two cited first authors share a surname", () => {
  const a = src("journal", "Smith, Anna", "2020", "A");
  const b = src("journal", "Smith, John Paul", "2019", "B");
  assert.deepEqual(labelsOf([blank([a.id]), blank([b.id])], [a, b]), ["(A. Smith, 2020)", "(J. P. Smith, 2019)"]);
  assert.deepEqual(labelsOf([blank([a.id], { mode: "narr" }), blank([b.id])], [a, b]), ["A. Smith (2020)", "(J. P. Smith, 2019)"]);
  assert.deepEqual(labelsOf([blank([a.id, b.id])], [a, b]), ["(A. Smith, 2020; J. P. Smith, 2019)"]);
  // only one of them cited: no initials
  assert.deepEqual(labelsOf([blank([a.id])], [a]), ["(Smith, 2020)"]);
  // same initials: initials would not help, so they are not added
  const c = src("journal", "Smith, Anna", "2018", "C");
  const d = src("journal", "Smith, Alice", "2017", "D");
  assert.deepEqual(labelsOf([blank([c.id]), blank([d.id])], [c, d]), ["(Smith, 2018)", "(Smith, 2017)"]);
  // a second author who shares a surname with someone cited
  const e = src("journal", "Lee, Kim\nSmith, Anna", "2016", "E");
  assert.deepEqual(labelsOf([blank([e.id]), blank([b.id])], [e, b]), ["(Lee & A. Smith, 2016)", "(J. P. Smith, 2019)"]);
});

test("short names and the other rules settle after one sync", () => {
  const who = src("agency", "World Health Organization", "2020", "A", { abbr: "WHO" });
  const a = src("journal", "Smith, Anna", "2020", "A");
  const b = src("journal", "Smith, John", "2019", "B");
  const items = [who, a, b];
  const lib = Object.fromEntries(items.map((s) => [s.id, s]));
  let cites = [blank([who.id]), blank([a.id]), blank([who.id]), blank([b.id])];
  const plan = planSync(cites, [], lib);
  cites = cites.map((c, i) => { const u = plan.labels.find((l) => l.index === i); return u ? { ...c, label: u.label } : c; });
  assert.deepEqual(planSync(cites, [], lib), { labels: [], lists: [] });
  assert.deepEqual(cites.map((c) => labelText(c.label)), ["(World Health Organization [WHO], 2020)", "(A. Smith, 2020)", "(WHO, 2020)", "(J. Smith, 2019)"]);
});
