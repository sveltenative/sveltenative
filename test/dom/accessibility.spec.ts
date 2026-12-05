import type { Page } from "playwright/test";
import AxeBuilder from "@axe-core/playwright";
import process from "node:process";
import { expect, test } from "playwright/test";
import { openPage, pages } from "./catalog-page.ts";

const tags = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
  "best-practice",
];

const schemes = ["light", "dark"] as const;

const allowed: Array<{
  page: string;
  rule: string;
  target: RegExp;
  browser?: "chromium" | "webkit";
  reason: string;
}> = [
  {
    page: "icons",
    rule: "svg-img-alt",
    target: /^phosphor-\w+ › /,
    reason:
      "phosphor-svelte gives every icon role=img without a name, and the page shows the icons without labels.",
  },
  {
    page: "superforms",
    rule: "button-name",
    target: /(?:^| › )\.super-debug--copy$/,
    reason:
      "SuperDebug from sveltekit-superforms draws its copy button without a name.",
  },
  {
    page: "sn-swipe-actions",
    rule: "color-contrast",
    target: /\.sn-swipe\[data-edge="leading"\] > button/,
    reason:
      "The page tints its Flag action orange like Mail, and swipe actions draw their labels in white on the tint as iOS does.",
  },
  {
    page: "color-and-style",
    rule: "color-contrast",
    target: /^(?:faded-and-blurred|color-effects) › /,
    reason:
      "The page fades, blurs, brightens, tints, and blends this text to show those effects.",
  },
  {
    page: "accessibility",
    rule: "nested-interactive",
    target: /^rating › /,
    reason:
      "The rating slider's star buttons stay clickable but are hidden from assistive technology and out of the tab order, as iOS's accessibility representation does. axe still counts them as focusable.",
  },
];

type Finding = { rule: string; target: string; states: Array<string> };

const presentable = "dialog.sn-dialog, [popover]";

test.use({ baseURL: process.env.SN_CATALOG_URL });

async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    await Promise.allSettled(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map(async (animation) => animation.finished),
    );
  });
}

async function setTextSize(page: Page, percent: number): Promise<void> {
  await page.evaluate((size) => {
    document.documentElement.style.fontSize = `${String(size)}%`;
    dispatchEvent(new Event("resize"));
  }, percent);
  await settle(page);
}

async function axe(
  page: Page,
  scope?: string,
): Promise<Array<{ rule: string; target: string }>> {
  const builder = new AxeBuilder({ page }).withTags(tags);
  const results = await (
    scope == null ? builder : builder.include(scope)
  ).analyze();
  const found = results.violations.flatMap((violation) =>
    violation.nodes.map((node) => ({
      rule: violation.id,
      target: node.target.map(String).join(" "),
    })),
  );
  const owners = await page.evaluate(
    (selectors) =>
      selectors.map(
        (selector) =>
          document
            .querySelector(selector)
            ?.closest<HTMLElement>("[data-testid]")?.dataset.testid ?? null,
      ),
    found.map(({ target }) => target),
  );
  return found.map(({ rule, target }, index) => {
    const owner = owners[index] ?? null;
    return { rule, target: owner == null ? target : `${owner} › ${target}` };
  });
}

type Offender = {
  name: string;
  testid: string | null;
  part: string | null;
  problem: string;
};

function describe({ name, testid, part, problem }: Offender): string {
  if (testid != null) return `${name}[data-testid="${testid}"] ${problem}`;
  return `${name}${part == null ? "" : `.${part}`} ${problem}`;
}

async function scrollers(page: Page): Promise<Array<Offender>> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found: Array<Offender> = [];
    if (document.documentElement.scrollWidth > width + 1)
      found.push({
        name: "html",
        testid: null,
        part: null,
        problem: `scrolls sideways to ${String(document.documentElement.scrollWidth)}px`,
      });
    const scrolling = new Set(["auto", "scroll"]);
    for (const element of document.querySelectorAll<HTMLElement>("body *")) {
      const style = getComputedStyle(element);
      const isScrolling =
        scrolling.has(style.overflowX) && scrolling.has(style.overflowY);
      const isOverflowing =
        element.scrollWidth > element.clientWidth + 1 &&
        element.scrollHeight > element.clientHeight + 1;
      const isDataTable =
        element.children.length === 1 &&
        element.firstElementChild?.localName === "table";
      if (
        isScrolling &&
        isOverflowing &&
        !isDataTable &&
        element.checkVisibility()
      )
        found.push({
          name: element.localName,
          testid: element.dataset.testid ?? null,
          part:
            [...element.classList].find((name) => name.startsWith("sn-")) ??
            null,
          problem: "scrolls in two directions",
        });
    }
    return found;
  });
}

async function runOff(page: Page): Promise<Array<Offender>> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const scrolling = new Set(["auto", "scroll"]);
    const found: Array<Offender> = [];
    function isInside(element: Element): boolean {
      for (
        let ancestor: Element | null = element;
        ancestor != null && ancestor !== document.body;
        ancestor = ancestor.parentElement
      ) {
        if (ancestor.classList.contains("sn-visually-hidden")) return true;
        const style = getComputedStyle(ancestor);
        if (style.overflowX === "visible") continue;
        if (scrolling.has(style.overflowX)) return true;
        const box = ancestor.getBoundingClientRect();
        if (box.right < width - 1 && box.left > 1) return true;
      }
      return false;
    }
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    const range = document.createRange();
    while (walker.nextNode() != null) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      const text = node.textContent?.trim() ?? "";
      const isShown =
        parent?.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        }) ?? false;
      if (parent == null || text === "" || !isShown) continue;
      range.selectNodeContents(node);
      const isOut = [...range.getClientRects()].some(
        (box) => box.width > 0 && (box.right > width + 1 || box.left < -1),
      );
      if (isOut && !isInside(parent))
        found.push({
          name: parent.localName,
          testid: parent.dataset.testid ?? null,
          part:
            [...parent.classList].find((name) => name.startsWith("sn-")) ??
            null,
          problem: `"${text.slice(0, 40)}" runs off screen`,
        });
    }
    return found;
  });
}

