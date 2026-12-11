use core::ffi::{CStr, c_char, c_void};

use libloading::Library;

type Display = *mut c_void;
type Handle = *mut c_void;

#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(u32)]
pub enum Platform {
    Default = 0,
    Metal = 1,
    Vulkan = 2,
    OpenGles = 3,
    SwiftShader = 4,
}

impl Platform {
    pub fn from_u32(value: u32) -> Platform {
        match value {
            1 => Platform::Metal,
            2 => Platform::Vulkan,
            3 => Platform::OpenGles,
            4 => Platform::SwiftShader,
            _ => Platform::Default,
        }
    }
}

const NONE: i32 = 0x3038;
const TRUE: i32 = 1;
const FALSE: i32 = 0;
const PLATFORM_ANGLE: u32 = 0x3202;
const PLATFORM_TYPE: i32 = 0x3203;
const PLATFORM_DEVICE_TYPE: i32 = 0x3209;
const TYPE_OPENGLES: i32 = 0x320E;
const TYPE_VULKAN: i32 = 0x3450;
const TYPE_METAL: i32 = 0x3489;
const DEVICE_SWIFTSHADER: i32 = 0x3487;
const RED_SIZE: i32 = 0x3024;
const GREEN_SIZE: i32 = 0x3023;
const BLUE_SIZE: i32 = 0x3022;
const ALPHA_SIZE: i32 = 0x3021;
const SURFACE_TYPE: i32 = 0x3033;
const RENDERABLE_TYPE: i32 = 0x3040;
const WINDOW_BIT: i32 = 0x0004;
const PBUFFER_BIT: i32 = 0x0001;
const OPENGL_ES2_BIT: i32 = 0x0004;
const OPENGL_ES3_BIT: i32 = 0x0040;
const CONTEXT_MAJOR_VERSION: i32 = 0x3098;
const CONTEXT_MINOR_VERSION: i32 = 0x30FB;
const ROBUST_ACCESS: i32 = 0x30BF;
const RESET_STRATEGY: i32 = 0x3138;
const LOSE_ON_RESET: i32 = 0x31BF;
const BIND_GENERATES_RESOURCE: i32 = 0x33AD;
const WEBGL_COMPATIBILITY: i32 = 0x33AC;
const EXTENSIONS_ENABLED: i32 = 0x345F;
const CLIENT_ARRAYS: i32 = 0x3452;
const ROBUST_RESOURCE_INITIALIZATION: i32 = 0x3453;
const BACKWARDS_COMPATIBLE: i32 = 0x3483;
const VENDOR: i32 = 0x3053;
const VERSION: i32 = 0x3054;

type GetProcAddress = unsafe extern "C" fn(*const c_char) -> *const c_void;
type GetPlatformDisplay = unsafe extern "C" fn(u32, *mut c_void, *const i32) -> Display;
type Initialize = unsafe extern "C" fn(Display, *mut i32, *mut i32) -> u32;
type ChooseConfig = unsafe extern "C" fn(Display, *const i32, *mut Handle, i32, *mut i32) -> u32;
type CreateContext = unsafe extern "C" fn(Display, Handle, Handle, *const i32) -> Handle;
type MakeCurrent = unsafe extern "C" fn(Display, Handle, Handle, Handle) -> u32;
type DestroyContext = unsafe extern "C" fn(Display, Handle) -> u32;
type CreateWindowSurface = unsafe extern "C" fn(Display, Handle, *mut c_void, *const i32) -> Handle;
type DestroySurface = unsafe extern "C" fn(Display, Handle) -> u32;
type SwapBuffers = unsafe extern "C" fn(Display, Handle) -> u32;
type QueryString = unsafe extern "C" fn(Display, i32) -> *const c_char;

pub struct Egl {
    _egl: Library,
    gles: Library,
    display: Display,
    config: Handle,
    get_proc_address: GetProcAddress,
    create_context: CreateContext,
    make_current: MakeCurrent,
    destroy_context: DestroyContext,
    create_window_surface: CreateWindowSurface,
    destroy_surface: DestroySurface,
    swap_buffers: SwapBuffers,
    query_string: QueryString,
}

