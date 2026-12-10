use taffy::style::{AlignContent, AlignItems, AlignmentSafety, FlexDirection, FlexWrap, Overflow};

use crate::style::{
    ComputedStyle, OverflowWrap, TextAlign, TextTransform, WhiteSpace, WordBreak, numeric,
};
use crate::values::{ColorValue, Len, serialize_number, split_top_level};

pub fn value(style: &ComputedStyle, name: &str) -> Option<String> {
    if name.starts_with("--") {
        return style.vars.get(name).cloned();
    }
    let or = |len: Option<Len>, keyword: &str| len.map_or_else(|| keyword.to_owned(), Len::css);
    let keyword = |word: &str| Some(word.to_owned());
    match name {
        "width" => Some(or(style.width, "auto")),
        "height" => Some(or(style.height, "auto")),
        "min-width" => Some(or(style.min_width, "auto")),
        "min-height" => Some(or(style.min_height, "auto")),
        "max-width" => Some(or(style.max_width, "none")),
        "max-height" => Some(or(style.max_height, "none")),
        "flex-basis" => Some(or(style.flex_basis, "auto")),
        "row-gap" => Some(or(style.row_gap, "normal")),
        "column-gap" => Some(or(style.column_gap, "normal")),
        "flex-direction" => keyword(match style.flex_direction {
            FlexDirection::Row => "row",
            FlexDirection::RowReverse => "row-reverse",
            FlexDirection::Column => "column",
            FlexDirection::ColumnReverse => "column-reverse",
        }),
        "flex-wrap" if style.flex_wrap == FlexWrap::NoWrap => keyword("nowrap"),
        "flex-wrap" => Some(kebab(&format!("{:?}", style.flex_wrap))),
        "justify-content" => Some(content_alignment(style.justify_content)),
        "align-content" => Some(content_alignment(style.align_content)),
        "align-items" => Some(item_alignment(Some(style.align_items))),
        "justify-items" => Some(item_alignment(Some(style.justify_items))),
        "align-self" => Some(item_alignment(style.align_self)),
        "justify-self" => Some(item_alignment(style.justify_self)),
        "overflow-x" => Some(overflow(style, 0)),
        "overflow-y" => Some(overflow(style, 1)),
        "aspect-ratio" => Some(style.aspect_ratio.map_or_else(
            || "auto".to_owned(),
            |[width, height]| format!("{} / {}", serialize_number(width), serialize_number(height)),
        )),
        "font-family" => Some(font_family(&style.font_family)),
        "text-align" => keyword(match style.text_align {
            TextAlign::Start => "start",
            TextAlign::End => "end",
            TextAlign::Left => "left",
            TextAlign::Right => "right",
            TextAlign::Center => "center",
            TextAlign::WebkitCenter => "-webkit-center",
            TextAlign::Justify => "justify",
        }),
        "white-space" => keyword(match style.white_space {
            WhiteSpace::Normal => "normal",
            WhiteSpace::Pre => "pre",
            WhiteSpace::NoWrap => "nowrap",
            WhiteSpace::PreWrap => "pre-wrap",
            WhiteSpace::PreLine => "pre-line",
        }),
        "white-space-collapse" => keyword(match style.white_space {
            WhiteSpace::Normal | WhiteSpace::NoWrap => "collapse",
            WhiteSpace::Pre | WhiteSpace::PreWrap => "preserve",
            WhiteSpace::PreLine => "preserve-breaks",
        }),
        "text-wrap-mode" => keyword(match style.white_space {
            WhiteSpace::Pre | WhiteSpace::NoWrap => "nowrap",
            _ => "wrap",
        }),
        "letter-spacing" if style.letter_spacing == 0.0 => keyword("normal"),
        "letter-spacing" => Some(format!("{}px", serialize_number(style.letter_spacing))),
        "text-transform" => keyword(match style.text_transform {
            TextTransform::None => "none",
            TextTransform::Uppercase => "uppercase",
            TextTransform::Lowercase => "lowercase",
            TextTransform::Capitalize => "capitalize",
        }),
        "overflow-wrap" => keyword(match style.overflow_wrap {
            OverflowWrap::Normal => "normal",
            OverflowWrap::BreakWord => "break-word",
            OverflowWrap::Anywhere => "anywhere",
        }),
        "word-break" => keyword(match style.word_break {
            WordBreak::Normal => "normal",
            WordBreak::BreakAll => "break-all",
            WordBreak::KeepAll => "keep-all",
            WordBreak::BreakWord => "break-word",
        }),
        "-webkit-line-clamp" => Some(
            style
                .line_clamp
                .map_or_else(|| "none".to_owned(), |lines| lines.to_string()),
        ),
        "-webkit-box-orient" => keyword(if style.box_orient_vertical {
            "vertical"
        } else {
            "horizontal"
        }),
        "font-variant-numeric" => {
            let set: Vec<&str> = numeric::KEYWORDS
                .iter()
                .filter(|(_, bit)| style.numeric & bit != 0)
                .map(|(word, _)| *word)
                .collect();
            Some(if set.is_empty() {
                "normal".to_owned()
            } else {
                set.join(" ")
            })
        }
        "font-feature-settings" => Some(font_features(&style.font_features)),
        _ => None,
    }
}

