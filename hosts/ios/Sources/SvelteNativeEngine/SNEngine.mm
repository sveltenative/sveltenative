#import "SNEngine.h"

#import <QuartzCore/QuartzCore.h>
#import <os/log.h>

#include <SvelteNativeCore/sveltenative.h>
#include <hermes/hermes.h>
#include <jsi/jsi.h>

#include <algorithm>
#include <string>
#include <unordered_map>
#include <vector>

using namespace facebook;

namespace {

class DataBuffer final : public jsi::Buffer {
 public:
  explicit DataBuffer(NSData *data) : data_(data) {}
  size_t size() const override { return data_.length; }
  const uint8_t *data() const override { return static_cast<const uint8_t *>(data_.bytes); }

 private:
  NSData *data_;
};

os_log_t engineLog() {
  static os_log_t log = os_log_create("dev.sveltenative", "js");
  return log;
}

void report(os_log_type_t type, const std::string &message) {
  os_log_with_type(engineLog(), type, "%{public}s", message.c_str());
}

NSString *string(jsi::Runtime &rt, const jsi::Value &value) {
  return @(value.asString(rt).utf8(rt).c_str());
}

}

@implementation SNEngine {
 @public
  SnCore *_core;
  __weak id<SNEngineDelegate> _delegate;
  std::unique_ptr<facebook::hermes::HermesRuntime> _runtime;
  std::unordered_map<uint32_t, jsi::Function> _timers;
  uint32_t _nextTimer;
  int _depth;
}

template <typename Body>
static bool enter(SNEngine *engine, Body &&body) {
  jsi::Runtime &rt = *engine->_runtime;
  bool ok = true;
  engine->_depth++;
  try {
    body(rt);
  } catch (const std::exception &error) {
    report(OS_LOG_TYPE_ERROR, error.what());
    ok = false;
  }
  engine->_depth--;
  if (engine->_depth > 0) return ok;
  try {
    while (!rt.drainMicrotasks()) {
    }
  } catch (const std::exception &error) {
    report(OS_LOG_TYPE_ERROR, error.what());
    ok = false;
  }
  return ok;
}

static void apply(SNEngine *engine, jsi::Runtime &rt, const jsi::Value &wordsValue, const jsi::Value &stringsValue) {
  jsi::Object words = wordsValue.asObject(rt);
  auto length = static_cast<size_t>(words.getProperty(rt, "length").asNumber());
  auto offset = static_cast<size_t>(words.getProperty(rt, "byteOffset").asNumber());
  jsi::ArrayBuffer buffer = words.getPropertyAsObject(rt, "buffer").getArrayBuffer(rt);
  auto data = reinterpret_cast<const uint32_t *>(buffer.data(rt) + offset);

  jsi::Array array = stringsValue.asObject(rt).asArray(rt);
  size_t count = array.size(rt);
  std::vector<std::string> strings;
  strings.reserve(count);
  for (size_t i = 0; i < count; i++) strings.push_back(array.getValueAtIndex(rt, i).asString(rt).utf8(rt));
  std::vector<SnStr> slices;
  slices.reserve(count);
  for (const auto &string : strings) slices.push_back({reinterpret_cast<const uint8_t *>(string.data()), string.size()});

  if (!sn_core_apply(engine->_core, data, length, slices.data(), slices.size()))
    report(OS_LOG_TYPE_ERROR, "sn_core_apply rejected the op buffer");
  [engine->_delegate engineDidApply];
}

static jsi::Value layout(SNEngine *engine, jsi::Runtime &rt) {
  size_t count = 0;
  const SnNode *nodes = sn_core_render(engine->_core, &count);
  std::unordered_map<uint32_t, std::pair<float, float>> origins;
  jsi::Array out(rt, count * 5);
  for (size_t i = 0; i < count; i++) {
    const SnNode &node = nodes[i];
    auto parent = origins.find(node.parent);
    float x = node.x + (parent == origins.end() ? 0 : parent->second.first);
    float y = node.y + (parent == origins.end() ? 0 : parent->second.second);
    origins[node.id] = {x, y};
    const double values[] = {static_cast<double>(node.id), x, y, node.width, node.height};
    for (size_t j = 0; j < 5; j++) out.setValueAtIndex(rt, i * 5 + j, values[j]);
  }
  return out;
}

