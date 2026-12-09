#include <android/asset_manager_jni.h>
#include <android/log.h>
#include <hermes/hermes.h>
#include <jni.h>
#include <jsi/jsi.h>
#include <sveltenative.h>

#include <chrono>
#include <cmath>
#include <cstring>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

namespace jsi = facebook::jsi;

namespace {

constexpr const char* TAG = "SvelteNative";
constexpr int STRIDE = 31;

enum Flag : int32_t {
  VISIBLE = 1,
  CLIPS = 1 << 1,
  ITALIC = 1 << 2,
  DISABLED = 1 << 3,
  WRAPS = 1 << 4,
};

class Bytes : public jsi::Buffer {
 public:
  explicit Bytes(std::vector<uint8_t> bytes) : bytes_(std::move(bytes)) {}
  size_t size() const override { return bytes_.size(); }
  const uint8_t* data() const override { return bytes_.data(); }

 private:
  std::vector<uint8_t> bytes_;
};

std::u16string utf16(const uint8_t* data, size_t length) {
  std::u16string out;
  out.reserve(length);
  size_t i = 0;
  while (i < length) {
    uint32_t c = data[i];
    int extra = c < 0x80 ? 0 : c < 0xE0 ? 1 : c < 0xF0 ? 2 : 3;
    if (extra > 0) c &= 0x3F >> extra;
    if (i + extra >= length) break;
    for (int k = 1; k <= extra; ++k) c = (c << 6) | (data[i + k] & 0x3F);
    i += extra + 1;
    if (c >= 0x10000) {
      c -= 0x10000;
      out.push_back(static_cast<char16_t>(0xD800 + (c >> 10)));
      out.push_back(static_cast<char16_t>(0xDC00 + (c & 0x3FF)));
    } else {
      out.push_back(static_cast<char16_t>(c));
    }
  }
  return out;
}

jstring javaString(JNIEnv* env, const uint8_t* data, size_t length) {
  std::u16string text = utf16(data, length);
  return env->NewString(reinterpret_cast<const jchar*>(text.data()), static_cast<jsize>(text.size()));
}

int32_t argb(SnColor color) {
  auto channel = [](float value) {
    return static_cast<uint32_t>(std::lround(std::fmin(std::fmax(value, 0.0f), 1.0f) * 255.0f));
  };
  return static_cast<int32_t>(channel(color.a) << 24 | channel(color.r) << 16 | channel(color.g) << 8 | channel(color.b));
}

int32_t bits(float value) {
  int32_t out;
  std::memcpy(&out, &value, sizeof out);
  return out;
}

double now() {
  using namespace std::chrono;
  static const auto start = steady_clock::now();
  return duration<double, std::milli>(steady_clock::now() - start).count();
}

std::string describe(jsi::Runtime& rt, const jsi::Value& value) {
  if (value.isString()) return value.getString(rt).utf8(rt);
  return rt.global().getPropertyAsFunction(rt, "String").call(rt, value).getString(rt).utf8(rt);
}

jstring javaString(JNIEnv* env, const std::u16string& text) {
  return env->NewString(reinterpret_cast<const jchar*>(text.data()), static_cast<jsize>(text.size()));
}

struct Host {
  JavaVM* vm;
  jobject owner;
  jfloatArray measured;
  jmethodID measure;
  jmethodID render;
  jmethodID schedule;
  jmethodID cancel;
  jmethodID screenshot;
  jmethodID tap;
  jmethodID prefer;
  jmethodID send;
  jmethodID reload;
  std::string name;
  SnCore* core = nullptr;
  std::unique_ptr<facebook::hermes::HermesRuntime> runtime;
  std::unordered_map<int32_t, std::pair<jsi::Function, std::vector<jsi::Value>>> timers;
  int32_t nextTimer = 1;
  int depth = 0;
  std::vector<int32_t> frame;

  JNIEnv* env() const {
    JNIEnv* env = nullptr;
    vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6);
    return env;
  }

