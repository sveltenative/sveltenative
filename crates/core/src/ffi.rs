use std::ffi::c_void;

use crate::Core;
use crate::layout::{CUT_LEFT, CUT_RIGHT, Control, Paint};
use std::collections::{HashMap, HashSet};
use std::hash::{Hash, Hasher};

use crate::style::{BorderStyle, ComputedStyle, Env, LineHeight, ObjectFit, TextAlign};
use crate::text::{Measured, TextMeasurer};
use crate::tree::State;
use crate::values::ColorValue;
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
    pub numeric: u8,
    pub features: SnStr,
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SnMeasured {
    pub width: f32,
    pub ascent: f32,
    pub descent: f32,
    pub line_height: f32,
    pub x_height: f32,
}

pub type SnMeasure =
    extern "C" fn(context: *mut c_void, text: SnStr, font: *const SnFont) -> SnMeasured;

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
    pub safe_area: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SnNode {
    pub id: u32,
    pub parent: u32,
    pub index: u32,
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
    pub baseline: f32,
    pub rtl: bool,
    pub word_spacing: f32,
    pub color: SnColor,
    pub font: SnFont,
    pub text_align: u8,
    pub control: u8,
    pub checked: bool,
    pub focused: bool,
    pub readonly: bool,
    pub appearance: bool,
    pub accent: SnColor,
    pub placeholder_color: SnColor,
    pub caret_color: SnColor,
    pub dark: bool,
    pub decoration: u8,
    pub decoration_style: u8,
    pub decoration_color: SnColor,
    pub scroll: u8,
    pub content_width: f32,
    pub content_height: f32,
    pub image: SnStr,
    pub image_rect: [f32; 4],
}

#[repr(C)]
pub struct SnChanges {
    pub nodes: *const SnNode,
    pub count: usize,
    pub removed: *const u32,
    pub removed_count: usize,
}

fn fingerprint(node: &SnNode) -> u64 {
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    let floats = |hasher: &mut std::collections::hash_map::DefaultHasher, values: &[f32]| {
        for value in values {
            value.to_bits().hash(hasher);
        }
    };
    let text = |hasher: &mut std::collections::hash_map::DefaultHasher, value: SnStr| {
        if value.ptr.is_null() {
            hasher.write_u8(0);
        } else {
            hasher.write(unsafe { std::slice::from_raw_parts(value.ptr, value.len) });
            hasher.write_u8(0xff);
        }
    };
    let color = |hasher: &mut std::collections::hash_map::DefaultHasher, value: SnColor| {
        floats(hasher, &[value.r, value.g, value.b, value.a]);
    };
    (node.parent, node.index).hash(&mut hasher);
    text(&mut hasher, node.tag);
    text(&mut hasher, node.text);
    text(&mut hasher, node.font.family);
    text(&mut hasher, node.font.features);
    text(&mut hasher, node.image);
    floats(
        &mut hasher,
        &[
            node.x,
            node.y,
            node.width,
            node.height,
            node.opacity,
            node.font.size,
            node.font.letter_spacing,
            node.font.line_height,
            node.baseline,
            node.word_spacing,
            node.content_width,
            node.content_height,
        ],
    );
    for values in [
        node.border_width,
        node.border_radius,
        node.padding,
        node.image_rect,
    ] {
        floats(&mut hasher, &values);
    }
    for value in [
        node.background,
        node.color,
        node.accent,
        node.placeholder_color,
        node.caret_color,
        node.decoration_color,
    ]
    .into_iter()
    .chain(node.border_color)
    {
        color(&mut hasher, value);
    }
    hasher.write(&[
        u8::from(node.disabled),
        u8::from(node.visible),
        u8::from(node.clips),
        u8::from(node.font.italic),
        node.font.numeric,
        u8::from(node.rtl),
        node.text_align,
        node.control,
        u8::from(node.checked),
        u8::from(node.focused),
        u8::from(node.readonly),
        u8::from(node.appearance),
        u8::from(node.dark),
        node.decoration,
        node.decoration_style,
        node.scroll,
    ]);
    node.font.weight.hash(&mut hasher);
    hasher.finish()
}

fn image_rect(
    natural: Option<(f32, f32)>,
    node: &crate::layout::RenderNode,
    style: &ComputedStyle,
) -> [f32; 4] {
    let Some((natural_width, natural_height)) = natural else {
        return [0.0; 4];
    };
    let left = style.border(3) + node.padding[3];
    let top = style.border(0) + node.padding[0];
    let width = (node.frame.width - left - style.border(1) - node.padding[1]).max(0.0);
    let height = (node.frame.height - top - style.border(2) - node.padding[2]).max(0.0);
    let contain = (width / natural_width).min(height / natural_height);
    let (drawn_width, drawn_height) = match style.object_fit {
        ObjectFit::Fill => (width, height),
        ObjectFit::Contain => (natural_width * contain, natural_height * contain),
        ObjectFit::Cover => {
            let cover = (width / natural_width).max(height / natural_height);
            (natural_width * cover, natural_height * cover)
        }
        ObjectFit::None => (natural_width, natural_height),
        ObjectFit::ScaleDown => {
            let scale = contain.min(1.0);
            (natural_width * scale, natural_height * scale)
        }
    };
    let [x, y] = style.object_position;
    [
        left + x.resolve(width - drawn_width),
        top + y.resolve(height - drawn_height),
        drawn_width,
        drawn_height,
    ]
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
        numeric: style.numeric,
        features: SnStr::of(&style.font_features),
    }
}