fn kebab(name: &str) -> String {
    let mut out = String::new();
    for (index, ch) in name.chars().enumerate() {
        if ch.is_ascii_uppercase() && index > 0 {
            out.push('-');
        }
        out.push(ch.to_ascii_lowercase());
    }
    out
}

fn with_safety(keyword: String, safety: AlignmentSafety) -> String {
    match safety {
        AlignmentSafety::Default => keyword,
        AlignmentSafety::Safe => format!("safe {keyword}"),
        AlignmentSafety::Unsafe => format!("unsafe {keyword}"),
    }
}

fn alignment_keyword(keyword: impl std::fmt::Debug) -> String {
    let keyword = kebab(&format!("{keyword:?}"));
    match keyword.as_str() {
        "flex-start" => "flow-start".to_owned(),
        "flex-end" => "flow-end".to_owned(),
        _ => keyword,
    }
}

fn content_alignment(alignment: AlignContent) -> String {
    with_safety(alignment_keyword(alignment.keyword), alignment.safety)
}

fn item_alignment(alignment: Option<AlignItems>) -> String {
    alignment.map_or_else(
        || "auto".to_owned(),
        |alignment| with_safety(alignment_keyword(alignment.keyword), alignment.safety),
    )
}

pub fn flip(name: &str) -> String {
    name.replace("left", "\0")
        .replace("right", "left")
        .replace("\0", "right")
}

fn overflow(style: &ComputedStyle, axis: usize) -> String {
    let values = [style.overflow_x, style.overflow_y];
    let other = values[1 - axis];
    match values[axis] {
        Overflow::Visible if matches!(other, Overflow::Hidden | Overflow::Scroll) => "auto",
        Overflow::Visible => "visible",
        Overflow::Hidden => "hidden",
        Overflow::Clip => "clip",
        Overflow::Scroll if style.overflow_auto[axis] => "auto",
        Overflow::Scroll => "scroll",
    }
    .to_owned()
}

const GENERIC_FAMILIES: [&str; 14] = [
    "serif",
    "sans-serif",
    "cursive",
    "fantasy",
    "monospace",
    "system-ui",
    "math",
    "emoji",
    "fangsong",
    "ui-serif",
    "ui-sans-serif",
    "ui-monospace",
    "ui-rounded",
    "-webkit-body",
];

const RESERVED_FAMILIES: [&str; 6] = [
    "inherit",
    "initial",
    "unset",
    "revert",
    "revert-layer",
    "default",
];

fn is_identifier(word: &str) -> bool {
    let starts = |ch: char| ch.is_ascii_alphabetic() || ch == '_' || !ch.is_ascii();
    let continues = |ch: char| starts(ch) || ch.is_ascii_digit() || ch == '-';
    let rest = word.strip_prefix('-').unwrap_or(word);
    let mut chars = rest.chars();
    match chars.next() {
        Some(first) if starts(first) || (first == '-' && word.starts_with('-')) => {
            chars.all(continues)
        }
        _ => false,
    }
}

