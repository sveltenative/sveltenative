import Foundation

public nonisolated enum JavaScriptEngine: Sendable {
    case javaScriptCore
    case hermes

    public static let `default`: JavaScriptEngine =
        ProcessInfo.processInfo.environment["SVELTE_NATIVE_ENGINE"] == "hermes" ? .hermes : .javaScriptCore
}

nonisolated enum ScriptProgram: Sendable {
    case source(String)
    case bytecode(Data)
}

nonisolated extension Data {
    var isHermesBytecode: Bool {
        starts(with: [0xC6, 0x1F, 0xBC, 0x03, 0xC1, 0x03, 0x19, 0x1F])
    }
}

nonisolated func makeScriptContext(for engine: JavaScriptEngine) -> (any ScriptContext)? {
    switch engine {
    case .javaScriptCore:
        return JavaScriptCoreContext()
    case .hermes:
        #if SVELTE_NATIVE_HERMES
            guard let runtime = HermesRuntime() else { return nil }
            return HermesContext(runtime: runtime)
        #else
            return nil
        #endif
    }
}

nonisolated protocol ScriptValue: AnyObject {
    var isUndefined: Bool { get }
    var isNull: Bool { get }
    var isObject: Bool { get }
    var isString: Bool { get }
    var isNumber: Bool { get }
    var isBoolean: Bool { get }
    var isTruthy: Bool { get }
    var isArray: Bool { get }
    var isTypedArray: Bool { get }
    var isFunction: Bool { get }
    func toString() -> String?
    func toDouble() -> Double
    func toInt32() -> Int32
    func property(_ name: String) -> any ScriptValue
    func setProperty(_ name: String, _ value: any ScriptValue)
    func element(at index: Int) -> any ScriptValue
    func call(_ arguments: Array<any ScriptValue>) -> (any ScriptValue)?
    func invoke(_ method: String, _ arguments: Array<any ScriptValue>) -> (any ScriptValue)?
    func withBytes<Result>(_ body: (UnsafeMutableRawBufferPointer) -> Result) -> Result?
    func withUTF16<Result>(_ body: (UnsafeBufferPointer<UInt16>) -> Result) -> Result?
}

nonisolated extension ScriptValue {
    var bytes: Data? {
        withBytes { Data($0) }
    }
}

nonisolated protocol ScriptContext: AnyObject {
    var exception: (any ScriptValue)? { get set }
    var exceptionHandler: ((any ScriptContext, any ScriptValue) -> Void)? { get set }
    var global: any ScriptValue { get }
    func evaluate(_ program: ScriptProgram, url: URL?) -> (any ScriptValue)?
    func string(_ text: String) -> any ScriptValue
    func number(_ value: Double) -> any ScriptValue
    func boolean(_ value: Bool) -> any ScriptValue
    func null() -> any ScriptValue
    func undefined() -> any ScriptValue
    func object() -> any ScriptValue
    func array(_ values: Array<any ScriptValue>) -> any ScriptValue
    func json(_ text: String) -> any ScriptValue
    func bytes(_ data: Data) -> any ScriptValue
    func bytes(count: Int, _ fill: (UnsafeMutableRawBufferPointer) -> Void) -> any ScriptValue
    func error(_ message: String) -> any ScriptValue
    func function(_ body: @escaping ScriptFunction) -> any ScriptValue
    func setGlobal(_ name: String, _ value: any ScriptValue)
    func collectGarbage()
    #if DEBUG
        func observeUnhandledRejections(_ handler: @escaping (any ScriptValue) -> Void)
    #endif
}

typealias ScriptFunction = (any ScriptContext, Array<any ScriptValue>) -> any ScriptValue

nonisolated extension ScriptContext {
    func json(_ value: JSONValue) -> any ScriptValue {
        let text = (try? BridgeJSON.encoder().encode(value)).flatMap { String(data: $0, encoding: .utf8) } ?? "null"
        return json(text)
    }

    func typeError(_ message: String) -> any ScriptValue {
        global.property("TypeError").call([string(message)]) ?? error(message)
    }

    func setGlobal(_ name: String, function body: @escaping ScriptFunction) {
        setGlobal(name, function(body))
    }
}

nonisolated extension Array where Element == any ScriptValue {
    func argument(_ index: Int, in context: any ScriptContext) -> any ScriptValue {
        indices.contains(index) ? self[index] : context.undefined()
    }
}
