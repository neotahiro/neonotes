import assert from "node:assert/strict";
import { test } from "node:test";
import { clampSidebarWidth, parseSidebarWidth, SIDEBAR_DEFAULT, SIDEBAR_MAX, SIDEBAR_MIN } from "../src/lib/sidebarWidth";

test("the default is the old fixed width and sits inside the limits", () => {
  assert.equal(SIDEBAR_DEFAULT, 288);
  assert.ok(SIDEBAR_DEFAULT >= SIDEBAR_MIN && SIDEBAR_DEFAULT <= SIDEBAR_MAX);
});

test("widths are kept between the smallest and largest", () => {
  assert.equal(clampSidebarWidth(100), SIDEBAR_MIN);
  assert.equal(clampSidebarWidth(9999), SIDEBAR_MAX);
  assert.equal(clampSidebarWidth(300), 300);
  assert.equal(clampSidebarWidth(300.6), 301);
});

test("a width that is not a number gives the default", () => {
  assert.equal(clampSidebarWidth(Number.NaN), SIDEBAR_DEFAULT);
  assert.equal(clampSidebarWidth(Number.POSITIVE_INFINITY), SIDEBAR_DEFAULT);
});

test("a saved width is read safely", () => {
  assert.equal(parseSidebarWidth("340"), 340);
  assert.equal(parseSidebarWidth("50"), SIDEBAR_MIN);
  assert.equal(parseSidebarWidth("99999"), SIDEBAR_MAX);
  assert.equal(parseSidebarWidth(null), SIDEBAR_DEFAULT);
  assert.equal(parseSidebarWidth(""), SIDEBAR_DEFAULT);
  assert.equal(parseSidebarWidth("wide"), SIDEBAR_DEFAULT);
});