fn quote(text: &str) -> String {
    let mut out = String::from("\"");
    for ch in text.chars() {
        match ch {
            '"' | '\\' => {
                out.push('\\');
                out.push(ch);
            }
            '\u{0}'..='\u{1f}' | '\u{7f}' => out.push_str(&format!("\\{:x} ", u32::from(ch))),
            _ => out.push(ch),
        }
    }
    out.push('"');
    out
}

fn unquote(text: &str) -> Option<String> {
    let mut chars = text.chars();
    let delimiter = chars.next().filter(|ch| *ch == '"' || *ch == '\'')?;
    let mut out = String::new();
    while let Some(ch) = chars.next() {
        match ch {
            '\\' => out.extend(chars.next()),
            _ if ch == delimiter => return Some(out),
            _ => out.push(ch),
        }
    }
    Some(out)
}

fn family(item: &str) -> Option<String> {
    if let Some(name) = unquote(item) {
        let lower = name.to_ascii_lowercase();
        let reserved = GENERIC_FAMILIES.contains(&lower.as_str())
            || RESERVED_FAMILIES.contains(&lower.as_str());
        return Some(if is_identifier(&name) && !reserved {
            name
        } else {
            quote(&name)
        });
    }
    let words: Vec<&str> = item.split_whitespace().collect();
    match words.as_slice() {
        [] => None,
        [word] if GENERIC_FAMILIES.contains(&word.to_ascii_lowercase().as_str()) => {
            Some(word.to_ascii_lowercase())
        }
        [word] => Some((*word).to_owned()),
        _ => Some(quote(&words.join(" "))),
    }
}

fn font_family(value: &str) -> String {
    let families: Vec<String> = split_top_level(value, ',')
        .into_iter()
        .filter_map(|item| family(item.trim()))
        .collect();
    if families.is_empty() {
        "system-ui".to_owned()
    } else {
        families.join(", ")
    }
}

fn font_features(stored: &str) -> String {
    let mut features: Vec<(&str, &str)> = Vec::new();
    for feature in stored.split(',').filter(|feature| !feature.is_empty()) {
        let Some((tag, setting)) = feature.split_once('=') else {
            continue;
        };
        features.retain(|(other, _)| *other != tag);
        features.push((tag, setting));
    }
    if features.is_empty() {
        return "normal".to_owned();
    }
    features.sort_by_key(|(tag, _)| *tag);
    features
        .iter()
        .map(|(tag, setting)| {
            if *setting == "1" {
                quote(tag)
            } else {
                format!("{} {setting}", quote(tag))
            }
        })
        .collect::<Vec<String>>()
        .join(", ")
}

const SIDES: [&str; 4] = ["top", "right", "bottom", "left"];

enum Shape {
    Sides,
    Pair,
    All,
    Same,
}

