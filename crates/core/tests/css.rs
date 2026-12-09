use sveltenative_core::style::Env;
use sveltenative_core::text::Ahem;
use sveltenative_core::tree::BODY;
use sveltenative_core::{Core, op};

struct Builder {
    words: Vec<u32>,
    strings: Vec<String>,
    next: u32,
}

impl Builder {
    fn new() -> Self {
        Self {
            words: Vec::new(),
            strings: Vec::new(),
            next: 2,
        }
    }

    fn string(&mut self, value: &str) -> u32 {
        self.strings.push(value.to_owned());
        (self.strings.len() - 1) as u32
    }

    fn element(&mut self, parent: u32, tag: &str, attrs: &[(&str, &str)]) -> u32 {
        let id = self.next;
        self.next += 1;
        let tag = self.string(tag);
        self.words.extend([op::CREATE_ELEMENT, id, tag]);
        for (name, value) in attrs {
            let (name, value) = (self.string(name), self.string(value));
            self.words.extend([op::SET_ATTR, id, name, value]);
        }
        self.words.extend([op::INSERT, parent, id, op::NONE]);
        id
    }

    fn text(&mut self, parent: u32, value: &str) -> u32 {
        let id = self.next;
        self.next += 1;
        let text = self.string(value);
        self.words
            .extend([op::CREATE_TEXT, id, text, op::INSERT, parent, id, op::NONE]);
        id
    }

    fn sheet(&mut self, css: &str) {
        let css = self.string(css);
        self.words.extend([op::ADD_SHEET, 1, css]);
    }

    fn core(&self) -> Core {
        let mut core = Core::new(Box::new(Ahem));
        core.set_env(Env {
            width: 400.0,
            height: 800.0,
            ..Env::default()
        });
        core.apply(&self.words, &self.strings).expect("ops apply");
        core
    }
}

fn set_attr(core: &mut Core, id: u32, name: &str, value: &str) {
    let strings = vec![name.to_owned(), value.to_owned()];
    core.apply(&[op::SET_ATTR, id, 0, 1], &strings)
        .expect("set attribute");
}

fn value(core: &mut Core, id: u32, name: &str) -> String {
    core.css_value(id, name).unwrap_or_default()
}

#[test]
fn container_queries_follow_the_container_size() {
    let mut b = Builder::new();
    b.sheet(
        ".c { container-type: inline-size; }
         .named { container: card / inline-size; }
         .item { color: red; width: 50cqw; }
         @container (width >= 200px) { .item { color: blue; } }
         @container (min-width: 10rem) and (not (min-width: 300px)) { .item { height: 7px; } }
         @container card (100px <= width < 250px) { .item { margin-left: 3px; } }
         @container other (width > 0) { .item { padding-left: 9px; } }
         @layer x { @media (width > 1px) { @container (width < 120px) { .item { font-size: 20px; } } } }",
    );
    let wide = b.element(BODY, "div", &[("class", "c"), ("style", "width: 220px")]);
    let wide_item = b.element(wide, "div", &[("class", "item")]);
    let narrow = b.element(
        BODY,
        "div",
        &[("class", "named"), ("style", "width: 100px")],
    );
    let narrow_item = b.element(narrow, "div", &[("class", "item")]);
    let mut core = b.core();
    assert_eq!(value(&mut core, wide_item, "color"), "rgb(0, 0, 255)");
    assert_eq!(core.frame(wide_item).map(|f| f.height), Some(7.0));
    assert_eq!(value(&mut core, wide_item, "padding-left"), "0px");
    assert_eq!(core.frame(wide_item).map(|f| f.width), Some(110.0));
    assert_eq!(value(&mut core, narrow_item, "color"), "rgb(255, 0, 0)");
    assert_eq!(value(&mut core, narrow_item, "margin-left"), "3px");
    assert_eq!(value(&mut core, narrow_item, "font-size"), "20px");
    assert_eq!(core.frame(narrow_item).map(|f| f.width), Some(50.0));

    set_attr(&mut core, wide, "style", "width: 150px");
    assert_eq!(value(&mut core, wide_item, "color"), "rgb(255, 0, 0)");
    assert_eq!(core.frame(wide_item).map(|f| f.height), Some(0.0));
    assert_eq!(core.frame(wide_item).map(|f| f.width), Some(75.0));
    set_attr(
        &mut core,
        narrow,
        "style",
        "width: 240px; padding: 0 20px; box-sizing: border-box",
    );
    assert_eq!(value(&mut core, narrow_item, "color"), "rgb(0, 0, 255)");
    assert_eq!(value(&mut core, narrow_item, "margin-left"), "3px");
    assert_eq!(value(&mut core, narrow_item, "font-size"), "16px");
}

