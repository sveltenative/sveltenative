#pragma once

#include <dlfcn.h>
#include <jsi/jsi.h>

#include <string>

namespace sveltenative {

inline void installUnit(facebook::jsi::Runtime &rt, facebook::jsi::Object &host, const char *name, std::string library) {
  namespace jsi = facebook::jsi;
  host.setProperty(
      rt, name,
      jsi::Function::createFromHostFunction(
          rt, jsi::PropNameID::forAscii(rt, name), 0,
          [library = std::move(library)](jsi::Runtime &rt, const jsi::Value &, const jsi::Value *, size_t) {
            void *handle = dlopen(library.c_str(), RTLD_NOW | RTLD_LOCAL);
            if (handle == nullptr) return jsi::Value::null();
            auto install = reinterpret_cast<void (*)(void *, void *)>(dlsym(handle, "sn_unit_install"));
            if (install == nullptr) return jsi::Value::null();
            jsi::Value result = jsi::Value::null();
            install(&rt, &result);
            return result;
          }));
}

}
