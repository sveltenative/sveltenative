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

#[test]
fn incremental_updates_match_a_full_update() {
    let sheets = [
        ".c + .c { border-top: 1px solid } li:first-child { height: 11px } li:last-child { height: 14px }",
        ".a ~ .d { width: 50px } li:nth-child(2n) { height: 12px } div:nth-last-child(3n) { padding-top: 2px }",
        ".b + .d .c { margin-right: 6px } li:first-child .c { width: 9px }",
    ];
    for seed in [0x2545_f491, 0x9e37_79b9, 0x85eb_ca6b] {
        for sheet in sheets {
            incremental_round_trip(seed, sheet);
        }
    }
}

fn incremental_round_trip(seed: u32, extra: &str) {
    let css = "
        :root { --gap: 4px; font-size: 16px }
        .a { color: red; padding: var(--gap) }
        .b { font-size: 2em; --gap: 9px }
        .a .c { margin-left: 3px }
        .b > .c { margin-top: 1em }
        p:empty { height: 13px }
        .x:active .c { opacity: 0.5 }
        .x:focus-within { padding-left: 7px }
        input:focus { outline: none; width: 20px }
        .wide { font-size: 3rem }
        .e .c { margin-bottom: 2px }
        .hide { display: none }
        .inl { display: inline }
        .flex { display: flex; gap: 3px }
        .abs { position: absolute; top: 5px }
    ";
    let classes = [
        "a", "b", "c", "d", "e", "x", "wide", "a c", "b x", "e c", "hide", "inl", "flex", "abs",
        "inl c", "",
    ];
    let tags = ["div", "li", "p", "span", "input"];
    let mut seed = seed;
    let mut random = move |bound: usize| {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as usize % bound
    };
    let mut setup = Builder::new();
    setup.sheet(&format!("{css}{extra}"));
    let mut incremental = setup.core();
    let mut batches = vec![(setup.words.clone(), setup.strings.clone(), None)];
    incremental.apply(&setup.words, &setup.strings).unwrap();
    let mut next = setup.next;
    for round in 0..200 {
        let live: Vec<u32> = (BODY..next)
            .filter(|&id| incremental.tree().is_attached(id) && incremental.tag(id).is_some())
            .collect();
        let mut batch = Builder::new();
        batch.next = next;
        let mut removed = Vec::new();
        for _ in 0..1 + random(4) {
            let target = live[random(live.len())];
            match random(10) {
                0..=3 => {
                    let class = classes[random(classes.len())];
                    let tag = tags[random(tags.len())];
                    let id = batch.element(target, tag, &[("class", class)]);
                    let siblings: Vec<u32> = incremental
                        .tree()
                        .element_children(target)
                        .filter(|sibling| !removed.contains(sibling))
                        .collect();
                    if !siblings.is_empty() {
                        let anchor = siblings[random(siblings.len())];
                        batch.words.extend([op::INSERT, target, id, anchor]);
                    }
                }
                6 | 7 if target != BODY => {
                    let (name, value) = (
                        batch.string("class"),
                        batch.string(classes[random(classes.len())]),
                    );
                    batch.words.extend([op::SET_ATTR, target, name, value]);
                }
                4 if target != BODY => {
                    batch.words.extend([op::REMOVE, target]);
                    removed.push(target);
                }
                5 => {
                    batch.text(
                        target,
                        ["hi", "a longer run of words to wrap", " "][random(3)],
                    );
                }
                _ if target != BODY => {
                    batch
                        .words
                        .extend([op::SET_STATE, target, random(4) as u32]);
                }
                _ => {}
            }
        }
        next = batch.next;
        incremental.apply(&batch.words, &batch.strings).unwrap();
        let press = (round % 7 == 0).then(|| live.get(random(live.len())).copied());
        if let Some(target) = press {
            incremental.press(target);
        }
        incremental.update();
        batches.push((batch.words, batch.strings, press));
        let mut full = setup.core();
        for (words, strings, press) in &batches {
            full.apply(words, strings).unwrap();
            if let Some(target) = press {
                full.press(*target);
            }
        }
        full.update();
        assert_eq!(
            incremental.render_nodes(),
            full.render_nodes(),
            "round {round} layout"
        );
        for id in 0..next {
            if !incremental.tree().is_attached(id) {
                continue;
            }
            assert_eq!(
                incremental.style(id),
                full.style(id),
                "round {round}, node {id}"
            );
        }
    }
}

