use core::ffi::{CStr, c_char, c_void};

pub struct Api {
    pub active_texture: unsafe extern "C" fn(u32),
    pub attach_shader: unsafe extern "C" fn(u32, u32),
    pub begin_pixel_local_storage_angle: unsafe extern "C" fn(i32, *mut c_void),
    pub begin_query: unsafe extern "C" fn(u32, u32),
    pub begin_query_ext: unsafe extern "C" fn(u32, u32),
    pub begin_transform_feedback: unsafe extern "C" fn(u32),
    pub bind_attrib_location: unsafe extern "C" fn(u32, u32, *const c_char),
    pub bind_buffer: unsafe extern "C" fn(u32, u32),
    pub bind_buffer_base: unsafe extern "C" fn(u32, u32, u32),
    pub bind_buffer_range: unsafe extern "C" fn(u32, u32, u32, isize, isize),
    pub bind_framebuffer: unsafe extern "C" fn(u32, u32),
    pub bind_renderbuffer: unsafe extern "C" fn(u32, u32),
    pub bind_sampler: unsafe extern "C" fn(u32, u32),
    pub bind_texture: unsafe extern "C" fn(u32, u32),
    pub bind_transform_feedback: unsafe extern "C" fn(u32, u32),
    pub bind_vertex_array: unsafe extern "C" fn(u32),
    pub bind_vertex_array_oes: unsafe extern "C" fn(u32),
    pub blend_color: unsafe extern "C" fn(f32, f32, f32, f32),
    pub blend_equation: unsafe extern "C" fn(u32),
    pub blend_equationi_oes: unsafe extern "C" fn(u32, u32),
    pub blend_equation_separate: unsafe extern "C" fn(u32, u32),
    pub blend_equation_separatei_oes: unsafe extern "C" fn(u32, u32, u32),
    pub blend_func: unsafe extern "C" fn(u32, u32),
    pub blend_funci_oes: unsafe extern "C" fn(u32, u32, u32),
    pub blend_func_separate: unsafe extern "C" fn(u32, u32, u32, u32),
    pub blend_func_separatei_oes: unsafe extern "C" fn(u32, u32, u32, u32, u32),
    pub blit_framebuffer: unsafe extern "C" fn(i32, i32, i32, i32, i32, i32, i32, i32, u32, u32),
    pub blit_framebuffer_angle:
        unsafe extern "C" fn(i32, i32, i32, i32, i32, i32, i32, i32, u32, u32),
    pub buffer_data: unsafe extern "C" fn(u32, isize, *mut c_void, u32),
    pub buffer_sub_data: unsafe extern "C" fn(u32, isize, isize, *mut c_void),
    pub check_framebuffer_status: unsafe extern "C" fn(u32) -> u32,
    pub clear: unsafe extern "C" fn(u32),
    pub clear_bufferfi: unsafe extern "C" fn(u32, i32, f32, i32),
    pub clear_bufferfv: unsafe extern "C" fn(u32, i32, *mut c_void),
    pub clear_bufferiv: unsafe extern "C" fn(u32, i32, *mut c_void),
    pub clear_bufferuiv: unsafe extern "C" fn(u32, i32, *mut c_void),
    pub clear_color: unsafe extern "C" fn(f32, f32, f32, f32),
    pub clear_depthf: unsafe extern "C" fn(f32),
    pub clear_stencil: unsafe extern "C" fn(i32),
    pub client_wait_sync: unsafe extern "C" fn(*const c_void, u32, u64) -> u32,
    pub clip_control_ext: unsafe extern "C" fn(u32, u32),
    pub color_mask: unsafe extern "C" fn(u8, u8, u8, u8),
    pub color_maski_oes: unsafe extern "C" fn(u32, u8, u8, u8, u8),
    pub compile_shader: unsafe extern "C" fn(u32),
    pub compressed_tex_image_2d:
        unsafe extern "C" fn(u32, i32, u32, i32, i32, i32, i32, *mut c_void),
    pub compressed_tex_image_3d:
        unsafe extern "C" fn(u32, i32, u32, i32, i32, i32, i32, i32, *mut c_void),
    pub compressed_tex_sub_image_2d:
        unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, u32, i32, *mut c_void),
    pub compressed_tex_sub_image_3d:
        unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, i32, i32, u32, i32, *mut c_void),
    pub copy_buffer_sub_data: unsafe extern "C" fn(u32, u32, isize, isize, isize),
    pub copy_tex_image_2d: unsafe extern "C" fn(u32, i32, u32, i32, i32, i32, i32, i32),
    pub copy_tex_sub_image_2d: unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, i32, i32),
    pub copy_tex_sub_image_3d: unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, i32, i32, i32),
    pub create_program: unsafe extern "C" fn() -> u32,
    pub create_shader: unsafe extern "C" fn(u32) -> u32,
    pub cull_face: unsafe extern "C" fn(u32),
    pub delete_buffers: unsafe extern "C" fn(i32, *mut c_void),
    pub delete_framebuffers: unsafe extern "C" fn(i32, *mut c_void),
    pub delete_program: unsafe extern "C" fn(u32),
    pub delete_queries: unsafe extern "C" fn(i32, *mut c_void),
    pub delete_queries_ext: unsafe extern "C" fn(i32, *mut c_void),
    pub delete_renderbuffers: unsafe extern "C" fn(i32, *mut c_void),
    pub delete_samplers: unsafe extern "C" fn(i32, *mut c_void),
    pub delete_shader: unsafe extern "C" fn(u32),
    pub delete_sync: unsafe extern "C" fn(*const c_void),
    pub delete_textures: unsafe extern "C" fn(i32, *mut c_void),
    pub delete_transform_feedbacks: unsafe extern "C" fn(i32, *mut c_void),
    pub delete_vertex_arrays: unsafe extern "C" fn(i32, *mut c_void),
    pub delete_vertex_arrays_oes: unsafe extern "C" fn(i32, *mut c_void),
    pub depth_func: unsafe extern "C" fn(u32),
    pub depth_mask: unsafe extern "C" fn(u8),
    pub depth_rangef: unsafe extern "C" fn(f32, f32),
    pub detach_shader: unsafe extern "C" fn(u32, u32),
    pub disable: unsafe extern "C" fn(u32),
    pub disablei_oes: unsafe extern "C" fn(u32, u32),
    pub disable_vertex_attrib_array: unsafe extern "C" fn(u32),
    pub draw_arrays: unsafe extern "C" fn(u32, i32, i32),
    pub draw_arrays_instanced: unsafe extern "C" fn(u32, i32, i32, i32),
    pub draw_arrays_instanced_angle: unsafe extern "C" fn(u32, i32, i32, i32),
    pub draw_arrays_instanced_base_instance_angle: unsafe extern "C" fn(u32, i32, i32, i32, u32),
    pub draw_buffers: unsafe extern "C" fn(i32, *mut c_void),
    pub draw_buffers_ext: unsafe extern "C" fn(i32, *mut c_void),
    pub draw_elements: unsafe extern "C" fn(u32, i32, u32, *mut c_void),
    pub draw_elements_instanced: unsafe extern "C" fn(u32, i32, u32, *mut c_void, i32),
    pub draw_elements_instanced_angle: unsafe extern "C" fn(u32, i32, u32, *mut c_void, i32),
    pub draw_elements_instanced_base_vertex_base_instance_angle:
        unsafe extern "C" fn(u32, i32, u32, *mut c_void, i32, i32, u32),
    pub draw_range_elements: unsafe extern "C" fn(u32, u32, u32, i32, u32, *mut c_void),
    pub enable: unsafe extern "C" fn(u32),
    pub enablei_oes: unsafe extern "C" fn(u32, u32),
    pub enable_vertex_attrib_array: unsafe extern "C" fn(u32),
    pub end_pixel_local_storage_angle: unsafe extern "C" fn(i32, *mut c_void),
    pub end_query: unsafe extern "C" fn(u32),
    pub end_query_ext: unsafe extern "C" fn(u32),
    pub end_transform_feedback: unsafe extern "C" fn(),
    pub fence_sync: unsafe extern "C" fn(u32, u32) -> *const c_void,
    pub finish: unsafe extern "C" fn(),
    pub flush: unsafe extern "C" fn(),
    pub framebuffer_pixel_local_clear_valuefv_angle: unsafe extern "C" fn(i32, *mut c_void),
    pub framebuffer_pixel_local_clear_valueiv_angle: unsafe extern "C" fn(i32, *mut c_void),
    pub framebuffer_pixel_local_clear_valueuiv_angle: unsafe extern "C" fn(i32, *mut c_void),
    pub framebuffer_renderbuffer: unsafe extern "C" fn(u32, u32, u32, u32),
    pub framebuffer_texture_2d: unsafe extern "C" fn(u32, u32, u32, u32, i32),
    pub framebuffer_texture_2d_multisample_ext: unsafe extern "C" fn(u32, u32, u32, u32, i32, i32),
    pub framebuffer_texture_layer: unsafe extern "C" fn(u32, u32, u32, i32, i32),
    pub framebuffer_texture_multiview_ovr: unsafe extern "C" fn(u32, u32, u32, i32, i32, i32),
    pub framebuffer_texture_pixel_local_storage_angle:
        unsafe extern "C" fn(i32, u32, i32, i32, u32),
    pub front_face: unsafe extern "C" fn(u32),
    pub gen_buffers: unsafe extern "C" fn(i32, *mut c_void),
    pub generate_mipmap: unsafe extern "C" fn(u32),
    pub gen_framebuffers: unsafe extern "C" fn(i32, *mut c_void),
    pub gen_queries: unsafe extern "C" fn(i32, *mut c_void),
    pub gen_queries_ext: unsafe extern "C" fn(i32, *mut c_void),
    pub gen_renderbuffers: unsafe extern "C" fn(i32, *mut c_void),
    pub gen_samplers: unsafe extern "C" fn(i32, *mut c_void),
    pub gen_textures: unsafe extern "C" fn(i32, *mut c_void),
    pub gen_transform_feedbacks: unsafe extern "C" fn(i32, *mut c_void),
    pub gen_vertex_arrays: unsafe extern "C" fn(i32, *mut c_void),
    pub gen_vertex_arrays_oes: unsafe extern "C" fn(i32, *mut c_void),
    pub get_active_attrib:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void, *mut c_void, *mut c_void),
    pub get_active_uniform:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void, *mut c_void, *mut c_void),
    pub get_active_uniform_blockiv_robust_angle:
        unsafe extern "C" fn(u32, u32, u32, i32, *mut c_void, *mut c_void),
    pub get_active_uniform_block_name:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_active_uniformsiv: unsafe extern "C" fn(u32, i32, *mut c_void, u32, *mut c_void),
    pub get_attached_shaders: unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
    pub get_attrib_location: unsafe extern "C" fn(u32, *const c_char) -> i32,
    pub get_booleanv_robust_angle: unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
    pub get_buffer_parameteri_64v_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_buffer_parameteriv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_error: unsafe extern "C" fn() -> u32,
    pub get_floatv_robust_angle: unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
    pub get_frag_data_location: unsafe extern "C" fn(u32, *const c_char) -> i32,
    pub get_framebuffer_attachment_parameteriv_robust_angle:
        unsafe extern "C" fn(u32, u32, u32, i32, *mut c_void, *mut c_void),
    pub get_framebuffer_pixel_local_storage_parameterfv_angle:
        unsafe extern "C" fn(i32, u32, *mut c_void),
    pub get_framebuffer_pixel_local_storage_parameteriv_angle:
        unsafe extern "C" fn(i32, u32, *mut c_void),
    pub get_graphics_reset_status_ext: unsafe extern "C" fn() -> u32,
    pub get_integer_64i_v_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_integer_64v_robust_angle: unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
    pub get_integeri_v_robust_angle: unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_integerv_robust_angle: unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
    pub get_internalformativ_robust_angle:
        unsafe extern "C" fn(u32, u32, u32, i32, *mut c_void, *mut c_void),
    pub get_program_info_log: unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
    pub get_programiv_robust_angle: unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_queryiv_robust_angle: unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_queryiv_ext: unsafe extern "C" fn(u32, u32, *mut c_void),
    pub get_query_objecti_64v_ext: unsafe extern "C" fn(u32, u32, *mut c_void),
    pub get_query_objectui_64v_ext: unsafe extern "C" fn(u32, u32, *mut c_void),
    pub get_query_objectuiv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_query_objectuiv_ext: unsafe extern "C" fn(u32, u32, *mut c_void),
    pub get_renderbuffer_parameteriv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_sampler_parameterfv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_sampler_parameteriv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_shader_info_log: unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
    pub get_shaderiv_robust_angle: unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_shader_precision_format: unsafe extern "C" fn(u32, u32, *mut c_void, *mut c_void),
    pub get_shader_source: unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
    pub get_synciv: unsafe extern "C" fn(*const c_void, u32, i32, *mut c_void, *mut c_void),
    pub get_tex_parameterfv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_tex_parameteriv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_transform_feedback_varying:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void, *mut c_void, *mut c_void),
    pub get_translated_shader_source_angle:
        unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
    pub get_uniform_block_index: unsafe extern "C" fn(u32, *const c_char) -> u32,
    pub get_uniformfv_robust_angle: unsafe extern "C" fn(u32, i32, i32, *mut c_void, *mut c_void),
    pub get_uniform_indices: unsafe extern "C" fn(u32, i32, *const *const c_char, *mut c_void),
    pub get_uniformiv_robust_angle: unsafe extern "C" fn(u32, i32, i32, *mut c_void, *mut c_void),
    pub get_uniform_location: unsafe extern "C" fn(u32, *const c_char) -> i32,
    pub get_uniformuiv_robust_angle: unsafe extern "C" fn(u32, i32, i32, *mut c_void, *mut c_void),
    pub get_vertex_attribfv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_vertex_attrib_iiv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_vertex_attrib_iuiv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_vertex_attribiv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub get_vertex_attrib_pointerv_robust_angle:
        unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
    pub hint: unsafe extern "C" fn(u32, u32),
    pub invalidate_framebuffer: unsafe extern "C" fn(u32, i32, *mut c_void),
    pub invalidate_sub_framebuffer: unsafe extern "C" fn(u32, i32, *mut c_void, i32, i32, i32, i32),
    pub is_buffer: unsafe extern "C" fn(u32) -> u8,
    pub is_enabled: unsafe extern "C" fn(u32) -> u8,
    pub is_framebuffer: unsafe extern "C" fn(u32) -> u8,
    pub is_program: unsafe extern "C" fn(u32) -> u8,
    pub is_query: unsafe extern "C" fn(u32) -> u8,
    pub is_query_ext: unsafe extern "C" fn(u32) -> u8,
    pub is_renderbuffer: unsafe extern "C" fn(u32) -> u8,
    pub is_sampler: unsafe extern "C" fn(u32) -> u8,
    pub is_shader: unsafe extern "C" fn(u32) -> u8,
    pub is_sync: unsafe extern "C" fn(*const c_void) -> u8,
    pub is_texture: unsafe extern "C" fn(u32) -> u8,
    pub is_transform_feedback: unsafe extern "C" fn(u32) -> u8,
    pub is_vertex_array: unsafe extern "C" fn(u32) -> u8,
    pub is_vertex_array_oes: unsafe extern "C" fn(u32) -> u8,
    pub line_width: unsafe extern "C" fn(f32),
    pub link_program: unsafe extern "C" fn(u32),
    pub lose_context_chromium: unsafe extern "C" fn(u32, u32),
    pub multi_draw_arrays_angle: unsafe extern "C" fn(u32, *mut c_void, *mut c_void, i32),
    pub multi_draw_arrays_instanced_angle:
        unsafe extern "C" fn(u32, *mut c_void, *mut c_void, *mut c_void, i32),
    pub multi_draw_arrays_instanced_base_instance_angle:
        unsafe extern "C" fn(u32, *mut c_void, *mut c_void, *mut c_void, *mut c_void, i32),
    pub multi_draw_elements_angle: unsafe extern "C" fn(u32, *mut c_void, u32, *mut c_void, i32),
    pub multi_draw_elements_instanced_angle:
        unsafe extern "C" fn(u32, *mut c_void, u32, *mut c_void, *mut c_void, i32),
    pub multi_draw_elements_instanced_base_vertex_base_instance_angle: unsafe extern "C" fn(
        u32,
        *mut c_void,
        u32,
        *mut c_void,
        *mut c_void,
        *mut c_void,
        *mut c_void,
        i32,
    ),
    pub pause_transform_feedback: unsafe extern "C" fn(),
    pub pixel_local_storage_barrier_angle: unsafe extern "C" fn(),
    pub pixel_storei: unsafe extern "C" fn(u32, i32),
    pub polygon_mode_angle: unsafe extern "C" fn(u32, u32),
    pub polygon_offset: unsafe extern "C" fn(f32, f32),
    pub polygon_offset_clamp_ext: unsafe extern "C" fn(f32, f32, f32),
    pub provoking_vertex_angle: unsafe extern "C" fn(u32),
    pub query_counter_ext: unsafe extern "C" fn(u32, u32),
    pub read_buffer: unsafe extern "C" fn(u32),
    pub read_pixels_robust_angle: unsafe extern "C" fn(
        i32,
        i32,
        i32,
        i32,
        u32,
        u32,
        i32,
        *mut c_void,
        *mut c_void,
        *mut c_void,
        *mut c_void,
    ),
    pub renderbuffer_storage: unsafe extern "C" fn(u32, u32, i32, i32),
    pub renderbuffer_storage_multisample: unsafe extern "C" fn(u32, i32, u32, i32, i32),
    pub renderbuffer_storage_multisample_angle: unsafe extern "C" fn(u32, i32, u32, i32, i32),
    pub request_extension_angle: unsafe extern "C" fn(*const c_char),
    pub resume_transform_feedback: unsafe extern "C" fn(),
    pub sample_coverage: unsafe extern "C" fn(f32, u8),
    pub sampler_parameterf: unsafe extern "C" fn(u32, u32, f32),
    pub sampler_parameterfv_robust_angle: unsafe extern "C" fn(u32, u32, i32, *mut c_void),
    pub sampler_parameteri: unsafe extern "C" fn(u32, u32, i32),
    pub sampler_parameteriv_robust_angle: unsafe extern "C" fn(u32, u32, i32, *mut c_void),
    pub scissor: unsafe extern "C" fn(i32, i32, i32, i32),
    pub stencil_func: unsafe extern "C" fn(u32, i32, u32),
    pub stencil_func_separate: unsafe extern "C" fn(u32, u32, i32, u32),
    pub stencil_mask: unsafe extern "C" fn(u32),
    pub stencil_mask_separate: unsafe extern "C" fn(u32, u32),
    pub stencil_op: unsafe extern "C" fn(u32, u32, u32),
    pub stencil_op_separate: unsafe extern "C" fn(u32, u32, u32, u32),
    pub tex_image_2d_robust_angle:
        unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, u32, u32, i32, *mut c_void),
    pub tex_image_3d_robust_angle:
        unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, i32, u32, u32, i32, *mut c_void),
    pub tex_parameterf: unsafe extern "C" fn(u32, u32, f32),
    pub tex_parameterfv_robust_angle: unsafe extern "C" fn(u32, u32, i32, *mut c_void),
    pub tex_parameteri: unsafe extern "C" fn(u32, u32, i32),
    pub tex_parameteriv_robust_angle: unsafe extern "C" fn(u32, u32, i32, *mut c_void),
    pub tex_storage_2d: unsafe extern "C" fn(u32, i32, u32, i32, i32),
    pub tex_storage_3d: unsafe extern "C" fn(u32, i32, u32, i32, i32, i32),
    pub tex_sub_image_2d_robust_angle:
        unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, u32, u32, i32, *mut c_void),
    pub tex_sub_image_3d_robust_angle:
        unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, i32, i32, u32, u32, i32, *mut c_void),
    pub transform_feedback_varyings: unsafe extern "C" fn(u32, i32, *const *const c_char, u32),
    pub uniform_1f: unsafe extern "C" fn(i32, f32),
    pub uniform_1fv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_1i: unsafe extern "C" fn(i32, i32),
    pub uniform_1iv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_1ui: unsafe extern "C" fn(i32, u32),
    pub uniform_1uiv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_2f: unsafe extern "C" fn(i32, f32, f32),
    pub uniform_2fv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_2i: unsafe extern "C" fn(i32, i32, i32),
    pub uniform_2iv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_2ui: unsafe extern "C" fn(i32, u32, u32),
    pub uniform_2uiv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_3f: unsafe extern "C" fn(i32, f32, f32, f32),
    pub uniform_3fv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_3i: unsafe extern "C" fn(i32, i32, i32, i32),
    pub uniform_3iv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_3ui: unsafe extern "C" fn(i32, u32, u32, u32),
    pub uniform_3uiv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_4f: unsafe extern "C" fn(i32, f32, f32, f32, f32),
    pub uniform_4fv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_4i: unsafe extern "C" fn(i32, i32, i32, i32, i32),
    pub uniform_4iv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_4ui: unsafe extern "C" fn(i32, u32, u32, u32, u32),
    pub uniform_4uiv: unsafe extern "C" fn(i32, i32, *mut c_void),
    pub uniform_block_binding: unsafe extern "C" fn(u32, u32, u32),
    pub uniform_matrix_2fv: unsafe extern "C" fn(i32, i32, u8, *mut c_void),
    pub uniform_matrix_2x_3fv: unsafe extern "C" fn(i32, i32, u8, *mut c_void),
    pub uniform_matrix_2x_4fv: unsafe extern "C" fn(i32, i32, u8, *mut c_void),
    pub uniform_matrix_3fv: unsafe extern "C" fn(i32, i32, u8, *mut c_void),
    pub uniform_matrix_3x_2fv: unsafe extern "C" fn(i32, i32, u8, *mut c_void),
    pub uniform_matrix_3x_4fv: unsafe extern "C" fn(i32, i32, u8, *mut c_void),
    pub uniform_matrix_4fv: unsafe extern "C" fn(i32, i32, u8, *mut c_void),
    pub uniform_matrix_4x_2fv: unsafe extern "C" fn(i32, i32, u8, *mut c_void),
    pub uniform_matrix_4x_3fv: unsafe extern "C" fn(i32, i32, u8, *mut c_void),
    pub use_program: unsafe extern "C" fn(u32),
    pub validate_program: unsafe extern "C" fn(u32),
    pub vertex_attrib_1f: unsafe extern "C" fn(u32, f32),
    pub vertex_attrib_1fv: unsafe extern "C" fn(u32, *mut c_void),
    pub vertex_attrib_2f: unsafe extern "C" fn(u32, f32, f32),
    pub vertex_attrib_2fv: unsafe extern "C" fn(u32, *mut c_void),
    pub vertex_attrib_3f: unsafe extern "C" fn(u32, f32, f32, f32),
    pub vertex_attrib_3fv: unsafe extern "C" fn(u32, *mut c_void),
    pub vertex_attrib_4f: unsafe extern "C" fn(u32, f32, f32, f32, f32),
    pub vertex_attrib_4fv: unsafe extern "C" fn(u32, *mut c_void),
    pub vertex_attrib_divisor: unsafe extern "C" fn(u32, u32),
    pub vertex_attrib_divisor_angle: unsafe extern "C" fn(u32, u32),
    pub vertex_attrib_i_4i: unsafe extern "C" fn(u32, i32, i32, i32, i32),
    pub vertex_attrib_i_4iv: unsafe extern "C" fn(u32, *mut c_void),
    pub vertex_attrib_i_4ui: unsafe extern "C" fn(u32, u32, u32, u32, u32),
    pub vertex_attrib_i_4uiv: unsafe extern "C" fn(u32, *mut c_void),
    pub vertex_attrib_i_pointer: unsafe extern "C" fn(u32, i32, u32, i32, *mut c_void),
    pub vertex_attrib_pointer: unsafe extern "C" fn(u32, i32, u32, u8, i32, *mut c_void),
    pub viewport: unsafe extern "C" fn(i32, i32, i32, i32),
    pub wait_sync: unsafe extern "C" fn(*const c_void, u32, u64),
    pub get_string: unsafe extern "C" fn(u32) -> *const u8,
    pub get_stringi: unsafe extern "C" fn(u32, u32) -> *const u8,
    pub shader_source: unsafe extern "C" fn(u32, i32, *const *const c_char, *const i32),
    pub map_buffer_range: unsafe extern "C" fn(u32, isize, isize, u32) -> *mut c_void,
    pub unmap_buffer: unsafe extern "C" fn(u32) -> u8,
}

