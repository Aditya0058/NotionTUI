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
      return property.number === null || property.number === 0 ? "" : String(property.number);
    case "select":
      return property.select?.name ?? "";
    case "status":
      return property.status?.name ?? "";
    case "multi_select":
      return property.multi_select.map((item) => item.name).join(", ");
    case "date":
      return property.date
        ? `${formatDate(property.date.start)}${property.date.end ? ` → ${formatDate(property.date.end)}` : ""}`
        : "";
    case "checkbox":
      return property.checkbox ? "yes" : "no";
    case "url":
      return property.url ?? "";
    case "email":
      return property.email ?? "";
    case "phone_number":
      return property.phone_number ?? "";
    case "created_time":
      return formatLocalTime(property.created_time);
    case "created_by":
      return "";
    case "last_edited_time":
      return formatLocalTime(property.last_edited_time);
    case "last_edited_by":
      return "";
    case "people":
      return property.people
        .map((person) => ("name" in person ? person.name ?? "" : ""))
        .filter(Boolean)
        .join(", ");
    case "relation":
      return property.relation.length ? `${property.relation.length} linked` : "";
    case "files":
      return property.files.length ? `${property.files.length} file(s)` : "";
    case "formula":
      switch (property.formula.type) {
        case "string":
          return property.formula.string ?? "";
        case "number":
          return property.formula.number === null ? "" : String(property.formula.number);
        case "boolean":
          return property.formula.boolean === null ? "" : property.formula.boolean ? "yes" : "no";
        case "date":
          return property.formula.date
            ? `${formatDate(property.formula.date.start)}${property.formula.date.end ? ` → ${formatDate(property.formula.date.end)}` : ""}`
            : "";
        default:
          return "";
      }
    case "unique_id":
      return property.unique_id.prefix
        ? `${property.unique_id.prefix}-${property.unique_id.number}`
        : String(property.unique_id.number);
    case "rollup":
      switch (property.rollup.type) {
        case "number":
          return property.rollup.number === null ? "" : String(property.rollup.number);
        case "date":
          return property.rollup.date
            ? `${formatDate(property.rollup.date.start)}${property.rollup.date.end ? ` → ${formatDate(property.rollup.date.end)}` : ""}`
            : "";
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

function formatDate(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?/.exec(value);
  if (!match) return value;
  const [, date, hour, minute, second] = match;
  const hasTime = hour && (hour !== "00" || minute !== "00" || (second !== undefined && second !== "00"));
  return hasTime
    ? `${date} ${hour}:${minute}`
    : date ?? value;
}

function formatLocalTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fitCell(value: string, width: number): string {
  const chars = Array.from(value.replace(/\s+/g, " ").trim());
  if (chars.length <= width) return chars.join("").padEnd(width);
  if (width < 2) return chars.slice(0, width).join("");
  return `${chars.slice(0, width - 1).join("")}…`;
}
