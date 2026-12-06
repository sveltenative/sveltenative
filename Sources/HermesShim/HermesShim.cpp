#include "HermesShim.h"

#include <formatjs/hermes/intl.h>
#include <hermesvm/hermes/hermes.h>
#include <hermesvm/jsi/instrumentation.h>
#include <hermesvm/jsi/jsi.h>

#include <cmath>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

using facebook::hermes::makeHermesRuntime;
namespace jsi = facebook::jsi;

struct SNHRuntime {
    std::unique_ptr<facebook::hermes::HermesRuntime> runtime;
    SNHErrorHandler report = nullptr;
    void *user = nullptr;
    int depth = 0;

    jsi::Runtime &rt() { return *runtime; }
};

struct SNHValue {
    jsi::Value value;
};

namespace {

SNHValue *wrap(jsi::Value value) {
    return new SNHValue{std::move(value)};
}

jsi::Value &unwrap(SNHValue *value) {
    return value->value;
}

jsi::Value copy(jsi::Runtime &rt, const jsi::Value &value) {
    return jsi::Value(rt, value);
}

jsi::Value makeErrorValue(jsi::Runtime &rt, const std::string &message) {
    jsi::Function constructor = rt.global().getPropertyAsFunction(rt, "Error");
    return constructor.callAsConstructor(rt, jsi::String::createFromUtf8(rt, message));
}

void setException(jsi::Runtime &rt, SNHValue **exception, const jsi::Value &value) {
    if (exception != nullptr) *exception = wrap(copy(rt, value));
}

template <typename Body>
SNHValue *guarded(SNHRuntime *runtime, SNHValue **exception, Body body) {
    jsi::Runtime &rt = runtime->rt();
    try {
        return wrap(body(rt));
    } catch (const jsi::JSError &error) {
        setException(rt, exception, error.value());
    } catch (const jsi::JSIException &error) {
        setException(rt, exception, makeErrorValue(rt, error.what()));
    }
    return nullptr;
}

template <typename Body>
bool guardedBool(SNHRuntime *runtime, SNHValue **exception, Body body) {
    jsi::Runtime &rt = runtime->rt();
    try {
        return body(rt);
    } catch (const jsi::JSError &error) {
        setException(rt, exception, error.value());
    } catch (const jsi::JSIException &error) {
        setException(rt, exception, makeErrorValue(rt, error.what()));
    }
    return false;
}

void report(SNHRuntime *runtime, const jsi::Value &error) {
    if (runtime->report != nullptr) runtime->report(runtime->user, wrap(copy(runtime->rt(), error)));
}

void settle(SNHRuntime *runtime) {
    if (runtime->depth != 0) return;
    runtime->depth += 1;
    for (;;) {
        try {
            runtime->runtime->drainMicrotasks();
            break;
        } catch (const jsi::JSError &error) {
            report(runtime, error.value());
        } catch (const jsi::JSIException &error) {
            report(runtime, makeErrorValue(runtime->rt(), error.what()));
        }
    }
    runtime->depth -= 1;
}

struct Entry {
    SNHRuntime *runtime;

    explicit Entry(SNHRuntime *runtime) : runtime(runtime) {
        runtime->depth += 1;
    }

    ~Entry() {
        runtime->depth -= 1;
    }
};

struct Settle {
    SNHRuntime *runtime;

    explicit Settle(SNHRuntime *runtime) : runtime(runtime) {}

    ~Settle() {
        settle(runtime);
    }
};

bool isView(jsi::Runtime &rt, const jsi::Value &value) {
    try {
        jsi::Object arrayBuffer = rt.global().getPropertyAsObject(rt, "ArrayBuffer");
        jsi::Function isView = arrayBuffer.getPropertyAsFunction(rt, "isView");
        jsi::Value result = isView.call(rt, value);
        return result.isBool() && result.getBool();
    } catch (const jsi::JSIException &) {
        return false;
    }
}

double toNumber(jsi::Runtime &rt, const jsi::Value &value) {
    if (value.isNumber()) return value.getNumber();
    jsi::Function number = rt.global().getPropertyAsFunction(rt, "Number");
    return number.call(rt, value).getNumber();
}

class CopiedBuffer : public jsi::MutableBuffer {
  public:
    std::vector<uint8_t> bytes;

