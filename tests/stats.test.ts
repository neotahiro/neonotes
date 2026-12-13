import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, formatMinutes, splitSentences, syllables, topWords } from "../src/lib/stats/stats.ts";
import { addWords, dayKey, emptyLog, parseLog, wordsWritten } from "../src/lib/stats/activity.ts";

test("counts for a small English text", () => {
  const s = analyze("Hello world. This is a test!\nSecond paragraph here?");
  assert.equal(s.words, 9);
  assert.equal(s.sentences, 3);
  assert.equal(s.paragraphs, 2);
  assert.equal(s.avgSentence, 3);
  assert.equal(s.characters, "Hello world. This is a test!Second paragraph here?".length);
  assert.equal(s.charactersNoSpaces, "Helloworld.Thisisatest!Secondparagraphhere?".length);
});

test("empty text is all zeros", () => {
  const s = analyze("");
  assert.deepEqual([s.words, s.sentences, s.paragraphs, s.avgSentence, s.readingMinutes], [0, 0, 0, 0, 0]);
  assert.equal(s.readability, null);
});

test("sentences: decimals and abbreviations inside words stay whole; the Nepali danda ends one", () => {
  assert.equal(splitSentences("It cost 3.5 dollars. Fine.").length, 2);
  assert.equal(splitSentences("म घर जान्छु। तिमी कहाँ छौ।").length, 2);
  assert.equal(splitSentences("no end punctuation").length, 1);
  assert.equal(splitSentences("...").length, 0);
});

test("Nepali words are counted and no English-only scores are shown", () => {
  const text = Array(40).fill("मेरो नाम राम हो।").join(" ");
  const s = analyze(text);
  assert.equal(s.words, 160);
  assert.equal(s.readability, null);
});

test("reading and speaking time", () => {
  const s = analyze(Array(460).fill("word").join(" "));
  assert.equal(Math.round(s.readingMinutes), 2);
  assert.ok(s.speakingMinutes > s.readingMinutes);
  assert.equal(formatMinutes(0.3), "Under 1 min");
  assert.equal(formatMinutes(3.2), "3 min");
  assert.equal(formatMinutes(75), "1 h 15 min");
  assert.equal(formatMinutes(0), "0 min");
});

test("most used words skip common words and singletons, ignore case", () => {
  const t = topWords("The garden and the Garden. A garden path, a stone path. Stone! Rare.");
  assert.deepEqual(t, [{ word: "garden", count: 3 }, { word: "path", count: 2 }, { word: "stone", count: 2 }]);
});

test("syllable guesses are close for common words", () => {
  const cases: [string, number][] = [["the", 1], ["water", 2], ["reading", 2], ["beautiful", 3], ["make", 1], ["table", 2]];
  for (const [w, n] of cases) assert.equal(syllables(w), n, w);
});

test("readability: simple text scores easier than dense text", () => {
  const easy = analyze(Array(20).fill("The cat sat on the mat. It was a big red cat.").join(" "));
  const hard = analyze(Array(20).fill("Notwithstanding considerable organisational complexity, institutional responsibilities necessitate comprehensive administrative coordination.").join(" "));
  assert.ok(easy.readability && hard.readability);
  assert.ok(easy.readability.score > hard.readability.score + 30);
});

test("activity: only growth counts, pastes are ignored", () => {
  assert.equal(wordsWritten(10, 15), 5);
  assert.equal(wordsWritten(15, 10), 0);
  assert.equal(wordsWritten(0, 5000), 0);
  assert.equal(wordsWritten(10, 10), 0);
});

test("activity: days add up, old days drop, bad storage is ignored", () => {
  const d = new Date(2026, 11, 13, 23, 59);
  assert.equal(dayKey(d), "2026-12-13");
  let log = addWords(emptyLog(), 5, d);
  log = addWords(log, 7, d);
  assert.deepEqual(log.days, { "2026-12-13": 12 });
  assert.equal(addWords(log, 0, d), log);
  assert.equal(Object.keys(addWords({ days: Object.fromEntries(Array.from({ length: 800 }, (_, i) => [dayKey(new Date(2020, 0, 1 + i)), 1])) }, 1, d).days).length, 800);
  assert.deepEqual(parseLog("garbage").days, {});
  assert.deepEqual(parseLog(JSON.stringify({ days: { "2026-01-02": 4, bad: 5, "2026-01-03": -1 } })).days, { "2026-01-02": 4 });
});