#[test]
fn container_queries_pick_a_container_that_supports_the_axis() {
    let mut b = Builder::new();
    b.sheet(
        ".size { container-type: size; width: 300px; height: 100px; }
         .inline { container-type: inline-size; width: 50px; }
         @container (height > 50px) { .item { color: blue; } }
         @container (orientation: landscape) { .item { margin-top: 2px; } }
         @container (aspect-ratio > 2/1) { .item { margin-bottom: 4px; } }
         @container (width < 60px) { .item { margin-right: 5px; } }",
    );
    let size = b.element(BODY, "div", &[("class", "size")]);
    let inline = b.element(size, "div", &[("class", "inline")]);
    let item = b.element(inline, "div", &[("class", "item")]);
    b.text(item, "x");
    let mut core = b.core();
    assert_eq!(value(&mut core, item, "color"), "rgb(0, 0, 255)");
    assert_eq!(value(&mut core, item, "margin-top"), "2px");
    assert_eq!(value(&mut core, item, "margin-bottom"), "4px");
    assert_eq!(value(&mut core, item, "margin-right"), "5px");
    assert_eq!(value(&mut core, size, "container-type"), "size");
    assert_eq!(value(&mut core, inline, "container-name"), "none");
}

#[test]
fn grid_tracks_placement_and_computed_values() {
    let mut b = Builder::new();
    b.sheet(
        ".g { display: grid; width: 300px; grid-template-columns: [a] 100px [b] 1fr 2fr [c]; grid-auto-rows: 10px; }
         .x { grid-column: b / span 2; grid-row: 2; }
         .y { grid-area: 1 / 1 / 3 / 2; }
         .t { grid-template: \"h h\" 20px [m] \"n .\" / 1fr 1fr; grid-row: span 3 / -1; grid-column: x 2 / auto; }",
    );
    let g = b.element(BODY, "div", &[("class", "g")]);
    let x = b.element(g, "div", &[("class", "x")]);
    let y = b.element(g, "div", &[("class", "y")]);
    let t = b.element(BODY, "div", &[("class", "t")]);
    let mut core = b.core();
    assert_eq!(
        core.frame(x).map(|f| (f.x, f.y, f.width, f.height)),
        Some((100.0, 10.0, 200.0, 10.0))
    );
    assert_eq!(core.frame(y).map(|f| (f.x, f.height)), Some((0.0, 20.0)));
    assert_eq!(
        value(&mut core, g, "grid-template-columns"),
        "[a] 100px [b] 66.6562px 133.344px [c]"
    );
    assert_eq!(value(&mut core, g, "grid-template-rows"), "10px 10px");
    assert_eq!(value(&mut core, x, "grid-column-start"), "b");
    assert_eq!(value(&mut core, x, "grid-column-end"), "span 2");
    assert_eq!(value(&mut core, y, "grid-row-end"), "3");
    assert_eq!(
        value(&mut core, t, "grid-template-areas"),
        "\"h h\" \"n .\""
    );
    assert_eq!(value(&mut core, t, "grid-template-rows"), "20px [m] auto");
    assert_eq!(value(&mut core, t, "grid-template-columns"), "1fr 1fr");
    assert_eq!(value(&mut core, t, "grid-row-start"), "span 3");
    assert_eq!(value(&mut core, t, "grid-row-end"), "-1");
    assert_eq!(value(&mut core, t, "grid-column-start"), "2 x");
}

extern "C" fn measure(
    _context: *mut std::ffi::c_void,
    _text: sveltenative_core::ffi::SnStr,
    font: *const sveltenative_core::ffi::SnFont,
    _max_width: f32,
) -> sveltenative_core::ffi::SnMeasured {
    let size = unsafe { (*font).size };
    sveltenative_core::ffi::SnMeasured {
        width: size,
        height: size,
        baseline: size * 0.8,
    }
}

fn str_of(text: &str) -> sveltenative_core::ffi::SnStr {
    sveltenative_core::ffi::SnStr {
        ptr: text.as_ptr(),
        len: text.len(),
    }
}

fn string_of(text: sveltenative_core::ffi::SnStr) -> String {
    if text.ptr.is_null() {
        return String::new();
    }
    let bytes = unsafe { std::slice::from_raw_parts(text.ptr, text.len) };
    String::from_utf8_lossy(bytes).into_owned()
}

#[test]
fn font_faces_reach_the_host() {
    use sveltenative_core::ffi::{sn_core_apply, sn_core_font_faces, sn_core_free, sn_core_new};
    let css = "@font-face { font-family: \"Inter Var\"; src: local(Inter), url(/fonts/inter.woff2) format(\"woff2\"), url('inter.ttf') format(truetype); font-weight: 100 900; font-style: oblique 0deg 10deg; font-stretch: 75% 125%; unicode-range: U+0000-00FF, U+0131, U+4??; font-display: swap; }
               @font-face { font-family: Mono; src: url(mono.ttf); }
               @font-face { src: url(missing-family.ttf); }";
    let strings = [str_of(css)];
    let words = [op::ADD_SHEET, 1, 0];
    unsafe {
        let core = sn_core_new(std::ptr::null_mut(), measure);
        assert!(sn_core_apply(
            core,
            words.as_ptr(),
            words.len(),
            strings.as_ptr(),
            1
        ));
        let faces = sn_core_font_faces(core);
        assert_eq!((faces.count, faces.generation), (2, 1));
        let all = std::slice::from_raw_parts(faces.faces, faces.count);
        let inter = all[0];
        assert_eq!(string_of(inter.family), "Inter Var");
        let sources = std::slice::from_raw_parts(inter.sources, inter.source_count);
        let described: Vec<(String, String, bool)> = sources
            .iter()
            .map(|s| (string_of(s.url), string_of(s.format), s.local))
            .collect();
        assert_eq!(
            described,
            vec![
                ("Inter".to_owned(), String::new(), true),
                ("/fonts/inter.woff2".to_owned(), "woff2".to_owned(), false),
                ("inter.ttf".to_owned(), "truetype".to_owned(), false),
            ]
        );
        assert_eq!(inter.weight, [100.0, 900.0]);
        assert_eq!((inter.style, inter.oblique), (2, [0.0, 10.0]));
        assert_eq!(inter.stretch, [75.0, 125.0]);
        assert_eq!(inter.display, 2);
        let ranges = std::slice::from_raw_parts(inter.ranges, inter.range_count * 2);
        assert_eq!(ranges, &[0, 0xFF, 0x131, 0x131, 0x400, 0x4FF]);
        let mono = all[1];
        assert_eq!(string_of(mono.family), "Mono");
        assert_eq!(mono.weight, [400.0, 400.0]);
        let ranges = std::slice::from_raw_parts(mono.ranges, mono.range_count * 2);
        assert_eq!(ranges, &[0, 0x10FFFF]);
        sn_core_free(core);
    }
}
