import type { AXNode } from "@sveltenative/core/a11y";
import type { CDPSession } from "playwright-core";
import { render } from "@sveltenative/core/headless";
import { afterAll, describe, expect, it } from "vitest";
import { fixtures } from "#fixtures";
import { startOracle, VIEWPORT } from "./harness.ts";

type Value = { type: string; value?: unknown };
type ChromiumNode = {
  nodeId: string;
  ignored: boolean;
  role?: Value;
  name?: Value;
  description?: Value;
  value?: Value;
  properties?: Array<{ name: string; value: Value }>;
  childIds?: Array<string>;
  backendDOMNodeId?: number;
};
type DomNode = {
  backendNodeId: number;
  nodeName: string;
  children?: Array<DomNode>;
  shadowRoots?: Array<DomNode>;
  contentDocument?: DomNode;
};
type Snapshot = { tree: Array<string>; order: Array<string> };

const STATES = [
  "checked",
  "pressed",
  "expanded",
  "selected",
  "disabled",
  "readonly",
  "required",
  "invalid",
  "busy",
  "modal",
  "multiselectable",
  "atomic",
  "live",
  "focusable",
  "level",
  "haspopup",
  "valuemin",
  "valuemax",
  "valuenow",
] as const;
const KEEP_FALSE = new Set(["checked", "pressed", "expanded", "selected"]);
const RANGES = new Set(["slider", "progressbar", "meter", "scrollbar"]);
const UNVALUED = new Set(["spinbutton", ...RANGES]);
const MAX_TABS = 200;
const FLATTENED = new Set(["subscript", "superscript"]);

const oracle = await startOracle();
const cdp: CDPSession = await oracle.page.context().newCDPSession(oracle.page);

afterAll(async () => {
  await oracle.close();
});

function format(value: unknown): string {
  return typeof value === "number"
    ? String(Math.round(value * 1000) / 1000)
    : JSON.stringify(value);
}

function line(
  depth: number,
  role: string,
  name: string,
  description: string,
  value: string,
  states: Map<string, unknown>,
): string {
  let out = `${"  ".repeat(depth)}${role} ${JSON.stringify(name)}`;
  if (description !== "") out += ` description=${JSON.stringify(description)}`;
  if (value !== "" && !UNVALUED.has(role))
    out += ` value=${JSON.stringify(value)}`;
  for (const key of STATES) {
    const state = states.get(key);
    if (state == null || (state === false && !KEEP_FALSE.has(key))) continue;
    if (key === "invalid" && state === "false") continue;
    out += ` ${key}=${format(state)}`;
  }
  return out;
}

function shadowDom(node: DomNode, isShadow: boolean, out: Set<number>): void {
  if (isShadow) out.add(node.backendNodeId);
  const children = node.children ?? [];
  const roots = node.shadowRoots ?? [];
  for (const child of children) shadowDom(child, isShadow, out);
  for (const root of roots) shadowDom(root, true, out);
}

function bodyOf(node: DomNode): DomNode | null {
  if (node.nodeName === "BODY") return node;
  const children = node.children ?? [];
  for (const child of children) {
    const found = bodyOf(child);
    if (found != null) return found;
  }
  return null;
}

function chromiumStates(
  node: ChromiumNode,
  role: string,
): Map<string, unknown> {
  const states = new Map<string, unknown>();
  const properties = node.properties ?? [];
  for (const property of properties) {
    const key = property.name === "hasPopup" ? "haspopup" : property.name;
    const { value } = property.value;
    states.set(
      key,
      key === "busy" && typeof value === "number" ? value !== 0 : value,
    );
  }
  const value = node.value?.value;
  if (RANGES.has(role)) {
    if (typeof value === "number") states.set("valuenow", value);
  } else {
    states.delete("valuemin");
    states.delete("valuemax");
  }
  return states;
}

type Chromium = {
  nodes: Map<string, ChromiumNode>;
  shadow: Set<number>;
  body: number;
};

