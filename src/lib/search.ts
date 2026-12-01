/** Reads a text value from URL search params (numbers typed by hand are read as text). */
export function searchString(search: Record<string, unknown>, key: string): string | undefined {
  const value = search[key];
  if (typeof value === "string" && value.length > 0) return value;
  if (typeof value === "number") return String(value);
  return undefined;
}

export function pageHead(title: string, description: string) {
  const full = `${title} — PharmaTrack`;
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}
