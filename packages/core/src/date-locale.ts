import type { Host } from "./host.ts";

export type DateFormats = {
  date: string;
  time: string;
  timeWithSeconds: string;
  dateTime: string;
  dateTimeWithSeconds: string;
  mediumDate: string;
  mediumDateTime: string;
  month: string;
  months: Array<string>;
  shortMonths: Array<string>;
  standaloneMonths: Array<string>;
  shortStandaloneMonths: Array<string>;
  periods: Array<string>;
  digits: Array<string>;
  decimal: string;
  isRtl: boolean;
};

export type DateLocale = DateFormats & { week: string };

const WEEKS: Record<string, string> = {
  af: "Week $2, $1",
  am: "ሳምንት $2፣ $1",
  ar: "الأسبوع $2، $1",
  as: "সপ্তাহ $2, $1",
  az: "$2 həftə, $1",
  be: "Тыдзень $2, $1",
  bg: "Седмица $2, $1 г.",
  bn: "$2 সপ্তাহ, $1",
  bs: "$2. sedmica, $1.",
  ca: "Setmana $2, $1",
  cs: "$2. týden, $1",
  cy: "Wythnos $2, $1",
  da: "Uge $2, $1",
  de: "Woche $2, $1",
  el: "Εβδομάδα $2, $1",
  "en-GB": "Week $2, $1",
  "en-US": "Week $2, $1",
  es: "Semana $2, $1",
  "es-419": "Semana $2, $1",
  et: "Nädal $2, $1",
  eu: "$2. astea, $1",
  fa: "هفته $2، $1",
  fi: "Viikko $2, $1",
  fil: "Linggo $2, $1",
  fr: "Semaine $2, $1",
  "fr-CA": "Semaine $2, $1",
  gl: "Semana $2, $1",
  gu: "અઠવાડિયું $2, $1",
  hi: "हफ़्ता $2, $1",
  hr: "$2. tjedan, $1. godina",
  hu: "$2. hét, $1",
  hy: "Շաբաթ $2, $1",
  id: "Minggu $2, $1",
  is: "Vika $2, $1",
  it: "Settimana $2, $1",
  iw: "שבוע $2\u{200F}, $1",
  ja: "$1年第$2週",
  ka: "კვირა $2, $1",
  kk: "$2-апта, $1",
  km: "សប្តាហ៍ $2, $1",
  kn: "ವಾರ $2, $1",
  ko: "$1, $2번째 주",
  ky: "$2-апта, $1",
  lo: "ອາ\u{200B}ທິດ $2, $1",
  lt: "$1 m. $2 sav.",
  lv: "$2.\u{A0}nedēļa, $1.\u{A0}gads",
  mk: "$2 недела, $1",
  ml: "ആഴ്\u{200C}ച $2, $1",
  mn: "Долоо хоног $2 , $1",
  mr: "आठवडा $2, $1",
  ms: "Minggu $2, $1",
  my: "အပတ် $2၊ $1",
  ne: "हप्ता $2, $1",
  nl: "Week $2, $1",
  no: "Uke $2, $1",
  or: "$2 ସପ୍ତାହ, $1",
  pa: "ਹਫ਼ਤਾ $2, $1",
  pl: "Tydzień $2, $1",
  "pt-BR": "Semana $2, $1",
  "pt-PT": "Semana $2, de $1",
  ro: "Săptămâna $2, $1",
  ru: "Неделя $2, $1",
  si: "සතිය $2, $1",
  sk: "$2. týždeň, $1",
  sl: "$2. teden, $1",
  sq: "Java $2, $1",
  sr: "$2. недеља, $1.",
  "sr-Latn": "$2. nedelja, $1.",
  sv: "Vecka $2 $1",
  sw: "Wiki $2, $1",
  ta: "வாரம் $2, $1",
  te: "$2వ వారం, $1",
  th: "สัปดาห์ที่ $2, $1",
  tr: "$2. hafta, $1",
  uk: "Тиждень $2, $1 р.",
  ur: "ہفتہ $2، $1",
  uz: "$2-hafta , $1",
  vi: "Tuần $2, $1",
  "zh-CN": "$1 年第 $2 周",
  "zh-HK": "$1 年，第 $2 週",
  "zh-TW": "$1 年，第 $2 週",
  zu: "Iviki elingu-$2, $1",
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const SHORT_MONTHS = MONTHS.map((month) => month.slice(0, 3));

const EN_US: DateFormats = {
  date: "M/d/yy",
  time: "h:mm\u{202F}a",
  timeWithSeconds: "h:mm:ss\u{202F}a",
  dateTime: "M/d/yy, h:mm\u{202F}a",
  dateTimeWithSeconds: "M/d/yy, h:mm:ss\u{202F}a",
  mediumDate: "MMM d, y",
  mediumDateTime: "MMM d, y 'at' h:mm\u{202F}a",
  month: "MMMM yyyy",
  months: MONTHS,
  shortMonths: SHORT_MONTHS,
  standaloneMonths: MONTHS,
  shortStandaloneMonths: SHORT_MONTHS,
  periods: ["AM", "PM"],
  digits: [..."0123456789"],
  decimal: ".",
  isRtl: false,
};

const AMERICAN_ENGLISH = new Set([
  "",
  "us",
  "as",
  "gu",
  "mh",
  "mp",
  "pr",
  "um",
  "vi",
]);
const TRADITIONAL_CHINESE = new Set(["tw", "hk", "mo"]);
const ALIASES: Record<string, string> = {
  he: "iw",
  nb: "no",
  nn: "no",
  tl: "fil",
};

function subtagsOf(tag: string): {
  language: string;
  script: string;
  region: string;
} {
  const subtags: Array<string> = [];
  for (const part of tag.toLowerCase().split(/[-_]/)) {
    if (part.length === 1) break;
    subtags.push(part);
  }
  const [language = "", ...rest] = subtags;
  const script = rest.find((part) => part.length === 4) ?? "";
  const region =
    rest.find((part) => part.length === 2 || /^\d{3}$/.test(part)) ?? "";
  return { language, script, region };
}

function chinese(script: string, region: string): string {
  if (region === "hk" || region === "mo") return "zh-HK";
  return script === "hant" || TRADITIONAL_CHINESE.has(region)
    ? "zh-TW"
    : "zh-CN";
}

function uiLanguage(tag: string): string {
  const { language, script, region } = subtagsOf(tag);
  switch (language) {
    case "en": {
      return AMERICAN_ENGLISH.has(region) ? "en-US" : "en-GB";
    }
    case "es": {
      return region === "" || region === "es" ? "es" : "es-419";
    }
    case "pt": {
      return region === "" || region === "br" ? "pt-BR" : "pt-PT";
    }
    case "fr": {
      return region === "ca" ? "fr-CA" : "fr";
    }
    case "sr": {
      return script === "latn" ? "sr-Latn" : "sr";
    }
    case "zh": {
      return chinese(script, region);
    }
    default: {
      const key = ALIASES[language] ?? language;
      return Object.hasOwn(WEEKS, key) ? key : "en-US";
    }
  }
}

function quoted(literal: string): string {
  if (!/[a-z']/i.test(literal)) return literal;
  return `'${literal.replaceAll("'", "''")}'`;
}

function weekPattern(template: string): string {
  return template
    .split(/(\$[12])/)
    .map((part) => {
      if (part === "$1") return "yyyy";
      if (part === "$2") return "ww";
      return quoted(part);
    })
    .join("");
}

export function dateLocale(
  formats: DateFormats | null,
  language = "",
): DateLocale {
  const week =
    WEEKS[formats == null ? "en-US" : uiLanguage(language)] ?? WEEKS["en-US"]!;
  return { ...EN_US, ...formats, week: weekPattern(week) };
}

export const EN_US_LOCALE = dateLocale(null, undefined);

const hostLocales = new WeakMap<object, DateLocale>();

export function hostDateLocale(
  host: Pick<Host, "dateFormats"> | null,
): DateLocale {
  if (host == null) return EN_US_LOCALE;
  const cached = hostLocales.get(host);
  if (cached != null) return cached;
  const formats = host.dateFormats?.();
  const navigator = Reflect.get(globalThis, "navigator") as
    | { language?: string }
    | undefined;
  const locale = dateLocale(
    formats == null ? null : (JSON.parse(formats) as DateFormats),
    navigator?.language,
  );
  hostLocales.set(host, locale);
  return locale;
}
