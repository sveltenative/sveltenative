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
    ]

    @Test func answersLikeJavaScriptCore() throws {
        let url = try #require(Bundle.module.url(forResource: "app", withExtension: "js", subdirectory: "Fixtures"))
        let runtime = SvelteRuntime(source: .bundle(url))
        runtime.start()
        runtime.settle()
        let reference = try #require(makeScriptContext(for: .javaScriptCore))
        for expression in Self.expressions {
            let script = "(() => { try { return String(\(expression)); } catch (error) { return `threw ${error}`; } })()"
            let answer = runtime.evaluate { $0.evaluateScript(script)?.toString() }.flatMap(\.self)
            let expected = reference.evaluateScript(script)?.toString()
            #expect(answer == expected, "\(expression)")
        }
    }
}
