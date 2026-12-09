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
