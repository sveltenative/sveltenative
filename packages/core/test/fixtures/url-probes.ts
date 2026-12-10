import type { URLSearchParams as OwnParams, URL as OwnURL } from "#web/url/url";

type Constructors = { URL: typeof OwnURL; URLSearchParams: typeof OwnParams };

export const urlProbes: Record<string, (web: Constructors) => unknown> = {
  setters(web) {
    const cases: Array<[string, string, string]> = [
      ["mailto:me@example.net", "protocol", "http"],
      ["ssh://me@example.net", "protocol", "https"],
      ["nonsense:///test", "protocol", "https"],
      ["http://test/", "protocol", "h\r\ntt\tps"],
      ["http://test/", "protocol", "wss:extra"],
      ["https://example.net/", "protocol", "foo"],
      ["file:///test", "protocol", "https"],
      ["file://y/", "host", "x:123"],
      ["file://y/", "hostname", "x:123"],
      ["file://y/", "host", "loc%41lhost"],
      ["http://a/", "host", "%5B::1]:81"],
      ["http://a/", "hostname", "b:80"],
      ["http://a/", "port", "8080x"],
      ["http://a/", "username", "a'b|c"],
      ["foo://a/", "pathname", "x|y'"],
      ["https://example.net?lang=en-US#nav", "search", "?"],
      ["a:/", "search", "\t\n\r'x=1"],
      ["foo:bar ?y", "search", ""],
      ["foo:bar #x", "hash", ""],
      ["http://a/#x", "hash", "#"],
    ];
    return cases.map(([href, attribute, value]) => {
      const url = new web.URL(href);
      const params = url.searchParams;
      Reflect.set(url, attribute, value);
      return [
        url.href,
        url.origin,
        url.protocol,
        url.username,
        url.password,
        url.host,
        url.hostname,
        url.port,
        url.pathname,
        url.search,
        url.hash,
        [...params],
        params.toString(),
      ];
    });
  },

  errors(web) {
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        return (error as Error).name;
      }
    };
    const url = new web.URL("http://a/");
    return [
      attempt(() => new web.URL("nope")),
      attempt(() => new web.URL("/x", "nope")),
      attempt(() => {
        url.href = "nope";
        return url.href;
      }),
      web.URL.canParse("/x", "http://a/"),
      web.URL.canParse("/x"),
      web.URL.parse("x", "http://a/b/c")?.href,
      web.URL.parse("x"),
      new web.URL("http://a/b").toString(),
      JSON.stringify({ url: new web.URL("http://a/b") }),
      Object.prototype.toString.call(url),
      Object.prototype.toString.call(url.searchParams),
    ];
  },

  origins(web) {
    return [
      "http://a:80/",
      "https://a:8443/",
      "file:///x",
      "blob:https://a/x",
      "blob:file:///x",
      "blob:ws://a/x",
      "blob:wss://a:1/x",
      "blob:ftp://a/x",
      "blob:blob:https://a/x",
      "blob:foo:x",
      "foo://a/",
      "data:text/plain,x",
      "ws://a/",
    ].map((href) => new web.URL(href).origin);
  },

  searchParams(web) {
    const url = new web.URL("http://a/?b=2&a=1&b=1&c");
    const params = url.searchParams;
    const steps: Array<unknown> = [[...params], params.size];
    params.append("d", "x y+z&é");
    const appended = url.search;
    params.set("b", "3");
    const replaced = url.search;
    params.sort();
    const sorted = url.search;
    params.delete("a");
    params.delete("b", "nope");
    steps.push(
      appended,
      replaced,
      sorted,
      url.search,
      params.has("b"),
      params.has("b", "3"),
      params.get("c"),
      params.get("none"),
      params.getAll("b"),
    );
    url.search = "?q=1";
    steps.push([...params]);
    url.href = "http://b/?r=2";
    steps.push([...params]);
    for (const key of params.keys()) params.delete(key);
    steps.push(url.href);
    const seen: Array<unknown> = [];
    new web.URLSearchParams("x=1&y=2").forEach(
      (value: string, name: string, parent: OwnParams) => {
        seen.push([name, value, parent.size]);
      },
    );
    steps.push(seen);
    return steps;
  },

  searchParamsInit(web) {
    const from = (init: unknown): Array<[string, string]> => [
      ...new web.URLSearchParams(init),
    ];
    const attempt = (run: () => unknown): unknown => {
      try {
        return run();
      } catch (error) {
        return (error as Error).name;
      }
    };
    return [
      from("?a=1&a=2&&b=%20+%zz&=c&d"),
      from([
        ["a", "1"],
        ["b", "2"],
      ]),
      from({ a: "1", b: "2" }),
      from(new web.URLSearchParams("x=1")),
      from(new Map([["m", "1"]])),
      from("a=\u{D800}&\u{DC00}=b"),
      attempt(() => from([["a"]])),
      new web.URLSearchParams({ "a b": "c&d", é: "~*" }).toString(),
      [...new web.URLSearchParams("a=1&b=2")],
      [...new web.URLSearchParams("a=1&b=2").values()],
      new web.URLSearchParams("z=1&a=2&Z=3&ä=4&a=5").toString(),
    ];
  },

  shape(web) {
    const names = (target: object): Array<string> =>
      Reflect.ownKeys(target)
        .map(String)
        .toSorted((left, right) => (left < right ? -1 : Number(left > right)));
    const params = new web.URLSearchParams("a=1");
    const iterator = params.entries();
    const iteratorPrototype = Object.getPrototypeOf(iterator) as object;
    return [
      names(web.URL.prototype),
      names(web.URLSearchParams.prototype),
      names(iteratorPrototype),
      Object.prototype.toString.call(iterator),
      iterator[Symbol.iterator]() === iterator,
      web.URLSearchParams.prototype[Symbol.iterator] ===
        web.URLSearchParams.prototype.entries,
      iterator.next(),
      iterator.next(),
      typeof Object.getOwnPropertyDescriptor(web.URL.prototype, "href")?.set,
    ];
  },

  brokenProtocols(web) {
    const cases: Array<[string, string]> = [
      ["ssh://me@example.net", "file"],
      ["ssh://me:pw@example.net:22/a?b#c", "file"],
      ["foo://a%zz:8/p?q#f", "http"],
      ["foo://u:p@a%zz/", "https"],
      ["foo://a%zz", "ws"],
      ["foo:x%zz/y?q#f", "https"],
      ["foo://h:8/p", "file"],
      ["foo://u@h/p", "file"],
      ["foo:", "http"],
      ["foo://", "http"],
    ];
    return cases.map(([href, protocol]) => {
      const url = new web.URL(href);
      const params = url.searchParams;
      url.protocol = protocol;
      const broken = [
        url.href,
        url.origin,
        url.protocol,
        url.username,
        url.host,
        url.hostname,
        url.port,
        url.pathname,
        url.search,
        url.hash,
        [...params],
        url.toString(),
      ];
      url.pathname = "/z";
      url.search = "?s";
      url.hash = "q";
      url.host = "other";
      url.protocol = "ftp";
      return [broken, url.href, url.protocol, url.host];
    });
  },
};
