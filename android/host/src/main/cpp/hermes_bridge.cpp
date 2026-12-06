#include <android/log.h>
#include <fbjni/fbjni.h>
#include <formatjs/hermes/intl.h>
#include <hermes/hermes.h>
#include <jni.h>
#include <jsi/instrumentation.h>
#include <jsi/jsi.h>
#include <linux/perf_event.h>
#include <sys/syscall.h>
#include <unistd.h>

#include <chrono>
#include <cstdarg>
#include <cmath>
#include <cstdint>
#include <map>
#include <memory>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

using facebook::hermes::HermesRuntime;
using facebook::hermes::makeHermesRuntime;
using facebook::jsi::Buffer;
using facebook::jsi::Function;
using facebook::jsi::JSError;
using facebook::jsi::Object;
using facebook::jsi::PropNameID;
using facebook::jsi::Runtime;
using facebook::jsi::String;
using facebook::jsi::Value;

namespace {

constexpr double kMinimumDelayMs = 4;
constexpr int kNestingLevel = 5;
constexpr const char* kTag = "SvelteNative";

class BytecodeBuffer final : public Buffer {
 public:
  explicit BytecodeBuffer(std::string bytes) : bytes_(std::move(bytes)) {}
  size_t size() const override { return bytes_.size(); }
  const uint8_t* data() const override {
    return reinterpret_cast<const uint8_t*>(bytes_.data());
  }

 private:
  std::string bytes_;
};

class JavaException final : public std::runtime_error {
 public:
  using std::runtime_error::runtime_error;
};

struct Timer {
  std::shared_ptr<Function> callback;
  std::shared_ptr<std::vector<Value>> arguments;
  bool repeats;
  double delayMs;
  int nesting;
};

jbyteArray toJava(JNIEnv* env, const std::string& text) {
  const auto size = static_cast<jsize>(text.size());
  jbyteArray array = env->NewByteArray(size);
  if (array == nullptr) {
    env->ExceptionClear();
    return nullptr;
  }
  env->SetByteArrayRegion(array, 0, size,
                          reinterpret_cast<const jbyte*>(text.data()));
  return array;
}

std::string fromJava(JNIEnv* env, jbyteArray array) {
  if (array == nullptr) return {};
  const jsize size = env->GetArrayLength(array);
  std::string text(static_cast<size_t>(size), '\0');
  env->GetByteArrayRegion(array, 0, size,
                          reinterpret_cast<jbyte*>(text.data()));
  return text;
}

std::string describeThrowable(JNIEnv* env, jthrowable throwable) {
  jclass type = env->FindClass("java/lang/Throwable");
  jmethodID toString =
      env->GetMethodID(type, "toString", "()Ljava/lang/String;");
  auto text =
      static_cast<jstring>(env->CallObjectMethod(throwable, toString));
  env->DeleteLocalRef(type);
  if (env->ExceptionCheck() || text == nullptr) {
    env->ExceptionClear();
    return "a Java exception";
  }
  const char* chars = env->GetStringUTFChars(text, nullptr);
  std::string message = chars == nullptr ? "a Java exception" : chars;
  if (chars != nullptr) env->ReleaseStringUTFChars(text, chars);
  env->DeleteLocalRef(text);
  return message;
}

void rethrowJava(JNIEnv* env) {
  if (!env->ExceptionCheck()) return;
  jthrowable throwable = env->ExceptionOccurred();
  env->ExceptionClear();
  std::string message = describeThrowable(env, throwable);
  env->DeleteLocalRef(throwable);
  throw JavaException(message);
}

[[noreturn]] void throwTypeError(Runtime& rt, const std::string& message) {
  Value error = rt.global()
                    .getPropertyAsFunction(rt, "TypeError")
                    .callAsConstructor(rt, String::createFromUtf8(rt, message));
  throw JSError(rt, std::move(error));
}

void expectCount(Runtime& rt, const char* name, size_t count,
                 size_t required) {
  if (count < required)
    throwTypeError(rt, std::string(name) + " needs " +
                           std::to_string(required) + " arguments, got " +
                           std::to_string(count) + ".");
}

std::string stringArgument(Runtime& rt, const char* name, const Value* args,
                           size_t index) {
  if (!args[index].isString())
    throwTypeError(rt, std::string(name) + " needs a string as argument " +
                           std::to_string(index + 1) + ".");
  return args[index].getString(rt).utf8(rt);
}

double numberArgument(Runtime& rt, const char* name, const Value* args,
                      size_t index) {
  if (!args[index].isNumber())
    throwTypeError(rt, std::string(name) + " needs a number as argument " +
                           std::to_string(index + 1) + ".");
  return args[index].getNumber();
}

std::string describeValue(Runtime& rt, const Value& value) {
  if (value.isObject()) {
    Value stack = value.getObject(rt).getProperty(rt, "stack");
    if (stack.isString()) return stack.getString(rt).utf8(rt);
  }
  return value.toString(rt).utf8(rt);
}

std::string describe(JSError& error) {
  return error.getStack().empty() ? error.getMessage()
                                  : error.getMessage() + "\n" +
                                        error.getStack();
}

double webIdlDelay(const Value* args, size_t count) {
  if (count < 2 || !args[1].isNumber()) return 0;
  const double value = args[1].getNumber();
  if (!std::isfinite(value)) return 0;
  const auto wrapped =
      static_cast<int32_t>(static_cast<uint32_t>(static_cast<int64_t>(
          std::fmod(std::trunc(value), 4294967296.0))));
  return wrapped < 0 ? 0 : static_cast<double>(wrapped);
}

class InstructionCounter {
 public:
  InstructionCounter() {
    perf_event_attr attributes{};
    attributes.type = PERF_TYPE_HARDWARE;
    attributes.size = sizeof(attributes);
    attributes.config = PERF_COUNT_HW_INSTRUCTIONS;
    attributes.exclude_kernel = 1;
    attributes.exclude_hv = 1;
    fd_ = static_cast<int>(
        syscall(SYS_perf_event_open, &attributes, 0, -1, -1, 0));
  }
  ~InstructionCounter() {
    if (fd_ >= 0) close(fd_);
  }
  InstructionCounter(const InstructionCounter&) = delete;
  InstructionCounter& operator=(const InstructionCounter&) = delete;