  void apply(jsi::Runtime& rt, const jsi::Object& words, const jsi::Array& list) {
    size_t length = static_cast<size_t>(words.getProperty(rt, "length").asNumber());
    size_t offset = static_cast<size_t>(words.getProperty(rt, "byteOffset").asNumber());
    jsi::ArrayBuffer buffer = words.getProperty(rt, "buffer").asObject(rt).getArrayBuffer(rt);
    auto* data = reinterpret_cast<const uint32_t*>(buffer.data(rt) + offset);
    size_t count = list.size(rt);
    std::vector<std::string> strings;
    strings.reserve(count);
    for (size_t i = 0; i < count; ++i) strings.push_back(list.getValueAtIndex(rt, i).asString(rt).utf8(rt));
    std::vector<SnStr> slices;
    slices.reserve(count);
    for (const auto& text : strings) slices.push_back({reinterpret_cast<const uint8_t*>(text.data()), text.size()});
    if (!sn_core_apply(core, data, length, slices.data(), slices.size())) {
      __android_log_print(ANDROID_LOG_ERROR, TAG, "sn_core_apply rejected an op buffer");
    }
    draw();
  }

  void draw() {
    size_t count = 0;
    const SnNode* nodes = sn_core_render(core, &count);
    JNIEnv* e = env();
    frame.assign(count * STRIDE, 0);
    jclass stringClass = e->FindClass("java/lang/String");
    jobjectArray texts = e->NewObjectArray(static_cast<jsize>(count), stringClass, nullptr);
    jobjectArray families = e->NewObjectArray(static_cast<jsize>(count), stringClass, nullptr);
    jobjectArray tags = e->NewObjectArray(static_cast<jsize>(count), stringClass, nullptr);
    std::string lastFamily;
    jstring family = nullptr;
    for (size_t i = 0; i < count; ++i) {
      const SnNode& node = nodes[i];
      int32_t* out = frame.data() + i * STRIDE;
      int32_t flags = (node.visible ? VISIBLE : 0) | (node.clips ? CLIPS : 0) | (node.font.italic ? ITALIC : 0) |
                      (node.disabled ? DISABLED : 0) | (node.font.wraps ? WRAPS : 0);
      out[0] = static_cast<int32_t>(node.id);
      out[1] = static_cast<int32_t>(node.parent);
      out[2] = bits(node.x);
      out[3] = bits(node.y);
      out[4] = bits(node.width);
      out[5] = bits(node.height);
      out[6] = flags;
      out[7] = bits(node.opacity);
      out[8] = argb(node.background);
      for (int side = 0; side < 4; ++side) {
        out[9 + side] = bits(node.border_width[side]);
        out[13 + side] = argb(node.border_color[side]);
        out[17 + side] = bits(node.border_radius[side]);
        out[27 + side] = bits(node.padding[side]);
      }
      out[21] = argb(node.color);
      out[22] = bits(node.font.size);
      out[23] = node.font.weight;
      out[24] = bits(node.font.letter_spacing);
      out[25] = bits(node.font.line_height);
      out[26] = node.text_align;
      if (node.tag.len > 0) {
        jstring tag = javaString(e, node.tag.ptr, node.tag.len);
        e->SetObjectArrayElement(tags, static_cast<jsize>(i), tag);
        e->DeleteLocalRef(tag);
      }
      if (node.text.len == 0) continue;
      jstring text = javaString(e, node.text.ptr, node.text.len);
      e->SetObjectArrayElement(texts, static_cast<jsize>(i), text);
      e->DeleteLocalRef(text);
      std::string name(reinterpret_cast<const char*>(node.font.family.ptr), node.font.family.len);
      if (family == nullptr || name != lastFamily) {
        if (family != nullptr) e->DeleteLocalRef(family);
        family = javaString(e, node.font.family.ptr, node.font.family.len);
        lastFamily = name;
      }
      e->SetObjectArrayElement(families, static_cast<jsize>(i), family);
    }
    if (family != nullptr) e->DeleteLocalRef(family);
    jintArray packed = e->NewIntArray(static_cast<jsize>(frame.size()));
    e->SetIntArrayRegion(packed, 0, static_cast<jsize>(frame.size()), frame.data());
    e->CallVoidMethod(owner, render, packed, static_cast<jint>(count), texts, families, tags);
    e->DeleteLocalRef(packed);
    e->DeleteLocalRef(texts);
    e->DeleteLocalRef(families);
    e->DeleteLocalRef(tags);
    e->DeleteLocalRef(stringClass);
  }

