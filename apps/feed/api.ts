import type { Plugin } from "vite";
import { Buffer } from "node:buffer";
import { crc32, deflateSync } from "node:zlib";

export type Post = {
  id: number;
  author: { name: string; handle: string; avatar: string };
  time: string;
  text: string;
  image: { src: string; width: number; height: number; alt: string } | null;
  likes: number;
  replies: number;
};

export const PAGE_SIZE = 20;
export const PAGES = 50;
const EPOCH = Date.UTC(2026, 11, 1, 12);
const AVATARS = 24;
const PHOTOS = 40;

const FIRST = [
  "Ada",
  "Ben",
  "Cleo",
  "Dev",
  "Eli",
  "Fay",
  "Gus",
  "Hana",
  "Ivo",
  "June",
  "Kai",
  "Lena",
  "Milo",
  "Nia",
  "Omar",
  "Pia",
  "Quinn",
  "Rosa",
  "Sami",
  "Tess",
  "Uma",
  "Vic",
  "Wren",
  "Yara",
];
const LAST = [
  "Park",
  "Okafor",
  "Silva",
  "Nakamura",
  "Haddad",
  "Novak",
  "Reyes",
  "Lund",
  "Costa",
  "Ibrahim",
  "Moreau",
  "Kowalski",
];
const WORDS =
  "the morning light over the harbor made the whole street glow and we walked to the market for bread coffee and fresh figs before the rain came back the new trail opens next week with views across the valley i finally finished the bookshelf after three weekends of sanding and staining it looks great in the hallway our team shipped the release today after a long sprint thanks everyone for the late nights tried a new recipe for lemon pasta with garlic and herbs simple and quick the train was late again but the sunset from the platform almost made up for it".split(
    " ",
  );
const SCENES = [
  "Harbor at dawn",
  "Valley trail",
  "Market stall",
  "City rooftops",
  "Garden path",
  "Lake at dusk",
];

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function pick<T>(items: ReadonlyArray<T>, next: () => number): T {
  return items[Math.floor(next() * items.length)] as T;
}

function sentence(next: () => number): string {
  const length = 6 + Math.floor(next() * 30);
  const start = Math.floor(next() * (WORDS.length - length));
  const text = WORDS.slice(start, start + length).join(" ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

function photoSize(index: number): readonly [number, number] {
  return (
    (
      [
        [640, 480],
        [480, 640],
        [640, 640],
        [640, 360],
      ] as const
    )[index % 4] ?? [640, 480]
  );
}

export function post(id: number): Post {
  const next = random(id * 7919 + 1);
  const first = pick(FIRST, next);
  const last = pick(LAST, next);
  const hasImage = next() < 0.45;
  const photo = Math.floor(next() * PHOTOS);
  const [width, height] = photoSize(photo);
  return {
    id,
    author: {
      name: `${first} ${last}`,
      handle: `@${first.toLowerCase()}${last.toLowerCase().slice(0, 3)}`,
      avatar: `/images/avatar-${(FIRST.indexOf(first) + LAST.indexOf(last)) % AVATARS}.png`,
    },
    time: new Date(EPOCH - id * 37 * 60_000).toISOString(),
    text: Array.from({ length: 1 + Math.floor(next() * 3) }, () =>
      sentence(next),
    ).join(" "),
    image: hasImage
      ? {
          src: `/images/photo-${photo}.png`,
          width,
          height,
          alt: pick(SCENES, next),
        }
      : null,
    likes: Math.floor(next() ** 3 * 500),
    replies: Math.floor(next() ** 3 * 60),
  };
}

export function page(index: number): {
  posts: Array<Post>;
  next: number | null;
} {
  const posts = Array.from({ length: PAGE_SIZE }, (_, offset) =>
    post(index * PAGE_SIZE + offset),
  );
  return { posts, next: index + 1 < PAGES ? index + 1 : null };
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(
  width: number,
  height: number,
  pixel: (x: number, y: number) => [number, number, number],
): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      raw[row + 1 + x * 3] = r;
      raw[row + 2 + x * 3] = g;
      raw[row + 3 + x * 3] = b;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function hue(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

function avatar(index: number): Buffer {
  const base = (index * 47) % 360;
  return png(128, 128, (x, y) => {
    const d = Math.hypot(x - 64, y - 52);
    if (d < 24 || Math.hypot(x - 64, y - 128) < 50)
      return hue(base, 0.35, 0.92);
    return hue(base, 0.55, 0.45 + (y / 128) * 0.1);
  });
}

function photo(index: number): Buffer {
  const [width, height] = photoSize(index);
  const next = random(index + 99);
  const sky = 180 + next() * 60;
  const ground = 80 + next() * 80;
  const sun = {
    x: next() * width,
    y: height * (0.15 + next() * 0.25),
    r: 20 + next() * 40,
  };
  const hills = Array.from({ length: 3 }, (_, layer) => ({
    phase: next() * Math.PI * 2,
    amplitude: 20 + next() * 40,
    base: height * (0.55 + layer * 0.12),
    lightness: 0.45 - layer * 0.1,
  }));
  return png(width, height, (x, y) => {
    for (let layer = hills.length - 1; layer >= 0; layer--) {
      const hill = hills[layer];
      if (
        hill != null &&
        y > hill.base + Math.sin(x / 90 + hill.phase) * hill.amplitude
      )
        return hue(ground + layer * 8, 0.45, hill.lightness);
    }
    if (Math.hypot(x - sun.x, y - sun.y) < sun.r) return hue(45, 0.9, 0.7);
    return hue(sky, 0.6, 0.55 + (y / height) * 0.3);
  });
}

const cache = new Map<string, Buffer>();

export function image(name: string): Buffer | null {
  const match = /^(avatar|photo)-(\d+)\.png$/.exec(name);
  if (match == null) return null;
  const [, kind, number] = match;
  const index = Number(number);
  if (index >= (kind === "avatar" ? AVATARS : PHOTOS)) return null;
  const cached = cache.get(name);
  if (cached != null) return cached;
  const made = kind === "avatar" ? avatar(index) : photo(index);
  cache.set(name, made);
  return made;
}

export function api(): Plugin {
  return {
    name: "feed-api",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        const pageMatch = /^\/api\/posts\/(\d+)\.json$/.exec(url.pathname);
        if (pageMatch != null && Number(pageMatch[1]) < PAGES) {
          response.setHeader("content-type", "application/json");
          response.end(JSON.stringify(page(Number(pageMatch[1]))));
          return;
        }
        const imageMatch = /^\/images\/([\w-]+\.png)$/.exec(url.pathname);
        const bytes = imageMatch == null ? null : image(imageMatch[1] ?? "");
        if (bytes != null) {
          response.setHeader("content-type", "image/png");
          response.setHeader(
            "cache-control",
            "public, max-age=31536000, immutable",
          );
          response.end(bytes);
          return;
        }
        next();
      });
    },
    generateBundle() {
      for (let index = 0; index < PAGES; index++)
        this.emitFile({
          type: "asset",
          fileName: `api/posts/${index}.json`,
          source: JSON.stringify(page(index)),
        });
      for (const [kind, count] of [
        ["avatar", AVATARS],
        ["photo", PHOTOS],
      ] as const) {
        for (let index = 0; index < count; index++) {
          const name = `${kind}-${index}.png`;
          const bytes = image(name);
          if (bytes != null)
            this.emitFile({
              type: "asset",
              fileName: `images/${name}`,
              source: bytes,
            });
        }
      }
    },
  };
}
