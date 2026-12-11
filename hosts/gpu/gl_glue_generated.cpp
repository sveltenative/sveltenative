#include "sveltenative_gl_glue.hpp"
#include "sveltenative_gl_abi.h"

namespace sveltenative::gl {

void installGenerated(jsi::Runtime &rt, jsi::Object &target) {
  define(rt, target, "activeTexture", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_active_texture(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "attachShader", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_attach_shader(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "beginPixelLocalStorageANGLE", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto loadops = bytes(rt, args, count, 2);
    sn_gl_begin_pixel_local_storage_angle(ctx, number<int32_t>(rt, args, count, 1), loadops.data, loadops.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "beginQuery", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_begin_query(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "beginQueryEXT", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_begin_query_ext(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "beginTransformFeedback", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_begin_transform_feedback(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindAttribLocation", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto name = text(rt, args, count, 3);
    sn_gl_bind_attrib_location(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), name.c_str());
    return jsi::Value::undefined();
  });
  define(rt, target, "bindBuffer", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_buffer(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindBufferBase", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_buffer_base(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindBufferRange", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_buffer_range(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<intptr_t>(rt, args, count, 4), number<intptr_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindFramebuffer", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_framebuffer(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindRenderbuffer", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_renderbuffer(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindSampler", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_sampler(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindTexture", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_texture(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindTransformFeedback", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_transform_feedback(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindVertexArray", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_vertex_array(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "bindVertexArrayOES", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_bind_vertex_array_oes(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "blendColor", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blend_color(ctx, number<float>(rt, args, count, 1), number<float>(rt, args, count, 2), number<float>(rt, args, count, 3), number<float>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "blendEquation", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blend_equation(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "blendEquationiOES", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blend_equationi_oes(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "blendEquationSeparate", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blend_equation_separate(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "blendEquationSeparateiOES", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blend_equation_separatei_oes(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "blendFunc", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blend_func(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "blendFunciOES", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blend_funci_oes(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "blendFuncSeparate", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blend_func_separate(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "blendFuncSeparateiOES", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blend_func_separatei_oes(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4), number<uint32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "blitFramebuffer", 11, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blit_framebuffer(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8), number<uint32_t>(rt, args, count, 9), number<uint32_t>(rt, args, count, 10));
    return jsi::Value::undefined();
  });
  define(rt, target, "blitFramebufferANGLE", 11, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_blit_framebuffer_angle(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8), number<uint32_t>(rt, args, count, 9), number<uint32_t>(rt, args, count, 10));
    return jsi::Value::undefined();
  });
  define(rt, target, "bufferData", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 3);
    sn_gl_buffer_data(ctx, number<uint32_t>(rt, args, count, 1), number<intptr_t>(rt, args, count, 2), data.data, data.size, number<uint32_t>(rt, args, count, 6));
    return jsi::Value::undefined();
  });
  define(rt, target, "bufferSubData", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 4);
    sn_gl_buffer_sub_data(ctx, number<uint32_t>(rt, args, count, 1), number<intptr_t>(rt, args, count, 2), number<intptr_t>(rt, args, count, 3), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "checkFramebufferStatus", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(static_cast<double>(sn_gl_check_framebuffer_status(ctx, number<uint32_t>(rt, args, count, 1))));
  });
  define(rt, target, "clear", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_clear(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "clearBufferfi", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_clear_bufferfi(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<float>(rt, args, count, 3), number<int32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "clearBufferfv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_clear_bufferfv(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "clearBufferiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_clear_bufferiv(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "clearBufferuiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_clear_bufferuiv(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "clearColor", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_clear_color(ctx, number<float>(rt, args, count, 1), number<float>(rt, args, count, 2), number<float>(rt, args, count, 3), number<float>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "clearDepthf", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_clear_depthf(ctx, number<float>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "clearStencil", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_clear_stencil(ctx, number<int32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "clientWaitSync", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(static_cast<double>(sn_gl_client_wait_sync(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint64_t>(rt, args, count, 3))));
  });
  define(rt, target, "clipControlEXT", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_clip_control_ext(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "colorMask", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_color_mask(ctx, static_cast<uint8_t>(flag(rt, args, count, 1)), static_cast<uint8_t>(flag(rt, args, count, 2)), static_cast<uint8_t>(flag(rt, args, count, 3)), static_cast<uint8_t>(flag(rt, args, count, 4)));
    return jsi::Value::undefined();
  });
  define(rt, target, "colorMaskiOES", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_color_maski_oes(ctx, number<uint32_t>(rt, args, count, 1), static_cast<uint8_t>(flag(rt, args, count, 2)), static_cast<uint8_t>(flag(rt, args, count, 3)), static_cast<uint8_t>(flag(rt, args, count, 4)), static_cast<uint8_t>(flag(rt, args, count, 5)));
    return jsi::Value::undefined();
  });
  define(rt, target, "compileShader", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_compile_shader(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "compressedTexImage2D", 11, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 8);
    sn_gl_compressed_tex_image_2d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "compressedTexImage3D", 12, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 9);
    sn_gl_compressed_tex_image_3d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "compressedTexSubImage2D", 12, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 9);
    sn_gl_compressed_tex_sub_image_2d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<uint32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "compressedTexSubImage3D", 14, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 11);
    sn_gl_compressed_tex_sub_image_3d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8), number<uint32_t>(rt, args, count, 9), number<int32_t>(rt, args, count, 10), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "copyBufferSubData", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_copy_buffer_sub_data(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<intptr_t>(rt, args, count, 3), number<intptr_t>(rt, args, count, 4), number<intptr_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "copyTexImage2D", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_copy_tex_image_2d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8));
    return jsi::Value::undefined();
  });
  define(rt, target, "copyTexSubImage2D", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_copy_tex_sub_image_2d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8));
    return jsi::Value::undefined();
  });
  define(rt, target, "copyTexSubImage3D", 10, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_copy_tex_sub_image_3d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8), number<int32_t>(rt, args, count, 9));
    return jsi::Value::undefined();
  });
  define(rt, target, "createProgram", 1, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(static_cast<double>(sn_gl_create_program(ctx)));
  });
  define(rt, target, "createShader", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(static_cast<double>(sn_gl_create_shader(ctx, number<uint32_t>(rt, args, count, 1))));
  });
  define(rt, target, "cullFace", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_cull_face(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteBuffers", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto buffers = bytes(rt, args, count, 2);
    sn_gl_delete_buffers(ctx, number<int32_t>(rt, args, count, 1), buffers.data, buffers.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteFramebuffers", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto framebuffers = bytes(rt, args, count, 2);
    sn_gl_delete_framebuffers(ctx, number<int32_t>(rt, args, count, 1), framebuffers.data, framebuffers.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteProgram", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_delete_program(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteQueries", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto ids = bytes(rt, args, count, 2);
    sn_gl_delete_queries(ctx, number<int32_t>(rt, args, count, 1), ids.data, ids.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteQueriesEXT", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto ids = bytes(rt, args, count, 2);
    sn_gl_delete_queries_ext(ctx, number<int32_t>(rt, args, count, 1), ids.data, ids.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteRenderbuffers", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto renderbuffers = bytes(rt, args, count, 2);
    sn_gl_delete_renderbuffers(ctx, number<int32_t>(rt, args, count, 1), renderbuffers.data, renderbuffers.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteSamplers", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto samplers = bytes(rt, args, count, 2);
    sn_gl_delete_samplers(ctx, number<int32_t>(rt, args, count, 1), samplers.data, samplers.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteShader", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_delete_shader(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteSync", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_delete_sync(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteTextures", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto textures = bytes(rt, args, count, 2);
    sn_gl_delete_textures(ctx, number<int32_t>(rt, args, count, 1), textures.data, textures.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteTransformFeedbacks", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto ids = bytes(rt, args, count, 2);
    sn_gl_delete_transform_feedbacks(ctx, number<int32_t>(rt, args, count, 1), ids.data, ids.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteVertexArrays", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto arrays = bytes(rt, args, count, 2);
    sn_gl_delete_vertex_arrays(ctx, number<int32_t>(rt, args, count, 1), arrays.data, arrays.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "deleteVertexArraysOES", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto arrays = bytes(rt, args, count, 2);
    sn_gl_delete_vertex_arrays_oes(ctx, number<int32_t>(rt, args, count, 1), arrays.data, arrays.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "depthFunc", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_depth_func(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "depthMask", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_depth_mask(ctx, static_cast<uint8_t>(flag(rt, args, count, 1)));
    return jsi::Value::undefined();
  });
  define(rt, target, "depthRangef", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_depth_rangef(ctx, number<float>(rt, args, count, 1), number<float>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "detachShader", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_detach_shader(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "disable", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_disable(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "disableiOES", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_disablei_oes(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "disableVertexAttribArray", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_disable_vertex_attrib_array(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "drawArrays", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_draw_arrays(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "drawArraysInstanced", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_draw_arrays_instanced(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "drawArraysInstancedANGLE", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_draw_arrays_instanced_angle(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "drawArraysInstancedBaseInstanceANGLE", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_draw_arrays_instanced_base_instance_angle(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<uint32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "drawBuffers", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto bufs = bytes(rt, args, count, 2);
    sn_gl_draw_buffers(ctx, number<int32_t>(rt, args, count, 1), bufs.data, bufs.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "drawBuffersEXT", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto bufs = bytes(rt, args, count, 2);
    sn_gl_draw_buffers_ext(ctx, number<int32_t>(rt, args, count, 1), bufs.data, bufs.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "drawElements", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto indices = bytes(rt, args, count, 4);
    sn_gl_draw_elements(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), indices.data, indices.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "drawElementsInstanced", 8, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto indices = bytes(rt, args, count, 4);
    sn_gl_draw_elements_instanced(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), indices.data, indices.size, number<int32_t>(rt, args, count, 7));
    return jsi::Value::undefined();
  });
  define(rt, target, "drawElementsInstancedANGLE", 8, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto indices = bytes(rt, args, count, 4);
    sn_gl_draw_elements_instanced_angle(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), indices.data, indices.size, number<int32_t>(rt, args, count, 7));
    return jsi::Value::undefined();
  });
  define(rt, target, "drawElementsInstancedBaseVertexBaseInstanceANGLE", 10, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto indices = bytes(rt, args, count, 4);
    sn_gl_draw_elements_instanced_base_vertex_base_instance_angle(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), indices.data, indices.size, number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8), number<uint32_t>(rt, args, count, 9));
    return jsi::Value::undefined();
  });
  define(rt, target, "drawRangeElements", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto indices = bytes(rt, args, count, 6);
    sn_gl_draw_range_elements(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<uint32_t>(rt, args, count, 5), indices.data, indices.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "enable", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_enable(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "enableiOES", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_enablei_oes(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "enableVertexAttribArray", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_enable_vertex_attrib_array(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "endPixelLocalStorageANGLE", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto storeops = bytes(rt, args, count, 2);
    sn_gl_end_pixel_local_storage_angle(ctx, number<int32_t>(rt, args, count, 1), storeops.data, storeops.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "endQuery", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_end_query(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "endQueryEXT", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_end_query_ext(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "endTransformFeedback", 1, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_end_transform_feedback(ctx);
    return jsi::Value::undefined();
  });
  define(rt, target, "fenceSync", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(static_cast<double>(sn_gl_fence_sync(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2))));
  });
  define(rt, target, "finish", 1, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_finish(ctx);
    return jsi::Value::undefined();
  });
  define(rt, target, "flush", 1, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_flush(ctx);
    return jsi::Value::undefined();
  });
  define(rt, target, "framebufferPixelLocalClearValuefvANGLE", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 2);
    sn_gl_framebuffer_pixel_local_clear_valuefv_angle(ctx, number<int32_t>(rt, args, count, 1), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "framebufferPixelLocalClearValueivANGLE", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 2);
    sn_gl_framebuffer_pixel_local_clear_valueiv_angle(ctx, number<int32_t>(rt, args, count, 1), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "framebufferPixelLocalClearValueuivANGLE", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 2);
    sn_gl_framebuffer_pixel_local_clear_valueuiv_angle(ctx, number<int32_t>(rt, args, count, 1), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "framebufferRenderbuffer", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_framebuffer_renderbuffer(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "framebufferTexture2D", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_framebuffer_texture_2d(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "framebufferTexture2DMultisampleEXT", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_framebuffer_texture_2d_multisample_ext(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6));
    return jsi::Value::undefined();
  });
  define(rt, target, "framebufferTextureLayer", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_framebuffer_texture_layer(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "framebufferTextureMultiviewOVR", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_framebuffer_texture_multiview_ovr(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6));
    return jsi::Value::undefined();
  });
  define(rt, target, "framebufferTexturePixelLocalStorageANGLE", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_framebuffer_texture_pixel_local_storage_angle(ctx, number<int32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<uint32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "frontFace", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_front_face(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "genBuffers", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto buffers = bytes(rt, args, count, 2);
    sn_gl_gen_buffers(ctx, number<int32_t>(rt, args, count, 1), buffers.data, buffers.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "generateMipmap", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_generate_mipmap(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "genFramebuffers", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto framebuffers = bytes(rt, args, count, 2);
    sn_gl_gen_framebuffers(ctx, number<int32_t>(rt, args, count, 1), framebuffers.data, framebuffers.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "genQueries", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto ids = bytes(rt, args, count, 2);
    sn_gl_gen_queries(ctx, number<int32_t>(rt, args, count, 1), ids.data, ids.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "genQueriesEXT", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto ids = bytes(rt, args, count, 2);
    sn_gl_gen_queries_ext(ctx, number<int32_t>(rt, args, count, 1), ids.data, ids.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "genRenderbuffers", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto renderbuffers = bytes(rt, args, count, 2);
    sn_gl_gen_renderbuffers(ctx, number<int32_t>(rt, args, count, 1), renderbuffers.data, renderbuffers.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "genSamplers", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto samplers = bytes(rt, args, count, 2);
    sn_gl_gen_samplers(ctx, number<int32_t>(rt, args, count, 1), samplers.data, samplers.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "genTextures", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto textures = bytes(rt, args, count, 2);
    sn_gl_gen_textures(ctx, number<int32_t>(rt, args, count, 1), textures.data, textures.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "genTransformFeedbacks", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto ids = bytes(rt, args, count, 2);
    sn_gl_gen_transform_feedbacks(ctx, number<int32_t>(rt, args, count, 1), ids.data, ids.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "genVertexArrays", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto arrays = bytes(rt, args, count, 2);
    sn_gl_gen_vertex_arrays(ctx, number<int32_t>(rt, args, count, 1), arrays.data, arrays.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "genVertexArraysOES", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto arrays = bytes(rt, args, count, 2);
    sn_gl_gen_vertex_arrays_oes(ctx, number<int32_t>(rt, args, count, 1), arrays.data, arrays.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getActiveAttrib", 16, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto length = bytes(rt, args, count, 4);
    auto size = bytes(rt, args, count, 7);
    auto kind = bytes(rt, args, count, 10);
    auto name = bytes(rt, args, count, 13);
    sn_gl_get_active_attrib(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), length.data, length.size, size.data, size.size, kind.data, kind.size, name.data, name.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getActiveUniform", 16, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto length = bytes(rt, args, count, 4);
    auto size = bytes(rt, args, count, 7);
    auto kind = bytes(rt, args, count, 10);
    auto name = bytes(rt, args, count, 13);
    sn_gl_get_active_uniform(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), length.data, length.size, size.data, size.size, kind.data, kind.size, name.data, name.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getActiveUniformBlockiv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 4);
    sn_gl_get_active_uniform_blockiv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getActiveUniformBlockName", 10, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto length = bytes(rt, args, count, 4);
    auto uniform_block_name = bytes(rt, args, count, 7);
    sn_gl_get_active_uniform_block_name(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), length.data, length.size, uniform_block_name.data, uniform_block_name.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getActiveUniformsiv", 10, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto uniform_indices = bytes(rt, args, count, 3);
    auto params = bytes(rt, args, count, 7);
    sn_gl_get_active_uniformsiv(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), uniform_indices.data, uniform_indices.size, number<uint32_t>(rt, args, count, 6), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getAttachedShaders", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto count = bytes(rt, args, count, 3);
    auto shaders = bytes(rt, args, count, 6);
    sn_gl_get_attached_shaders(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), count.data, count.size, shaders.data, shaders.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getAttribLocation", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto name = text(rt, args, count, 2);
    return jsi::Value(static_cast<double>(sn_gl_get_attrib_location(ctx, number<uint32_t>(rt, args, count, 1), name.c_str())));
  });
  define(rt, target, "getBooleanv", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 2);
    sn_gl_get_booleanv(ctx, number<uint32_t>(rt, args, count, 1), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getBufferParameteri64v", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_buffer_parameteri_64v(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getBufferParameteriv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_buffer_parameteriv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getError", 1, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(static_cast<double>(sn_gl_get_error(ctx)));
  });
  define(rt, target, "getFloatv", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 2);
    sn_gl_get_floatv(ctx, number<uint32_t>(rt, args, count, 1), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getFragDataLocation", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto name = text(rt, args, count, 2);
    return jsi::Value(static_cast<double>(sn_gl_get_frag_data_location(ctx, number<uint32_t>(rt, args, count, 1), name.c_str())));
  });
  define(rt, target, "getFramebufferAttachmentParameteriv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 4);
    sn_gl_get_framebuffer_attachment_parameteriv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getFramebufferPixelLocalStorageParameterfvANGLE", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_framebuffer_pixel_local_storage_parameterfv_angle(ctx, number<int32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getFramebufferPixelLocalStorageParameterivANGLE", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_framebuffer_pixel_local_storage_parameteriv_angle(ctx, number<int32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getGraphicsResetStatusEXT", 1, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(static_cast<double>(sn_gl_get_graphics_reset_status_ext(ctx)));
  });
  define(rt, target, "getInteger64i_v", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 3);
    sn_gl_get_integer_64i_v(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getInteger64v", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 2);
    sn_gl_get_integer_64v(ctx, number<uint32_t>(rt, args, count, 1), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getIntegeri_v", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 3);
    sn_gl_get_integeri_v(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getIntegerv", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto data = bytes(rt, args, count, 2);
    sn_gl_get_integerv(ctx, number<uint32_t>(rt, args, count, 1), data.data, data.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getInternalformativ", 8, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 5);
    sn_gl_get_internalformativ(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getProgramInfoLog", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto length = bytes(rt, args, count, 3);
    auto info_log = bytes(rt, args, count, 6);
    sn_gl_get_program_info_log(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), length.data, length.size, info_log.data, info_log.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getProgramiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_programiv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getQueryiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_queryiv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getQueryivEXT", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_queryiv_ext(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getQueryObjecti64vEXT", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_query_objecti_64v_ext(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getQueryObjectui64vEXT", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_query_objectui_64v_ext(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getQueryObjectuiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_query_objectuiv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getQueryObjectuivEXT", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_query_objectuiv_ext(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getRenderbufferParameteriv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_renderbuffer_parameteriv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getSamplerParameterfv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_sampler_parameterfv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getSamplerParameteriv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_sampler_parameteriv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getShaderInfoLog", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto length = bytes(rt, args, count, 3);
    auto info_log = bytes(rt, args, count, 6);
    sn_gl_get_shader_info_log(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), length.data, length.size, info_log.data, info_log.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getShaderiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_shaderiv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getShaderPrecisionFormat", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto range = bytes(rt, args, count, 3);
    auto precision = bytes(rt, args, count, 6);
    sn_gl_get_shader_precision_format(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), range.data, range.size, precision.data, precision.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getShaderSource", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto length = bytes(rt, args, count, 3);
    auto source = bytes(rt, args, count, 6);
    sn_gl_get_shader_source(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), length.data, length.size, source.data, source.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getSynciv", 10, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto length = bytes(rt, args, count, 4);
    auto values = bytes(rt, args, count, 7);
    sn_gl_get_synciv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), length.data, length.size, values.data, values.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getTexParameterfv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_tex_parameterfv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getTexParameteriv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_tex_parameteriv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getTransformFeedbackVarying", 16, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto length = bytes(rt, args, count, 4);
    auto size = bytes(rt, args, count, 7);
    auto kind = bytes(rt, args, count, 10);
    auto name = bytes(rt, args, count, 13);
    sn_gl_get_transform_feedback_varying(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), length.data, length.size, size.data, size.size, kind.data, kind.size, name.data, name.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getTranslatedShaderSourceANGLE", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto length = bytes(rt, args, count, 3);
    auto source = bytes(rt, args, count, 6);
    sn_gl_get_translated_shader_source_angle(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), length.data, length.size, source.data, source.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getUniformBlockIndex", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto uniform_block_name = text(rt, args, count, 2);
    return jsi::Value(static_cast<double>(sn_gl_get_uniform_block_index(ctx, number<uint32_t>(rt, args, count, 1), uniform_block_name.c_str())));
  });
  define(rt, target, "getUniformfv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_uniformfv(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getUniformIndices", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto uniform_names = text(rt, args, count, 3);
    auto uniform_indices = bytes(rt, args, count, 4);
    sn_gl_get_uniform_indices(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), uniform_names.data(), uniform_names.size(), uniform_indices.data, uniform_indices.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getUniformiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_uniformiv(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getUniformLocation", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto name = text(rt, args, count, 2);
    return jsi::Value(static_cast<double>(sn_gl_get_uniform_location(ctx, number<uint32_t>(rt, args, count, 1), name.c_str())));
  });
  define(rt, target, "getUniformuiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_uniformuiv(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getVertexAttribfv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_vertex_attribfv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getVertexAttribIiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_vertex_attrib_iiv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getVertexAttribIuiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_vertex_attrib_iuiv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getVertexAttribiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_get_vertex_attribiv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "getVertexAttribPointerv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto pointer = bytes(rt, args, count, 3);
    sn_gl_get_vertex_attrib_pointerv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), pointer.data, pointer.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "hint", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_hint(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "invalidateFramebuffer", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto attachments = bytes(rt, args, count, 3);
    sn_gl_invalidate_framebuffer(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), attachments.data, attachments.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "invalidateSubFramebuffer", 10, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto attachments = bytes(rt, args, count, 3);
    sn_gl_invalidate_sub_framebuffer(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), attachments.data, attachments.size, number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8), number<int32_t>(rt, args, count, 9));
    return jsi::Value::undefined();
  });
  define(rt, target, "isBuffer", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_buffer(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isEnabled", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_enabled(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isFramebuffer", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_framebuffer(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isProgram", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_program(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isQuery", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_query(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isQueryEXT", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_query_ext(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isRenderbuffer", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_renderbuffer(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isSampler", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_sampler(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isShader", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_shader(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isSync", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_sync(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isTexture", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_texture(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isTransformFeedback", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_transform_feedback(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isVertexArray", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_vertex_array(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "isVertexArrayOES", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    return jsi::Value(sn_gl_is_vertex_array_oes(ctx, number<uint32_t>(rt, args, count, 1)) != 0);
  });
  define(rt, target, "lineWidth", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_line_width(ctx, number<float>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "linkProgram", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_link_program(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "loseContextCHROMIUM", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_lose_context_chromium(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "multiDrawArraysANGLE", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto firsts = bytes(rt, args, count, 2);
    auto counts = bytes(rt, args, count, 5);
    sn_gl_multi_draw_arrays_angle(ctx, number<uint32_t>(rt, args, count, 1), firsts.data, firsts.size, counts.data, counts.size, number<int32_t>(rt, args, count, 8));
    return jsi::Value::undefined();
  });
  define(rt, target, "multiDrawArraysInstancedANGLE", 12, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto firsts = bytes(rt, args, count, 2);
    auto counts = bytes(rt, args, count, 5);
    auto instance_counts = bytes(rt, args, count, 8);
    sn_gl_multi_draw_arrays_instanced_angle(ctx, number<uint32_t>(rt, args, count, 1), firsts.data, firsts.size, counts.data, counts.size, instance_counts.data, instance_counts.size, number<int32_t>(rt, args, count, 11));
    return jsi::Value::undefined();
  });
  define(rt, target, "multiDrawArraysInstancedBaseInstanceANGLE", 15, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto firsts = bytes(rt, args, count, 2);
    auto counts = bytes(rt, args, count, 5);
    auto instance_counts = bytes(rt, args, count, 8);
    auto base_instances = bytes(rt, args, count, 11);
    sn_gl_multi_draw_arrays_instanced_base_instance_angle(ctx, number<uint32_t>(rt, args, count, 1), firsts.data, firsts.size, counts.data, counts.size, instance_counts.data, instance_counts.size, base_instances.data, base_instances.size, number<int32_t>(rt, args, count, 14));
    return jsi::Value::undefined();
  });
  define(rt, target, "multiDrawElementsANGLE", 10, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto counts = bytes(rt, args, count, 2);
    auto indices = bytes(rt, args, count, 6);
    sn_gl_multi_draw_elements_angle(ctx, number<uint32_t>(rt, args, count, 1), counts.data, counts.size, number<uint32_t>(rt, args, count, 5), indices.data, indices.size, number<int32_t>(rt, args, count, 9));
    return jsi::Value::undefined();
  });
  define(rt, target, "multiDrawElementsInstancedANGLE", 13, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto counts = bytes(rt, args, count, 2);
    auto indices = bytes(rt, args, count, 6);
    auto instance_counts = bytes(rt, args, count, 9);
    sn_gl_multi_draw_elements_instanced_angle(ctx, number<uint32_t>(rt, args, count, 1), counts.data, counts.size, number<uint32_t>(rt, args, count, 5), indices.data, indices.size, instance_counts.data, instance_counts.size, number<int32_t>(rt, args, count, 12));
    return jsi::Value::undefined();
  });
  define(rt, target, "multiDrawElementsInstancedBaseVertexBaseInstanceANGLE", 19, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto counts = bytes(rt, args, count, 2);
    auto indices = bytes(rt, args, count, 6);
    auto instance_counts = bytes(rt, args, count, 9);
    auto base_vertices = bytes(rt, args, count, 12);
    auto base_instances = bytes(rt, args, count, 15);
    sn_gl_multi_draw_elements_instanced_base_vertex_base_instance_angle(ctx, number<uint32_t>(rt, args, count, 1), counts.data, counts.size, number<uint32_t>(rt, args, count, 5), indices.data, indices.size, instance_counts.data, instance_counts.size, base_vertices.data, base_vertices.size, base_instances.data, base_instances.size, number<int32_t>(rt, args, count, 18));
    return jsi::Value::undefined();
  });
  define(rt, target, "pauseTransformFeedback", 1, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_pause_transform_feedback(ctx);
    return jsi::Value::undefined();
  });
  define(rt, target, "pixelLocalStorageBarrierANGLE", 1, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_pixel_local_storage_barrier_angle(ctx);
    return jsi::Value::undefined();
  });
  define(rt, target, "pixelStorei", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_pixel_storei(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "polygonModeANGLE", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_polygon_mode_angle(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "polygonOffset", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_polygon_offset(ctx, number<float>(rt, args, count, 1), number<float>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "polygonOffsetClampEXT", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_polygon_offset_clamp_ext(ctx, number<float>(rt, args, count, 1), number<float>(rt, args, count, 2), number<float>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "provokingVertexANGLE", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_provoking_vertex_angle(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "queryCounterEXT", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_query_counter_ext(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "readBuffer", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_read_buffer(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "readPixels", 10, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto pixels = bytes(rt, args, count, 7);
    sn_gl_read_pixels(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<uint32_t>(rt, args, count, 5), number<uint32_t>(rt, args, count, 6), pixels.data, pixels.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "renderbufferStorage", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_renderbuffer_storage(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "renderbufferStorageMultisample", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_renderbuffer_storage_multisample(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "renderbufferStorageMultisampleANGLE", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_renderbuffer_storage_multisample_angle(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "requestExtensionANGLE", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto name = text(rt, args, count, 1);
    sn_gl_request_extension_angle(ctx, name.c_str());
    return jsi::Value::undefined();
  });
  define(rt, target, "resumeTransformFeedback", 1, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_resume_transform_feedback(ctx);
    return jsi::Value::undefined();
  });
  define(rt, target, "sampleCoverage", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_sample_coverage(ctx, number<float>(rt, args, count, 1), static_cast<uint8_t>(flag(rt, args, count, 2)));
    return jsi::Value::undefined();
  });
  define(rt, target, "samplerParameterf", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_sampler_parameterf(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<float>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "samplerParameterfv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto param = bytes(rt, args, count, 3);
    sn_gl_sampler_parameterfv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), param.data, param.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "samplerParameteri", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_sampler_parameteri(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "samplerParameteriv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto param = bytes(rt, args, count, 3);
    sn_gl_sampler_parameteriv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), param.data, param.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "scissor", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_scissor(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "stencilFunc", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_stencil_func(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "stencilFuncSeparate", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_stencil_func_separate(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "stencilMask", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_stencil_mask(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "stencilMaskSeparate", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_stencil_mask_separate(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "stencilOp", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_stencil_op(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "stencilOpSeparate", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_stencil_op_separate(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "texImage2D", 12, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto pixels = bytes(rt, args, count, 9);
    sn_gl_tex_image_2d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<uint32_t>(rt, args, count, 7), number<uint32_t>(rt, args, count, 8), pixels.data, pixels.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "texImage3D", 13, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto pixels = bytes(rt, args, count, 10);
    sn_gl_tex_image_3d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<uint32_t>(rt, args, count, 8), number<uint32_t>(rt, args, count, 9), pixels.data, pixels.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "texParameterf", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_tex_parameterf(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<float>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "texParameterfv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_tex_parameterfv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "texParameteri", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_tex_parameteri(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "texParameteriv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto params = bytes(rt, args, count, 3);
    sn_gl_tex_parameteriv(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), params.data, params.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "texStorage2D", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_tex_storage_2d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "texStorage3D", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_tex_storage_3d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6));
    return jsi::Value::undefined();
  });
  define(rt, target, "texSubImage2D", 12, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto pixels = bytes(rt, args, count, 9);
    sn_gl_tex_sub_image_2d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<uint32_t>(rt, args, count, 7), number<uint32_t>(rt, args, count, 8), pixels.data, pixels.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "texSubImage3D", 14, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto pixels = bytes(rt, args, count, 11);
    sn_gl_tex_sub_image_3d(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5), number<int32_t>(rt, args, count, 6), number<int32_t>(rt, args, count, 7), number<int32_t>(rt, args, count, 8), number<uint32_t>(rt, args, count, 9), number<uint32_t>(rt, args, count, 10), pixels.data, pixels.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "transformFeedbackVaryings", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto varyings = text(rt, args, count, 3);
    sn_gl_transform_feedback_varyings(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), varyings.data(), varyings.size(), number<uint32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform1f", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_1f(ctx, number<int32_t>(rt, args, count, 1), number<float>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform1fv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_1fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform1i", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_1i(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform1iv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_1iv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform1ui", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_1ui(ctx, number<int32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform1uiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_1uiv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform2f", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_2f(ctx, number<int32_t>(rt, args, count, 1), number<float>(rt, args, count, 2), number<float>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform2fv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_2fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform2i", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_2i(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform2iv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_2iv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform2ui", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_2ui(ctx, number<int32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform2uiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_2uiv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform3f", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_3f(ctx, number<int32_t>(rt, args, count, 1), number<float>(rt, args, count, 2), number<float>(rt, args, count, 3), number<float>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform3fv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_3fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform3i", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_3i(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform3iv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_3iv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform3ui", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_3ui(ctx, number<int32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform3uiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_3uiv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform4f", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_4f(ctx, number<int32_t>(rt, args, count, 1), number<float>(rt, args, count, 2), number<float>(rt, args, count, 3), number<float>(rt, args, count, 4), number<float>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform4fv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_4fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform4i", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_4i(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform4iv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_4iv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform4ui", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_4ui(ctx, number<int32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4), number<uint32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniform4uiv", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 3);
    sn_gl_uniform_4uiv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformBlockBinding", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_uniform_block_binding(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformMatrix2fv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 4);
    sn_gl_uniform_matrix_2fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), static_cast<uint8_t>(flag(rt, args, count, 3)), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformMatrix2x3fv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 4);
    sn_gl_uniform_matrix_2x_3fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), static_cast<uint8_t>(flag(rt, args, count, 3)), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformMatrix2x4fv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 4);
    sn_gl_uniform_matrix_2x_4fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), static_cast<uint8_t>(flag(rt, args, count, 3)), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformMatrix3fv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 4);
    sn_gl_uniform_matrix_3fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), static_cast<uint8_t>(flag(rt, args, count, 3)), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformMatrix3x2fv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 4);
    sn_gl_uniform_matrix_3x_2fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), static_cast<uint8_t>(flag(rt, args, count, 3)), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformMatrix3x4fv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 4);
    sn_gl_uniform_matrix_3x_4fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), static_cast<uint8_t>(flag(rt, args, count, 3)), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformMatrix4fv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 4);
    sn_gl_uniform_matrix_4fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), static_cast<uint8_t>(flag(rt, args, count, 3)), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformMatrix4x2fv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 4);
    sn_gl_uniform_matrix_4x_2fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), static_cast<uint8_t>(flag(rt, args, count, 3)), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "uniformMatrix4x3fv", 7, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto value = bytes(rt, args, count, 4);
    sn_gl_uniform_matrix_4x_3fv(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), static_cast<uint8_t>(flag(rt, args, count, 3)), value.data, value.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "useProgram", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_use_program(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "validateProgram", 2, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_validate_program(ctx, number<uint32_t>(rt, args, count, 1));
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttrib1f", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_vertex_attrib_1f(ctx, number<uint32_t>(rt, args, count, 1), number<float>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttrib1fv", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto v = bytes(rt, args, count, 2);
    sn_gl_vertex_attrib_1fv(ctx, number<uint32_t>(rt, args, count, 1), v.data, v.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttrib2f", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_vertex_attrib_2f(ctx, number<uint32_t>(rt, args, count, 1), number<float>(rt, args, count, 2), number<float>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttrib2fv", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto v = bytes(rt, args, count, 2);
    sn_gl_vertex_attrib_2fv(ctx, number<uint32_t>(rt, args, count, 1), v.data, v.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttrib3f", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_vertex_attrib_3f(ctx, number<uint32_t>(rt, args, count, 1), number<float>(rt, args, count, 2), number<float>(rt, args, count, 3), number<float>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttrib3fv", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto v = bytes(rt, args, count, 2);
    sn_gl_vertex_attrib_3fv(ctx, number<uint32_t>(rt, args, count, 1), v.data, v.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttrib4f", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_vertex_attrib_4f(ctx, number<uint32_t>(rt, args, count, 1), number<float>(rt, args, count, 2), number<float>(rt, args, count, 3), number<float>(rt, args, count, 4), number<float>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttrib4fv", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto v = bytes(rt, args, count, 2);
    sn_gl_vertex_attrib_4fv(ctx, number<uint32_t>(rt, args, count, 1), v.data, v.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttribDivisor", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_vertex_attrib_divisor(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttribDivisorANGLE", 3, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_vertex_attrib_divisor_angle(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2));
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttribI4i", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_vertex_attrib_i_4i(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), number<int32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttribI4iv", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto v = bytes(rt, args, count, 2);
    sn_gl_vertex_attrib_i_4iv(ctx, number<uint32_t>(rt, args, count, 1), v.data, v.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttribI4ui", 6, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_vertex_attrib_i_4ui(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<uint32_t>(rt, args, count, 4), number<uint32_t>(rt, args, count, 5));
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttribI4uiv", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto v = bytes(rt, args, count, 2);
    sn_gl_vertex_attrib_i_4uiv(ctx, number<uint32_t>(rt, args, count, 1), v.data, v.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttribIPointer", 8, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto pointer = bytes(rt, args, count, 5);
    sn_gl_vertex_attrib_i_pointer(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4), pointer.data, pointer.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "vertexAttribPointer", 9, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    auto pointer = bytes(rt, args, count, 6);
    sn_gl_vertex_attrib_pointer(ctx, number<uint32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<uint32_t>(rt, args, count, 3), static_cast<uint8_t>(flag(rt, args, count, 4)), number<int32_t>(rt, args, count, 5), pointer.data, pointer.size);
    return jsi::Value::undefined();
  });
  define(rt, target, "viewport", 5, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_viewport(ctx, number<int32_t>(rt, args, count, 1), number<int32_t>(rt, args, count, 2), number<int32_t>(rt, args, count, 3), number<int32_t>(rt, args, count, 4));
    return jsi::Value::undefined();
  });
  define(rt, target, "waitSync", 4, [](jsi::Runtime &rt, const jsi::Value *args, size_t count) -> jsi::Value {
    auto ctx = number<uint32_t>(rt, args, count, 0);
    sn_gl_wait_sync(ctx, number<uint32_t>(rt, args, count, 1), number<uint32_t>(rt, args, count, 2), number<uint64_t>(rt, args, count, 3));
    return jsi::Value::undefined();
  });
}

}
