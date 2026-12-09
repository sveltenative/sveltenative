use std::ffi::c_void;

use crate::Core;
use crate::style::{BorderStyle, ComputedStyle, Env, LineHeight, TextAlign, WhiteSpace};
use crate::text::{Measured, TextMeasurer};
use crate::values::Rgba;

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SnStr {
    pub ptr: *const u8,
    pub len: usize,
}

impl SnStr {
    fn of(text: &str) -> Self {
        Self {
            ptr: text.as_ptr(),
            len: text.len(),
        }
    }

    const EMPTY: Self = Self {
        ptr: std::ptr::null(),
        len: 0,
    };

    unsafe fn to_string(self) -> String {
        if self.ptr.is_null() {
            return String::new();
        }
        let bytes = unsafe { std::slice::from_raw_parts(self.ptr, self.len) };
        String::from_utf8_lossy(bytes).into_owned()
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SnColor {
    pub r: f32,
    pub g: f32,
    pub b: f32,
    pub a: f32,
}

impl From<Rgba> for SnColor {
    fn from(rgba: Rgba) -> Self {
        Self {
            r: rgba.r,
            g: rgba.g,
            b: rgba.b,
            a: rgba.a,
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SnFont {
    pub family: SnStr,
    pub size: f32,
    pub weight: u16,
    pub italic: bool,
    pub letter_spacing: f32,
    pub line_height: f32,
    pub wraps: bool,
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SnMeasured {
    pub width: f32,
    pub height: f32,
    pub baseline: f32,
}

pub type SnMeasure = extern "C" fn(
    context: *mut c_void,
    text: SnStr,
    font: *const SnFont,
    max_width: f32,
) -> SnMeasured;

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SnEnv {
    pub width: f32,
    pub height: f32,
    pub font_scale: f32,
    pub dark: bool,
    pub hover: bool,
    pub coarse_pointer: bool,
    pub reduced_motion: bool,
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SnNode {
    pub id: u32,
    pub parent: u32,
    pub tag: SnStr,
    pub disabled: bool,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
    pub visible: bool,
    pub clips: bool,
    pub opacity: f32,
    pub background: SnColor,
    pub border_width: [f32; 4],
    pub border_color: [SnColor; 4],
    pub border_radius: [f32; 4],
    pub padding: [f32; 4],
    pub text: SnStr,
    pub color: SnColor,
    pub font: SnFont,
    pub text_align: u8,
}

struct Callback {
    context: *mut c_void,
    measure: SnMeasure,
}

fn font_of(style: &ComputedStyle) -> SnFont {
    SnFont {
        family: SnStr::of(&style.font_family),
        size: style.font_size,
        weight: style.font_weight,
        italic: style.italic,
        letter_spacing: style.letter_spacing,
        line_height: match style.line_height {
            LineHeight::Normal => -1.0,
            _ => style.used_line_height(0.0),
        },
        wraps: !matches!(style.white_space, WhiteSpace::NoWrap | WhiteSpace::Pre),
    }
}

impl TextMeasurer for Callback {
    fn measure(&self, text: &str, style: &ComputedStyle, max_width: Option<f32>) -> Measured {
        let font = font_of(style);
        let measured = (self.measure)(
            self.context,
            SnStr::of(text),
            &font,
            max_width.unwrap_or(-1.0),
        );
        Measured {
            width: measured.width,
            height: measured.height,
            baseline: measured.baseline,
        }
    }
}

pub struct SnCore {
    core: Core,
    nodes: Vec<SnNode>,
    value: String,
}

fn node_of(core: &Core, node: &crate::layout::RenderNode, style: &ComputedStyle) -> SnNode {
    let frame = node.frame;
    let is_text = node.text.is_some() && node.id != node.style_of;
    let tag = if is_text { None } else { core.tag(node.id) };
    let border = |side: usize| {
        if is_text
            || matches!(
                style.border_style[side],
                BorderStyle::None | BorderStyle::Hidden
            )
        {
            0.0
        } else {
            style.border_width[side]
        }
    };
    let transparent = SnColor {
        r: 0.0,
        g: 0.0,
        b: 0.0,
        a: 0.0,
    };
    let basis = frame.width.min(frame.height);
    SnNode {
        id: node.id,
        parent: node.parent.unwrap_or(u32::MAX),
        tag: tag.map_or(SnStr::EMPTY, SnStr::of),
        disabled: tag.is_some() && core.is_disabled(node.id),
        x: frame.x,
        y: frame.y,
        width: frame.width,
        height: frame.height,
        visible: style.visible,
        clips: !is_text && style.overflow_x != taffy::style::Overflow::Visible,
        opacity: if is_text { 1.0 } else { style.opacity },
        background: if is_text {
            transparent
        } else {
            style.background_color.resolve(style.color).into()
        },
        border_width: [border(0), border(1), border(2), border(3)],
        border_color: style
            .border_color
            .map(|color| color.resolve(style.color).into()),
        border_radius: if is_text {
            [0.0; 4]
        } else {
            style.border_radius.map(|radius| radius.resolve(basis))
        },
        padding: if is_text { [0.0; 4] } else { node.padding },
        text: node.text.as_deref().map_or(SnStr::EMPTY, SnStr::of),
        color: style.color.into(),
        font: font_of(style),
        text_align: match style.text_align {
            TextAlign::Center => 1,
            TextAlign::Right | TextAlign::End => 2,
            TextAlign::Justify => 3,
            _ => 0,
        },
    }
}

/// # Safety
/// `measure` must stay callable with `context` for the lifetime of the returned core.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_new(context: *mut c_void, measure: SnMeasure) -> *mut SnCore {
    Box::into_raw(Box::new(SnCore {
        core: Core::new(Box::new(Callback { context, measure })),
        nodes: Vec::new(),
        value: String::new(),
    }))
}

/// # Safety
/// `core` must come from `sn_core_new` and not be used afterward.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_free(core: *mut SnCore) {
    if !core.is_null() {
        drop(unsafe { Box::from_raw(core) });
    }
}

/// # Safety
/// `core` must be live; `words` and `strings` must point to `word_count` and `string_count` items.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_apply(
    core: *mut SnCore,
    words: *const u32,
    word_count: usize,
    strings: *const SnStr,
    string_count: usize,
) -> bool {
    let core = unsafe { &mut *core };
    let words = if words.is_null() {
        &[]
    } else {
        unsafe { std::slice::from_raw_parts(words, word_count) }
    };
    let strings: Vec<String> = if strings.is_null() {
        Vec::new()
    } else {
        unsafe { std::slice::from_raw_parts(strings, string_count) }
            .iter()
            .map(|text| unsafe { text.to_string() })
            .collect()
    };
    core.core.apply(words, &strings).is_ok()
}

/// # Safety
/// `core` must be live.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_set_env(core: *mut SnCore, env: SnEnv) {
    let core = unsafe { &mut *core };
    core.core.set_env(Env {
        width: env.width,
        height: env.height,
        font_scale: env.font_scale,
        dark: env.dark,
        hover: env.hover,
        coarse_pointer: env.coarse_pointer,
        reduced_motion: env.reduced_motion,
    });
}

/// # Safety
/// `core` must be live and `count` writable. The result stays valid until the next call on `core`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_render(core: *mut SnCore, count: *mut usize) -> *const SnNode {
    let SnCore { core, nodes, .. } = unsafe { &mut *core };
    core.update();
    nodes.clear();
    for node in core.rendered() {
        if let Some(style) = core.style(node.style_of) {
            nodes.push(node_of(core, node, style));
        }
    }
    unsafe { *count = nodes.len() };
    nodes.as_ptr()
}

/// # Safety
/// `core` must be live.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_hit_test(core: *mut SnCore, x: f32, y: f32) -> u32 {
    let core = unsafe { &mut *core };
    core.core.hit_test(x, y).unwrap_or(u32::MAX)
}

/// # Safety
/// `core` must be live. Pass `u32::MAX` to release.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_press(core: *mut SnCore, id: u32) {
    let core = unsafe { &mut *core };
    core.core.press((id != u32::MAX).then_some(id));
}

/// # Safety
/// `core` must be live and `property` valid. The result stays valid until the next call on `core`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_computed(core: *mut SnCore, id: u32, property: SnStr) -> SnStr {
    let core = unsafe { &mut *core };
    let property = unsafe { property.to_string() };
    core.value = core.core.css_value(id, &property).unwrap_or_default();
    SnStr::of(&core.value)
}