function isPrinted(
  node: ChromiumNode,
  role: string,
  chromium: Chromium,
): boolean {
  const dom = node.backendDOMNodeId ?? -1;
  const isShadow = role !== "MenuListPopup" && chromium.shadow.has(dom);
  return (
    !node.ignored && !isShadow && dom !== chromium.body && !FLATTENED.has(role)
  );
}

function chromiumLines(
  chromium: Chromium,
  id: string,
  depth: number,
  out: Array<string>,
): void {
  const node = chromium.nodes.get(id);
  if (node == null) return;
  const role = String(node.role?.value ?? "");
  if (role === "InlineTextBox" || role === "ListMarker") return;
  let next = depth;
  if (isPrinted(node, role, chromium)) {
    const value = node.value?.value;
    out.push(
      line(
        depth,
        role,
        String(node.name?.value ?? ""),
        String(node.description?.value ?? ""),
        typeof value === "string" ? value : "",
        chromiumStates(node, role),
      ),
    );
    next = depth + 1;
  }
  const children = node.childIds ?? [];
  for (const child of children) chromiumLines(chromium, child, next, out);
}

async function chromiumTree(): Promise<Array<string>> {
  const { root } = (await cdp.send("DOM.getDocument", {
    depth: -1,
    pierce: true,
  })) as { root: DomNode };
  const shadow = new Set<number>();
  shadowDom(root, false, shadow);
  const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as {
    nodes: Array<ChromiumNode>;
  };
  const chromium: Chromium = {
    nodes: new Map(nodes.map((node) => [node.nodeId, node])),
    shadow,
    body: bodyOf(root)?.backendNodeId ?? -1,
  };
  const tree: Array<string> = [];
  const first = nodes[0];
  if (first != null) chromiumLines(chromium, first.nodeId, 0, tree);
  return tree;
}

async function chromiumOrder(): Promise<Array<string>> {
  const order: Array<string> = [];
  await oracle.page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  for (let step = 0; step < MAX_TABS; step++) {
    await oracle.page.keyboard.press("Tab");
    const focused = await oracle.page.evaluate(() => {
      const all = [...document.body.querySelectorAll("*")];
      const active = document.activeElement;
      return active == null || active === document.body
        ? null
        : `${all.indexOf(active)} <${active.localName}>`;
    });
    if (focused == null || order.includes(focused)) break;
    order.push(focused);
  }
  return order;
}

async function chromiumSnapshot(name: string): Promise<Snapshot> {
  await oracle.open(name);
  const tree = await chromiumTree();
  return { tree, order: await chromiumOrder() };
}

function coreLines(node: AXNode, depth: number, out: Array<string>): void {
  const states = new Map<string, unknown>();
  for (const key of STATES) states.set(key, node[key]);
  if (!RANGES.has(node.role)) {
    states.delete("valuemin");
    states.delete("valuemax");
    states.delete("valuenow");
  }
  out.push(
    line(
      depth,
      node.role,
      node.name ?? "",
      node.description ?? "",
      node.value ?? "",
      states,
    ),
  );
  const children = node.children ?? [];
  for (const child of children) coreLines(child, depth + 1, out);
}

async function coreSnapshot(name: string): Promise<Snapshot> {
  const component = fixtures.get(name);
  if (component == null) throw new Error(`unknown fixture ${name}`);
  const app = render(component, { viewport: VIEWPORT });
  const tree: Array<string> = [];
  const root = app.a11y();
  coreLines(root, 0, tree);
  const all = [...app.elements()];
  const order = app
    .focusOrder()
    .map((element) => `${all.indexOf(element)} <${element.tag}>`);
  await app.destroy();
  return { tree, order };
}

describe("chromium accessibility oracle", () => {
  for (const name of fixtures.keys()) {
    it(name, async () => {
      const expected = await chromiumSnapshot(name);
      const actual = await coreSnapshot(name);
      expect(actual.tree.join("\n")).toBe(expected.tree.join("\n"));
      expect(actual.order).toEqual(expected.order);
    });
  }
});