fn longhands(name: &str) -> Option<(Shape, Vec<String>)> {
    let sides = |prefix: &str, suffix: &str| {
        SIDES
            .iter()
            .map(|side| format!("{prefix}{side}{suffix}"))
            .collect()
    };
    let list = |names: &[&str]| names.iter().map(|name| (*name).to_owned()).collect();
    Some(match name {
        "margin" => (Shape::Sides, sides("margin-", "")),
        "padding" => (Shape::Sides, sides("padding-", "")),
        "inset" => (Shape::Sides, sides("", "")),
        "border-width" => (Shape::Sides, sides("border-", "-width")),
        "border-style" => (Shape::Sides, sides("border-", "-style")),
        "border-color" => (Shape::Sides, sides("border-", "-color")),
        "border-radius" => (
            Shape::Sides,
            list(&[
                "border-top-left-radius",
                "border-top-right-radius",
                "border-bottom-right-radius",
                "border-bottom-left-radius",
            ]),
        ),
        "gap" => (Shape::Pair, list(&["row-gap", "column-gap"])),
        "overflow" => (Shape::Pair, list(&["overflow-x", "overflow-y"])),
        "overscroll-behavior" => (
            Shape::Pair,
            list(&["overscroll-behavior-x", "overscroll-behavior-y"]),
        ),
        "place-items" => (Shape::Pair, list(&["align-items", "justify-items"])),
        "place-content" => (Shape::Pair, list(&["align-content", "justify-content"])),
        "place-self" => (Shape::Pair, list(&["align-self", "justify-self"])),
        "flex" => (
            Shape::All,
            list(&["flex-grow", "flex-shrink", "flex-basis"]),
        ),
        "flex-flow" => (Shape::All, list(&["flex-direction", "flex-wrap"])),
        "outline" => (
            Shape::All,
            list(&["outline-width", "outline-style", "outline-color"]),
        ),
        "border-top" | "border-right" | "border-bottom" | "border-left" => (
            Shape::All,
            ["width", "style", "color"]
                .iter()
                .map(|part| format!("{name}-{part}"))
                .collect(),
        ),
        "border" => (Shape::Same, sides("border-", "")),
        "border-block" => (Shape::Same, list(&["border-top", "border-bottom"])),
        "border-inline" => (Shape::Same, list(&["border-left", "border-right"])),
        _ => {
            let (prefix, suffix) = name.split_once("-block").or(name.split_once("-inline"))?;
            if !matches!(prefix, "margin" | "padding" | "inset" | "border") {
                return None;
            }
            let axis = if name.contains("-block") {
                "block"
            } else {
                "inline"
            };
            if prefix == "border" && !matches!(suffix, "-width" | "-style" | "-color") {
                return None;
            }
            if prefix != "border" && !suffix.is_empty() {
                return None;
            }
            (
                Shape::Pair,
                ["start", "end"]
                    .iter()
                    .map(|edge| format!("{prefix}-{axis}-{edge}{suffix}"))
                    .collect(),
            )
        }
    })
}

pub fn is_shorthand(name: &str) -> bool {
    longhands(name).is_some()
        || matches!(
            name,
            "text-decoration" | "font" | "container" | "transition" | "animation" | "background"
        )
}

