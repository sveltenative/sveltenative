import opentype from "opentype.js";

const RANGES: Array<[number, number]> = [
  [0x21, 0x7e],
  [0xa1, 0x1_7f],
  [0x20_10, 0x20_27],
  [0x22_12, 0x22_12],
  [0x3_91, 0x3_c9],
  [0x21_90, 0x21_93],
  [0x25_a0, 0x25_ff],
  [0x26_05, 0x26_06],
  [0x5_d0, 0x5_ea],
  [0x6_21, 0x6_4a],
  [0x4e_00, 0x4e_0f],
];

function glyph(
  name: string,
  unicode: number,
  isBlank: boolean,
): opentype.Glyph {
  const path = new opentype.Path();
  if (!isBlank) {
    path.moveTo(0, -200);
    path.lineTo(1000, -200);
    path.lineTo(1000, 800);
    path.lineTo(0, 800);
    path.close();
  }
  return new opentype.Glyph({ name, unicode, advanceWidth: 1000, path });
}

export function ahem(): ArrayBuffer {
  const glyphs = [
    new opentype.Glyph({
      name: ".notdef",
      advanceWidth: 1000,
      path: new opentype.Path(),
    }),
    glyph("space", 0x20, true),
    glyph("nbsp", 0xa0, true),
  ];
  for (const [first, last] of RANGES) {
    for (let code = first; code <= last; code++)
      glyphs.push(glyph(`u${code.toString(16)}`, code, false));
  }
  const font = new opentype.Font({
    familyName: "Ahem",
    styleName: "Regular",
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });
  return font.toArrayBuffer();
}
