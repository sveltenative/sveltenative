import Foundation
import Testing

@testable import SvelteNative

struct IntlTests {
    private static let expressions = [
        #"new Intl.PluralRules("en").select(1)"#,
        #"new Intl.PluralRules("en").select(2)"#,
        #"new Intl.PluralRules("en", { type: "ordinal" }).select(22)"#,
        #"new Intl.PluralRules("ar").select(3)"#,
        #"new Intl.PluralRules("ar").select(11)"#,
        #"new Intl.PluralRules("tr").select(1)"#,
        #"new Intl.PluralRules("en", { minimumFractionDigits: 1 }).select(1)"#,
        #"new Intl.PluralRules("ru").select(1.5)"#,
        #"new Intl.PluralRules("pt-PT").select(0)"#,
        #"new Intl.PluralRules("de-AT").select(1)"#,
        #"new Intl.PluralRules(["zz", "ar"]).select(3)"#,
        #"new Intl.PluralRules().select(1)"#,
        #"new Intl.PluralRules("en").resolvedOptions().locale"#,
        #"new Intl.PluralRules("en").resolvedOptions().pluralCategories.join()"#,
        #"Intl.PluralRules.supportedLocalesOf(["en", "ar"]).join()"#,
        #"new Intl.Locale("en-Latn-US").language"#,
        #"new Intl.Locale("en-Latn-US").region"#,
        #"new Intl.Locale("ar").maximize().toString()"#,
        #"new Intl.Locale("zh-TW").maximize().script"#,
        #"new Intl.Locale("en-Latn-US").minimize().toString()"#,
        #"Object.entries(Object.getOwnPropertyDescriptor(Intl, "PluralRules")).map(([key, value]) => `${key}:${typeof value}`).join()"#,
        #"Object.keys(Intl).join()"#,
        #"new Intl.ListFormat("en").format(["a", "b", "c"])"#,
        #"new Intl.ListFormat("en", { type: "disjunction" }).format(["a", "b", "c"])"#,
        #"new Intl.ListFormat("en", { style: "short", type: "unit" }).format(["1 h", "2 min"])"#,
        #"new Intl.ListFormat("de").format(["Rot", "Grün", "Blau"])"#,
        #"new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(-1, "day")"#,
        #"new Intl.RelativeTimeFormat("en", { style: "short" }).format(3, "month")"#,
        #"new Intl.RelativeTimeFormat("fr").format(-2, "hour")"#,
        #"new Intl.RelativeTimeFormat("en").formatToParts(100, "day").map((part) => `${part.type}:${part.value}`).join("|")"#,
        #"new Intl.DisplayNames("en", { type: "region" }).of("DE")"#,
        #"new Intl.DisplayNames("en", { type: "language" }).of("pt-BR")"#,
        #"new Intl.DisplayNames("en", { type: "currency" }).of("JPY")"#,
        #"new Intl.DisplayNames("en", { type: "script" }).of("Cyrl")"#,
        #"new Intl.DisplayNames("ja", { type: "region" }).of("US")"#,
        #"[...new Intl.Segmenter("en", { granularity: "grapheme" }).segment("e\u0301👍🏽a")].map((part) => part.segment).join("|")"#,
        #"[...new Intl.Segmenter("en", { granularity: "word" }).segment("Hello, world!")].map((part) => `${part.segment}:${part.isWordLike}`).join("|")"#,
        #"[...new Intl.Segmenter("en", { granularity: "sentence" }).segment("One. Two? Three!")].map((part) => part.segment).join("|")"#,
        #"new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(1234.5)"#,
        #"new Intl.NumberFormat("en", { notation: "compact" }).format(12345)"#,
        #"new Intl.NumberFormat("en", { style: "unit", unit: "kilometer-per-hour" }).format(50)"#,
        #"new Intl.NumberFormat("ar-EG").format(1234.5)"#,
        #"new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "long" }).format(new Date(Date.UTC(2026, 0, 2)))"#,
        #"new Intl.DateTimeFormat("de", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(Date.UTC(2026, 6, 1, 12, 30)))"#,
        #"new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "short", hour: "numeric" }).format(new Date(Date.UTC(2026, 0, 2, 15)))"#,
        #"new Intl.DateTimeFormat("ja-JP-u-ca-japanese", { timeZone: "UTC", era: "long", year: "numeric" }).format(new Date(Date.UTC(2026, 0, 2)))"#,
        #"["b", "a", "ä", "z"].sort(new Intl.Collator("de").compare).join()"#,
        #"["b", "a", "ä", "z"].sort(new Intl.Collator("sv").compare).join()"#,
        #"new Intl.Collator("en", { sensitivity: "base" }).compare("a", "A")"#,
        #"Intl.getCanonicalLocales(["EN-us", "zh-hant-tw"]).join()"#,
        #"Intl.supportedValuesOf("currency").includes("EUR")"#,
        #"new Intl.DurationFormat("en", { style: "long" }).format({ hours: 1, minutes: 30 })"#,
        #"(1234.5).toLocaleString("de-DE")"#,
        #"new Date(Date.UTC(2026, 0, 2)).toLocaleDateString("en-GB", { timeZone: "UTC" })"#,
        #""a".localeCompare("b", "en")"#,
    ]

    @Test func answersLikeJavaScriptCore() throws {
        let url = try #require(Bundle.module.url(forResource: "app", withExtension: "js", subdirectory: "Fixtures"))
        let runtime = SvelteRuntime(source: .bundle(url))
        runtime.start()
        runtime.settle()
        let reference = try #require(makeScriptContext(for: .javaScriptCore))
        for expression in Self.expressions {
            let script = "(() => { try { return String(\(expression)); } catch (error) { return `threw ${error}`; } })()"
            let answer = runtime.evaluate { $0.evaluateScript(script)?.toString() }.flatMap(\.self)?
                .replacingOccurrences(of: "\u{202F}", with: " ")
            let expected = reference.evaluateScript(script)?.toString()
            #expect(answer == expected, "\(expression)")
        }
    }
}