    size_t size() const override {
        return bytes.size();
    }

    uint8_t *data() override {
        return bytes.data();
    }
};

class ByteBuffer : public jsi::Buffer {
  public:
    explicit ByteBuffer(const uint8_t *data, size_t length) : bytes(data, data + length) {}

    size_t size() const override {
        return bytes.size();
    }

    const uint8_t *data() const override {
        return bytes.data();
    }

  private:
    std::vector<uint8_t> bytes;
};

struct HostState {
    SNHHostCallback callback;
    void *user;
    SNHFinalizer finalizer;

    HostState(SNHHostCallback callback, void *user, SNHFinalizer finalizer)
        : callback(callback), user(user), finalizer(finalizer) {}
    HostState(const HostState &) = delete;
    HostState &operator=(const HostState &) = delete;

    ~HostState() {
        if (finalizer != nullptr) finalizer(user);
    }
};

}  // namespace

extern "C" {

SNHRuntime *snh_runtime_create(void) {
    ::hermes::vm::RuntimeConfig config = ::hermes::vm::RuntimeConfig::Builder()
                                             .withEnableJIT(false)
                                             .withIntl(true)
                                             .withMicrotaskQueue(true)
                                             .withES6BlockScoping(true)
                                             .withEnableAsyncGenerators(true)
                                             .withMaxNumRegisters(1024 * 1024)
                                             .build();
    auto runtime = new SNHRuntime{makeHermesRuntime(config)};
    formatjs::installIntl(runtime->rt());
    return runtime;
}

void snh_runtime_on_error(SNHRuntime *runtime, SNHErrorHandler report, void *user) {
    runtime->report = report;
    runtime->user = user;
}

void snh_runtime_destroy(SNHRuntime *runtime) {
    delete runtime;
}

void snh_runtime_collect_garbage(SNHRuntime *runtime) {
    runtime->rt().instrumentation().collectGarbage("SvelteNative");
    settle(runtime);
}

void snh_value_release(SNHValue *value) {
    delete value;
}

SNHValue *snh_value_copy(SNHRuntime *runtime, SNHValue *value) {
    return wrap(copy(runtime->rt(), unwrap(value)));
}

SNHKind snh_value_kind(SNHValue *value) {
    jsi::Value &v = unwrap(value);
    if (v.isUndefined()) return SNHKindUndefined;
    if (v.isNull()) return SNHKindNull;
    if (v.isBool()) return SNHKindBoolean;
    if (v.isNumber()) return SNHKindNumber;
    if (v.isString()) return SNHKindString;
    return SNHKindObject;
}

bool snh_value_truthy(SNHRuntime *runtime, SNHValue *value) {
    jsi::Value &v = unwrap(value);
    if (v.isUndefined() || v.isNull()) return false;
    if (v.isBool()) return v.getBool();
    if (v.isNumber()) return v.getNumber() != 0 && !std::isnan(v.getNumber());
    if (v.isObject()) return true;
    jsi::Runtime &rt = runtime->rt();
    return rt.global().getPropertyAsFunction(rt, "Boolean").call(rt, v).getBool();
}

bool snh_value_is_array(SNHRuntime *runtime, SNHValue *value) {
    jsi::Value &v = unwrap(value);
    return v.isObject() && v.getObject(runtime->rt()).isArray(runtime->rt());
}

bool snh_value_is_function(SNHRuntime *runtime, SNHValue *value) {
    jsi::Value &v = unwrap(value);
    return v.isObject() && v.getObject(runtime->rt()).isFunction(runtime->rt());
}

bool snh_value_is_typed_array(SNHRuntime *runtime, SNHValue *value) {
    jsi::Runtime &rt = runtime->rt();
    jsi::Value &v = unwrap(value);
    return v.isObject() && isView(rt, v);
}

SNHValue *snh_global(SNHRuntime *runtime) {
    return wrap(jsi::Value(runtime->rt(), runtime->rt().global()));
}

SNHValue *snh_undefined(void) {
    return wrap(jsi::Value::undefined());
}

SNHValue *snh_null(void) {
    return wrap(jsi::Value::null());
}

SNHValue *snh_boolean(SNHRuntime *runtime, bool value) {
    (void)runtime;
    return wrap(jsi::Value(value));
}

SNHValue *snh_number(double value) {
    return wrap(jsi::Value(value));
}

SNHValue *snh_string(SNHRuntime *runtime, const char *utf8, size_t length) {
    jsi::Runtime &rt = runtime->rt();
    return wrap(jsi::Value(rt, jsi::String::createFromUtf8(rt, reinterpret_cast<const uint8_t *>(utf8), length)));
}

SNHValue *snh_object(SNHRuntime *runtime) {
    jsi::Runtime &rt = runtime->rt();
    return wrap(jsi::Value(rt, jsi::Object(rt)));
}

SNHValue *snh_array(SNHRuntime *runtime, size_t count, SNHValue *const *values) {
    jsi::Runtime &rt = runtime->rt();
    jsi::Array array(rt, count);
    for (size_t index = 0; index < count; index++) {
        array.setValueAtIndex(rt, index, unwrap(values[index]));
    }
    return wrap(jsi::Value(rt, array));
}

SNHValue *snh_bytes(SNHRuntime *runtime, const uint8_t *data, size_t length) {
    jsi::Runtime &rt = runtime->rt();
    auto buffer = std::make_shared<CopiedBuffer>();
    if (length > 0) buffer->bytes.assign(data, data + length);
    jsi::ArrayBuffer arrayBuffer(rt, buffer);
    jsi::Function constructor = rt.global().getPropertyAsFunction(rt, "Uint8Array");
    return wrap(constructor.callAsConstructor(rt, arrayBuffer));
}

SNHValue *snh_error(SNHRuntime *runtime, const char *utf8, size_t length) {
    return wrap(makeErrorValue(runtime->rt(), std::string(utf8, length)));
}

SNHValue *snh_function(SNHRuntime *runtime, SNHHostCallback callback, void *user, SNHFinalizer finalizer) {
    jsi::Runtime &rt = runtime->rt();
    auto state = std::make_shared<HostState>(callback, user, finalizer);
    jsi::Function function = jsi::Function::createFromHostFunction(
        rt, jsi::PropNameID::forAscii(rt, "svelteNative"), 0,
        [state](jsi::Runtime &runtime, const jsi::Value &, const jsi::Value *args, size_t count) -> jsi::Value {
            std::vector<std::unique_ptr<SNHValue>> owned;
            std::vector<SNHValue *> pointers;
            owned.reserve(count);
            pointers.reserve(count);
            for (size_t index = 0; index < count; index++) {
                owned.emplace_back(wrap(copy(runtime, args[index])));
                pointers.push_back(owned.back().get());
            }
            SNHValue *result = nullptr;
            SNHValue *exception = nullptr;
            state->callback(state->user, count, pointers.data(), &result, &exception);
            std::unique_ptr<SNHValue> returned(result);
            if (exception != nullptr) {
                std::unique_ptr<SNHValue> thrown(exception);
                throw jsi::JSError(runtime, std::move(thrown->value));
            }
            if (returned == nullptr) return jsi::Value::undefined();
            return std::move(returned->value);
        });
    return wrap(jsi::Value(rt, std::move(function)));
}

double snh_value_number(SNHRuntime *runtime, SNHValue *value) {
    jsi::Runtime &rt = runtime->rt();
    try {
        return toNumber(rt, unwrap(value));
    } catch (const jsi::JSIException &) {
        return NAN;
    }
}

int32_t snh_value_int32(SNHRuntime *runtime, SNHValue *value) {
    double number = snh_value_number(runtime, value);
    if (!std::isfinite(number)) return 0;
    double modulo = std::fmod(std::trunc(number), 4294967296.0);
    if (modulo < 0) modulo += 4294967296.0;
    return static_cast<int32_t>(static_cast<uint32_t>(modulo));
}

char *snh_value_string(SNHRuntime *runtime, SNHValue *value, size_t *length, SNHValue **exception) {
    jsi::Runtime &rt = runtime->rt();
    jsi::Value &v = unwrap(value);
    try {
        std::string utf8 = v.toString(rt).utf8(rt);
        char *copy = static_cast<char *>(std::malloc(utf8.size() + 1));
        std::memcpy(copy, utf8.data(), utf8.size());
        copy[utf8.size()] = '\0';
        if (length != nullptr) *length = utf8.size();
        return copy;
    } catch (const jsi::JSError &error) {
        setException(rt, exception, error.value());
    } catch (const jsi::JSIException &error) {
        setException(rt, exception, makeErrorValue(rt, error.what()));
    }
    return nullptr;
}

uint16_t *snh_value_utf16(SNHRuntime *runtime, SNHValue *value, size_t *length, SNHValue **exception) {
    jsi::Runtime &rt = runtime->rt();
    jsi::Value &v = unwrap(value);
    try {
        std::u16string utf16 = v.toString(rt).utf16(rt);
        auto *copy = static_cast<uint16_t *>(std::malloc((utf16.size() + 1) * sizeof(uint16_t)));
        std::memcpy(copy, utf16.data(), utf16.size() * sizeof(uint16_t));
        *length = utf16.size();
        return copy;
    } catch (const jsi::JSError &error) {
        setException(rt, exception, error.value());
    } catch (const jsi::JSIException &error) {
        setException(rt, exception, makeErrorValue(rt, error.what()));
    }
    return nullptr;
}

bool snh_value_bytes(SNHRuntime *runtime, SNHValue *value, uint8_t **data, size_t *length) {
    jsi::Runtime &rt = runtime->rt();
    jsi::Value &v = unwrap(value);
    if (!v.isObject()) return false;
    jsi::Object object = v.getObject(rt);
    if (object.isArrayBuffer(rt)) {
        jsi::ArrayBuffer arrayBuffer = object.getArrayBuffer(rt);
        *data = arrayBuffer.data(rt);
        *length = arrayBuffer.size(rt);
        return true;
    }
    if (!isView(rt, v)) return false;
    try {
        jsi::Value bufferValue = object.getProperty(rt, "buffer");
        jsi::Value offsetValue = object.getProperty(rt, "byteOffset");
        jsi::Value lengthValue = object.getProperty(rt, "byteLength");
        if (!bufferValue.isObject() || !offsetValue.isNumber() || !lengthValue.isNumber()) return false;
        jsi::Object bufferObject = bufferValue.getObject(rt);
        if (!bufferObject.isArrayBuffer(rt)) return false;
        jsi::ArrayBuffer buffer = bufferObject.getArrayBuffer(rt);
        double size = static_cast<double>(buffer.size(rt));
        double offset = offsetValue.getNumber();
        double count = lengthValue.getNumber();
        if (!(offset >= 0 && count >= 0 && offset <= size && count <= size - offset)) return false;
        *data = buffer.data(rt) + static_cast<size_t>(offset);
        *length = static_cast<size_t>(count);
        return true;
    } catch (const jsi::JSIException &) {
        return false;
    }
}

SNHValue *snh_get(SNHRuntime *runtime, SNHValue *object, const char *name, size_t length, SNHValue **exception) {
    return guarded(runtime, exception, [&](jsi::Runtime &rt) {
        jsi::Value &v = unwrap(object);
        if (!v.isObject()) return jsi::Value::undefined();
        return v.getObject(rt).getProperty(rt, jsi::PropNameID::forUtf8(rt, std::string(name, length)));
    });
}

bool snh_set(SNHRuntime *runtime, SNHValue *object, const char *name, size_t length, SNHValue *value, SNHValue **exception) {
    return guardedBool(runtime, exception, [&](jsi::Runtime &rt) {
        jsi::Value &v = unwrap(object);
        if (!v.isObject()) return false;
        v.getObject(rt).setProperty(rt, jsi::PropNameID::forUtf8(rt, std::string(name, length)), unwrap(value));
        return true;
    });
}

SNHValue *snh_get_index(SNHRuntime *runtime, SNHValue *object, size_t index, SNHValue **exception) {
    return guarded(runtime, exception, [&](jsi::Runtime &rt) {
        jsi::Value &v = unwrap(object);
        if (!v.isObject()) return jsi::Value::undefined();
        return v.getObject(rt).getProperty(rt, jsi::PropNameID::forUtf8(rt, std::to_string(index)));
    });
}

SNHValue *snh_call(SNHRuntime *runtime, SNHValue *function, SNHValue *thisValue, size_t argc, SNHValue *const *argv, SNHValue **exception) {
    Settle settle_on_return(runtime);
    Entry entry(runtime);
    SNHValue *result = guarded(runtime, exception, [&](jsi::Runtime &rt) {
        jsi::Value &f = unwrap(function);
        if (!f.isObject() || !f.getObject(rt).isFunction(rt)) {
            throw jsi::JSError(rt, std::string("The value isn't a function."));
        }
        std::vector<jsi::Value> arguments;
        arguments.reserve(argc);
        for (size_t index = 0; index < argc; index++) arguments.push_back(copy(rt, unwrap(argv[index])));
        jsi::Function callee = f.getObject(rt).getFunction(rt);
        if (thisValue != nullptr && unwrap(thisValue).isObject()) {
            return callee.callWithThis(rt, unwrap(thisValue).getObject(rt), static_cast<const jsi::Value *>(arguments.data()), argc);
        }
        return callee.call(rt, static_cast<const jsi::Value *>(arguments.data()), argc);
    });
    return result;
}

SNHValue *snh_invoke(SNHRuntime *runtime, SNHValue *object, const char *name, size_t length, size_t argc, SNHValue *const *argv, SNHValue **exception) {
    Settle settle_on_return(runtime);
    Entry entry(runtime);
    SNHValue *result = guarded(runtime, exception, [&](jsi::Runtime &rt) {
        jsi::Object target = unwrap(object).getObject(rt);
        jsi::Value method = target.getProperty(rt, jsi::PropNameID::forUtf8(rt, std::string(name, length)));
        if (!method.isObject() || !method.getObject(rt).isFunction(rt)) {
            throw jsi::JSError(rt, std::string("The method is missing."));
        }
        std::vector<jsi::Value> arguments;
        arguments.reserve(argc);
        for (size_t index = 0; index < argc; index++) arguments.push_back(copy(rt, unwrap(argv[index])));
        return method.getObject(rt).getFunction(rt).callWithThis(rt, target, static_cast<const jsi::Value *>(arguments.data()), argc);
    });
    return result;
}

SNHValue *snh_evaluate(SNHRuntime *runtime, const char *source, size_t sourceLength, const char *url, SNHValue **exception) {
    Settle settle_on_return(runtime);
    Entry entry(runtime);
    auto buffer = std::make_shared<jsi::StringBuffer>(std::string(source, sourceLength));
    SNHValue *result = guarded(runtime, exception, [&](jsi::Runtime &rt) {
        return runtime->runtime->evaluateJavaScript(buffer, url != nullptr ? url : "");
    });
    return result;
}

SNHValue *snh_evaluate_bytecode(SNHRuntime *runtime, const uint8_t *bytes, size_t length, const char *url, SNHValue **exception) {
    Settle settle_on_return(runtime);
    Entry entry(runtime);
    auto buffer = std::make_shared<ByteBuffer>(bytes, length);
    SNHValue *result = guarded(runtime, exception, [&](jsi::Runtime &) {
        return runtime->runtime->evaluateJavaScript(buffer, url != nullptr ? url : "");
    });
    return result;
}

}
