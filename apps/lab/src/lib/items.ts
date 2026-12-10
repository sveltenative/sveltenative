export type Item = { id: number; name: string; score: number };
export type Order = "score" | "name";
export type Query = { id: number; text: string; order: Order };
export type Result = {
  id: number;
  count: number;
  items: Array<Item>;
  elapsed: number;
};

export const COUNT = 100_000;
const SYLLABLES = ["ka", "lo", "mi", "ra", "ne", "to", "su", "vi", "de", "po"];

export function generate(count: number): Array<Item> {
  const items: Array<Item> = [];
  let seed = 2_463_534_242;
  for (let id = 0; id < count; id++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    let name = "";
    let rest = seed;
    for (let part = 0; part < 4; part++) {
      name += SYLLABLES[rest % SYLLABLES.length] ?? "";
      rest = Math.floor(rest / SYLLABLES.length);
    }
    items.push({ id, name, score: seed % 10_000 });
  }
  return items;
}

function byName(a: Item, b: Item): number {
  if (a.name === b.name) return a.id - b.id;
  return a.name < b.name ? -1 : 1;
}

function byScore(a: Item, b: Item): number {
  return b.score - a.score || a.id - b.id;
}

export function search(items: Array<Item>, query: Query): Result {
  const start = performance.now();
  const needle = query.text.trim().toLowerCase();
  const matches =
    needle === ""
      ? [...items]
      : items.filter((item) => item.name.includes(needle));
  matches.sort(query.order === "name" ? byName : byScore);
  return {
    id: query.id,
    count: matches.length,
    items: matches.slice(0, 100),
    elapsed: Math.round(performance.now() - start),
  };
}