impl TextMeasurer for Callback {
    fn measure(&self, text: &str, style: &ComputedStyle) -> Measured {
        let font = font_of(style);
        let measured = (self.measure)(self.context, SnStr::of(text), &font);
        Measured {
            width: measured.width,
            ascent: measured.ascent,
            descent: measured.descent,
            line_height: measured.line_height,
            x_height: measured.x_height,
        }
    }
}

pub struct SnCore {
    core: Core,
    nodes: Vec<SnNode>,
    value: String,
    ids: Vec<u32>,
    removed: Vec<u32>,
    seen: HashMap<u32, (u64, u32)>,
}

#[repr(C)]
pub struct SnIds {
    pub ptr: *const u32,
    pub len: usize,
    pub valid: bool,
}

fn node_of(core: &Core, node: &crate::layout::RenderNode, style: &ComputedStyle) -> SnNode {
    let frame = node.frame;
    let decoration = style.used_decoration();
    let is_text = matches!(node.paint, Paint::Text { .. });
    let cut = match node.paint {
        Paint::Inline { cut } => cut,
        _ => 0,
    };
    let is_cut = |side: usize| match side {
        1 => cut & CUT_RIGHT != 0,
        3 => cut & CUT_LEFT != 0,
        _ => false,
    };
    let border = |side: usize| {
        if is_text
            || is_cut(side)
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
    let is_box = node.paint == Paint::Box;
    let control = if is_box {
        core.control(node.node)
    } else {
        None
    };
    let element = if is_text {
        None
    } else {
        core.tree().element(node.node)
    };
    let has = |name: &str| element.is_some_and(|element| element.attr(name).is_some());
    let focused = element.is_some_and(|element| element.state.has(State::FOCUS));
    let checked = has("checked");
    let readonly = has("readonly");
    let scroll = if is_box { core.scroll_axes(node) } else { 0 };
    let tag = if is_text { None } else { core.tag(node.node) };
    let disabled = tag.is_some() && core.is_disabled(node.node);
    let (text, baseline, rtl, word_spacing, text_opacity) = match &node.paint {
        Paint::Text {
            text,
            baseline,
            rtl,
            word_spacing,
            opacity,
        } => (Some(&**text), *baseline, *rtl, *word_spacing, *opacity),
        _ => (None, 0.0, false, 0.0, 1.0),
    };
    let natural = element.and_then(|element| element.natural);
    let image = element
        .filter(|element| element.tag == "img")
        .and_then(|element| element.attr("src"));
    SnNode {
        id: node.id,
        parent: node.parent.unwrap_or(u32::MAX),
        index: 0,
        tag: tag.map_or(SnStr::EMPTY, SnStr::of),
        disabled,
        x: frame.x,
        y: frame.y,
        width: frame.width,
        height: frame.height,
        visible: style.visible && !node.hidden,
        clips: is_box && style.overflow_x != taffy::style::Overflow::Visible,
        opacity: if is_text { text_opacity } else { style.opacity },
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
            let radius = style.border_radius.map(|radius| radius.resolve(basis));
            [
                if is_cut(3) { 0.0 } else { radius[0] },
                if is_cut(1) { 0.0 } else { radius[1] },
                if is_cut(1) { 0.0 } else { radius[2] },
                if is_cut(3) { 0.0 } else { radius[3] },
            ]
        },
        padding: if is_text {
            [0.0; 4]
        } else {
            std::array::from_fn(|side| {
                if is_cut(side) {
                    0.0
                } else {
                    node.padding[side]
                }
            })
        },
        text: text.map_or(SnStr::EMPTY, SnStr::of),
        baseline,
        rtl,
        word_spacing,
        color: style.color.into(),
        font: font_of(style),
        text_align: match style.text_align {
            TextAlign::Center => 1,
            TextAlign::Right | TextAlign::End => 2,
            TextAlign::Justify => 3,
            _ => 0,
        },
        control: control.map_or(0, Control::code),
        checked,
        focused,
        readonly,
        appearance: control.is_some() && style.appearance && !style.author_box,
        accent: style
            .accent_color
            .map_or(transparent, |color| color.resolve(style.color).into()),
        placeholder_color: SnColor {
            r: 117.0 / 255.0,
            g: 117.0 / 255.0,
            b: 117.0 / 255.0,
            a: 1.0,
        },
        caret_color: style
            .caret_color
            .unwrap_or(ColorValue::Current)
            .resolve(style.color)
            .into(),
        dark: style.dark,
        decoration: decoration.lines,
        decoration_style: decoration.style,
        decoration_color: decoration.color.into(),
        scroll,
        content_width: node.content[0],
        content_height: node.content[1],
        image: image.map_or(SnStr::EMPTY, SnStr::of),
        image_rect: if image.is_some() {
            image_rect(natural, node, style)
        } else {
            [0.0; 4]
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
        ids: Vec::new(),
        removed: Vec::new(),
        seen: HashMap::new(),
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
        safe_area: env.safe_area,
    });
}