#[test]
fn svg_sizes_like_a_replaced_element() {
    let mut b = Builder::new();
    let div = b.element(BODY, "div", &[("style", "width: 100px")]);
    let fill = b.element(div, "svg", &[("viewBox", "0 0 40 20")]);
    let icon = b.element(
        BODY,
        "svg",
        &[("width", "24"), ("height", "24"), ("class", "size-4")],
    );
    let blank = b.element(BODY, "svg", &[("style", "display: block")]);
    b.sheet(".size-4 { width: 16px; height: 16px; }");
    let mut core = b.core();
    assert_eq!(core.absolute_frame(fill), frame(8.0, 8.0, 100.0, 50.0));
    assert_eq!(
        core.frame(icon).map(|f| (f.width, f.height)),
        Some((16.0, 16.0))
    );
    assert_eq!(
        core.frame(blank).map(|f| (f.width, f.height)),
        Some((300.0, 150.0))
    );
}

#[test]
fn svg_presentation_attributes_sit_below_author_css() {
    let mut b = Builder::new();
    b.sheet(".thin { stroke-width: 1.5; } .muted { color: rgb(1, 2, 3); }");
    let svg = b.element(
        BODY,
        "svg",
        &[
            ("stroke", "currentColor"),
            ("stroke-width", "2"),
            ("fill", "none"),
            ("class", "muted"),
        ],
    );
    let gradient = b.element(svg, "linearGradient", &[("id", "g")]);
    let stop = b.element(gradient, "stop", &[("stop-color", "red")]);
    let path = b.element(
        svg,
        "path",
        &[("class", "thin"), ("transform", "rotate(90 12 12)")],
    );
    let mut core = b.core();
    assert_eq!(core.tag(gradient), Some("linearGradient"));
    let value = |core: &mut Core, id: u32, name: &str| core.css_value(id, name);
    assert_eq!(
        value(&mut core, path, "stroke-width").as_deref(),
        Some("1.5px")
    );
    assert_eq!(
        value(&mut core, path, "stroke").as_deref(),
        Some("rgb(1, 2, 3)")
    );
    assert_eq!(value(&mut core, path, "fill").as_deref(), Some("none"));
    assert_eq!(
        value(&mut core, stop, "stop-color").as_deref(),
        Some("rgb(255, 0, 0)")
    );
    assert_eq!(
        value(&mut core, path, "transform-origin").as_deref(),
        Some("0px 0px")
    );
    assert_eq!(
        value(&mut core, path, "transform").as_deref(),
        Some("matrix(0, 1, -1, 0, 24, 0)")
    );
    assert_eq!(core.frame(path), None);
}

#[test]
fn svg_drawings_change_only_with_their_subtree() {
    let mut b = Builder::new();
    let svg = b.element(
        BODY,
        "svg",
        &[
            ("width", "24"),
            ("height", "24"),
            ("stroke", "currentColor"),
        ],
    );
    let path = b.element(svg, "path", &[("d", "M0 0L24 24")]);
    let text = b.element(BODY, "p", &[]);
    b.text(text, "hello");
    let mut core = b.core();
    core.update();
    let key = core.drawing_key(svg);
    assert_ne!(key, 0);
    assert_eq!(core.drawing(svg).map(|list| list.commands.len()), Some(2));

    let mut more = Builder::new();
    more.next = 100;
    more.text(text, " world");
    core.apply(&more.words, &more.strings).expect("ops apply");
    core.update();
    assert_eq!(core.drawing_key(svg), key);

    let mut change = Builder::new();
    let (name, value) = (change.string("d"), change.string("M0 0L12 12"));
    change.words.extend([op::SET_ATTR, path, name, value]);
    core.apply(&change.words, &change.strings)
        .expect("ops apply");
    core.update();
    assert_ne!(core.drawing_key(svg), key);
}
