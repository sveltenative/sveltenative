type IntlApi = {
  name: string;
  pkg: string;
  scope: "constructor" | "function";
  hasData: boolean;
  after: Array<string>;
  triggers: Array<readonly ["Number" | "Date", string]>;
};

export const INTL_SCRIPT = "/intl.js";

export const INTL_APIS: Array<IntlApi> = [
  {
    name: "Locale",
    pkg: "intl-locale",
    scope: "constructor",
    hasData: false,
    after: [],
    triggers: [],
  },
  {
    name: "PluralRules",
    pkg: "intl-pluralrules",
    scope: "constructor",
    hasData: true,
    after: ["Locale"],
    triggers: [],
  },
  {
    name: "NumberFormat",
    pkg: "intl-numberformat",
    scope: "constructor",
    hasData: true,
    after: ["Locale", "PluralRules"],
    triggers: [["Number", "toLocaleString"]],
  },
  {
    name: "DateTimeFormat",
    pkg: "intl-datetimeformat",
    scope: "constructor",
    hasData: true,
    after: ["Locale"],
    triggers: [
      ["Date", "toLocaleString"],
      ["Date", "toLocaleDateString"],
      ["Date", "toLocaleTimeString"],
    ],
  },
  {
    name: "RelativeTimeFormat",
    pkg: "intl-relativetimeformat",
    scope: "constructor",
    hasData: true,
    after: ["Locale", "PluralRules", "NumberFormat"],
    triggers: [],
  },
  {
    name: "ListFormat",
    pkg: "intl-listformat",
    scope: "constructor",
    hasData: true,
    after: ["Locale"],
    triggers: [],
  },
  {
    name: "DisplayNames",
    pkg: "intl-displaynames",
    scope: "constructor",
    hasData: true,
    after: ["Locale"],
    triggers: [],
  },
  {
    name: "Segmenter",
    pkg: "intl-segmenter",
    scope: "constructor",
    hasData: false,
    after: ["Locale"],
    triggers: [],
  },
  {
    name: "DurationFormat",
    pkg: "intl-durationformat",
    scope: "constructor",
    hasData: false,
    after: ["Locale", "PluralRules", "NumberFormat", "ListFormat"],
    triggers: [],
  },
  {
    name: "supportedValuesOf",
    pkg: "intl-enumerator",
    scope: "function",
    hasData: false,
    after: [],
    triggers: [],
  },
];