  template <typename Body>
  static void attempt(Body&& body) {
    try {
      body();
    } catch (const jsi::JSError& error) {
      __android_log_print(ANDROID_LOG_ERROR, TAG, "%s\n%s", error.getMessage().c_str(), error.getStack().c_str());
    } catch (const jsi::JSIException& error) {
      __android_log_print(ANDROID_LOG_ERROR, TAG, "%s", error.what());
    }
  }

  template <typename Body>
  void enter(Body&& body) {
    ++depth;
    attempt(body);
    if (depth > 1) {
      --depth;
      return;
    }
    attempt([this] {
      while (!runtime->drainMicrotasks()) {
      }
    });
    --depth;
  }

  void check(jsi::Runtime& rt, JNIEnv* e) {
    if (!e->ExceptionCheck()) return;
    e->ExceptionDescribe();
    e->ExceptionClear();
    throw jsi::JSError(rt, "the Android host threw");
  }

  jsi::Value layout(jsi::Runtime& rt) {
    size_t count = 0;
    const SnNode* nodes = sn_core_render(core, &count);
    std::unordered_map<uint32_t, std::pair<float, float>> origins;
    jsi::Array out(rt, count * 5);
    for (size_t i = 0; i < count; ++i) {
      const SnNode& node = nodes[i];
      auto parent = origins.find(node.parent);
      float x = node.x + (parent == origins.end() ? 0 : parent->second.first);
      float y = node.y + (parent == origins.end() ? 0 : parent->second.second);
      origins[node.id] = {x, y};
      double values[5] = {static_cast<double>(node.id), x, y, node.width, node.height};
      for (size_t k = 0; k < 5; ++k) out.setValueAtIndex(rt, i * 5 + k, values[k]);
    }
    return out;
  }

  jsi::Value computed(jsi::Runtime& rt, uint32_t id, const std::string& property) {
    SnStr value = sn_core_computed(core, id, {reinterpret_cast<const uint8_t*>(property.data()), property.size()});
    if (value.len == 0) return jsi::Value::null();
    return jsi::String::createFromUtf8(rt, value.ptr, value.len);
  }

