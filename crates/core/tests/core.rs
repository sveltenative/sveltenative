use sveltenative_core::layout::Frame;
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

fn frame(x: f32, y: f32, width: f32, height: f32) -> Option<Frame> {
    Some(Frame {
        x,
        y,
        width,
        height,
    })
}

#[test]
fn body_margin_and_block_width() {
    let mut b = Builder::new();
    let div = b.element(BODY, "div", &[("style", "height: 10px")]);
    let mut core = b.core();
    assert_eq!(core.absolute_frame(BODY), frame(8.0, 8.0, 384.0, 10.0));
    assert_eq!(core.absolute_frame(div), frame(8.0, 8.0, 384.0, 10.0));
}

#[test]
fn ahem_text_metrics() {
    let mut b = Builder::new();
    let div = b.element(BODY, "div", &[]);
    let text = b.text(div, "  Hello   world ");
    let mut core = b.core();
    assert_eq!(core.frame(text), frame(0.0, 0.0, 176.0, 16.0));
    assert_eq!(core.absolute_frame(div), frame(8.0, 8.0, 384.0, 16.0));
}

#[test]
fn text_wraps_at_container_width() {
    let mut b = Builder::new();
    let div = b.element(BODY, "div", &[("style", "width: 100px")]);
    let text = b.text(div, "aaaa bbbb cc");
    let mut core = b.core();
    assert_eq!(core.frame(text), frame(0.0, 0.0, 100.0, 48.0));
}

#[test]
fn cascade_specificity_importance_and_layers() {
    let mut b = Builder::new();
    b.sheet(
        "@layer base, utilities;
         @layer utilities { .a { color: red; padding: 1px; } }
         @layer base { div { color: blue; padding: 2px !important; } }
         #x { color: green; }
         .a.b { margin: 3px; }
         .a { margin: 4px; }",
    );
    let div = b.element(BODY, "div", &[("class", "a b"), ("id", "x")]);
    let mut core = b.core();
    let style = core.computed(div).expect("styled");
    assert_eq!(style.css_value("color").as_deref(), Some("rgb(0, 128, 0)"));
    assert_eq!(style.css_value("padding-top").as_deref(), Some("2px"));
    assert_eq!(style.css_value("margin-left").as_deref(), Some("3px"));
}

#[test]
fn tailwind_variables_and_calc() {
    let mut b = Builder::new();
    b.sheet(
        "@layer theme { :root { --spacing: 0.25rem; --color-blue-500: oklch(62.3% 0.214 259.815); } }
         @layer utilities {
           .p-4 { padding: calc(var(--spacing) * 4); }
           .bg-blue-500 { background-color: var(--color-blue-500); }
           .w-full { width: 100%; }
           .text-lg { font-size: var(--text-lg, 1.125rem); line-height: var(--tw-leading, calc(1.75 / 1.125)); }
         }",
    );
    let div = b.element(BODY, "div", &[("class", "p-4 bg-blue-500 text-lg")]);
    let mut core = b.core();
    let style = core.computed(div).expect("styled");
    assert_eq!(style.css_value("padding-left").as_deref(), Some("16px"));
    assert_eq!(style.css_value("font-size").as_deref(), Some("18px"));
    assert_eq!(style.css_value("line-height").as_deref(), Some("28px"));
    assert_eq!(
        style.css_value("background-color").as_deref(),
        Some("oklch(0.623 0.214 259.815)")
    );
}

#[test]
fn media_queries_follow_the_viewport() {
    let mut b = Builder::new();
    b.sheet(
        ".box { width: 10px; }
         @media (width >= 40rem) { .box { width: 20px; } }
         @media (max-width: 500px) { .box { height: 5px; } }",
    );
    let div = b.element(BODY, "div", &[("class", "box")]);
    let mut core = b.core();
    assert_eq!(
        core.frame(div).map(|f| (f.width, f.height)),
        Some((10.0, 5.0))
    );
    core.set_env(Env {
        width: 800.0,
        height: 800.0,
        ..Env::default()
    });
    assert_eq!(
        core.frame(div).map(|f| (f.width, f.height)),
        Some((20.0, 0.0))
    );
}

#[test]
fn flex_centering() {
    let mut b = Builder::new();
    b.sheet(".c { display: flex; justify-content: center; align-items: center; height: 100px; } .i { width: 20px; height: 10px; }");
    let container = b.element(BODY, "div", &[("class", "c")]);
    let item = b.element(container, "div", &[("class", "i")]);
    let mut core = b.core();
    assert_eq!(core.frame(item), frame(182.0, 45.0, 20.0, 10.0));
}

#[test]
fn button_shrinks_to_fit_its_label() {
    let mut b = Builder::new();
    let button = b.element(BODY, "button", &[]);
    let label = b.text(button, "Count: 0");
    let mut core = b.core();
    let f = core.frame(button).expect("button frame");
    assert_eq!((f.width, f.height), (6825.0 / 64.0 + 16.0, 14.0 + 6.0));
    assert_eq!(core.frame(label).map(|l| (l.x, l.y)), Some((8.0, 3.0)));
}

#[test]
fn text_updates_relayout() {
    let mut b = Builder::new();
    let span = b.element(BODY, "span", &[]);
    let text = b.text(span, "1");
    let mut core = b.core();
    assert_eq!(core.frame(span).map(|f| f.width), Some(16.0));
    let strings = vec!["123".to_owned()];
    core.apply(&[op::SET_TEXT, text, 0], &strings)
        .expect("set text");
    assert_eq!(core.frame(span).map(|f| f.width), Some(48.0));
}

#[test]
fn query_matches_selectors_in_tree_order() {
    let mut b = Builder::new();
    let list = b.element(BODY, "ul", &[]);
    let first = b.element(list, "li", &[("data-title", "Buy milk")]);
    let first_input = b.element(first, "input", &[]);
    let second = b.element(list, "li", &[("data-title", "Call mom")]);
    let second_input = b.element(second, "input", &[]);
    let core = b.core();
    assert_eq!(
        core.query(BODY, "li:nth-child(2) input"),
        Some(vec![second_input])
    );
    assert_eq!(
        core.query(BODY, "[data-title='Buy milk'] input, li:last-child"),
        Some(vec![first_input, second])
    );
    assert_eq!(core.query(list, "ul li"), Some(vec![first, second]));
    assert_eq!(core.query(BODY, "li["), None);
}