async function lostText(
  page: Page,
  rule: string,
): Promise<Array<{ rule: string; target: string }>> {
  const found = [...(await scrollers(page)), ...(await runOff(page))];
  return found.map((offender) => ({ rule, target: describe(offender) }));
}

async function present(page: Page, index: number): Promise<Array<number>> {
  const chain = await page.evaluate(
    ([selector, wanted]) => {
      const all = [...document.querySelectorAll(selector)];
      const target = all[wanted];
      if (target == null) return [];
      const opened: Array<number> = [];
      for (const [position, element] of all.entries())
        if (element.contains(target)) opened.push(position);
      return opened;
    },
    [presentable, index] as const,
  );
  for (const position of chain) {
    await page.evaluate(
      ([selector, wanted]) => {
        const element = document.querySelectorAll(selector)[wanted];
        if (element instanceof HTMLDialogElement) {
          if (!element.open) element.show();
        } else if (
          element instanceof HTMLElement &&
          !element.matches(":popover-open")
        )
          element.showPopover();
      },
      [presentable, position] as const,
    );
    await settle(page);
  }
  return chain;
}

async function dismiss(page: Page, chain: Array<number>): Promise<void> {
  await page.evaluate(
    ([selector, positions]) => {
      const all = [...document.querySelectorAll(selector)];
      for (const position of positions.toReversed()) {
        const element = all[position];
        if (element instanceof HTMLDialogElement) element.close();
        else if (
          element instanceof HTMLElement &&
          element.matches(":popover-open")
        )
          element.hidePopover();
      }
    },
    [presentable, chain] as const,
  );
  await settle(page);
}

async function disclose(page: Page): Promise<number> {
  const count = await page.evaluate(() => {
    let opened = 0;
    for (const details of document.querySelectorAll("details:not([open])")) {
      if (details instanceof HTMLDetailsElement) details.open = true;
      opened += 1;
    }
    for (const control of document.querySelectorAll(
      '[aria-expanded="false"]:not([aria-haspopup])',
    )) {
      if (!(control instanceof HTMLElement && control.checkVisibility())) {
        continue;
      }

      control.click();
      opened += 1;
    }
    return opened;
  });
  await settle(page);
  return count;
}

function isAllowed(
  entry: (typeof allowed)[number],
  finding: { rule: string; target: string },
): boolean {
  return entry.rule === finding.rule && entry.target.test(finding.target);
}

for (const key of pages) {
  test(`the ${key} page passes axe in both schemes at 100% and 200% text and reflows at 320 px`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(180_000);
    const findings: Array<Finding> = [];
    const record = (
      state: string,
      found: Array<{ rule: string; target: string }>,
    ): void => {
      for (const { rule, target } of found) {
        const known = findings.find(
          (finding) => finding.rule === rule && finding.target === target,
        );
        if (known == null) findings.push({ rule, target, states: [state] });
        else if (!known.states.includes(state)) known.states.push(state);
      }
    };
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await openPage(page, key);
    for (const size of [100, 200]) {
      await setTextSize(page, size);
      for (const scheme of schemes) {
        await page.emulateMedia({ colorScheme: scheme });
        await settle(page);
        record(`${scheme} ${String(size)}%`, await axe(page));
      }
    }
    record("200%", await lostText(page, "resize-text"));
    const opened = await disclose(page);
    if (opened > 0)
      for (const scheme of schemes) {
        await page.emulateMedia({ colorScheme: scheme });
        await settle(page);
        record(`${scheme} 200% disclosed`, await axe(page));
      }
    const count = await page.locator(presentable).count();
    for (let index = 0; index < count; index += 1) {
      const chain = await present(page, index);
      if (chain.length === 0) continue;
      for (const scheme of schemes) {
        await page.emulateMedia({ colorScheme: scheme });
        await settle(page);
        record(
          `${scheme} 200% presenting #${String(index)}`,
          await axe(
            page,
            ":is(dialog.sn-dialog[open], [popover]:popover-open)",
          ),
        );
      }
      await dismiss(page, chain);
    }
    await setTextSize(page, 100);
    await page.setViewportSize({ width: 320, height: 640 });
    await settle(page);
    record("320px", await lostText(page, "reflow"));
    const entries = allowed.filter(
      (entry) =>
        entry.page === key &&
        (entry.browser == null || entry.browser === browserName),
    );
    await test
      .info()
      .attach("findings", {
        body: JSON.stringify(findings),
        contentType: "application/json",
      });
    expect(
      findings.filter((finding) =>
        entries.every((entry) => !isAllowed(entry, finding)),
      ),
    ).toEqual([]);
    expect(
      entries
        .filter((entry) =>
          findings.every((finding) => !isAllowed(entry, finding)),
        )
        .map((entry) => `${entry.rule}: ${entry.reason}`),
      "these allowed entries no longer occur, so remove them",
    ).toEqual([]);
  });
}