static jsi::Value computed(SNEngine *engine, jsi::Runtime &rt, const jsi::Value &id, const jsi::Value &property) {
  std::string name = property.asString(rt).utf8(rt);
  SnStr value = sn_core_computed(engine->_core, static_cast<uint32_t>(id.asNumber()),
                                 {reinterpret_cast<const uint8_t *>(name.data()), name.size()});
  if (value.ptr == nullptr || value.len == 0) return jsi::Value::null();
  return jsi::String::createFromUtf8(rt, value.ptr, value.len);
}

static std::string describe(jsi::Runtime &rt, const jsi::Value *args, size_t count) {
  std::string out;
  for (size_t i = 0; i < count; i++) {
    if (i > 0) out += ' ';
    out += args[i].toString(rt).utf8(rt);
  }
  return out;
}

- (instancetype)initWithCore:(SnCore *)core name:(NSString *)name delegate:(id<SNEngineDelegate>)delegate {
  if ((self = [super init])) {
    _core = core;
    _delegate = delegate;
    _runtime = facebook::hermes::makeHermesRuntime(::hermes::vm::RuntimeConfig::Builder().withMicrotaskQueue(true).build());
    [self installGlobals:name];
  }
  return self;
}

- (void)dealloc {
  _timers.clear();
  _runtime.reset();
}

