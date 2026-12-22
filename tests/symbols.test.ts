import assert from "node:assert/strict";
import { test } from "node:test";
import { SYMBOL_GROUPS, allSymbols, cleanRecent, nameOf, pushRecent, searchSymbols } from "../src/lib/editor/symbols";
import { applySymbolShortcut } from "../src/lib/editor/symbolRules";
import { scriptText, toSubscript, toSuperscript } from "../src/lib/export/scripts";
import { filterSlash } from "../src/lib/editor/slashItems";
import { noteToText } from "../src/lib/export/noteText";

test("every group has symbols, and no symbol is empty or listed twice in one group", () => {
  assert.deepEqual(SYMBOL_GROUPS.map((g) => g.id), ["math", "science", "currency", "arrows", "special", "greek"]);
  for (const g of SYMBOL_GROUPS) {
    assert.ok(g.items.length >= 15, g.id);
    const seen = new Set<string>();
    for (const s of g.items) {
      assert.ok(s.c.length > 0 && s.n.length > 0, `${g.id}: ${JSON.stringify(s)}`);
      assert.ok(!seen.has(s.c), `${g.id} repeats ${s.c}`);
      seen.add(s.c);
    }
  }
  assert.equal(new Set(allSymbols().map((s) => s.c)).size, allSymbols().length);
});

test("the picker holds the symbols that were asked for", () => {
  const all = new Set(allSymbols().map((s) => s.c));
  for (const c of ["±", "≠", "∞", "√", "∑", "°", "µ", "Ω", "€", "£", "¥", "₹", "©", "™", "§", "—", "α", "π", "Δ", "→", "⇌"]) assert.ok(all.has(c), c);
});

test("searching by name", () => {
  assert.equal(searchSymbols("euro")[0].c, "€");
  assert.equal(searchSymbols("degree")[0].c, "°");
  assert.equal(searchSymbols("alpha")[0].c, "α");
  assert.ok(searchSymbols("capital alpha").some((s) => s.c === "Α"));
  assert.equal(searchSymbols("EURO")[0].c, "€");
  assert.deepEqual(searchSymbols("zzzzzz"), []);
  assert.deepEqual(searchSymbols("  "), []);
  // typing the symbol itself finds it
  assert.equal(searchSymbols("€")[0].c, "€");
  // every word has to match
  assert.ok(searchSymbols("arrow up").every((s) => /arrow/.test(s.n) && /up/.test(s.n)));
  assert.ok(searchSymbols("e", 5).length <= 5);
});

test("recent symbols: newest first, no repeats, short list, safe to read back", () => {
  assert.deepEqual(pushRecent([], "€"), ["€"]);
  assert.deepEqual(pushRecent(["€", "£"], "£"), ["£", "€"]);
  assert.equal(pushRecent(Array.from({ length: 30 }, (_, i) => String(i)), "x", 5).length, 5);
  assert.deepEqual(cleanRecent(["€", "€", "not a symbol", 5, "£"]), ["€", "£"]);
  assert.deepEqual(cleanRecent("nope"), []);
  assert.deepEqual(cleanRecent(null), []);
  assert.equal(nameOf("€"), "euro");
  assert.equal(nameOf("Q"), "");
});

test("typing shortcuts", () => {
  assert.equal(applySymbolShortcut("Hello (c)"), "Hello ©");
  assert.equal(applySymbolShortcut("x (C)"), "x ©");
  assert.equal(applySymbolShortcut("Brand(tm)"), "Brand™");
  assert.equal(applySymbolShortcut("(r)"), "®");
  assert.equal(applySymbolShortcut("5 +/-"), "5 ±");
  assert.equal(applySymbolShortcut("a !="), "a ≠");
  assert.equal(applySymbolShortcut("a <="), "a ≤");
  assert.equal(applySymbolShortcut("a >="), "a ≥");
  // fractions change when the space is typed, and only when they stand alone
  assert.equal(applySymbolShortcut("add 1/2 "), "add ½ ");
  assert.equal(applySymbolShortcut("3/4 "), "¾ ");
  assert.equal(applySymbolShortcut("(1/4 "), "(¼ ");
  assert.equal(applySymbolShortcut("add 1/2"), null);
  assert.equal(applySymbolShortcut("1/20 "), null);
  assert.equal(applySymbolShortcut("2021/1/2 "), null);
  assert.equal(applySymbolShortcut("11/2 "), null);
  assert.equal(applySymbolShortcut("(a), (b), (d)"), null);
  assert.equal(applySymbolShortcut("plain text"), null);
});

test("raised and lowered text in exports without formatting", () => {
  assert.equal(toSuperscript("2"), "²");
  assert.equal(toSuperscript("-1"), "⁻¹");
  assert.equal(toSuperscript("−1"), "⁻¹");
  assert.equal(toSuperscript("th"), null);
  assert.equal(toSubscript("2"), "₂");
  assert.equal(toSubscript("n+1"), "ₙ₊₁");
  assert.equal(toSubscript("q"), null);
  assert.equal(toSubscript(""), null);
  assert.equal(scriptText("2", "sup", false), "²");
  assert.equal(scriptText("th", "sup", false), "^(th)");
  assert.equal(scriptText("q", "sub", false), "_(q)");
  assert.equal(scriptText("2", "sub", true), "<sub>2</sub>");
  assert.equal(scriptText(" ", "sup", true), " ");
});

test("exports: superscript and subscript in text and Markdown, footnote numbers unchanged", () => {
  const html = "<p>x<sup>2</sup> and H<sub>2</sub>O and E=mc<sup>n</sup> and y<sub>q</sub></p>";
  assert.equal(noteToText({ name: "T", content: html }, "text"), "T\n\nx² and H₂O and E=mcⁿ and y_(q)\n");
  assert.equal(noteToText({ name: "T", content: html }, "md"), "# T\n\nx<sup>2</sup> and H<sub>2</sub>O and E=mc<sup>n</sup> and y<sub>q</sub>\n");
  const note = noteToText({ name: "T", content: '<p>Word<sup data-footnote-id="a" data-footnote="Why">1</sup></p>' }, "text");
  assert.ok(note.includes("[1]"), note);
});

test("the slash menu has a Symbol command", () => {
  assert.equal(filterSlash("sym")[0].id, "symbol");
  assert.equal(filterSlash("euro")[0].id, "symbol");
  assert.equal(filterSlash("omega")[0].id, "symbol");
});