  int64_t read() const {
    if (fd_ < 0) return -1;
    uint64_t value = 0;
    if (::read(fd_, &value, sizeof(value)) != sizeof(value)) return -1;
    return static_cast<int64_t>(value);
  }

 private:
  int fd_ = -1;
};

int64_t threadInstructions() {
  thread_local InstructionCounter counter;
  return counter.read();
}

class Engine {
 public:
  Engine(JNIEnv* env, jobject host, int protocol)
      : env_(env),
        host_(env->NewGlobalRef(host)),
        protocol_(protocol),
        origin_(std::chrono::steady_clock::now()),
        timeOriginMs_(std::chrono::duration<double, std::milli>(
                          std::chrono::system_clock::now().time_since_epoch())
                          .count()) {
    jclass type = env->GetObjectClass(host);
    onCommit_ = env->GetMethodID(type, "onCommit", "([B[BZI)V");
    onInvoke_ = env->GetMethodID(type, "onInvoke", "(I[B[B)V");
    onLog_ = env->GetMethodID(type, "onLog", "([B[B)V");
    onRequestFrame_ = env->GetMethodID(type, "onRequestFrame", "()V");
    onReportError_ = env->GetMethodID(type, "onReportError", "([B)V");
    onEnvironment_ = env->GetMethodID(type, "onEnvironment", "()[B");
    onStorageLoad_ = env->GetMethodID(type, "onStorageLoad", "()[B");
    onStorageSave_ = env->GetMethodID(type, "onStorageSave", "([B)V");
    onAction_ = env->GetMethodID(type, "onAction", "(I[B[B)V");
    onSchedule_ = env->GetMethodID(type, "onSchedule", "(ID)V");
    env->DeleteLocalRef(type);
    rethrowJava(env);
    threadInstructions();
    runtime_ = makeHermesRuntime(::hermes::vm::RuntimeConfig::Builder()
                                     .withMicrotaskQueue(true)
                                     .withES6BlockScoping(true)
                                     .withEnableAsyncGenerators(true)
                                     .withIntl(false)
                                    .withMaxNumRegisters(1024 * 1024)
                                     .build());
    formatjs::installIntl(*runtime_);
    install();
  }

  ~Engine() {
    timers_.clear();
    runtime_.reset();
    env_->DeleteGlobalRef(host_);
  }

  Engine(const Engine&) = delete;
  Engine& operator=(const Engine&) = delete;

  void enter(JNIEnv* env) { env_ = env; }

  Runtime& rt() { return *runtime_; }

