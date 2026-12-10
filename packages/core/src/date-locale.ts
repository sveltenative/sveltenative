import type { Host } from "./host.ts";

export type DateFormats = {
  date: string;
  time: string;
  timeWithSeconds: string;
  dateTime: string;
  dateTimeWithSeconds: string;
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

export type DateLocale = DateFormats & {
  day: string;
  monthField: string;
  year: string;
  week: string;
};

const STRINGS: Record<string, [string, string, string, string]> = {
  af: ["dd", "mm", "jjjj", "Week $2, $1"],
  am: ["ቀቀ", "ሚሜ", "ዓዓዓዓ", "ሳምንት $2፣ $1"],
  ar: ["يوم", "شهر", "سنة", "الأسبوع $2، $1"],
  as: ["dd", "মি.মি.", "yyyy", "সপ্তাহ $2, $1"],
  az: ["dd", "mm", "yyyy", "$2 həftə, $1"],
  be: ["дд", "мм", "гггг", "Тыдзень $2, $1"],
  bg: ["дд", "мм", "гггг", "Седмица $2, $1 г."],
  bn: ["dd", "মিমি", "yyyy", "$2 সপ্তাহ, $1"],
  bs: ["dd", "mm", "gggg", "$2. sedmica, $1."],
  ca: ["dd", "mm", "aaaa", "Setmana $2, $1"],
  cs: ["dd", "mm", "rrrr", "$2. týden, $1"],
  cy: ["dd", "mm", "bbbb", "Wythnos $2, $1"],
  da: ["dd", "mm", "åååå", "Uge $2, $1"],
  de: ["tt", "mm", "jjjj", "Woche $2, $1"],
  el: ["ηη", "μμ", "εεεε", "Εβδομάδα $2, $1"],
  "en-GB": ["dd", "mm", "yyyy", "Week $2, $1"],
  "en-US": ["dd", "mm", "yyyy", "Week $2, $1"],
  es: ["dd", "mm", "aaaa", "Semana $2, $1"],
  "es-419": ["dd", "mm", "aaaa", "Semana $2, $1"],
  et: ["pp", "kk", "aaaa", "Nädal $2, $1"],
  eu: ["dd", "hh", "uuuu", "$2. astea, $1"],
  fa: ["dd", "mm", "yyyy", "هفته $2، $1"],
  fi: ["pp", "kk", "vvvv", "Viikko $2, $1"],
  fil: ["dd", "mm", "yyyy", "Linggo $2, $1"],
  fr: ["jj", "mm", "aaaa", "Semaine $2, $1"],
  "fr-CA": ["jj", "mm", "aaaa", "Semaine $2, $1"],
  gl: ["dd", "mm", "aaaa", "Semana $2, $1"],
  gu: ["dd", "mm", "yyyy", "અઠવાડિયું $2, $1"],
  hi: ["dd", "mm", "yyyy", "हफ़्ता $2, $1"],
  hr: ["dd", "mm", "gggg", "$2. tjedan, $1. godina"],
  hu: ["nn", "hh", "éééé", "$2. hét, $1"],
  hy: ["օօ", "ամիս", "տտտտ", "Շաբաթ $2, $1"],
  id: ["dd", "mm", "tttt", "Minggu $2, $1"],
  is: ["dd", "mm", "áááá", "Vika $2, $1"],
  it: ["gg", "mm", "aaaa", "Settimana $2, $1"],
  iw: ["dd", "mm", "yyyy", "שבוע $2\u{200F}, $1"],
  ja: ["日", "月", " 年 ", "$1年第$2週"],
  ka: ["დდ", "თთ", "წწწწ", "კვირა $2, $1"],
  kk: ["кк", "аа", "жжжж", "$2-апта, $1"],
  km: ["dd", "mm", "yyyy", "សប្តាហ៍ $2, $1"],
  kn: ["ದಿದಿ", "ಮಿಮೀ", "ವವವವ", "ವಾರ $2, $1"],
  ko: ["일", "월", "연도", "$1, $2번째 주"],
  ky: ["кк", "аа", "жжжж", "$2-апта, $1"],
  lo: ["ວວ", "ມ\u{200B}ມ", "ປປປປ", "ອາ\u{200B}ທິດ $2, $1"],
  lt: ["dd", "mm", "mmmm", "$1 m. $2 sav."],
  lv: ["dd", "mm", "gggg", "$2.\u{A0}nedēļa, $1.\u{A0}gads"],
  mk: ["дд", "mm", "yyyy", "$2 недела, $1"],
  ml: ["തീയതി", "മാസം", "വർഷം", "ആഴ്\u{200C}ച $2, $1"],
  mn: ["өө", "сс", "жжжж", "Долоо хоног $2 , $1"],
  mr: ["dd", "mm", "yyyy", "आठवडा $2, $1"],
  ms: ["dd", "mm", "yyyy", "Minggu $2, $1"],
  my: ["နန", "mm", "yyyy", "အပတ် $2၊ $1"],
  ne: ["dd", "mm", "yyyy", "हप्ता $2, $1"],
  nl: ["dd", "mm", "jjjj", "Week $2, $1"],
  no: ["dd", "mm", "åååå", "Uke $2, $1"],
  or: ["ଦିନ", "mm", "ବର୍ଷ", "$2 ସପ୍ତାହ, $1"],
  pa: ["dd", "mm", "yyyy", "ਹਫ਼ਤਾ $2, $1"],
  pl: ["dd", "mm", "rrrr", "Tydzień $2, $1"],
  "pt-BR": ["dd", "mm", "aaaa", "Semana $2, $1"],
  "pt-PT": ["dd", "mm", "aaaa", "Semana $2, de $1"],
  ro: ["zz", "ll", "aaaa", "Săptămâna $2, $1"],
  ru: ["дд", "мм", "гггг", "Неделя $2, $1"],
  si: ["dd", "මිමී", "අඅඅඅ", "සතිය $2, $1"],
  sk: ["dd", "mm", "rrrr", "$2. týždeň, $1"],
  sl: ["dd", "mm", "llll", "$2. teden, $1"],
  sq: ["ditë", "mm", "vvvv", "Java $2, $1"],
  sr: ["дд", "мм", "гггг", "$2. недеља, $1."],
  "sr-Latn": ["dd", "mm", "gggg", "$2. nedelja, $1."],
  sv: ["dd", "mm", "åååå", "Vecka $2 $1"],
  sw: ["dd", "mm", "yyyy", "Wiki $2, $1"],
  ta: ["dd", "mm", "yyyy", "வாரம் $2, $1"],
  te: ["dd", "mm", "yyyy", "$2వ వారం, $1"],
  th: ["วว", "ดด", "ปปปป", "สัปดาห์ที่ $2, $1"],
  tr: ["gg", "aa", "yyyy", "$2. hafta, $1"],
  uk: ["дд", "мм", "рррр", "Тиждень $2, $1 р."],
  ur: ["dd", "mm", "yyyy", "ہفتہ $2، $1"],
  uz: ["kk", "mm", "kkkk", "$2-hafta , $1"],
  vi: ["dd", "mm", "yyyy", "Tuần $2, $1"],
  "zh-CN": ["日", "月", " 年 ", "$1 年第 $2 周"],
  "zh-HK": ["日", "月", "年", "$1 年，第 $2 週"],
  "zh-TW": ["日", "月", " 年 ", "$1 年，第 $2 週"],
  zu: ["i-dd", "mm", "yyyy", "Iviki elingu-$2, $1"],
};

export const MONTHS = [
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
  time: "h:mm a",
  timeWithSeconds: "h:mm:ss a",
  dateTime: "M/d/yy, h:mm a",
  dateTimeWithSeconds: "M/d/yy, h:mm:ss a",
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
      return Object.hasOwn(STRINGS, key) ? key : "en-US";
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
  const [day, monthField, year, week] =
    STRINGS[formats == null ? "en-US" : uiLanguage(language)] ??
    STRINGS["en-US"]!;
  return {
    ...(formats ?? EN_US),
    day,
    monthField,
    year,
    week: weekPattern(week),
  };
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
