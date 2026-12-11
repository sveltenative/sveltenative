import type { Area, Entry, Snapshot } from "./shared.ts";
import { staleScope } from "./shared.ts";

type Section = { title: string; ids: Array<string> };

function sections(
  area: Area,
  before: Snapshot | null,
  after: Snapshot,
): Array<Section> {
  const old = (id: string): Entry | undefined => before?.items[id];
  const ids = Object.keys(after.items);
  const changed = (
    isPicked: (now: Entry, was: Entry | undefined) => boolean,
  ): Array<string> =>
    ids.filter((id) => {
      const now = after.items[id];
      return now != null && isPicked(now, old(id));
    });
  return [
    {
      title: "Newly shipped by Chromium",
      ids: changed((now, was) => now.chromium && was?.chromium !== true),
    },
    {
      title: "Newly supported by the core",
      ids: changed(
        (now, was) => now.status === "supported" && was?.core !== true,
      ),
    },
    {
      title: "Regressions (the core lost support)",
      ids: changed(
        (now, was) => now.chromium && now.core !== true && was?.core === true,
      ),
    },
    {
      title: "Extra (the core has what Chromium doesn't ship)",
      ids: changed((now) => now.status === "extra"),
    },
    {
      title: "Extras removed",
      ids: changed(
        (now, was) => !now.chromium && now.core !== true && was?.core === true,
      ),
    },
    {
      title: "New gaps",
      ids: changed((now, was) => now.status === "gap" && was?.status !== "gap"),
    },
    {
      title: "Chromium and BCD disagree",
      ids: changed((now) => now.bcd != null && now.bcd !== now.chromium),
    },
    {
      title: "Shipped, but the core side is not probed",
      ids: changed((now) => now.status === "unprobed"),
    },
    {
      title: "Dropped from the universe",
      ids: Object.keys(before?.items ?? {}).filter(
        (id) => after.items[id] == null,
      ),
    },
    { title: "Stale scope entries", ids: staleScope(area, after) },
  ];
}

function counts(snapshot: Snapshot): Record<string, number> {
  const out: Record<string, number> = {};
  for (const entry of Object.values(snapshot.items))
    out[entry.status] = (out[entry.status] ?? 0) + 1;
  return out;
}

export function report(
  area: Area,
  before: Snapshot | null,
  after: Snapshot,
): string {
  const lines = [
    `## ${area}`,
    "",
    Object.entries(counts(after))
      .map(([status, count]) => `${status} ${count}`)
      .join(", "),
  ];
  const versions = Object.entries(after.versions)
    .filter(([name, version]) => before?.versions[name] !== version)
    .map(
      ([name, version]) =>
        `${name} ${before?.versions[name] ?? "new"} → ${version}`,
    );
  if (versions.length > 0) lines.push("", ...versions);
  for (const { title, ids } of sections(area, before, after))
    if (ids.length > 0)
      lines.push(
        "",
        `${title} (${ids.length}):`,
        ...ids.map((id) => `  ${id}`),
      );
  return lines.join("\n");
}