  std::optional<std::string> evaluate(std::string bytecode) {
    return fatal([&] {
      auto buffer = std::make_shared<BytecodeBuffer>(std::move(bytecode));
      auto prepared = rt().prepareJavaScript(buffer, "app.js");
      rt().evaluatePreparedJavaScript(prepared);
    });
  }

  std::optional<std::string> mount(const std::string& argumentsJson) {
    return fatal([&] { invoke("__svelteMount", argumentsJson, true); });
  }

  std::optional<std::string> call(const std::string& name,
                                  const std::string& argumentsJson) {
    return reported([&] { invoke(name, argumentsJson, false); });
  }

  std::optional<std::string> fireTimer(int id) {
    auto found = timers_.find(id);
    if (found == timers_.end()) return std::nullopt;
    Timer timer = found->second;
    if (!timer.repeats) timers_.erase(found);
    const int previous = nesting_;
    nesting_ = timer.nesting;
    auto outcome = reported([&] {
      timer.callback->call(rt(), static_cast<const Value*>(timer.arguments->data()), timer.arguments->size());
    });
    nesting_ = previous;
    if (timer.repeats && timers_.count(id) != 0) schedule(id, timer.delayMs);
    return outcome;
  }

  std::string bundle() {
    Value value = rt().global().getProperty(rt(), "__svelteBundle");
    if (!value.isObject()) return "null";
    return rt()
        .global()
        .getPropertyAsObject(rt(), "JSON")
        .getPropertyAsFunction(rt(), "stringify")
        .call(rt(), value)
        .toString(rt())
        .utf8(rt());
  }

  std::string counters() {
    std::string json = "{\"instructions\":" +
                       std::to_string(threadInstructions());
    for (const auto& [key, value] :
         runtime_->instrumentation().getHeapInfo(false))
      json += ",\"" + key + "\":" + std::to_string(value);
    return json + "}";
  }

  double now() const {
    return std::chrono::duration<double, std::milli>(
               std::chrono::steady_clock::now() - origin_)
        .count();
  }

 private:
  template <typename Body>
  std::optional<std::string> fatal(Body&& body) {
    try {
      body();
    } catch (JSError& error) {
      return describe(error);
    } catch (const std::exception& error) {
      return std::string(error.what());
    }
    return drain();
  }

  template <typename Body>
  std::optional<std::string> reported(Body&& body) {
    std::optional<std::string> outcome;
    try {
      body();
    } catch (JSError& error) {
      outcome = deliver(error);
    } catch (const std::exception& error) {
      outcome = std::string(error.what());
    }
    auto drained = drain();
    return outcome.has_value() ? outcome : drained;
  }

  std::optional<std::string> drain() {
    std::optional<std::string> first;
    for (;;) {
      try {
        if (rt().drainMicrotasks()) return first;
      } catch (JSError& error) {
        auto outcome = deliver(error);
        if (!first.has_value()) first = outcome;
      } catch (const std::exception& error) {
        if (!first.has_value()) first = std::string(error.what());
      }
    }
  }

  std::optional<std::string> deliver(JSError& error) {
    try {
      Value handler = rt().global().getProperty(rt(), "reportError");
      if (handler.isObject() && handler.getObject(rt()).isFunction(rt())) {
        handler.getObject(rt()).getFunction(rt()).call(rt(), error.value());
        return std::nullopt;
      }
    } catch (JSError& nested) {
      return describe(error) + "\nreportError threw: " + describe(nested);
    } catch (const std::exception& nested) {
      return describe(error) + "\nreportError threw: " + nested.what();
    }
    return describe(error);
  }

  void invoke(const std::string& name, const std::string& argumentsJson,
              bool isRequired) {
    Runtime& r = rt();
    Value target = r.global().getProperty(r, name.c_str());
    if (!target.isObject() || !target.getObject(r).isFunction(r)) {
      if (isRequired)
        throw JSError(r, "The bundle didn't define " + name + ".");
      return;
    }
    Value parsed = r.global()
                       .getPropertyAsObject(r, "JSON")
                       .getPropertyAsFunction(r, "parse")
                       .call(r, String::createFromUtf8(r, argumentsJson));
    facebook::jsi::Array list = parsed.getObject(r).getArray(r);
    const size_t count = list.size(r);
    std::vector<Value> arguments;
    arguments.reserve(count);
    for (size_t index = 0; index < count; index++)
      arguments.push_back(list.getValueAtIndex(r, index));
    target.getObject(r).getFunction(r).callWithThis(
        r, r.global(), static_cast<const Value*>(arguments.data()), count);
  }

