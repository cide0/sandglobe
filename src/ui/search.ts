/**
 * Whether a material name matches what was typed in the palette's search box.
 * Every typed word must start one of the name's words, case ignored: "sea" finds
 * Seaweed spores, "glass" finds Glass and Molten glass, but "ice" does not find
 * Berry juice. An empty query matches everything.
 */
export function matchesSearch(name: string, query: string): boolean {
  const typed = words(query);
  if (typed.length === 0) return true;
  const own = words(name);
  return typed.every((t) => own.some((w) => w.startsWith(t)));
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}
