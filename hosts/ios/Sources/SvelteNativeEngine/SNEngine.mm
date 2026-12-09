#import "SNEngine.h"

#import <QuartzCore/QuartzCore.h>
#import <os/log.h>

#include <SvelteNativeCore/sveltenative.h>
#include <hermes/hermes.h>
#include <jsi/jsi.h>

#include <algorithm>
#include <string>
#include <unordered_map>
#include <unordered_set>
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

enum Op : uint32_t {
  CreateElement = 1,
  CreateText,
  CreateComment,
  CreateFragment,
  Insert,
  Remove,
  SetText,
  SetAttribute,
  RemoveAttribute,
  SetState,
  AddSheet,
  RemoveSheet,
  Destroy,
};

size_t arity(uint32_t code) {
  switch (code) {
    case CreateComment:
    case CreateFragment:
    case Remove:
    case RemoveSheet:
    case Destroy:
      return 1;
    case CreateElement:
    case CreateText:
    case SetText:
    case RemoveAttribute:
    case SetState:
    case AddSheet:
      return 2;
    case Insert:
    case SetAttribute:
      return 3;
    default:
      return 0;
  }
}

os_log_t engineLog() {
  static os_log_t log = os_log_create("dev.sveltenative", "js");
  return log;
}

void report(os_log_type_t type, const std::string &message) {
  os_log_with_type(engineLog(), type, "%{public}s", message.c_str());
}

}

@implementation SNEngine {
 @public
  SnCore *_core;
  void (^_onApply)(void);
  std::unique_ptr<facebook::hermes::HermesRuntime> _runtime;
  std::unordered_map<uint32_t, jsi::Function> _timers;
  std::unordered_map<uint32_t, std::string> _tags;
  std::unordered_set<uint32_t> _disabled;
  uint32_t _nextTimer;
}

template <typename Body>
static bool enter(SNEngine *engine, Body &&body) {
  jsi::Runtime &rt = *engine->_runtime;
  bool ok = true;
  try {
    body(rt);
  } catch (const std::exception &error) {
    report(OS_LOG_TYPE_ERROR, error.what());
    ok = false;
  }
  try {
    while (!rt.drainMicrotasks()) {
    }
  } catch (const std::exception &error) {
    report(OS_LOG_TYPE_ERROR, error.what());
    ok = false;
  }
  return ok;
}

static void track(SNEngine *engine, const uint32_t *words, size_t count, const std::vector<std::string> &strings) {
  auto string = [&](uint32_t index) -> const std::string * {
    return index < strings.size() ? &strings[index] : nullptr;
  };
  size_t at = 0;
  while (at < count) {
    size_t n = arity(words[at]);
    if (n == 0 || at + n >= count) break;
    const uint32_t *args = words + at + 1;
    switch (words[at]) {
      case CreateElement:
        if (auto tag = string(args[1])) engine->_tags[args[0]] = *tag;
        break;
      case SetAttribute:
        if (auto name = string(args[1]); name && *name == "disabled") engine->_disabled.insert(args[0]);
        break;
      case RemoveAttribute:
        if (auto name = string(args[1]); name && *name == "disabled") engine->_disabled.erase(args[0]);
        break;
      case Destroy:
        engine->_tags.erase(args[0]);
        engine->_disabled.erase(args[0]);
        break;
      default:
        break;
    }
    at += 1 + n;
  }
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

  track(engine, data, length, strings);
  if (!sn_core_apply(engine->_core, data, length, slices.data(), slices.size()))
    report(OS_LOG_TYPE_ERROR, "sn_core_apply rejected the op buffer");
  engine->_onApply();
}

static std::string describe(jsi::Runtime &rt, const jsi::Value *args, size_t count) {
  std::string out;
  for (size_t i = 0; i < count; i++) {
    if (i > 0) out += ' ';
    out += args[i].toString(rt).utf8(rt);
  }
  return out;
}

- (instancetype)initWithCore:(SnCore *)core onApply:(void (^)(void))onApply {
  if ((self = [super init])) {
    _core = core;
    _onApply = [onApply copy];
    _runtime = facebook::hermes::makeHermesRuntime(::hermes::vm::RuntimeConfig::Builder().withMicrotaskQueue(true).build());
    [self installGlobals];
  }
  return self;
}

- (void)dealloc {
  _timers.clear();
  _runtime.reset();
}

- (void)installGlobals {
  jsi::Runtime &rt = *_runtime;
  jsi::Object global = rt.global();
  __weak SNEngine *weak = self;
  auto function = [&rt](const char *name, unsigned params, jsi::HostFunctionType body) {
    return jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, name), params, std::move(body));
  };

  jsi::Object host(rt);
  host.setProperty(rt, "apply", function("apply", 2, [weak](jsi::Runtime &rt, const jsi::Value &, const jsi::Value *args, size_t count) {
    SNEngine *engine = weak;
    if (engine != nil && count >= 2) apply(engine, rt, args[0], args[1]);
    return jsi::Value::undefined();
  }));
  global.setProperty(rt, "__sveltenative", host);

  if (!global.hasProperty(rt, "queueMicrotask")) {
    global.setProperty(rt, "queueMicrotask", function("queueMicrotask", 1, [](jsi::Runtime &rt, const jsi::Value &, const jsi::Value *args, size_t count) {
      if (count >= 1) rt.queueMicrotask(args[0].asObject(rt).asFunction(rt));
      return jsi::Value::undefined();
    }));
  }

  global.setProperty(rt, "setTimeout", function("setTimeout", 2, [weak](jsi::Runtime &rt, const jsi::Value &, const jsi::Value *args, size_t count) {
    SNEngine *engine = weak;
    if (engine == nil || count < 1) return jsi::Value::undefined();
    uint32_t id = ++engine->_nextTimer;
    engine->_timers.emplace(id, args[0].asObject(rt).asFunction(rt));
    double delay = count >= 2 && args[1].isNumber() ? std::max(0.0, args[1].getNumber()) : 0;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, static_cast<int64_t>(delay * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
      [weak fire:id];
    });
    return jsi::Value(static_cast<double>(id));
  }));
  global.setProperty(rt, "clearTimeout", function("clearTimeout", 1, [weak](jsi::Runtime &, const jsi::Value &, const jsi::Value *args, size_t count) {
    SNEngine *engine = weak;
    if (engine != nil && count >= 1 && args[0].isNumber()) engine->_timers.erase(static_cast<uint32_t>(args[0].getNumber()));
    return jsi::Value::undefined();
  }));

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

- (BOOL)evaluate:(NSData *)bytecode sourceURL:(NSString *)sourceURL {
  return enter(self, [&](jsi::Runtime &rt) {
    rt.evaluateJavaScript(std::make_shared<DataBuffer>(bytecode), sourceURL.UTF8String);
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

- (NSString *)tagOf:(uint32_t)element {
  auto found = _tags.find(element);
  return found == _tags.end() ? nil : @(found->second.c_str());
}

- (BOOL)isDisabled:(uint32_t)element {
  return _disabled.contains(element);
}

@end