  void callHost(Runtime& r, jmethodID method, ...) {
    va_list arguments;
    va_start(arguments, method);
    env_->CallVoidMethodV(host_, method, arguments);
    va_end(arguments);
    hostFailed(r);
  }

  std::string readHost(Runtime& r, jmethodID method) {
    auto array =
        static_cast<jbyteArray>(env_->CallObjectMethod(host_, method));
    hostFailed(r);
    std::string text = fromJava(env_, array);
    if (array != nullptr) env_->DeleteLocalRef(array);
    return text;
  }

  void hostFailed(Runtime& r) {
    try {
      rethrowJava(env_);
    } catch (const JavaException& error) {
      throw JSError(r, std::string("The Android host failed: ") + error.what());
    }
  }

  void schedule(int id, double delayMs) {
    env_->CallVoidMethod(host_, onSchedule_, static_cast<jint>(id), delayMs);
    if (env_->ExceptionCheck()) {
      jthrowable throwable = env_->ExceptionOccurred();
      env_->ExceptionClear();
      __android_log_print(ANDROID_LOG_ERROR, kTag, "Could not schedule a timer: %s",
                          describeThrowable(env_, throwable).c_str());
      env_->DeleteLocalRef(throwable);
    }
  }

  void define(const char* name, unsigned count,
              facebook::jsi::HostFunctionType body) {
    Runtime& r = rt();
    r.global().setProperty(
        r, name,
        Function::createFromHostFunction(r, PropNameID::forAscii(r, name),
                                         count, std::move(body)));
  }

  void sendBytes(Runtime& r, jmethodID method, const std::string& text) {
    jbyteArray bytes = toJava(env_, text);
    callHost(r, method, bytes);
    if (bytes != nullptr) env_->DeleteLocalRef(bytes);
  }

