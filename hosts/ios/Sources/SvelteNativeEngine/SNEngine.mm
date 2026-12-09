#import "SNEngine.h"

#import <QuartzCore/QuartzCore.h>
#import <Security/Security.h>
#import <os/log.h>

#include <SvelteNativeCore/sveltenative.h>
#include <hermes/hermes.h>
#include <jsi/jsi.h>

#include <algorithm>
#include <map>
#include <memory>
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

struct Timer {
  std::shared_ptr<jsi::Function> callback;
  double interval;
  bool repeats;
};

os_log_t engineLog() {
  static os_log_t log = os_log_create("dev.sveltenative", "js");
  return log;
}

void report(os_log_type_t type, const std::string &message) {
  os_log_with_type(engineLog(), type, "%{public}s", message.c_str());
}

NSString *string(jsi::Runtime &rt, const jsi::Value &value) {
  std::string utf8 = value.asString(rt).utf8(rt);
  return [[NSString alloc] initWithBytes:utf8.data() length:utf8.size() encoding:NSUTF8StringEncoding] ?: @"";
}

jsi::String jsString(jsi::Runtime &rt, NSString *text) {
  const char *utf8 = text.UTF8String;
  return jsi::String::createFromUtf8(rt, reinterpret_cast<const uint8_t *>(utf8), strlen(utf8));
}

template <typename... Args>
jsi::Value callHost(jsi::Runtime &rt, const char *name, Args &&...args) {
  jsi::Value found = rt.global().getPropertyAsObject(rt, "__sveltenative").getProperty(rt, name);
  if (!found.isObject() || !found.getObject(rt).isFunction(rt)) return jsi::Value::undefined();
  return found.getObject(rt).getFunction(rt).call(rt, std::forward<Args>(args)...);
}

}

@interface SNFrameTarget : NSObject
@property(nonatomic, weak) SNEngine *engine;
@end

@interface SNEngine ()
- (void)tick:(CADisplayLink *)link;
@end

@implementation SNFrameTarget
- (void)tick:(CADisplayLink *)link {
  [self.engine tick:link];
}
@end