pub fn shorthand(
    name: &str,
    style: &ComputedStyle,
    mut get: impl FnMut(&str) -> Option<String>,
) -> Option<String> {
    let mut read =
        |names: &[&str]| -> Option<Vec<String>> { names.iter().map(|name| get(name)).collect() };
    if let Some((shape, names)) = longhands(name) {
        let names: Vec<&str> = names.iter().map(String::as_str).collect();
        let values = read(&names)?;
        let sides = |values: &[String]| -> Option<String> {
            let [top, right, bottom, left] = values else {
                return None;
            };
            let count = if right != left {
                4
            } else if top != bottom {
                3
            } else if top != right {
                2
            } else {
                1
            };
            Some(values[..count].join(" "))
        };
        if name == "border-radius" {
            let axes: Vec<(String, String)> = values
                .iter()
                .map(|value| match value.split_once(' ') {
                    Some((x, y)) => (x.to_owned(), y.to_owned()),
                    None => (value.clone(), value.clone()),
                })
                .collect();
            let across: Vec<String> = axes.iter().map(|(x, _)| x.clone()).collect();
            let down: Vec<String> = axes.iter().map(|(_, y)| y.clone()).collect();
            let (across, down) = (sides(&across)?, sides(&down)?);
            return Some(if across == down {
                across
            } else {
                format!("{across} / {down}")
            });
        }
        return Some(match shape {
            Shape::Sides => sides(&values)?,
            Shape::Pair if values[0] == values[1] => values[0].clone(),
            Shape::Pair | Shape::All => values.join(" "),
            Shape::Same if values.iter().all(|value| *value == values[0]) => values[0].clone(),
            Shape::Same => String::new(),
        });
    }
    match name {
        "text-decoration" => {
            let values = read(&[
                "text-decoration-line",
                "text-decoration-style",
                "text-decoration-color",
            ])?;
            let mut parts = Vec::new();
            if values[0] != "none" {
                parts.push(values[0].clone());
            }
            if values[1] != "solid" {
                parts.push(values[1].clone());
            }
            if style.text_decoration_color != ColorValue::Current {
                parts.push(values[2].clone());
            }
            Some(if parts.is_empty() {
                "none".to_owned()
            } else {
                parts.join(" ")
            })
        }
        "font" => {
            let values = read(&[
                "font-style",
                "font-variant-numeric",
                "font-weight",
                "font-size",
                "line-height",
                "font-family",
                "font-feature-settings",
            ])?;
            if values[1] != "normal" || values[6] != "normal" {
                return Some(String::new());
            }
            let mut parts = Vec::new();
            if values[0] != "normal" {
                parts.push(values[0].clone());
            }
            if values[2] != "400" {
                parts.push(values[2].clone());
            }
            parts.push(values[3].clone());
            if values[4] != "normal" {
                parts.push(format!("/ {}", values[4]));
            }
            parts.push(values[5].clone());
            Some(parts.join(" "))
        }
        "container" => {
            let values = read(&["container-name", "container-type"])?;
            Some(if values[1] == "normal" {
                values[0].clone()
            } else {
                format!("{} / {}", values[0], values[1])
            })
        }
        "transition" => {
            let lists = layers(read(&[
                "transition-property",
                "transition-duration",
                "transition-timing-function",
                "transition-delay",
                "transition-behavior",
            ])?);
            Some(joined(
                &lists,
                |[property, duration, easing, delay, behavior]| {
                    let mut parts = Vec::new();
                    if property != "all" {
                        parts.push(property);
                    }
                    if duration != "0s" || delay != "0s" {
                        parts.push(duration);
                    }
                    if easing != "ease" {
                        parts.push(easing);
                    }
                    if delay != "0s" {
                        parts.push(delay);
                    }
                    if behavior != "normal" {
                        parts.push(behavior);
                    }
                    if parts.is_empty() {
                        "all".to_owned()
                    } else {
                        parts.join(" ")
                    }
                },
            ))
        }
        "animation" => {
            let lists = layers(read(&[
                "animation-name",
                "animation-duration",
                "animation-timing-function",
                "animation-delay",
                "animation-iteration-count",
                "animation-direction",
                "animation-fill-mode",
                "animation-play-state",
            ])?);
            Some(joined(
                &lists,
                |[name, duration, easing, delay, count, direction, fill, state]| {
                    let mut parts = Vec::new();
                    if duration != "0s" || delay != "0s" {
                        parts.push(duration);
                    }
                    for (value, initial) in [
                        (easing, "ease"),
                        (delay, "0s"),
                        (count, "1"),
                        (direction, "normal"),
                        (fill, "none"),
                        (state, "running"),
                    ] {
                        if value != initial {
                            parts.push(value);
                        }
                    }
                    if name != "none" {
                        parts.push(name);
                    }
                    if parts.is_empty() {
                        "none".to_owned()
                    } else {
                        parts.join(" ")
                    }
                },
            ))
        }
        "background" => {
            let values = read(&[
                "background-color",
                "background-image",
                "background-repeat",
                "background-position",
                "background-size",
                "background-origin",
                "background-clip",
            ])?;
            let color = values[0].clone();
            let lists = layers(values[1..].to_vec());
            let last = lists.len().saturating_sub(1);
            let mut index = 0;
            Some(joined(
                &lists,
                |[image, repeat, position, size, origin, clip]| {
                    let layer =
                        format!("{image} {repeat} scroll {position} / {size} {origin} {clip}");
                    index += 1;
                    if index - 1 == last {
                        format!("{color} {layer}")
                    } else {
                        layer
                    }
                },
            ))
        }
        _ => None,
    }
}

fn layers<const N: usize>(values: Vec<String>) -> Vec<[String; N]> {
    let lists: Vec<Vec<String>> = values
        .iter()
        .map(|value| {
            split_top_level(value, ',')
                .into_iter()
                .map(|item| item.trim().to_owned())
                .collect()
        })
        .collect();
    let count = lists.first().map_or(0, Vec::len);
    (0..count)
        .map(|index| {
            std::array::from_fn(|slot| {
                let list = &lists[slot];
                list.get(index % list.len().max(1))
                    .cloned()
                    .unwrap_or_default()
            })
        })
        .collect()
}

fn joined<const N: usize>(
    layers: &[[String; N]],
    mut item: impl FnMut([String; N]) -> String,
) -> String {
    layers
        .iter()
        .map(|layer| item(layer.clone()))
        .collect::<Vec<String>>()
        .join(", ")
}
