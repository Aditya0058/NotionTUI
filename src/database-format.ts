import type { PageObjectResponse } from "@notionhq/client";

type PageProperty = PageObjectResponse["properties"][string];

export function formatPageTitle(page: {
  properties: Record<string, { type: string; title?: Array<{ plain_text: string }> }>;
}): string {
  for (const property of Object.values(page.properties)) {
    if (property.type === "title") {
      return property.title?.map((part) => part.plain_text).join("") || "Untitled";
    }
  }
  return "Untitled";
}

export function formatPropertyValue(property: PageProperty): string {
  switch (property.type) {
    case "title":
      return property.title.map((part) => part.plain_text).join("");
    case "rich_text":
      return property.rich_text.map((part) => part.plain_text).join("");
    case "number":
      return property.number === null ? "" : String(property.number);
    case "select":
      return property.select?.name ?? "";
    case "status":
      return property.status?.name ?? "";
    case "multi_select":
      return property.multi_select.map((item) => item.name).join(", ");
    case "date":
      return property.date
        ? property.date.end
          ? `${property.date.start} – ${property.date.end}`
          : property.date.start
        : "";
    case "checkbox":
      return property.checkbox ? "Yes" : "No";
    case "url":
      return property.url ?? "";
    case "email":
      return property.email ?? "";
    case "phone_number":
      return property.phone_number ?? "";
    case "created_time":
      return property.created_time;
    case "created_by":
      return property.created_by.id;
    case "last_edited_time":
      return property.last_edited_time;
    case "last_edited_by":
      return property.last_edited_by.id;
    case "people":
      return property.people
        .map((person) => person.object === "group" ? person.name : person.id)
        .join(", ");
    case "relation":
      return property.relation.map((item) => item.id).join(", ");
    case "files":
      return property.files.map((file) => file.name).join(", ");
    case "formula":
      switch (property.formula.type) {
        case "string":
          return property.formula.string ?? "";
        case "number":
          return property.formula.number === null ? "" : String(property.formula.number);
        case "boolean":
          return property.formula.boolean === null ? "" : property.formula.boolean ? "Yes" : "No";
        case "date":
          return property.formula.date?.start ?? "";
        default:
          return "";
      }
    case "unique_id":
      return `${property.unique_id.prefix ?? ""}${property.unique_id.number}`;
    case "rollup":
      switch (property.rollup.type) {
        case "number":
          return property.rollup.number === null ? "" : String(property.rollup.number);
        case "date":
          return property.rollup.date?.start ?? "";
        case "array":
          return `${property.rollup.array.length} item(s)`;
        default:
          return "[unsupported rollup]";
      }
    case "verification":
      return property.verification?.state ?? "";
    case "place":
      return property.place?.name || property.place?.address ||
        (property.place ? `${property.place.lat}, ${property.place.lon}` : "");
    case "button":
      return "";
  }
}

export function fitCell(value: string, width: number): string {
  const chars = Array.from(value.replace(/\s+/g, " ").trim());
  if (chars.length <= width) return chars.join("").padEnd(width);
  if (width < 2) return chars.slice(0, width).join("");
  return `${chars.slice(0, width - 1).join("")}…`;
}