@implementation SNEngine {
 @public
  SnCore *_core;
  __weak id<SNEngineDelegate> _delegate;
  std::unique_ptr<facebook::hermes::HermesRuntime> _runtime;
  std::unordered_map<uint32_t, Timer> _timers;
  uint32_t _nextTimer;
  std::vector<std::pair<uint32_t, jsi::Function>> _frames;
  std::unordered_set<uint32_t> _cancelledFrames;
  uint32_t _nextFrame;
  std::map<uint32_t, std::pair<double, double>> _pendingScroll;
  std::unordered_map<uint32_t, std::pair<float, float>> _scroll;
  CADisplayLink *_link;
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
  auto offset = [engine](uint32_t id) {
    auto found = engine->_scroll.find(id);
    return found == engine->_scroll.end() ? std::pair<float, float>{0, 0} : found->second;
  };
  std::unordered_map<uint32_t, std::pair<float, float>> origins;
  jsi::Array out(rt, count * 5);
  for (size_t i = 0; i < count; i++) {
    const SnNode &node = nodes[i];
    auto parent = origins.find(node.parent);
    std::pair<float, float> base;
    if (parent == origins.end()) {
      auto viewport = offset(0);
      base = {-viewport.first, -viewport.second};
    } else {
      auto shift = node.parent == 0 ? std::pair<float, float>{0, 0} : offset(node.parent);
      base = {parent->second.first - shift.first, parent->second.second - shift.second};
    }
    float x = node.x + base.first;
    float y = node.y + base.second;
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

static jsi::Value query(SNEngine *engine, jsi::Runtime &rt, const jsi::Value &scope, const jsi::Value &selector) {
  std::string text = selector.asString(rt).utf8(rt);
  SnIds ids = sn_core_query(engine->_core, static_cast<uint32_t>(scope.asNumber()),
                            {reinterpret_cast<const uint8_t *>(text.data()), text.size()});
  if (!ids.valid) return jsi::Value::null();
  jsi::Array out(rt, ids.len);
  for (size_t i = 0; i < ids.len; i++) out.setValueAtIndex(rt, i, static_cast<double>(ids.ptr[i]));
  return out;
}

static jsi::Value randomBytes(jsi::Runtime &rt, const jsi::Value &lengthValue) {
  auto length = static_cast<size_t>(std::max(0.0, lengthValue.asNumber()));
  jsi::Object object =
      rt.global().getPropertyAsFunction(rt, "ArrayBuffer").callAsConstructor(rt, static_cast<double>(length)).asObject(rt);
  jsi::ArrayBuffer buffer = object.getArrayBuffer(rt);
  if (length > 0 && SecRandomCopyBytes(kSecRandomDefault, length, buffer.data(rt)) != errSecSuccess)
    throw jsi::JSError(rt, "SecRandomCopyBytes failed");
  return jsi::Value(std::move(buffer));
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
  [_link invalidate];
  _frames.clear();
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
  auto target = [](jsi::Runtime &rt, const jsi::Value &value) { return static_cast<uint32_t>(value.asNumber()); };

  jsi::Object host(rt);
  host.setProperty(rt, "platform", jsi::String::createFromAscii(rt, "ios"));
  host.setProperty(rt, "name", jsString(rt, name));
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
  method(host, "query", 2, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    return query(engine, rt, args[0], args[1]);
  });
  method(host, "screenshot", 0, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *, size_t) {
    return jsi::Value(jsString(rt, [engine->_delegate engineScreenshot]));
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
  method(host, "focus", 1, [target](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    [engine->_delegate engineFocus:target(rt, args[0])];
    return jsi::Value::undefined();
  });
  method(host, "blur", 1, [target](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    [engine->_delegate engineBlur:target(rt, args[0])];
    return jsi::Value::undefined();
  });
  method(host, "scrollTo", 3, [target](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    [engine->_delegate engineScrollTo:target(rt, args[0]) x:args[1].asNumber() y:args[2].asNumber()];
    return jsi::Value::undefined();
  });
  method(host, "scrollBy", 3, [target](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    [engine->_delegate engineScrollBy:target(rt, args[0]) dx:args[1].asNumber() dy:args[2].asNumber()];
    return jsi::Value::undefined();
  });
  method(host, "type", 2, [target](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    [engine->_delegate engineType:target(rt, args[0]) text:string(rt, args[1])];
    return jsi::Value::undefined();
  });
  method(host, "randomBytes", 1, [](SNEngine *, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    return randomBytes(rt, args[0]);
  });

  jsi::Object storage(rt);
  method(storage, "load", 0, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *, size_t) {
    return jsi::Value(jsString(rt, [engine->_delegate engineStorageLoad]));
  });
  method(storage, "set", 1, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t count) {
    NSString *value = count >= 2 && args[1].isString() ? string(rt, args[1]) : nil;
    [engine->_delegate engineStorageSet:string(rt, args[0]) value:value];
    return jsi::Value::undefined();
  });
  method(storage, "clear", 0, [](SNEngine *engine, jsi::Runtime &, const jsi::Value *, size_t) {
    [engine->_delegate engineStorageClear];
    return jsi::Value::undefined();
  });
  host.setProperty(rt, "storage", storage);
  global.setProperty(rt, "__sveltenative", host);

  if (!global.hasProperty(rt, "queueMicrotask")) {
    global.setProperty(rt, "queueMicrotask", function("queueMicrotask", 1, [](jsi::Runtime &rt, const jsi::Value &, const jsi::Value *args, size_t count) {
      if (count >= 1) rt.queueMicrotask(args[0].asObject(rt).asFunction(rt));
      return jsi::Value::undefined();
    }));
  }

  auto timer = [](bool repeats) {
    return [repeats](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t count) {
      uint32_t id = ++engine->_nextTimer;
      double delay = count >= 2 && args[1].isNumber() ? std::max(0.0, args[1].getNumber()) : 0;
      engine->_timers.emplace(id, Timer{std::make_shared<jsi::Function>(args[0].asObject(rt).asFunction(rt)), delay, repeats});
      [engine schedule:id after:delay];
      return jsi::Value(static_cast<double>(id));
    };
  };
  auto clear = [](SNEngine *engine, jsi::Runtime &, const jsi::Value *args, size_t) {
    if (args[0].isNumber()) engine->_timers.erase(static_cast<uint32_t>(args[0].getNumber()));
    return jsi::Value::undefined();
  };
  method(global, "setTimeout", 1, timer(false));
  method(global, "setInterval", 1, timer(true));
  method(global, "clearTimeout", 1, clear);
  method(global, "clearInterval", 1, clear);

  method(global, "requestAnimationFrame", 1, [](SNEngine *engine, jsi::Runtime &rt, const jsi::Value *args, size_t) {
    uint32_t id = ++engine->_nextFrame;
    engine->_frames.emplace_back(id, args[0].asObject(rt).asFunction(rt));
    [engine wake];
    return jsi::Value(static_cast<double>(id));
  });
  method(global, "cancelAnimationFrame", 1, [](SNEngine *engine, jsi::Runtime &, const jsi::Value *args, size_t) {
    if (!args[0].isNumber()) return jsi::Value::undefined();
    auto id = static_cast<uint32_t>(args[0].getNumber());
    std::erase_if(engine->_frames, [id](const auto &frame) { return frame.first == id; });
    engine->_cancelledFrames.insert(id);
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

- (void)schedule:(uint32_t)id after:(double)milliseconds {
  __weak SNEngine *weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, static_cast<int64_t>(milliseconds * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
    [weak fire:id];
  });
}

- (void)fire:(uint32_t)id {
  auto found = _timers.find(id);
  if (found == _timers.end()) return;
  Timer timer = found->second;
  if (!timer.repeats) _timers.erase(found);
  enter(self, [&](jsi::Runtime &rt) { timer.callback->call(rt); });
  if (timer.repeats && _timers.contains(id)) [self schedule:id after:std::max(timer.interval, 4.0)];
}

- (void)wake {
  if (_link == nil) {
    SNFrameTarget *target = [SNFrameTarget new];
    target.engine = self;
    _link = [CADisplayLink displayLinkWithTarget:target selector:@selector(tick:)];
    [_link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
  }
  _link.paused = NO;
}

- (void)tick:(CADisplayLink *)link {
  auto scrolls = std::move(_pendingScroll);
  _pendingScroll.clear();
  auto frames = std::move(_frames);
  _frames.clear();
  _cancelledFrames.clear();
  double now = link.timestamp * 1000;
  for (const auto &[id, offset] : scrolls) {
    enter(self, [&](jsi::Runtime &rt) {
      callHost(rt, "scrolled", static_cast<double>(id), offset.first, offset.second);
    });
  }
  for (auto &[id, callback] : frames) {
    if (_cancelledFrames.contains(id)) continue;
    enter(self, [&](jsi::Runtime &rt) { callback.call(rt, now); });
  }
  if (_frames.empty() && _pendingScroll.empty()) link.paused = YES;
}

- (BOOL)evaluate:(NSData *)script sourceURL:(NSString *)sourceURL {
  return enter(self, [&](jsi::Runtime &rt) {
    rt.evaluateJavaScript(std::make_shared<DataBuffer>(script), sourceURL.UTF8String);
  });
}

- (BOOL)dispatch:(uint32_t)target type:(NSString *)type {
  bool proceed = false;
  enter(self, [&](jsi::Runtime &rt) {
    jsi::Value result = callHost(rt, "dispatch", static_cast<double>(target), jsString(rt, type));
    proceed = result.isBool() && result.getBool();
  });
  return proceed;
}

- (NSString *)input:(uint32_t)target value:(NSString *)value {
  NSString *out = nil;
  enter(self, [&](jsi::Runtime &rt) {
    jsi::Value result = callHost(rt, "input", static_cast<double>(target), jsString(rt, value));
    if (result.isString()) out = string(rt, result);
  });
  return out;
}

- (BOOL)key:(uint32_t)target key:(NSString *)key {
  bool proceed = true;
  enter(self, [&](jsi::Runtime &rt) {
    jsi::Value result = callHost(rt, "key", static_cast<double>(target), jsString(rt, key));
    if (result.isBool()) proceed = result.getBool();
  });
  return proceed;
}

- (void)focused:(int32_t)target {
  enter(self, [&](jsi::Runtime &rt) { callHost(rt, "focused", static_cast<double>(target)); });
}

- (void)setScroll:(uint32_t)target x:(double)x y:(double)y {
  sn_core_set_scroll(_core, target, static_cast<float>(x), static_cast<float>(y));
  if (x == 0 && y == 0) _scroll.erase(target);
  else _scroll[target] = {static_cast<float>(x), static_cast<float>(y)};
}

- (void)scrolled:(uint32_t)target x:(double)x y:(double)y {
  _pendingScroll[target] = {x, y};
  [self wake];
}

- (void)scrolledNow:(uint32_t)target x:(double)x y:(double)y {
  _pendingScroll.erase(target);
  enter(self, [&](jsi::Runtime &rt) { callHost(rt, "scrolled", static_cast<double>(target), x, y); });
}

- (void)receive:(NSString *)text {
  enter(self, [&](jsi::Runtime &rt) { callHost(rt, "receive", jsString(rt, text)); });
}

@end