impl Api {
    pub unsafe fn load(get: &dyn Fn(&CStr) -> *const c_void) -> Option<Api> {
        unsafe {
            Some(Api {
                active_texture: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glActiveTexture"))?,
                ),
                attach_shader: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glAttachShader"))?,
                ),
                begin_pixel_local_storage_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(
                    c"glBeginPixelLocalStorageANGLE",
                ))?),
                begin_query: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glBeginQuery"))?,
                ),
                begin_query_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glBeginQueryEXT"))?),
                begin_transform_feedback: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32),
                >(nonnull(get(
                    c"glBeginTransformFeedback",
                ))?),
                bind_attrib_location: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, *const c_char),
                >(nonnull(get(c"glBindAttribLocation"))?),
                bind_buffer: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glBindBuffer"))?,
                ),
                bind_buffer_base: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32),
                >(nonnull(get(c"glBindBufferBase"))?),
                bind_buffer_range: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, isize, isize),
                >(nonnull(get(c"glBindBufferRange"))?),
                bind_framebuffer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glBindFramebuffer"))?),
                bind_renderbuffer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glBindRenderbuffer"))?),
                bind_sampler: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glBindSampler"))?,
                ),
                bind_texture: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glBindTexture"))?,
                ),
                bind_transform_feedback: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(
                    c"glBindTransformFeedback",
                ))?),
                bind_vertex_array: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glBindVertexArray"))?,
                ),
                bind_vertex_array_oes: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32),
                >(nonnull(get(c"glBindVertexArrayOES"))?),
                blend_color: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(f32, f32, f32, f32),
                >(nonnull(get(c"glBlendColor"))?),
                blend_equation: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glBlendEquation"))?,
                ),
                blend_equationi_oes: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glBlendEquationiOES"))?),
                blend_equation_separate: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(
                    c"glBlendEquationSeparate",
                ))?),
                blend_equation_separatei_oes: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32),
                >(nonnull(get(
                    c"glBlendEquationSeparateiOES",
                ))?),
                blend_func: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glBlendFunc"))?,
                ),
                blend_funci_oes: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32),
                >(nonnull(get(c"glBlendFunciOES"))?),
                blend_func_separate: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, u32),
                >(nonnull(get(c"glBlendFuncSeparate"))?),
                blend_func_separatei_oes: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, u32, u32),
                >(nonnull(get(
                    c"glBlendFuncSeparateiOES",
                ))?),
                blit_framebuffer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, i32, i32, i32, i32, i32, i32, u32, u32),
                >(nonnull(get(c"glBlitFramebuffer"))?),
                blit_framebuffer_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, i32, i32, i32, i32, i32, i32, u32, u32),
                >(nonnull(get(c"glBlitFramebufferANGLE"))?),
                buffer_data: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, isize, *mut c_void, u32),
                >(nonnull(get(c"glBufferData"))?),
                buffer_sub_data: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, isize, isize, *mut c_void),
                >(nonnull(get(c"glBufferSubData"))?),
                check_framebuffer_status: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32) -> u32,
                >(nonnull(get(
                    c"glCheckFramebufferStatus",
                ))?),
                clear: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(nonnull(
                    get(c"glClear"),
                )?),
                clear_bufferfi: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, f32, i32),
                >(nonnull(get(c"glClearBufferfi"))?),
                clear_bufferfv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void),
                >(nonnull(get(c"glClearBufferfv"))?),
                clear_bufferiv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void),
                >(nonnull(get(c"glClearBufferiv"))?),
                clear_bufferuiv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void),
                >(nonnull(get(c"glClearBufferuiv"))?),
                clear_color: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(f32, f32, f32, f32),
                >(nonnull(get(c"glClearColor"))?),
                clear_depthf: core::mem::transmute::<*const c_void, unsafe extern "C" fn(f32)>(
                    nonnull(get(c"glClearDepthf"))?,
                ),
                clear_stencil: core::mem::transmute::<*const c_void, unsafe extern "C" fn(i32)>(
                    nonnull(get(c"glClearStencil"))?,
                ),
                client_wait_sync: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(*const c_void, u32, u64) -> u32,
                >(nonnull(get(c"glClientWaitSync"))?),
                clip_control_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glClipControlEXT"))?),
                color_mask: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u8, u8, u8, u8),
                >(nonnull(get(c"glColorMask"))?),
                color_maski_oes: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u8, u8, u8, u8),
                >(nonnull(get(c"glColorMaskiOES"))?),
                compile_shader: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glCompileShader"))?,
                ),
                compressed_tex_image_2d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, i32, i32, i32, i32, *mut c_void),
                >(nonnull(get(
                    c"glCompressedTexImage2D",
                ))?),
                compressed_tex_image_3d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, i32, i32, i32, i32, i32, *mut c_void),
                >(nonnull(get(
                    c"glCompressedTexImage3D",
                ))?),
                compressed_tex_sub_image_2d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, u32, i32, *mut c_void),
                >(nonnull(get(
                    c"glCompressedTexSubImage2D",
                ))?),
                compressed_tex_sub_image_3d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(
                        u32,
                        i32,
                        i32,
                        i32,
                        i32,
                        i32,
                        i32,
                        i32,
                        u32,
                        i32,
                        *mut c_void,
                    ),
                >(nonnull(get(
                    c"glCompressedTexSubImage3D",
                ))?),
                copy_buffer_sub_data: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, isize, isize, isize),
                >(nonnull(get(c"glCopyBufferSubData"))?),
                copy_tex_image_2d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, i32, i32, i32, i32, i32),
                >(nonnull(get(c"glCopyTexImage2D"))?),
                copy_tex_sub_image_2d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, i32, i32),
                >(nonnull(get(c"glCopyTexSubImage2D"))?),
                copy_tex_sub_image_3d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, i32, i32, i32),
                >(nonnull(get(c"glCopyTexSubImage3D"))?),
                create_program: core::mem::transmute::<*const c_void, unsafe extern "C" fn() -> u32>(
                    nonnull(get(c"glCreateProgram"))?,
                ),
                create_shader: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32) -> u32,
                >(nonnull(get(c"glCreateShader"))?),
                cull_face: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glCullFace"))?,
                ),
                delete_buffers: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDeleteBuffers"))?),
                delete_framebuffers: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDeleteFramebuffers"))?),
                delete_program: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glDeleteProgram"))?,
                ),
                delete_queries: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDeleteQueries"))?),
                delete_queries_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDeleteQueriesEXT"))?),
                delete_renderbuffers: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDeleteRenderbuffers"))?),
                delete_samplers: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDeleteSamplers"))?),
                delete_shader: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glDeleteShader"))?,
                ),
                delete_sync: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(*const c_void),
                >(nonnull(get(c"glDeleteSync"))?),
                delete_textures: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDeleteTextures"))?),
                delete_transform_feedbacks: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(
                    c"glDeleteTransformFeedbacks",
                ))?),
                delete_vertex_arrays: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDeleteVertexArrays"))?),
                delete_vertex_arrays_oes: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(
                    c"glDeleteVertexArraysOES",
                ))?),
                depth_func: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glDepthFunc"))?,
                ),
                depth_mask: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u8)>(
                    nonnull(get(c"glDepthMask"))?,
                ),
                depth_rangef: core::mem::transmute::<*const c_void, unsafe extern "C" fn(f32, f32)>(
                    nonnull(get(c"glDepthRangef"))?,
                ),
                detach_shader: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glDetachShader"))?,
                ),
                disable: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(nonnull(
                    get(c"glDisable"),
                )?),
                disablei_oes: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glDisableiOES"))?,
                ),
                disable_vertex_attrib_array: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32),
                >(nonnull(get(
                    c"glDisableVertexAttribArray",
                ))?),
                draw_arrays: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32),
                >(nonnull(get(c"glDrawArrays"))?),
                draw_arrays_instanced: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, i32),
                >(nonnull(get(c"glDrawArraysInstanced"))?),
                draw_arrays_instanced_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, i32),
                >(nonnull(get(
                    c"glDrawArraysInstancedANGLE",
                ))?),
                draw_arrays_instanced_base_instance_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, i32, u32),
                >(nonnull(get(
                    c"glDrawArraysInstancedBaseInstanceANGLE",
                ))?),
                draw_buffers: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDrawBuffers"))?),
                draw_buffers_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glDrawBuffersEXT"))?),
                draw_elements: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, *mut c_void),
                >(nonnull(get(c"glDrawElements"))?),
                draw_elements_instanced: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, *mut c_void, i32),
                >(nonnull(get(
                    c"glDrawElementsInstanced",
                ))?),
                draw_elements_instanced_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, *mut c_void, i32),
                >(nonnull(get(
                    c"glDrawElementsInstancedANGLE",
                ))?),
                draw_elements_instanced_base_vertex_base_instance_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, *mut c_void, i32, i32, u32),
                >(
                    nonnull(get(c"glDrawElementsInstancedBaseVertexBaseInstanceANGLE"))?,
                ),
                draw_range_elements: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, i32, u32, *mut c_void),
                >(nonnull(get(c"glDrawRangeElements"))?),
                enable: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(nonnull(
                    get(c"glEnable"),
                )?),
                enablei_oes: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glEnableiOES"))?,
                ),
                enable_vertex_attrib_array: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32),
                >(nonnull(get(
                    c"glEnableVertexAttribArray",
                ))?),
                end_pixel_local_storage_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(
                    c"glEndPixelLocalStorageANGLE",
                ))?),
                end_query: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glEndQuery"))?,
                ),
                end_query_ext: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glEndQueryEXT"))?,
                ),
                end_transform_feedback: core::mem::transmute::<*const c_void, unsafe extern "C" fn()>(
                    nonnull(get(c"glEndTransformFeedback"))?,
                ),
                fence_sync: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32) -> *const c_void,
                >(nonnull(get(c"glFenceSync"))?),
                finish: core::mem::transmute::<*const c_void, unsafe extern "C" fn()>(nonnull(
                    get(c"glFinish"),
                )?),
                flush: core::mem::transmute::<*const c_void, unsafe extern "C" fn()>(nonnull(
                    get(c"glFlush"),
                )?),
                framebuffer_pixel_local_clear_valuefv_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(
                    c"glFramebufferPixelLocalClearValuefvANGLE",
                ))?),
                framebuffer_pixel_local_clear_valueiv_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(
                    c"glFramebufferPixelLocalClearValueivANGLE",
                ))?),
                framebuffer_pixel_local_clear_valueuiv_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(
                    c"glFramebufferPixelLocalClearValueuivANGLE",
                ))?),
                framebuffer_renderbuffer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, u32),
                >(nonnull(get(
                    c"glFramebufferRenderbuffer",
                ))?),
                framebuffer_texture_2d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, u32, i32),
                >(nonnull(get(c"glFramebufferTexture2D"))?),
                framebuffer_texture_2d_multisample_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, u32, i32, i32),
                >(nonnull(get(
                    c"glFramebufferTexture2DMultisampleEXT",
                ))?),
                framebuffer_texture_layer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, i32, i32),
                >(nonnull(get(
                    c"glFramebufferTextureLayer",
                ))?),
                framebuffer_texture_multiview_ovr: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, i32, i32, i32),
                >(nonnull(get(
                    c"glFramebufferTextureMultiviewOVR",
                ))?),
                framebuffer_texture_pixel_local_storage_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, u32, i32, i32, u32),
                >(nonnull(get(
                    c"glFramebufferTexturePixelLocalStorageANGLE",
                ))?),
                front_face: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glFrontFace"))?,
                ),
                gen_buffers: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glGenBuffers"))?),
                generate_mipmap: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glGenerateMipmap"))?,
                ),
                gen_framebuffers: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glGenFramebuffers"))?),
                gen_queries: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glGenQueries"))?),
                gen_queries_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glGenQueriesEXT"))?),
                gen_renderbuffers: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glGenRenderbuffers"))?),
                gen_samplers: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glGenSamplers"))?),
                gen_textures: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glGenTextures"))?),
                gen_transform_feedbacks: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(
                    c"glGenTransformFeedbacks",
                ))?),
                gen_vertex_arrays: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glGenVertexArrays"))?),
                gen_vertex_arrays_oes: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, *mut c_void),
                >(nonnull(get(c"glGenVertexArraysOES"))?),
                get_active_attrib: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(
                        u32,
                        u32,
                        i32,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                    ),
                >(nonnull(get(c"glGetActiveAttrib"))?),
                get_active_uniform: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(
                        u32,
                        u32,
                        i32,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                    ),
                >(nonnull(get(c"glGetActiveUniform"))?),
                get_active_uniform_blockiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetActiveUniformBlockivRobustANGLE",
                ))?),
                get_active_uniform_block_name: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetActiveUniformBlockName",
                ))?),
                get_active_uniformsiv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, u32, *mut c_void),
                >(nonnull(get(c"glGetActiveUniformsiv"))?),
                get_attached_shaders: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(c"glGetAttachedShaders"))?),
                get_attrib_location: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *const c_char) -> i32,
                >(nonnull(get(c"glGetAttribLocation"))?),
                get_booleanv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetBooleanvRobustANGLE",
                ))?),
                get_buffer_parameteri_64v_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetBufferParameteri64vRobustANGLE",
                ))?),
                get_buffer_parameteriv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetBufferParameterivRobustANGLE",
                ))?),
                get_error: core::mem::transmute::<*const c_void, unsafe extern "C" fn() -> u32>(
                    nonnull(get(c"glGetError"))?,
                ),
                get_floatv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetFloatvRobustANGLE",
                ))?),
                get_frag_data_location: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *const c_char) -> i32,
                >(nonnull(get(c"glGetFragDataLocation"))?),
                get_framebuffer_attachment_parameteriv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(
                    get(c"glGetFramebufferAttachmentParameterivRobustANGLE"),
                )?),
                get_framebuffer_pixel_local_storage_parameterfv_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, u32, *mut c_void),
                >(nonnull(
                    get(c"glGetFramebufferPixelLocalStorageParameterfvANGLE"),
                )?),
                get_framebuffer_pixel_local_storage_parameteriv_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, u32, *mut c_void),
                >(nonnull(
                    get(c"glGetFramebufferPixelLocalStorageParameterivANGLE"),
                )?),
                get_graphics_reset_status_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn() -> u32,
                >(nonnull(get(
                    c"glGetGraphicsResetStatusEXT",
                ))?),
                get_integer_64i_v_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetInteger64i_vRobustANGLE",
                ))?),
                get_integer_64v_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetInteger64vRobustANGLE",
                ))?),
                get_integeri_v_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetIntegeri_vRobustANGLE",
                ))?),
                get_integerv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetIntegervRobustANGLE",
                ))?),
                get_internalformativ_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetInternalformativRobustANGLE",
                ))?),
                get_program_info_log: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(c"glGetProgramInfoLog"))?),
                get_programiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetProgramivRobustANGLE",
                ))?),
                get_queryiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetQueryivRobustANGLE",
                ))?),
                get_queryiv_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, *mut c_void),
                >(nonnull(get(c"glGetQueryivEXT"))?),
                get_query_objecti_64v_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, *mut c_void),
                >(nonnull(get(
                    c"glGetQueryObjecti64vEXT",
                ))?),
                get_query_objectui_64v_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, *mut c_void),
                >(nonnull(get(
                    c"glGetQueryObjectui64vEXT",
                ))?),
                get_query_objectuiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetQueryObjectuivRobustANGLE",
                ))?),
                get_query_objectuiv_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, *mut c_void),
                >(nonnull(get(
                    c"glGetQueryObjectuivEXT",
                ))?),
                get_renderbuffer_parameteriv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetRenderbufferParameterivRobustANGLE",
                ))?),
                get_sampler_parameterfv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetSamplerParameterfvRobustANGLE",
                ))?),
                get_sampler_parameteriv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetSamplerParameterivRobustANGLE",
                ))?),
                get_shader_info_log: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(c"glGetShaderInfoLog"))?),
                get_shaderiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetShaderivRobustANGLE",
                ))?),
                get_shader_precision_format: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetShaderPrecisionFormat",
                ))?),
                get_shader_source: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(c"glGetShaderSource"))?),
                get_synciv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(*const c_void, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(c"glGetSynciv"))?),
                get_tex_parameterfv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetTexParameterfvRobustANGLE",
                ))?),
                get_tex_parameteriv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetTexParameterivRobustANGLE",
                ))?),
                get_transform_feedback_varying: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(
                        u32,
                        u32,
                        i32,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                    ),
                >(nonnull(get(
                    c"glGetTransformFeedbackVarying",
                ))?),
                get_translated_shader_source_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetTranslatedShaderSourceANGLE",
                ))?),
                get_uniform_block_index: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *const c_char) -> u32,
                >(nonnull(get(
                    c"glGetUniformBlockIndex",
                ))?),
                get_uniformfv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetUniformfvRobustANGLE",
                ))?),
                get_uniform_indices: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *const *const c_char, *mut c_void),
                >(nonnull(get(c"glGetUniformIndices"))?),
                get_uniformiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetUniformivRobustANGLE",
                ))?),
                get_uniform_location: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *const c_char) -> i32,
                >(nonnull(get(c"glGetUniformLocation"))?),
                get_uniformuiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetUniformuivRobustANGLE",
                ))?),
                get_vertex_attribfv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetVertexAttribfvRobustANGLE",
                ))?),
                get_vertex_attrib_iiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetVertexAttribIivRobustANGLE",
                ))?),
                get_vertex_attrib_iuiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetVertexAttribIuivRobustANGLE",
                ))?),
                get_vertex_attribiv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetVertexAttribivRobustANGLE",
                ))?),
                get_vertex_attrib_pointerv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void, *mut c_void),
                >(nonnull(get(
                    c"glGetVertexAttribPointervRobustANGLE",
                ))?),
                hint: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, u32)>(
                    nonnull(get(c"glHint"))?,
                ),
                invalidate_framebuffer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void),
                >(nonnull(get(
                    c"glInvalidateFramebuffer",
                ))?),
                invalidate_sub_framebuffer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *mut c_void, i32, i32, i32, i32),
                >(nonnull(get(
                    c"glInvalidateSubFramebuffer",
                ))?),
                is_buffer: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32) -> u8>(
                    nonnull(get(c"glIsBuffer"))?,
                ),
                is_enabled: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32) -> u8>(
                    nonnull(get(c"glIsEnabled"))?,
                ),
                is_framebuffer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32) -> u8,
                >(nonnull(get(c"glIsFramebuffer"))?),
                is_program: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32) -> u8>(
                    nonnull(get(c"glIsProgram"))?,
                ),
                is_query: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32) -> u8>(
                    nonnull(get(c"glIsQuery"))?,
                ),
                is_query_ext: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32) -> u8>(
                    nonnull(get(c"glIsQueryEXT"))?,
                ),
                is_renderbuffer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32) -> u8,
                >(nonnull(get(c"glIsRenderbuffer"))?),
                is_sampler: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32) -> u8>(
                    nonnull(get(c"glIsSampler"))?,
                ),
                is_shader: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32) -> u8>(
                    nonnull(get(c"glIsShader"))?,
                ),
                is_sync: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(*const c_void) -> u8,
                >(nonnull(get(c"glIsSync"))?),
                is_texture: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32) -> u8>(
                    nonnull(get(c"glIsTexture"))?,
                ),
                is_transform_feedback: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32) -> u8,
                >(nonnull(get(c"glIsTransformFeedback"))?),
                is_vertex_array: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32) -> u8,
                >(nonnull(get(c"glIsVertexArray"))?),
                is_vertex_array_oes: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32) -> u8,
                >(nonnull(get(c"glIsVertexArrayOES"))?),
                line_width: core::mem::transmute::<*const c_void, unsafe extern "C" fn(f32)>(
                    nonnull(get(c"glLineWidth"))?,
                ),
                link_program: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glLinkProgram"))?,
                ),
                lose_context_chromium: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glLoseContextCHROMIUM"))?),
                multi_draw_arrays_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void, *mut c_void, i32),
                >(nonnull(get(
                    c"glMultiDrawArraysANGLE",
                ))?),
                multi_draw_arrays_instanced_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void, *mut c_void, *mut c_void, i32),
                >(nonnull(get(
                    c"glMultiDrawArraysInstancedANGLE",
                ))?),
                multi_draw_arrays_instanced_base_instance_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(
                        u32,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                        i32,
                    ),
                >(nonnull(get(
                    c"glMultiDrawArraysInstancedBaseInstanceANGLE",
                ))?),
                multi_draw_elements_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void, u32, *mut c_void, i32),
                >(nonnull(get(
                    c"glMultiDrawElementsANGLE",
                ))?),
                multi_draw_elements_instanced_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void, u32, *mut c_void, *mut c_void, i32),
                >(nonnull(get(
                    c"glMultiDrawElementsInstancedANGLE",
                ))?),
                multi_draw_elements_instanced_base_vertex_base_instance_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(
                        u32,
                        *mut c_void,
                        u32,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                        i32,
                    ),
                >(
                    nonnull(get(
                        c"glMultiDrawElementsInstancedBaseVertexBaseInstanceANGLE",
                    ))?,
                ),
                pause_transform_feedback: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(),
                >(nonnull(get(
                    c"glPauseTransformFeedback",
                ))?),
                pixel_local_storage_barrier_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(),
                >(nonnull(get(
                    c"glPixelLocalStorageBarrierANGLE",
                ))?),
                pixel_storei: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32, i32)>(
                    nonnull(get(c"glPixelStorei"))?,
                ),
                polygon_mode_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glPolygonModeANGLE"))?),
                polygon_offset: core::mem::transmute::<*const c_void, unsafe extern "C" fn(f32, f32)>(
                    nonnull(get(c"glPolygonOffset"))?,
                ),
                polygon_offset_clamp_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(f32, f32, f32),
                >(nonnull(get(
                    c"glPolygonOffsetClampEXT",
                ))?),
                provoking_vertex_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32),
                >(nonnull(get(c"glProvokingVertexANGLE"))?),
                query_counter_ext: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glQueryCounterEXT"))?),
                read_buffer: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glReadBuffer"))?,
                ),
                read_pixels_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(
                        i32,
                        i32,
                        i32,
                        i32,
                        u32,
                        u32,
                        i32,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                        *mut c_void,
                    ),
                >(nonnull(get(
                    c"glReadPixelsRobustANGLE",
                ))?),
                renderbuffer_storage: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, i32),
                >(nonnull(get(c"glRenderbufferStorage"))?),
                renderbuffer_storage_multisample: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, i32, i32),
                >(nonnull(get(
                    c"glRenderbufferStorageMultisample",
                ))?),
                renderbuffer_storage_multisample_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, i32, i32),
                >(nonnull(get(
                    c"glRenderbufferStorageMultisampleANGLE",
                ))?),
                request_extension_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(*const c_char),
                >(nonnull(get(
                    c"glRequestExtensionANGLE",
                ))?),
                resume_transform_feedback: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(),
                >(nonnull(get(
                    c"glResumeTransformFeedback",
                ))?),
                sample_coverage: core::mem::transmute::<*const c_void, unsafe extern "C" fn(f32, u8)>(
                    nonnull(get(c"glSampleCoverage"))?,
                ),
                sampler_parameterf: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, f32),
                >(nonnull(get(c"glSamplerParameterf"))?),
                sampler_parameterfv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void),
                >(nonnull(get(
                    c"glSamplerParameterfvRobustANGLE",
                ))?),
                sampler_parameteri: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32),
                >(nonnull(get(c"glSamplerParameteri"))?),
                sampler_parameteriv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void),
                >(nonnull(get(
                    c"glSamplerParameterivRobustANGLE",
                ))?),
                scissor: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, i32, i32),
                >(nonnull(get(c"glScissor"))?),
                stencil_func: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32),
                >(nonnull(get(c"glStencilFunc"))?),
                stencil_func_separate: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, u32),
                >(nonnull(get(c"glStencilFuncSeparate"))?),
                stencil_mask: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glStencilMask"))?,
                ),
                stencil_mask_separate: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glStencilMaskSeparate"))?),
                stencil_op: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32),
                >(nonnull(get(c"glStencilOp"))?),
                stencil_op_separate: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, u32),
                >(nonnull(get(c"glStencilOpSeparate"))?),
                tex_image_2d_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, u32, u32, i32, *mut c_void),
                >(nonnull(get(
                    c"glTexImage2DRobustANGLE",
                ))?),
                tex_image_3d_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(
                        u32,
                        i32,
                        i32,
                        i32,
                        i32,
                        i32,
                        i32,
                        u32,
                        u32,
                        i32,
                        *mut c_void,
                    ),
                >(nonnull(get(
                    c"glTexImage3DRobustANGLE",
                ))?),
                tex_parameterf: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, f32),
                >(nonnull(get(c"glTexParameterf"))?),
                tex_parameterfv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void),
                >(nonnull(get(
                    c"glTexParameterfvRobustANGLE",
                ))?),
                tex_parameteri: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32),
                >(nonnull(get(c"glTexParameteri"))?),
                tex_parameteriv_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, i32, *mut c_void),
                >(nonnull(get(
                    c"glTexParameterivRobustANGLE",
                ))?),
                tex_storage_2d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, i32, i32),
                >(nonnull(get(c"glTexStorage2D"))?),
                tex_storage_3d: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, i32, i32, i32),
                >(nonnull(get(c"glTexStorage3D"))?),
                tex_sub_image_2d_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, i32, i32, i32, u32, u32, i32, *mut c_void),
                >(nonnull(get(
                    c"glTexSubImage2DRobustANGLE",
                ))?),
                tex_sub_image_3d_robust_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(
                        u32,
                        i32,
                        i32,
                        i32,
                        i32,
                        i32,
                        i32,
                        i32,
                        u32,
                        u32,
                        i32,
                        *mut c_void,
                    ),
                >(nonnull(get(
                    c"glTexSubImage3DRobustANGLE",
                ))?),
                transform_feedback_varyings: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *const *const c_char, u32),
                >(nonnull(get(
                    c"glTransformFeedbackVaryings",
                ))?),
                uniform_1f: core::mem::transmute::<*const c_void, unsafe extern "C" fn(i32, f32)>(
                    nonnull(get(c"glUniform1f"))?,
                ),
                uniform_1fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform1fv"))?),
                uniform_1i: core::mem::transmute::<*const c_void, unsafe extern "C" fn(i32, i32)>(
                    nonnull(get(c"glUniform1i"))?,
                ),
                uniform_1iv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform1iv"))?),
                uniform_1ui: core::mem::transmute::<*const c_void, unsafe extern "C" fn(i32, u32)>(
                    nonnull(get(c"glUniform1ui"))?,
                ),
                uniform_1uiv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform1uiv"))?),
                uniform_2f: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, f32, f32),
                >(nonnull(get(c"glUniform2f"))?),
                uniform_2fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform2fv"))?),
                uniform_2i: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, i32),
                >(nonnull(get(c"glUniform2i"))?),
                uniform_2iv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform2iv"))?),
                uniform_2ui: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, u32, u32),
                >(nonnull(get(c"glUniform2ui"))?),
                uniform_2uiv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform2uiv"))?),
                uniform_3f: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, f32, f32, f32),
                >(nonnull(get(c"glUniform3f"))?),
                uniform_3fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform3fv"))?),
                uniform_3i: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, i32, i32),
                >(nonnull(get(c"glUniform3i"))?),
                uniform_3iv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform3iv"))?),
                uniform_3ui: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, u32, u32, u32),
                >(nonnull(get(c"glUniform3ui"))?),
                uniform_3uiv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform3uiv"))?),
                uniform_4f: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, f32, f32, f32, f32),
                >(nonnull(get(c"glUniform4f"))?),
                uniform_4fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform4fv"))?),
                uniform_4i: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, i32, i32, i32),
                >(nonnull(get(c"glUniform4i"))?),
                uniform_4iv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform4iv"))?),
                uniform_4ui: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, u32, u32, u32, u32),
                >(nonnull(get(c"glUniform4ui"))?),
                uniform_4uiv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, *mut c_void),
                >(nonnull(get(c"glUniform4uiv"))?),
                uniform_block_binding: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32),
                >(nonnull(get(c"glUniformBlockBinding"))?),
                uniform_matrix_2fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, u8, *mut c_void),
                >(nonnull(get(c"glUniformMatrix2fv"))?),
                uniform_matrix_2x_3fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, u8, *mut c_void),
                >(nonnull(get(c"glUniformMatrix2x3fv"))?),
                uniform_matrix_2x_4fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, u8, *mut c_void),
                >(nonnull(get(c"glUniformMatrix2x4fv"))?),
                uniform_matrix_3fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, u8, *mut c_void),
                >(nonnull(get(c"glUniformMatrix3fv"))?),
                uniform_matrix_3x_2fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, u8, *mut c_void),
                >(nonnull(get(c"glUniformMatrix3x2fv"))?),
                uniform_matrix_3x_4fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, u8, *mut c_void),
                >(nonnull(get(c"glUniformMatrix3x4fv"))?),
                uniform_matrix_4fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, u8, *mut c_void),
                >(nonnull(get(c"glUniformMatrix4fv"))?),
                uniform_matrix_4x_2fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, u8, *mut c_void),
                >(nonnull(get(c"glUniformMatrix4x2fv"))?),
                uniform_matrix_4x_3fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, u8, *mut c_void),
                >(nonnull(get(c"glUniformMatrix4x3fv"))?),
                use_program: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glUseProgram"))?,
                ),
                validate_program: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32)>(
                    nonnull(get(c"glValidateProgram"))?,
                ),
                vertex_attrib_1f: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, f32),
                >(nonnull(get(c"glVertexAttrib1f"))?),
                vertex_attrib_1fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void),
                >(nonnull(get(c"glVertexAttrib1fv"))?),
                vertex_attrib_2f: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, f32, f32),
                >(nonnull(get(c"glVertexAttrib2f"))?),
                vertex_attrib_2fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void),
                >(nonnull(get(c"glVertexAttrib2fv"))?),
                vertex_attrib_3f: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, f32, f32, f32),
                >(nonnull(get(c"glVertexAttrib3f"))?),
                vertex_attrib_3fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void),
                >(nonnull(get(c"glVertexAttrib3fv"))?),
                vertex_attrib_4f: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, f32, f32, f32, f32),
                >(nonnull(get(c"glVertexAttrib4f"))?),
                vertex_attrib_4fv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void),
                >(nonnull(get(c"glVertexAttrib4fv"))?),
                vertex_attrib_divisor: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(c"glVertexAttribDivisor"))?),
                vertex_attrib_divisor_angle: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32),
                >(nonnull(get(
                    c"glVertexAttribDivisorANGLE",
                ))?),
                vertex_attrib_i_4i: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, i32, i32, i32),
                >(nonnull(get(c"glVertexAttribI4i"))?),
                vertex_attrib_i_4iv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void),
                >(nonnull(get(c"glVertexAttribI4iv"))?),
                vertex_attrib_i_4ui: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32, u32, u32, u32),
                >(nonnull(get(c"glVertexAttribI4ui"))?),
                vertex_attrib_i_4uiv: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, *mut c_void),
                >(nonnull(get(c"glVertexAttribI4uiv"))?),
                vertex_attrib_i_pointer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, i32, *mut c_void),
                >(nonnull(get(
                    c"glVertexAttribIPointer",
                ))?),
                vertex_attrib_pointer: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, u32, u8, i32, *mut c_void),
                >(nonnull(get(c"glVertexAttribPointer"))?),
                viewport: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(i32, i32, i32, i32),
                >(nonnull(get(c"glViewport"))?),
                wait_sync: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(*const c_void, u32, u64),
                >(nonnull(get(c"glWaitSync"))?),
                get_string: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32) -> *const u8,
                >(nonnull(get(c"glGetString"))?),
                get_stringi: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, u32) -> *const u8,
                >(nonnull(get(c"glGetStringi"))?),
                shader_source: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, i32, *const *const c_char, *const i32),
                >(nonnull(get(c"glShaderSource"))?),
                map_buffer_range: core::mem::transmute::<
                    *const c_void,
                    unsafe extern "C" fn(u32, isize, isize, u32) -> *mut c_void,
                >(nonnull(get(c"glMapBufferRange"))?),
                unmap_buffer: core::mem::transmute::<*const c_void, unsafe extern "C" fn(u32) -> u8>(
                    nonnull(get(c"glUnmapBuffer"))?,
                ),
            })
        }
    }
}

fn nonnull(pointer: *const c_void) -> Option<*const c_void> {
    if pointer.is_null() {
        None
    } else {
        Some(pointer)
    }
}