/// # Safety
/// `core` must be live. The result stays valid until the next call on `core`; copy any strings
/// a node points to before then.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_changes(core: *mut SnCore) -> SnChanges {
    let SnCore {
        core,
        nodes,
        removed,
        seen,
        ..
    } = unsafe { &mut *core };
    let changes = core.take_changes();
    nodes.clear();
    removed.clear();
    let forced: HashSet<u32> = changes.attributes.iter().copied().collect();
    if changes.layout {
        let mut next = HashMap::with_capacity(seen.len());
        let mut indices: HashMap<u32, u32> = HashMap::new();
        for node in core.rendered() {
            let Some(style) = core.style(node.style_of) else {
                continue;
            };
            let mut converted = node_of(core, node, style);
            let index = indices.entry(converted.parent).or_insert(0);
            converted.index = *index;
            *index += 1;
            let print = fingerprint(&converted);
            if seen.get(&converted.id).map(|(print, _)| *print) != Some(print)
                || forced.contains(&converted.id)
            {
                nodes.push(converted);
            }
            next.insert(converted.id, (print, converted.index));
        }
        removed.extend(seen.keys().filter(|id| !next.contains_key(id)));
        *seen = next;
    } else {
        let mut visited = HashSet::new();
        let tree = core.tree();
        let candidates =
            changes
                .styles
                .iter()
                .chain(&changes.attributes)
                .flat_map(|&id| {
                    std::iter::once(id).chain(tree.children(id).filter(|&child| {
                        matches!(tree.node(child).kind, crate::tree::Kind::Text(_))
                    }))
                });
        for id in candidates {
            if !visited.insert(id) {
                continue;
            }
            for node in core.fragments(id) {
                let Some(&(print, index)) = seen.get(&node.id) else {
                    continue;
                };
                let Some(style) = core.style(node.style_of) else {
                    continue;
                };
                let mut converted = node_of(core, node, style);
                converted.index = index;
                let next = fingerprint(&converted);
                if next != print || forced.contains(&id) {
                    nodes.push(converted);
                    seen.insert(node.id, (next, index));
                }
            }
        }
    }
    SnChanges {
        nodes: nodes.as_ptr(),
        count: nodes.len(),
        removed: removed.as_ptr(),
        removed_count: removed.len(),
    }
}

/// # Safety
/// `core` must be live and `rect` must point to four writable floats.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_rect(core: *mut SnCore, id: u32, rect: *mut f32) -> bool {
    let core = unsafe { &mut *core };
    let Some(frame) = core.core.absolute_frame(id) else {
        return false;
    };
    let out = unsafe { std::slice::from_raw_parts_mut(rect, 4) };
    out.copy_from_slice(&[frame.x, frame.y, frame.width, frame.height]);
    true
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

/// # Safety
/// `core` must be live and `selector` valid. The result stays valid until the next call on
/// `core`; `valid` is false when the selector does not parse.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_query(core: *mut SnCore, scope: u32, selector: SnStr) -> SnIds {
    let core = unsafe { &mut *core };
    let selector = unsafe { selector.to_string() };
    let found = core.core.query(scope, &selector);
    let valid = found.is_some();
    core.ids = found.unwrap_or_default();
    SnIds {
        ptr: core.ids.as_ptr(),
        len: core.ids.len(),
        valid,
    }
}

/// # Safety
/// `core` must be live and `name` valid. The result stays valid until the next call on `core`;
/// its `ptr` is null when the attribute is absent.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_attribute(core: *mut SnCore, id: u32, name: SnStr) -> SnStr {
    let core = unsafe { &mut *core };
    let name = unsafe { name.to_string() };
    match core.core.attribute(id, &name) {
        Some(value) => {
            core.value = value.to_owned();
            SnStr::of(&core.value)
        }
        None => SnStr::EMPTY,
    }
}

/// # Safety
/// `core` must be live.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sn_core_set_scroll(core: *mut SnCore, id: u32, x: f32, y: f32) {
    let core = unsafe { &mut *core };
    core.core.set_scroll(id, x, y);
}
