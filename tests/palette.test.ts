import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DEFAULT_PALETTE, PALETTES } from "../src/lib/theme/palettes";

// The checks read the real colours from globals.css, so changing a colour there can't quietly break contrast.
const base = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
const css = base + readFileSync(join(process.cwd(), "src/app/themes.css"), "utf8");

type Rgb = [number, number, number];
interface Colour { rgb: Rgb; alpha: number }

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block not found`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

function parse(value: string): Colour {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return { rgb: [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as Rgb, alpha: 1 };
  const rgba = value.match(/^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/);
  assert.ok(rgba, `cannot read colour: ${value}`);
  return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], alpha: rgba[4] === undefined ? 1 : Number(rgba[4]) };
}

/** A colour laid over a solid one, as a solid colour. */
function over(top: Colour, bottom: Colour): Colour {
  return { rgb: top.rgb.map((c, i) => c * top.alpha + bottom.rgb[i] * (1 - top.alpha)) as Rgb, alpha: 1 };
}

function luminance({ rgb }: Colour): number {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio. */
function ratio(a: Colour, b: Colour): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function lab({ rgb }: Colour): [number, number, number] {
  const lin = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const [r, g, b] = lin;
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** How different two colours look (CIE76). Below about 6 they are easy to mix up. */
function difference(a: Colour, b: Colour): number {
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

// Paper is the base; every other theme is laid over it, the same way the browser does.
const SIDES = PALETTES.flatMap((p) =>
  p.id === DEFAULT_PALETTE
    ? [{ name: "light", vars: block(":root") }, { name: "dark", vars: { ...block(":root"), ...block(".dark") } }]
    : [
        { name: p.name, vars: { ...block(":root"), ...block(`:root[data-palette="${p.id}"]`) } },
        { name: `${p.darkName} (dark)`, vars: { ...block(":root"), ...block(".dark"), ...block(`:root.dark[data-palette="${p.id}"]`) } },
      ],
);

for (const p of PALETTES) {
  test(`${p.name}: the picker sample matches the real colours`, () => {
    const sides = SIDES.filter((s) => (p.id === DEFAULT_PALETTE ? s.name === "light" || s.name === "dark" : s.name === p.name || s.name === `${p.darkName} (dark)`));
    [p.light, p.dark].forEach((sample, i) => {
      assert.deepEqual(sample, { page: sides[i].vars.editor, sidebar: sides[i].vars.sidebar, accent: sides[i].vars.accent });
    });
  });
}

for (const { name, vars: v } of SIDES) {
  const c = (key: string) => {
    assert.ok(v[key], `--${key} is missing in the ${name} colours`);
    return parse(v[key]);
  };
  const paper = c("paper");
  const editor = c("editor");
  const sidebar = c("sidebar");
  const raised = c("raised");
  const hover = c("hover");
  const ink = c("ink");
  const muted = c("muted");
  const accent = c("accent");
  const accentSoft = c("accent-soft");
  const selection = over(c("sel"), paper);
  const selectionOnRaised = over(c("sel"), raised);

  const atLeast = (label: string, a: Colour, b: Colour, need: number) =>
    test(`${name}: ${label} is at least ${need}:1`, () => {
      const got = ratio(a, b);
      assert.ok(got >= need, `${label}: ${got.toFixed(2)}:1, needs ${need}:1`);
    });

  // Text
  atLeast("text on the page", ink, paper, 4.5);
  atLeast("muted text on the page", muted, paper, 4.5);
  atLeast("muted text on the sidebar", muted, sidebar, 4.5);
  atLeast("muted text on a hovered row", muted, hover, 4.5);
  atLeast("link on the page", accent, paper, 4.5);
  atLeast("link on the sidebar", accent, sidebar, 4.5);
  atLeast("link on the current note's row", accent, raised, 4.5);
  atLeast("accent text on a chip or active button", accent, accentSoft, 4.5);
  atLeast("text on selected text", ink, selection, 4.5);
  atLeast("text on selected text in the current row", ink, selectionOnRaised, 4.5);
  atLeast("a link inside selected text", accent, selection, 4.5);
  atLeast("text on a find match", ink, over(c("find"), paper), 4.5);
  atLeast("text on the current find match", ink, over(c("find-current"), paper), 4.5);
  atLeast("text on a comment", ink, over(c("comment"), paper), 4.5);
  atLeast("Delete text on the page", c("danger"), paper, 4.5);
  atLeast("Delete text in a menu", c("danger"), raised, 4.5);
  atLeast("text on the Delete button", c("on-danger"), c("danger"), 4.5);
  atLeast("text on a filled accent button", paper, accent, 4.5);

  // The writing page
  atLeast("text on the writing page", ink, editor, 4.5);
  atLeast("muted text on the writing page", muted, editor, 4.5);
  atLeast("link on the writing page", accent, editor, 4.5);
  atLeast("text on selected text in a note", ink, over(c("sel"), editor), 4.5);
  atLeast("a link inside selected text in a note", accent, over(c("sel"), editor), 4.5);
  atLeast("text on a find match in a note", ink, over(c("find"), editor), 4.5);
  atLeast("text on the current find match in a note", ink, over(c("find-current"), editor), 4.5);
  atLeast("text on a comment in a note", ink, over(c("comment"), editor), 4.5);
  atLeast("a text box edge on the writing page", c("line-strong"), editor, 3);

  // Edges of controls, and the focus ring
  atLeast("a text box edge on the page", c("line-strong"), paper, 3);
  atLeast("a text box edge on the sidebar", c("line-strong"), sidebar, 3);
  atLeast("the focus ring on the page", accent, paper, 3);
  atLeast("the focus ring on the current note's row", accent, raised, 3);
  atLeast("the focus ring on a hovered row", accent, hover, 3);
  atLeast("the focus ring on selected text", accent, selection, 3);

  // The three neutral states must not look alike.
  const apart = (label: string, a: Colour, b: Colour, need = 6) =>
    test(`${name}: ${label} look different`, () => {
      const got = difference(a, b);
      assert.ok(got >= need, `${label}: difference ${got.toFixed(1)}, needs ${need}`);
    });
  apart("a hovered row and the current note's row", hover, raised);
  apart("a hovered row and selected text", hover, selection);
  apart("the current note's row and selected text", raised, selection);
  apart("the sidebar and a hovered row", sidebar, hover);
  apart("the sidebar and the current note's row", sidebar, raised);
  apart("the page and the sidebar (a soft step, with a border between)", paper, sidebar, 3);
}

test("the destructive red is not the accent or the find colour family", () => {
  for (const selector of [":root", ".dark"]) {
    const v = block(selector);
    assert.notEqual(v["danger"], v["accent"]);
    assert.notEqual(v["danger"], v["find"]);
  }
});
