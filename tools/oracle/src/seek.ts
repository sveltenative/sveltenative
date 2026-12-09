const NUMBER = /-?\d*\.?\d+(?:e[+-]?\d+)?/gi;

function isClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(0.02, Math.abs(a) * 0.005);
}

function isEquivalent(want: string, got: string): boolean {
  if (want === got) return true;
  if (want.replaceAll(NUMBER, "#") !== got.replaceAll(NUMBER, "#"))
    return false;
  const wanted = want.match(NUMBER) ?? [];
  const found = got.match(NUMBER) ?? [];
  return wanted.every((value, index) =>
    isClose(Number(value), Number(found[index])),
  );
}

export function seekDifferences(
  expected: Array<Record<string, string>>,
  actual: Array<Record<string, string>>,
): Array<string> {
  const out: Array<string> = [];
  if (expected.length !== actual.length)
    out.push(
      `element count: chromium ${expected.length}, core ${actual.length}`,
    );
  for (const [index, want] of expected.entries()) {
    const got = actual[index] ?? {};
    for (const [property, value] of Object.entries(want)) {
      const found = got[property] ?? "(missing)";
      if (!isEquivalent(value, found))
        out.push(`#${index} ${property}: chromium ${value}; core ${found}`);
    }
  }
  return out;
}