  void install() {
    Runtime& r = rt();
    r.global().setProperty(r, "__nativeProtocol", Value(protocol_));
    r.global().setProperty(r, "__nativeTimeOrigin", Value(timeOriginMs_));

    define("__nativeCommit", 3,
           [this](Runtime& r, const Value&, const Value* args, size_t count) {
             expectCount(r, "__nativeCommit", count, 1);
             const std::string json =
                 stringArgument(r, "__nativeCommit", args, 0);
             std::optional<std::string> animation;
             if (count > 1 && !args[1].isUndefined())
               animation = stringArgument(r, "__nativeCommit", args, 1);
             const bool hasCompletion = count > 2 && !args[2].isUndefined();
             const double completion =
                 hasCompletion ? numberArgument(r, "__nativeCommit", args, 2)
                               : 0;
             jbyteArray jsonBytes = toJava(env_, json);
             jbyteArray animationBytes =
                 animation.has_value() ? toJava(env_, *animation) : nullptr;
             env_->CallVoidMethod(host_, onCommit_, jsonBytes, animationBytes,
                                  static_cast<jboolean>(hasCompletion),
                                  static_cast<jint>(completion));
             if (jsonBytes != nullptr) env_->DeleteLocalRef(jsonBytes);
             if (animationBytes != nullptr)
               env_->DeleteLocalRef(animationBytes);
             hostFailed(r);
             return Value::undefined();
           });
    define("__nativeNow", 0,
           [this](Runtime&, const Value&, const Value*, size_t) {
             return Value(now());
           });
    define("__nativeRequestFrame", 0,
           [this](Runtime& r, const Value&, const Value*, size_t) {
             callHost(r, onRequestFrame_);
             return Value::undefined();
           });
    define("__nativeInvoke", 3,
           [this](Runtime& r, const Value&, const Value* args, size_t count) {
             expectCount(r, "__nativeInvoke", count, 3);
             const double id = numberArgument(r, "__nativeInvoke", args, 0);
             jbyteArray method =
                 toJava(env_, stringArgument(r, "__nativeInvoke", args, 1));
             jbyteArray json =
                 toJava(env_, stringArgument(r, "__nativeInvoke", args, 2));
             env_->CallVoidMethod(host_, onInvoke_, static_cast<jint>(id),
                                  method, json);
             if (method != nullptr) env_->DeleteLocalRef(method);
             if (json != nullptr) env_->DeleteLocalRef(json);
             hostFailed(r);
             return Value::undefined();
           });
    define("__nativeAction", 3,
           [this](Runtime& r, const Value&, const Value* args, size_t count) {
             expectCount(r, "__nativeAction", count, 3);
             const double mount = numberArgument(r, "__nativeAction", args, 0);
             jbyteArray name =
                 toJava(env_, stringArgument(r, "__nativeAction", args, 1));
             jbyteArray json =
                 toJava(env_, stringArgument(r, "__nativeAction", args, 2));
             env_->CallVoidMethod(host_, onAction_, static_cast<jint>(mount),
                                  name, json);
             if (name != nullptr) env_->DeleteLocalRef(name);
             if (json != nullptr) env_->DeleteLocalRef(json);
             hostFailed(r);
             return Value::undefined();
           });
    define("__nativeLog", 2,
           [this](Runtime& r, const Value&, const Value* args, size_t count) {
             expectCount(r, "__nativeLog", count, 2);
             jbyteArray level =
                 toJava(env_, stringArgument(r, "__nativeLog", args, 0));
             jbyteArray message =
                 toJava(env_, stringArgument(r, "__nativeLog", args, 1));
             env_->CallVoidMethod(host_, onLog_, level, message);
             if (level != nullptr) env_->DeleteLocalRef(level);
             if (message != nullptr) env_->DeleteLocalRef(message);
             hostFailed(r);
             return Value::undefined();
           });
    define("__nativeEnvironment", 0,
           [this](Runtime& r, const Value&, const Value*, size_t) {
             return String::createFromUtf8(r, readHost(r, onEnvironment_));
           });
    define("__nativeStorageLoad", 0,
           [this](Runtime& r, const Value&, const Value*, size_t) {
             return String::createFromUtf8(r, readHost(r, onStorageLoad_));
           });
    define("__nativeStorageSave", 1,
           [this](Runtime& r, const Value&, const Value* args, size_t count) {
             expectCount(r, "__nativeStorageSave", count, 1);
             sendBytes(r, onStorageSave_,
                       stringArgument(r, "__nativeStorageSave", args, 0));
             return Value::undefined();
           });
    define("__nativeReportError", 1,
           [this](Runtime& r, const Value&, const Value* args, size_t count) {
             expectCount(r, "__nativeReportError", count, 1);
             sendBytes(r, onReportError_, describeValue(r, args[0]));
             return Value::undefined();
           });
    define("setTimeout", 2,
           [this](Runtime& r, const Value&, const Value* args, size_t count) {
             return startTimer(r, args, count, false);
           });
    define("setInterval", 2,
           [this](Runtime& r, const Value&, const Value* args, size_t count) {
             return startTimer(r, args, count, true);
           });
    define("clearTimeout", 1,
           [this](Runtime&, const Value&, const Value* args, size_t count) {
             clearTimer(args, count);
             return Value::undefined();
           });
    define("clearInterval", 1,
           [this](Runtime&, const Value&, const Value* args, size_t count) {
             clearTimer(args, count);
             return Value::undefined();
           });
  }

  void clearTimer(const Value* args, size_t count) {
    if (count > 0 && args[0].isNumber())
      timers_.erase(static_cast<int>(args[0].getNumber()));
  }

  Value startTimer(Runtime& r, const Value* args, size_t count,
                   bool repeats) {
    const char* name = repeats ? "setInterval" : "setTimeout";
    if (count == 0 || !args[0].isObject() ||
        !args[0].getObject(r).isFunction(r))
      throwTypeError(r, std::string(name) + " needs a function.");
    double delay = webIdlDelay(args, count);
    const int nesting = nesting_ + 1;
    if (nesting > kNestingLevel && delay < kMinimumDelayMs)
      delay = kMinimumDelayMs;
    if (repeats && delay < kMinimumDelayMs) delay = kMinimumDelayMs;
    auto extra = std::make_shared<std::vector<Value>>();
    for (size_t index = 2; index < count; index++)
      extra->emplace_back(r, args[index]);
    const int id = nextTimerId_++;
    timers_.emplace(
        id, Timer{std::make_shared<Function>(args[0].getObject(r).getFunction(r)),
                  std::move(extra), repeats, delay, nesting});
    schedule(id, delay);
    return Value(id);
  }

