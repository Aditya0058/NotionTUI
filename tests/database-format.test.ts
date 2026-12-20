import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fitCell, formatPageTitle, formatPropertyValue } from "../src/database-format.js";

describe("database formatting", () => {
  it("formats common Notion property values", () => {
    assert.equal(
      formatPropertyValue({ id: "done", type: "checkbox", checkbox: true }),
      "Yes",
    );
    assert.equal(
      formatPropertyValue({ id: "status", type: "status", status: { id: "1", name: "In progress", color: "blue" } }),
      "In progress",
    );
  });

  it("uses the page title property and falls back for untitled pages", () => {
    const page = {
      properties: {
        Name: { type: "title", title: [{ plain_text: "Sprint 8" }] },
      },
    };
    assert.equal(formatPageTitle(page), "Sprint 8");
    assert.equal(formatPageTitle({ properties: {} }), "Untitled");
  });

  it("truncates cells and pads short values for aligned columns", () => {
    assert.equal(fitCell("a long value", 6), "a lon…");
    assert.equal(fitCell("ok", 5), "ok   ");
  });
});