impl Egl {
    pub unsafe fn open(egl_path: &str, gles_path: &str, platform: Platform) -> Option<Egl> {
        unsafe {
            let gles = Library::new(gles_path).ok()?;
            let egl = Library::new(egl_path).ok()?;
            let get_proc_address: GetProcAddress = *egl.get(b"eglGetProcAddress\0").ok()?;
            let lookup = |name: &CStr| get_proc_address(name.as_ptr());
            let get_platform_display: GetPlatformDisplay =
                core::mem::transmute(nonnull(lookup(c"eglGetPlatformDisplayEXT"))?);
            let initialize: Initialize = *egl.get(b"eglInitialize\0").ok()?;
            let choose_config: ChooseConfig = *egl.get(b"eglChooseConfig\0").ok()?;
            let mut attributes = Vec::new();
            match platform {
                Platform::Metal => attributes.extend([PLATFORM_TYPE, TYPE_METAL]),
                Platform::Vulkan => attributes.extend([PLATFORM_TYPE, TYPE_VULKAN]),
                Platform::OpenGles => attributes.extend([PLATFORM_TYPE, TYPE_OPENGLES]),
                Platform::SwiftShader => attributes.extend([
                    PLATFORM_TYPE,
                    TYPE_VULKAN,
                    PLATFORM_DEVICE_TYPE,
                    DEVICE_SWIFTSHADER,
                ]),
                Platform::Default => {}
            }
            attributes.push(NONE);
            let display =
                get_platform_display(PLATFORM_ANGLE, core::ptr::null_mut(), attributes.as_ptr());
            if display.is_null() {
                return None;
            }
            let (mut major, mut minor) = (0, 0);
            if initialize(display, &mut major, &mut minor) == 0 {
                return None;
            }
            let mut config: Handle = core::ptr::null_mut();
            for surfaces in [WINDOW_BIT | PBUFFER_BIT, PBUFFER_BIT, 0] {
                let mut wanted = vec![
                    RED_SIZE,
                    8,
                    GREEN_SIZE,
                    8,
                    BLUE_SIZE,
                    8,
                    ALPHA_SIZE,
                    8,
                    RENDERABLE_TYPE,
                    OPENGL_ES2_BIT | OPENGL_ES3_BIT,
                ];
                if surfaces != 0 {
                    wanted.extend([SURFACE_TYPE, surfaces]);
                }
                wanted.push(NONE);
                let mut count = 0;
                if choose_config(display, wanted.as_ptr(), &mut config, 1, &mut count) != 0
                    && count > 0
                {
                    break;
                }
                config = core::ptr::null_mut();
            }
            if config.is_null() {
                return None;
            }
            Some(Egl {
                get_proc_address,
                create_context: *egl.get(b"eglCreateContext\0").ok()?,
                make_current: *egl.get(b"eglMakeCurrent\0").ok()?,
                destroy_context: *egl.get(b"eglDestroyContext\0").ok()?,
                create_window_surface: *egl.get(b"eglCreateWindowSurface\0").ok()?,
                destroy_surface: *egl.get(b"eglDestroySurface\0").ok()?,
                swap_buffers: *egl.get(b"eglSwapBuffers\0").ok()?,
                query_string: *egl.get(b"eglQueryString\0").ok()?,
                display,
                config,
                gles,
                _egl: egl,
            })
        }
    }

    pub fn proc_address(&self, name: &CStr) -> *const c_void {
        unsafe {
            if let Ok(symbol) = self.gles.get::<*const c_void>(name.to_bytes_with_nul()) {
                let pointer = *symbol;
                if !pointer.is_null() {
                    return pointer;
                }
            }
            (self.get_proc_address)(name.as_ptr())
        }
    }

    pub unsafe fn create_context(&self, version: u32) -> Handle {
        let attributes = [
            CONTEXT_MAJOR_VERSION,
            if version >= 2 { 3 } else { 2 },
            CONTEXT_MINOR_VERSION,
            0,
            ROBUST_ACCESS,
            TRUE,
            RESET_STRATEGY,
            LOSE_ON_RESET,
            BIND_GENERATES_RESOURCE,
            FALSE,
            WEBGL_COMPATIBILITY,
            TRUE,
            EXTENSIONS_ENABLED,
            FALSE,
            CLIENT_ARRAYS,
            FALSE,
            ROBUST_RESOURCE_INITIALIZATION,
            TRUE,
            BACKWARDS_COMPATIBLE,
            FALSE,
            NONE,
        ];
        unsafe {
            (self.create_context)(
                self.display,
                self.config,
                core::ptr::null_mut(),
                attributes.as_ptr(),
            )
        }
    }

    pub unsafe fn make_current(&self, surface: Handle, context: Handle) -> bool {
        unsafe { (self.make_current)(self.display, surface, surface, context) != 0 }
    }

    pub unsafe fn destroy_context(&self, context: Handle) {
        unsafe { (self.destroy_context)(self.display, context) };
    }

    pub unsafe fn create_window_surface(&self, window: *mut c_void) -> Handle {
        let attributes = [NONE];
        unsafe {
            (self.create_window_surface)(self.display, self.config, window, attributes.as_ptr())
        }
    }

    pub unsafe fn destroy_surface(&self, surface: Handle) {
        unsafe { (self.destroy_surface)(self.display, surface) };
    }

    pub unsafe fn swap(&self, surface: Handle) -> bool {
        unsafe { (self.swap_buffers)(self.display, surface) != 0 }
    }

    pub fn description(&self) -> String {
        let read = |name| unsafe {
            let pointer = (self.query_string)(self.display, name);
            if pointer.is_null() {
                String::new()
            } else {
                CStr::from_ptr(pointer).to_string_lossy().into_owned()
            }
        };
        format!("{} {}", read(VENDOR), read(VERSION))
    }
}

fn nonnull(pointer: *const c_void) -> Option<*const c_void> {
    if pointer.is_null() {
        None
    } else {
        Some(pointer)
    }
}
