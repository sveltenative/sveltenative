cmake_minimum_required(VERSION 3.22)
project(svelte_native_host CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(NOT HERMES_VERSION)
  message(FATAL_ERROR "Pass -DHERMES_VERSION, the version of hermes-compiler in package.json.")
endif()

set(JSI_VERSION 260318099.0.8)
if(NOT HERMES_VERSION STREQUAL JSI_VERSION)
  message(FATAL_ERROR "hermes-compiler is ${HERMES_VERSION}, but the JSI checksums are for ${JSI_VERSION}. Update JSI_VERSION and the checksums in this file together.")
endif()

set(JSI_SHA256_jsi.cpp 776c081489045bfe61d25d786e30adef2b1d3a0fb3b61e2afcf9f9cd2d0335cf)
set(JSI_SHA256_jsi.h db2f1ee9291340f3d05b11abdcdc3d12ac84c239e58599d4ef2ac06dbaa14d92)
set(JSI_SHA256_jsi-inl.h a6cbf72ee25991a25cd43049e96fb275c900e24da67d5c2b9581faaca11f06a4)
set(JSI_SHA256_instrumentation.h 1395779ad53ec372518b977d077e65a876215bc31a94cf049ed55d0a3d2426f4)
set(JSI_SHA256_hermes-interfaces.h a9be379cc397571d3a985a215aeb58b12b26b90f2bf52716d4d7141e79585020)
set(JSI_SHA256_decorator.h 43884b1e1d24b7fdaa1b499d422159976b35d78799db76b5e42895493bec7884)
set(JSI_SHA256_threadsafe.h c1733397f6af144fa5d2ddd1cf67f97974d2267a934977cc23e8e19d101566ca)

set(JSI_ROOT "${CMAKE_BINARY_DIR}/../jsi-${HERMES_VERSION}")
set(JSI_FILES jsi.cpp jsi.h jsi-inl.h instrumentation.h hermes-interfaces.h decorator.h threadsafe.h)
foreach(file IN LISTS JSI_FILES)
  set(path "${JSI_ROOT}/jsi/${file}")
  set(expected "${JSI_SHA256_${file}}")
  unset(actual)
  if(EXISTS "${path}")
    file(SHA256 "${path}" actual)
  endif()
  if(NOT actual STREQUAL expected)
    file(DOWNLOAD
      "https://raw.githubusercontent.com/facebook/hermes/hermes-v${HERMES_VERSION}/API/jsi/jsi/${file}"
      "${path}.part"
      STATUS status TLS_VERIFY ON EXPECTED_HASH SHA256=${expected})
    list(GET status 0 code)
    if(NOT code EQUAL 0)
      message(FATAL_ERROR "Could not download JSI ${file} for Hermes ${HERMES_VERSION}: ${status}")
    endif()
    file(RENAME "${path}.part" "${path}")
  endif()
endforeach()

add_library(jsi SHARED "${JSI_ROOT}/jsi/jsi.cpp")
target_include_directories(jsi PUBLIC "${JSI_ROOT}")
target_compile_options(jsi PRIVATE -Wno-non-virtual-dtor)

find_package(hermes-engine REQUIRED CONFIG)
find_package(fbjni REQUIRED CONFIG)

set(FORMATJS_INTL_VERSION 2.3.0)
set(FORMATJS_INTL_SHA256 a57f4957bb7b773d574bd65d0aaa930bcbbb7ebb9b870f66fa3b9e9da6ac5971)
set(FORMATJS_INTL_ROOT "${CMAKE_BINARY_DIR}/../formatjs-intl-${FORMATJS_INTL_VERSION}")
if(NOT EXISTS "${FORMATJS_INTL_ROOT}/cmake/FormatJSIntl.cmake")
  set(archive "${FORMATJS_INTL_ROOT}.tar.gz")
  file(DOWNLOAD
    "https://github.com/formatjs/formatjs/releases/download/formatjs-hermes-intl_v${FORMATJS_INTL_VERSION}/formatjs-hermes-intl-android.tar.gz"
    "${archive}.part"
    STATUS status TLS_VERIFY ON EXPECTED_HASH SHA256=${FORMATJS_INTL_SHA256})
  list(GET status 0 code)
  if(NOT code EQUAL 0)
    message(FATAL_ERROR "Could not download FormatJS Intl ${FORMATJS_INTL_VERSION}: ${status}")
  endif()
  file(RENAME "${archive}.part" "${archive}")
  file(ARCHIVE_EXTRACT INPUT "${archive}" DESTINATION "${FORMATJS_INTL_ROOT}.part")
  file(RENAME "${FORMATJS_INTL_ROOT}.part" "${FORMATJS_INTL_ROOT}")
  file(REMOVE "${archive}")
endif()
include("${FORMATJS_INTL_ROOT}/cmake/FormatJSIntl.cmake")

add_library(svelte_native SHARED hermes_bridge.cpp)
formatjs_intl(svelte_native)
target_link_libraries(svelte_native jsi hermes-engine::hermesvm fbjni::fbjni log)