  void install() {
    jsi::Runtime& rt = *runtime;
    jsi::Object global = rt.global();
    auto function = [&rt](const char* name, unsigned params, jsi::HostFunctionType body) {
      return jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, name), params, std::move(body));
    };

    jsi::Object bridge(rt);
    bridge.setProperty(rt, "apply", function("apply", 2, [this](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
      if (count >= 2) apply(rt, args[0].asObject(rt), args[1].asObject(rt).asArray(rt));
      return jsi::Value::undefined();
    }));
    bridge.setProperty(rt, "platform", jsi::String::createFromAscii(rt, "android"));
    bridge.setProperty(rt, "name", jsi::String::createFromUtf8(rt, name));
    bridge.setProperty(rt, "layout", function("layout", 0, [this](jsi::Runtime& rt, const jsi::Value&, const jsi::Value*, size_t) {
      return layout(rt);
    }));
    bridge.setProperty(rt, "computed", function("computed", 2, [this](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
      if (count < 2) return jsi::Value::null();
      return computed(rt, static_cast<uint32_t>(args[0].asNumber()), args[1].asString(rt).utf8(rt));
    }));
    bridge.setProperty(rt, "screenshot", function("screenshot", 0, [this](jsi::Runtime& rt, const jsi::Value&, const jsi::Value*, size_t) {
      JNIEnv* e = env();
      auto png = static_cast<jstring>(e->CallObjectMethod(owner, screenshot));
      check(rt, e);
      const char* chars = e->GetStringUTFChars(png, nullptr);
      jsi::Value out = jsi::String::createFromAscii(rt, chars);
      e->ReleaseStringUTFChars(png, chars);
      e->DeleteLocalRef(png);
      return out;
    }));
    bridge.setProperty(rt, "tap", function("tap", 2, [this](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
      if (count < 2) return jsi::Value::undefined();
      JNIEnv* e = env();
      e->CallVoidMethod(owner, tap, static_cast<jfloat>(args[0].asNumber()), static_cast<jfloat>(args[1].asNumber()));
      check(rt, e);
      return jsi::Value::undefined();
    }));
    bridge.setProperty(rt, "setEnv", function("setEnv", 1, [this](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
      if (count < 1 || !args[0].isObject()) return jsi::Value::undefined();
      jsi::Object options = args[0].asObject(rt);
      jsi::Value dark = options.getProperty(rt, "dark");
      jsi::Value fontScale = options.getProperty(rt, "fontScale");
      JNIEnv* e = env();
      e->CallVoidMethod(owner, prefer, static_cast<jint>(dark.isBool() ? dark.getBool() : -1),
                        static_cast<jfloat>(fontScale.isNumber() ? fontScale.asNumber() : NAN));
      check(rt, e);
      return jsi::Value::undefined();
    }));
    bridge.setProperty(rt, "send", function("send", 1, [this](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
      if (count < 1) return jsi::Value::undefined();
      JNIEnv* e = env();
      jstring text = javaString(e, args[0].asString(rt).utf16(rt));
      e->CallVoidMethod(owner, send, text);
      e->DeleteLocalRef(text);
      check(rt, e);
      return jsi::Value::undefined();
    }));
    bridge.setProperty(rt, "reload", function("reload", 0, [this](jsi::Runtime& rt, const jsi::Value&, const jsi::Value*, size_t) {
      JNIEnv* e = env();
      e->CallVoidMethod(owner, reload);
      check(rt, e);
      return jsi::Value::undefined();
    }));
    global.setProperty(rt, "__sveltenative", bridge);

    jsi::Object console(rt);
    auto logger = [&](const char* name, int priority) {
      console.setProperty(rt, name, function(name, 0, [priority](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
        std::string line;
        for (size_t i = 0; i < count; ++i) {
          if (i > 0) line += ' ';
          line += describe(rt, args[i]);
        }
        __android_log_write(priority, TAG, line.c_str());
        return jsi::Value::undefined();
      }));
    };
    logger("log", ANDROID_LOG_INFO);
    logger("info", ANDROID_LOG_INFO);
    logger("debug", ANDROID_LOG_DEBUG);
    logger("warn", ANDROID_LOG_WARN);
    logger("error", ANDROID_LOG_ERROR);
    global.setProperty(rt, "console", console);

    jsi::Object performance(rt);
    performance.setProperty(rt, "now", function("now", 0, [](jsi::Runtime&, const jsi::Value&, const jsi::Value*, size_t) {
      return jsi::Value(now());
    }));
    global.setProperty(rt, "performance", performance);

    global.setProperty(rt, "setTimeout", function("setTimeout", 2, [this](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
      if (count == 0 || !args[0].isObject()) return jsi::Value::undefined();
      int32_t id = nextTimer++;
      double delay = count > 1 && args[1].isNumber() ? args[1].asNumber() : 0;
      std::vector<jsi::Value> rest;
      for (size_t i = 2; i < count; ++i) rest.emplace_back(rt, args[i]);
      timers.emplace(id, std::make_pair(args[0].asObject(rt).asFunction(rt), std::move(rest)));
      env()->CallVoidMethod(owner, schedule, id, static_cast<jlong>(std::fmax(delay, 0)));
      return jsi::Value(id);
    }));
    global.setProperty(rt, "clearTimeout", function("clearTimeout", 1, [this](jsi::Runtime&, const jsi::Value&, const jsi::Value* args, size_t count) {
      if (count > 0 && args[0].isNumber()) {
        auto id = static_cast<int32_t>(args[0].asNumber());
        if (timers.erase(id) > 0) env()->CallVoidMethod(owner, cancel, id);
      }
      return jsi::Value::undefined();
    }));

    if (global.getProperty(rt, "queueMicrotask").isUndefined()) {
      global.setProperty(rt, "queueMicrotask", function("queueMicrotask", 1, [](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
        if (count > 0) rt.queueMicrotask(args[0].asObject(rt).asFunction(rt));
        return jsi::Value::undefined();
      }));
    }
  }

  void fire(int32_t id) {
    auto timer = timers.find(id);
    if (timer == timers.end()) return;
    auto [callback, args] = std::move(timer->second);
    timers.erase(timer);
    enter([&] { callback.call(*runtime, static_cast<const jsi::Value*>(args.data()), args.size()); });
  }

  jsi::Value callBridge(const char* method, const jsi::Value& first, const jsi::Value& second) {
    jsi::Runtime& rt = *runtime;
    jsi::Value handler = rt.global().getPropertyAsObject(rt, "__sveltenative").getProperty(rt, method);
    if (!handler.isObject()) return jsi::Value::undefined();
    return handler.asObject(rt).asFunction(rt).call(rt, first, second);
  }

  bool dispatch(uint32_t id, const std::string& type) {
    bool result = false;
    enter([&] {
      jsi::Value value = callBridge("dispatch", jsi::Value(static_cast<double>(id)), jsi::String::createFromUtf8(*runtime, type));
      result = value.isBool() && value.getBool();
    });
    return result;
  }

  void receive(const std::u16string& text) {
    enter([&] { callBridge("receive", jsi::String::createFromUtf16(*runtime, text.data(), text.size()), jsi::Value::undefined()); });
  }

  void evaluate(std::shared_ptr<const jsi::Buffer> code, const std::string& url) {
    enter([&] { runtime->evaluateJavaScript(std::move(code), url); });
  }
};