  JNIEnv* env_;
  jobject host_;
  int protocol_;
  std::chrono::steady_clock::time_point origin_;
  double timeOriginMs_;
  std::unique_ptr<HermesRuntime> runtime_;
  std::map<int, Timer> timers_;
  int nextTimerId_ = 1;
  int nesting_ = 0;
  jmethodID onCommit_{};
  jmethodID onInvoke_{};
  jmethodID onLog_{};
  jmethodID onRequestFrame_{};
  jmethodID onReportError_{};
  jmethodID onEnvironment_{};
  jmethodID onStorageLoad_{};
  jmethodID onStorageSave_{};
  jmethodID onAction_{};
  jmethodID onSchedule_{};
};

Engine* engineOf(jlong handle) { return reinterpret_cast<Engine*>(handle); }

jbyteArray result(JNIEnv* env, const std::optional<std::string>& outcome) {
  return outcome.has_value() ? toJava(env, *outcome) : nullptr;
}

jbyteArray closed(JNIEnv* env) {
  return toJava(env, "The engine has been destroyed.");
}

}  // namespace

extern "C" {

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
  return facebook::jni::initialize(vm, [] {});
}

JNIEXPORT jlong JNICALL Java_dev_sveltenative_host_NativeRuntime_create(
    JNIEnv* env, jobject, jobject host, jint protocol) {
  try {
    return reinterpret_cast<jlong>(new Engine(env, host, protocol));
  } catch (const std::exception& error) {
    if (!env->ExceptionCheck())
      env->ThrowNew(env->FindClass("java/lang/IllegalStateException"),
                    error.what());
    return 0;
  }
}

JNIEXPORT jdouble JNICALL
Java_dev_sveltenative_host_NativeRuntime_now(JNIEnv*, jobject, jlong handle) {
  return handle == 0 ? 0 : engineOf(handle)->now();
}

JNIEXPORT void JNICALL Java_dev_sveltenative_host_NativeRuntime_destroy(
    JNIEnv* env, jobject, jlong handle) {
  if (handle == 0) return;
  Engine* engine = engineOf(handle);
  engine->enter(env);
  delete engine;
}

JNIEXPORT jbyteArray JNICALL Java_dev_sveltenative_host_NativeRuntime_evaluate(
    JNIEnv* env, jobject, jlong handle, jbyteArray bytecode) {
  if (handle == 0) return closed(env);
  Engine* engine = engineOf(handle);
  engine->enter(env);
  return result(env, engine->evaluate(fromJava(env, bytecode)));
}

JNIEXPORT jbyteArray JNICALL Java_dev_sveltenative_host_NativeRuntime_mount(
    JNIEnv* env, jobject, jlong handle, jbyteArray argumentsJson) {
  if (handle == 0) return closed(env);
  Engine* engine = engineOf(handle);
  engine->enter(env);
  return result(env, engine->mount(fromJava(env, argumentsJson)));
}

JNIEXPORT jbyteArray JNICALL Java_dev_sveltenative_host_NativeRuntime_call(
    JNIEnv* env, jobject, jlong handle, jbyteArray name,
    jbyteArray argumentsJson) {
  if (handle == 0) return closed(env);
  Engine* engine = engineOf(handle);
  engine->enter(env);
  return result(env, engine->call(fromJava(env, name),
                                  fromJava(env, argumentsJson)));
}

JNIEXPORT jbyteArray JNICALL Java_dev_sveltenative_host_NativeRuntime_fireTimer(
    JNIEnv* env, jobject, jlong handle, jint id) {
  if (handle == 0) return nullptr;
  Engine* engine = engineOf(handle);
  engine->enter(env);
  return result(env, engine->fireTimer(id));
}

JNIEXPORT jbyteArray JNICALL Java_dev_sveltenative_host_NativeRuntime_bundle(
    JNIEnv* env, jobject, jlong handle) {
  if (handle == 0) return toJava(env, "null");
  Engine* engine = engineOf(handle);
  engine->enter(env);
  try {
    return toJava(env, engine->bundle());
  } catch (const std::exception&) {
    return toJava(env, "null");
  }
}

JNIEXPORT jlong JNICALL
Java_dev_sveltenative_host_NativeRuntime_threadInstructions(JNIEnv*, jobject) {
  return threadInstructions();
}

JNIEXPORT jbyteArray JNICALL Java_dev_sveltenative_host_NativeRuntime_counters(
    JNIEnv* env, jobject, jlong handle) {
  if (handle == 0) return toJava(env, "{}");
  Engine* engine = engineOf(handle);
  engine->enter(env);
  return toJava(env, engine->counters());
}

}
