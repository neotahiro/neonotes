import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILTIN_TEMPLATES, cleanForTemplate, fromBuiltin, fromUserTemplate, templatesFolder, userTemplates } from "../src/lib/templates/templates.ts";
import { readSettings } from "../src/lib/editor/noteSettings.ts";
import { parseHtml } from "../src/lib/export/htmlTree.ts";
import type { WorkspaceNode } from "../src/lib/types.ts";

const NOW = new Date("2026-12-13T09:00:00");
const node = (id: string, kind: "doc" | "folder", name: string, parentId: string | null, content = ""): WorkspaceNode => ({
  id, kind, name, parentId, favorite: false, content, createdAt: 1, updatedAt: 1,
});

test("every built-in template makes a title and balanced HTML", () => {
  assert.equal(new Set(BUILTIN_TEMPLATES.map((t) => t.id)).size, BUILTIN_TEMPLATES.length);
  for (const t of BUILTIN_TEMPLATES) {
    const { name, content } = fromBuiltin(t, NOW);
    assert.ok(name.trim(), t.id);
    const body = readSettings(content).markerLength ? content.slice(readSettings(content).markerLength) : content;
    // every opened tag is closed (void tags aside)
    const opens = (body.match(/<(p|h[1-6]|ul|ol|li|blockquote|div|label|span|strong|em)\b/g) ?? []).length;
    const closes = (body.match(/<\/(p|h[1-6]|ul|ol|li|blockquote|div|label|span|strong|em)>/g) ?? []).length;
    assert.equal(opens, closes, t.id);
    parseHtml(body);
  }
});

test("journal title carries the date; blank is empty", () => {
  const journal = BUILTIN_TEMPLATES.find((t) => t.id === "journal")!;
  assert.match(fromBuiltin(journal, NOW).name, /Sunday 13 December 2026/);
  assert.equal(fromBuiltin(BUILTIN_TEMPLATES[0], NOW).content, "");
});

test("APA template: double spacing, centred headings, first-line and hanging indents", () => {
  const apa = fromBuiltin(BUILTIN_TEMPLATES.find((t) => t.id === "apa")!, NOW);
  const { settings } = readSettings(apa.content);
  assert.equal(settings.spacing.lineHeight, 2);
  assert.equal(settings.spacing.paragraph, 0);
  assert.match(apa.content, /<h1 style="text-align: center">References<\/h1>/);
  assert.match(apa.content, /data-indent-style="first"/);
  assert.match(apa.content, /data-indent-style="hanging"/);
});

test("task lists use the editor's task item markup", () => {
  const meeting = fromBuiltin(BUILTIN_TEMPLATES.find((t) => t.id === "meeting")!, NOW);
  assert.match(meeting.content, /<ul data-type="taskList"><li data-checked="false" data-type="taskItem">/);
});

test("Templates folder: found by name, top level only; user templates listed by name", () => {
  const nodes = [
    node("f0", "folder", "Work", null),
    node("f1", "folder", " templates ", null),
    node("f2", "folder", "Templates", "f0"),
    node("a", "doc", "Zeta", "f1"),
    node("b", "doc", "Alpha", "f1"),
    node("c", "doc", "Other", "f2"),
  ];
  assert.equal(templatesFolder(nodes)?.id, "f1");
  assert.deepEqual(userTemplates(nodes).map((n) => n.id), ["b", "a"]);
  assert.deepEqual(userTemplates([node("x", "doc", "n", null)]), []);
});

test("cleaning a note for use as a template removes comments and the goal but keeps text, tags, spacing", () => {
  const src = '<!--neonotes:{"lh":2,"ps":0,"ws":0,"goal":500,"tags":["apa"]}--><p>a <span data-comment-id="c1" data-comment="note" data-created="5" data-resolved="false">word</span> b</p>';
  const out = cleanForTemplate(src);
  assert.doesNotMatch(out, /data-comment/);
  assert.match(out, />word<\/span>/);
  const { settings } = readSettings(out);
  assert.equal(settings.goal, null);
  assert.deepEqual(settings.tags, ["apa"]);
  assert.equal(settings.spacing.lineHeight, 2);
  assert.deepEqual(fromUserTemplate(node("a", "doc", "", "f", src)).name, "Untitled");
});
