import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitEmbeddedDatabases } from "../src/embedded-databases.js";

describe("embedded database markdown", () => {
  it("preserves markdown around an embedded data source", () => {
    const parts = splitEmbeddedDatabases(
      'Before\n\n<database data-source-url="collection://abc-123">Tasks</database>\n\nAfter',
    );

    assert.deepEqual(parts, [
      { type: "markdown", content: "Before\n\n" },
      { type: "database", id: "abc-123", idType: "data_source", title: "Tasks" },
      { type: "markdown", content: "\n\nAfter" },
    ]);
  });

  it("recognizes databases without a data source URL", () => {
    assert.deepEqual(
      splitEmbeddedDatabases('<database url="https://app.notion.com/p/abc-123">Roadmap</database>'),
      [{ type: "database", id: "abc-123", idType: "database", title: "Roadmap" }],
    );
  });
});
