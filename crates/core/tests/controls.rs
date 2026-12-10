use sveltenative_core::layout::Paint;
use sveltenative_core::style::Env;
use sveltenative_core::text::Ahem;
use sveltenative_core::tree::{BODY, Pseudo};
use sveltenative_core::vector::Command;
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

    fn child(&mut self, parent: u32, tag: &str, attrs: &[(&str, &str)]) -> u32 {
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

    fn element(&mut self, tag: &str, attrs: &[(&str, &str)]) -> u32 {
        self.child(BODY, tag, attrs)
    }

    fn text(&mut self, parent: u32, text: &str) -> u32 {
        let id = self.next;
        self.next += 1;
        let text = self.string(text);
        self.words.extend([op::CREATE_TEXT, id, text]);
        self.words.extend([op::INSERT, parent, id, op::NONE]);
        id
    }

    fn label(&mut self, id: u32, label: &str) {
        let label = self.string(label);
        self.words.extend([op::SET_LABEL, id, label]);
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

fn width(core: &mut Core, id: u32) -> f32 {
    core.absolute_frame(id).expect("frame").width
}

fn bounds(core: &mut Core, id: u32) -> [f32; 4] {
    let list = core.drawing(id).expect("drawing");
    let mut fills = list.commands.iter().filter_map(|command| match command {
        Command::Fill { shape, .. } => Some(shape),
        _ => None,
    });
    let shape = fills.next().expect("one fill");
    assert!(fills.next().is_none());
    let points = &list.points[shape.points.0..shape.points.1];
    let [a, b, c, d, e, f] = shape.transform;
    let mut out = [f32::MAX, f32::MAX, f32::MIN, f32::MIN];
    for point in points.chunks(2) {
        let (x, y) = (
            a * point[0] + c * point[1] + e,
            b * point[0] + d * point[1] + f,
        );
        out = [out[0].min(x), out[1].min(y), out[2].max(x), out[3].max(y)];
    }
    out
}

#[test]
fn number_inputs_size_from_min_max_and_step_digits() {
    let mut b = Builder::new();
    let small = b.element("input", &[("type", "number"), ("min", "0"), ("max", "10")]);
    let fractional = b.element(
        "input",
        &[
            ("type", "number"),
            ("min", "-5"),
            ("max", "100"),
            ("step", "0.25"),
        ],
    );
    let any = b.element(
        "input",
        &[
            ("type", "number"),
            ("min", "0"),
            ("max", "10"),
            ("step", "any"),
        ],
    );
    let text = b.element("input", &[]);
    let mut core = b.core();
    assert_eq!(width(&mut core, small), 46.0);
    assert_eq!(width(&mut core, fractional), 99.0);
    let text_width = width(&mut core, text);
    assert_eq!(width(&mut core, any), text_width);
}

#[test]
fn textarea_value_defaults_to_its_child_text() {
    let mut b = Builder::new();
    let area = b.element("textarea", &[]);
    b.text(area, "multi\nline");
    let mut core = b.core();
    assert_eq!(
        core.attribute(area, "value").as_deref(),
        Some("multi\nline")
    );
    core.apply(
        &[op::SET_ATTR, area, 0, 1],
        &["value".to_owned(), "typed".to_owned()],
    )
    .expect("ops apply");
    assert_eq!(core.attribute(area, "value").as_deref(), Some("typed"));
}

#[test]
fn temporal_inputs_show_fields_and_draw_an_icon() {
    let mut b = Builder::new();
    let date = b.element("input", &[("type", "date"), ("value", "2026-12-10")]);
    b.label(
        date,
        "\u{1e}12\u{1e}mm\u{1e}12\u{1f}/\u{1f}\u{1e}10\u{1e}dd\u{1e}31\u{1f}/\u{1f}\u{1e}2026\u{1e}yyyy\u{1e}275760",
    );
    let time = b.element("input", &[("type", "time"), ("disabled", "")]);
    b.label(
        time,
        "\u{1e}--\u{1e}--\u{1e}12\u{1f}:\u{1f}\u{1e}--\u{1e}--\u{1e}59\u{1f} \u{1f}\u{1e}--\u{1e}AM\u{1e}PM\u{1e}--",
    );
    let mut core = b.core();
    assert!((width(&mut core, date) - 188.328).abs() < 0.01);
    assert_eq!(width(&mut core, time), 146.0);
    core.frame(date);
    let edit = core.tree().pseudo(date, Pseudo::Before).expect("edit");
    let shown = core
        .tree()
        .children(edit)
        .flat_map(|child| core.fragments(child).to_vec())
        .find_map(|fragment| fragment.text().map(str::to_owned));
    assert_eq!(shown.as_deref(), Some("12/10/2026"));
    let icon = core.tree().pseudo(date, Pseudo::After).expect("icon");
    assert_ne!(core.drawing_key(icon), 0);
    let [left, top, right, bottom] = bounds(&mut core, icon);
    assert!(left > 2.0 && top >= 2.0 && right <= 15.34 && bottom <= 15.34);
    let clock = core.tree().pseudo(time, Pseudo::After).expect("clock");
    assert!(!core.style(clock).expect("style").visible);
}

#[test]
fn disclosure_markers_draw_chromium_triangles() {
    let mut b = Builder::new();
    let details = b.element("details", &[]);
    let summary = b.child(details, "summary", &[]);
    b.text(summary, "More");
    let mut core = b.core();
    core.frame(summary);
    let marker = core.tree().pseudo(summary, Pseudo::Marker).expect("marker");
    let [left, top, right, bottom] = bounds(&mut core, marker);
    let side = (16.0f32 * 0.66 * 64.0).floor() / 64.0;
    assert!(left.abs() < 0.01 && (right - 0.86 * side).abs() < 0.01);
    assert!((bottom - top - side).abs() < 0.01 && (bottom - 13.0).abs() < 0.01);
    let hidden = core.tree().children(marker).all(|child| {
        core.fragments(child)
            .iter()
            .all(|fragment| match fragment.paint {
                Paint::Text { opacity, .. } => opacity == 0.0,
                _ => true,
            })
    });
    assert!(hidden);
    let label = core
        .tree()
        .children(summary)
        .flat_map(|child| core.fragments(child).to_vec())
        .find_map(|fragment| match fragment.paint {
            Paint::Text { text, opacity, .. } => Some((text.to_string(), opacity)),
            _ => None,
        });
    assert_eq!(label, Some(("More".to_owned(), 1.0)));
    core.apply(
        &[op::SET_ATTR, details, 0, 1],
        &["open".to_owned(), String::new()],
    )
    .expect("ops apply");
    core.frame(summary);
    let [left, top, right, bottom] = bounds(&mut core, marker);
    assert!(left.abs() < 0.01 && (right - side).abs() < 0.01);
    assert!((bottom - top - 0.86 * side).abs() < 0.01);
}