- (void)installGlobals:(NSString *)name {
  jsi::Runtime &rt = *_runtime;
  jsi::Object global = rt.global();
  __weak SNEngine *weak = self;
  auto function = [&rt](const char *name, unsigned params, jsi::HostFunctionType body) {
    return jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, name), params, std::move(body));
  };
  auto method = [&](jsi::Object &target, const char *name, unsigned params,
                    std::function<jsi::Value(SNEngine *, jsi::Runtime &, const jsi::Value *, size_t)> body) {
    target.setProperty(rt, name, function(name, params, [weak, params, body](jsi::Runtime &rt, const jsi::Value &, const jsi::Value *args, size_t count) {
      SNEngine *engine = weak;
      if (engine == nil || count < params) return jsi::Value::undefined();
      return body(engine, rt, args, count);
    }));
  };

  jsi::Object host(rt);
  host.setProperty(rt, "platform", jsi::String::createFromAscii(rt, "ios"));
  host.setProperty(rt, "name", jsi::String::createFromUtf8(rt, name.UTF8String));
  method(host, "apply", 2, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    apply(engine, rt, args[0], args[1]);
    return jsi::Value::undefined();
  });
  method(host, "layout", 0, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *, size_t) {
    return layout(engine, rt);
  });
  method(host, "computed", 2, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    return computed(engine, rt, args[0], args[1]);
  });
  method(host, "screenshot", 0, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *, size_t) {
    return jsi::Value(jsi::String::createFromUtf8(rt, [engine->_delegate engineScreenshot].UTF8String));
  });
  method(host, "tap", 2, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    [engine->_delegate engineTapAtX:args[0].asNumber() y:args[1].asNumber()];
    return jsi::Value::undefined();
  });
  method(host, "setEnv", 1, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    jsi::Object env = args[0].asObject(rt);
    NSMutableDictionary<NSString *, NSNumber *> *values = [NSMutableDictionary dictionary];
    for (const char *key : {"dark", "fontScale", "width", "height"}) {
      jsi::Value value = env.getProperty(rt, key);
      if (value.isBool()) values[@(key)] = @(value.getBool());
      else if (value.isNumber()) values[@(key)] = @(value.getNumber());
    }
    [engine->_delegate engineSetEnv:values];
    return jsi::Value::undefined();
  });
  method(host, "send", 1, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    [engine->_delegate engineSend:string(rt, args[0])];
    return jsi::Value::undefined();
  });
  method(host, "reload", 0, [](SNEngine *engine, jsi::Runtime &, const jsi::Value *, size_t) {
    [engine->_delegate engineReload];
    return jsi::Value::undefined();
  });
  global.setProperty(rt, "__sveltenative", host);

  if (!global.hasProperty(rt, "queueMicrotask")) {
    global.setProperty(rt, "queueMicrotask", function("queueMicrotask", 1, [](jsi::Runtime &rt, const jsi::Value &, const jsi::Value *args, size_t count) {
      if (count >= 1) rt.queueMicrotask(args[0].asObject(rt).asFunction(rt));
      return jsi::Value::undefined();
    }));
  }

  method(global, "setTimeout", 1, [weak](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t count) {
    uint32_t id = ++engine->_nextTimer;
    engine->_timers.emplace(id, args[0].asObject(rt).asFunction(rt));
    double delay = count >= 2 && args[1].isNumber() ? std::max(0.0, args[1].getNumber()) : 0;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, static_cast<int64_t>(delay * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
      [weak fire:id];
    });
    return jsi::Value(static_cast<double>(id));
  });
  method(global, "clearTimeout", 1, [](SNEngine *engine, jsi::Runtime &, const jsi::Value *args, size_t) {
    if (args[0].isNumber()) engine->_timers.erase(static_cast<uint32_t>(args[0].getNumber()));
    return jsi::Value::undefined();
  });

  if (!global.hasProperty(rt, "performance")) {
    jsi::Object performance(rt);
    performance.setProperty(rt, "now", function("now", 0, [](jsi::Runtime &, const jsi::Value &, const jsi::Value *, size_t) {
      return jsi::Value(CACurrentMediaTime() * 1000);
    }));
    global.setProperty(rt, "performance", performance);
  }

  jsi::Object console(rt);
  const std::pair<const char *, os_log_type_t> levels[] = {
      {"log", OS_LOG_TYPE_DEFAULT}, {"info", OS_LOG_TYPE_INFO}, {"debug", OS_LOG_TYPE_DEBUG},
      {"warn", OS_LOG_TYPE_ERROR}, {"error", OS_LOG_TYPE_FAULT},
  };
  for (const auto &[name, type] : levels) {
    os_log_type_t level = type;
    console.setProperty(rt, name, function(name, 0, [level](jsi::Runtime &rt, const jsi::Value &, const jsi::Value *args, size_t count) {
      report(level, describe(rt, args, count));
      return jsi::Value::undefined();
    }));
  }
  global.setProperty(rt, "console", console);
}

- (void)fire:(uint32_t)id {
  auto found = _timers.find(id);
  if (found == _timers.end()) return;
  jsi::Function callback = std::move(found->second);
  _timers.erase(found);
  enter(self, [&](jsi::Runtime &rt) { callback.call(rt); });
}

- (BOOL)evaluate:(NSData *)script sourceURL:(NSString *)sourceURL {
  return enter(self, [&](jsi::Runtime &rt) {
    rt.evaluateJavaScript(std::make_shared<DataBuffer>(script), sourceURL.UTF8String);
  });
}

- (BOOL)dispatch:(uint32_t)target type:(NSString *)type {
  bool proceed = false;
  enter(self, [&](jsi::Runtime &rt) {
    jsi::Value dispatch = rt.global().getPropertyAsObject(rt, "__sveltenative").getProperty(rt, "dispatch");
    if (!dispatch.isObject()) return;
    jsi::Value result = dispatch.getObject(rt).getFunction(rt).call(
        rt, static_cast<double>(target), jsi::String::createFromUtf8(rt, type.UTF8String));
    proceed = result.isBool() && result.getBool();
  });
  return proceed;
}

- (void)receive:(NSString *)text {
  enter(self, [&](jsi::Runtime &rt) {
    jsi::Value receive = rt.global().getPropertyAsObject(rt, "__sveltenative").getProperty(rt, "receive");
    if (!receive.isObject()) return;
    receive.getObject(rt).getFunction(rt).call(rt, jsi::String::createFromUtf8(rt, text.UTF8String));
  });
}

@end
