cmake_minimum_required(VERSION 3.22)
project(sveltenative CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(hermes-engine REQUIRED CONFIG)

set(JSI_DIR ${SN_NATIVE_DIR}/jsi/${SN_HERMES_VERSION})
add_library(jsi SHARED ${JSI_DIR}/jsi/jsi.cpp)
target_include_directories(jsi PUBLIC ${JSI_DIR})
target_compile_options(jsi PRIVATE -O2 -fexceptions -frtti)

add_library(sveltenative_core STATIC IMPORTED)
set_target_properties(sveltenative_core PROPERTIES
  IMPORTED_LOCATION ${SN_NATIVE_DIR}/${ANDROID_ABI}/libsveltenative_core.a
  INTERFACE_INCLUDE_DIRECTORIES ${SN_CORE_INCLUDE})

add_library(sveltenative SHARED host.cpp canvas.cpp)
target_compile_options(sveltenative PRIVATE -O2 -Werror -fexceptions -frtti -fvisibility=hidden -ffunction-sections -fdata-sections)
target_link_options(sveltenative PRIVATE -Wl,--gc-sections -Wl,--exclude-libs,ALL)
target_link_libraries(sveltenative hermes-engine::hermesvm jsi sveltenative_core android log)