SnMeasured measureText(void* context, SnStr text, const SnFont* font, float maxWidth) {
  auto* host = static_cast<Host*>(context);
  JNIEnv* e = host->env();
  jstring content = javaString(e, text.ptr, text.len);
  jstring family = javaString(e, font->family.ptr, font->family.len);
  e->CallVoidMethod(host->owner, host->measure, content, family, font->size, static_cast<jint>(font->weight),
                    static_cast<jboolean>(font->italic), font->letter_spacing, font->line_height,
                    static_cast<jboolean>(font->wraps), maxWidth, host->measured);
  e->DeleteLocalRef(content);
  e->DeleteLocalRef(family);
  float out[3] = {0, 0, 0};
  e->GetFloatArrayRegion(host->measured, 0, 3, out);
  return {out[0], out[1], out[2]};
}

Host* from(jlong handle) {
  return reinterpret_cast<Host*>(handle);
}

}  // namespace

extern "C" {

JNIEXPORT jlong JNICALL Java_dev_sveltenative_NativeHost_nativeCreate(JNIEnv* env, jobject owner, jfloatArray measured,
                                                                      jstring name) {
  auto* host = new Host();
  env->GetJavaVM(&host->vm);
  const char* chars = env->GetStringUTFChars(name, nullptr);
  host->name = chars;
  env->ReleaseStringUTFChars(name, chars);
  host->owner = env->NewGlobalRef(owner);
  host->measured = static_cast<jfloatArray>(env->NewGlobalRef(measured));
  jclass type = env->GetObjectClass(owner);
  host->measure = env->GetMethodID(type, "measure", "(Ljava/lang/String;Ljava/lang/String;FIZFFZF[F)V");
  host->render = env->GetMethodID(type, "render", "([II[Ljava/lang/String;[Ljava/lang/String;[Ljava/lang/String;)V");
  host->schedule = env->GetMethodID(type, "scheduleTimer", "(IJ)V");
  host->cancel = env->GetMethodID(type, "cancelTimer", "(I)V");
  host->screenshot = env->GetMethodID(type, "screenshot", "()Ljava/lang/String;");
  host->tap = env->GetMethodID(type, "tap", "(FF)V");
  host->prefer = env->GetMethodID(type, "prefer", "(IF)V");
  host->send = env->GetMethodID(type, "send", "(Ljava/lang/String;)V");
  host->reload = env->GetMethodID(type, "reload", "()V");
  env->DeleteLocalRef(type);
  host->core = sn_core_new(host, measureText);
  host->runtime = facebook::hermes::makeHermesRuntime(
      ::hermes::vm::RuntimeConfig::Builder().withMicrotaskQueue(true).build());
  host->install();
  return reinterpret_cast<jlong>(host);
}

JNIEXPORT void JNICALL Java_dev_sveltenative_NativeHost_nativeSetEnv(JNIEnv*, jobject, jlong handle, jfloat width,
                                                                      jfloat height, jfloat fontScale, jboolean dark,
                                                                      jboolean reducedMotion) {
  sn_core_set_env(from(handle)->core, SnEnv{width, height, fontScale, static_cast<bool>(dark), false, true,
                                             static_cast<bool>(reducedMotion)});
}

JNIEXPORT void JNICALL Java_dev_sveltenative_NativeHost_nativeRun(JNIEnv* env, jobject, jlong handle, jobject assets,
                                                                  jstring path) {
  Host* host = from(handle);
  const char* name = env->GetStringUTFChars(path, nullptr);
  AAsset* asset = AAssetManager_open(AAssetManager_fromJava(env, assets), name, AASSET_MODE_BUFFER);
  std::string url = name;
  env->ReleaseStringUTFChars(path, name);
  if (asset == nullptr) {
    __android_log_print(ANDROID_LOG_ERROR, TAG, "missing asset %s", url.c_str());
    return;
  }
  auto* start = static_cast<const uint8_t*>(AAsset_getBuffer(asset));
  std::vector<uint8_t> bytes(start, start + AAsset_getLength(asset));
  AAsset_close(asset);
  host->evaluate(std::make_shared<Bytes>(std::move(bytes)), url);
}

JNIEXPORT void JNICALL Java_dev_sveltenative_NativeHost_nativeEvaluate(JNIEnv* env, jobject, jlong handle,
                                                                       jbyteArray source, jstring url) {
  const char* chars = env->GetStringUTFChars(url, nullptr);
  std::string name = chars;
  env->ReleaseStringUTFChars(url, chars);
  std::string code(static_cast<size_t>(env->GetArrayLength(source)), '\0');
  env->GetByteArrayRegion(source, 0, static_cast<jsize>(code.size()), reinterpret_cast<jbyte*>(code.data()));
  from(handle)->evaluate(std::make_shared<jsi::StringBuffer>(std::move(code)), name);
}

JNIEXPORT void JNICALL Java_dev_sveltenative_NativeHost_nativeReceive(JNIEnv* env, jobject, jlong handle, jstring text) {
  const jchar* chars = env->GetStringChars(text, nullptr);
  std::u16string message(reinterpret_cast<const char16_t*>(chars), static_cast<size_t>(env->GetStringLength(text)));
  env->ReleaseStringChars(text, chars);
  from(handle)->receive(message);
}

JNIEXPORT void JNICALL Java_dev_sveltenative_NativeHost_nativeRender(JNIEnv*, jobject, jlong handle) {
  from(handle)->draw();
}

JNIEXPORT jint JNICALL Java_dev_sveltenative_NativeHost_nativeHitTest(JNIEnv*, jobject, jlong handle, jfloat x,
                                                                      jfloat y) {
  return static_cast<jint>(sn_core_hit_test(from(handle)->core, x, y));
}

JNIEXPORT void JNICALL Java_dev_sveltenative_NativeHost_nativePress(JNIEnv*, jobject, jlong handle, jint id) {
  sn_core_press(from(handle)->core, static_cast<uint32_t>(id));
}

JNIEXPORT jboolean JNICALL Java_dev_sveltenative_NativeHost_nativeDispatch(JNIEnv* env, jobject, jlong handle, jint id,
                                                                           jstring type) {
  const char* chars = env->GetStringUTFChars(type, nullptr);
  std::string name = chars;
  env->ReleaseStringUTFChars(type, chars);
  return from(handle)->dispatch(static_cast<uint32_t>(id), name);
}

JNIEXPORT void JNICALL Java_dev_sveltenative_NativeHost_nativeFireTimer(JNIEnv*, jobject, jlong handle, jint id) {
  from(handle)->fire(id);
}

JNIEXPORT void JNICALL Java_dev_sveltenative_NativeHost_nativeDestroy(JNIEnv* env, jobject, jlong handle) {
  Host* host = from(handle);
  host->timers.clear();
  host->runtime.reset();
  sn_core_free(host->core);
  env->DeleteGlobalRef(host->owner);
  env->DeleteGlobalRef(host->measured);
  delete host;
}
}
