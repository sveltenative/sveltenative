cmake_minimum_required(VERSION 3.22)
project(sveltenative_gl CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(JSI_DIR ${SN_NATIVE_DIR}/jsi/${SN_HERMES_VERSION})
add_library(jsi SHARED ${JSI_DIR}/jsi/jsi.cpp)
target_include_directories(jsi PUBLIC ${JSI_DIR})
target_compile_options(jsi PRIVATE -O2 -fexceptions -frtti)

add_library(sveltenative_gl_rust STATIC IMPORTED)
set_target_properties(sveltenative_gl_rust PROPERTIES
  IMPORTED_LOCATION ${SN_NATIVE_DIR}/${ANDROID_ABI}/libsveltenative_gl.a
  INTERFACE_INCLUDE_DIRECTORIES ${SN_GL_DIR}/include)

add_library(sveltenative_gl SHARED ${SN_GL_DIR}/cpp/gl_glue_generated.cpp ${SN_GL_DIR}/cpp/sveltenative_gl_unit.cpp)
target_include_directories(sveltenative_gl PRIVATE ${SN_GL_DIR}/cpp)
target_compile_options(sveltenative_gl PRIVATE -O2 -fexceptions -frtti -fvisibility=hidden -ffunction-sections -fdata-sections)
target_link_options(sveltenative_gl PRIVATE -Wl,--gc-sections -Wl,--exclude-libs,ALL)
target_link_libraries(sveltenative_gl jsi sveltenative_gl_rust dl log)
