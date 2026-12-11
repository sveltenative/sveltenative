use crate::values::{self, Units, serialize_number};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum TabSize {
    Spaces(f32),
    Px(f32),
}

const KEYWORDS: [(&str, &[&str]); 1] = [(
    "forced-color-adjust",
    &["auto", "none", "preserve-parent-color"],
)];

fn keyword_slot(name: &str) -> Option<usize> {
    KEYWORDS.iter().position(|(known, _)| *known == name)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Typography {
    pub tab_size: TabSize,
    keywords: [u8; KEYWORDS.len()],
}

impl Default for Typography {
    fn default() -> Self {
        Self {
            tab_size: TabSize::Spaces(8.0),
            keywords: [0; KEYWORDS.len()],
        }
    }
}

pub const INHERITED: [&str; 2] = ["tab-size", "forced-color-adjust"];

pub fn is_longhand(name: &str) -> bool {
    INHERITED.contains(&name)
}

impl Typography {
    pub fn keyword(&self, name: &str) -> &'static str {
        keyword_slot(name).map_or("", |slot| {
            KEYWORDS[slot].1[usize::from(self.keywords[slot])]
        })
    }
}

pub fn set(text: &mut Typography, name: &str, value: &str, units: &Units) -> bool {
    if let Some(slot) = keyword_slot(name) {
        let Some(index) = KEYWORDS[slot]
            .1
            .iter()
            .position(|keyword| keyword.eq_ignore_ascii_case(value))
        else {
            return false;
        };
        text.keywords[slot] = index as u8;
        return true;
    }
    match name {
        "tab-size" => {
            let size = match values::number_or_length(value, units) {
                Some(Ok(spaces)) if spaces >= 0.0 => TabSize::Spaces(spaces),
                Some(Err(len)) if len.pct == 0.0 && len.expr == 0 && len.px >= 0.0 => {
                    TabSize::Px(len.px)
                }
                _ => return false,
            };
            text.tab_size = size;
            true
        }
        _ => false,
    }
}

pub fn copy(text: &mut Typography, name: &str, from: &Typography) {
    if let Some(slot) = keyword_slot(name) {
        text.keywords[slot] = from.keywords[slot];
    } else if name == "tab-size" {
        text.tab_size = from.tab_size;
    }
}

pub fn css_value(text: &Typography, name: &str) -> Option<String> {
    if keyword_slot(name).is_some() {
        return Some(text.keyword(name).to_owned());
    }
    Some(match name {
        "tab-size" => match text.tab_size {
            TabSize::Spaces(spaces) => serialize_number(spaces),
            TabSize::Px(px) => format!("{}px", serialize_number(px)),
        },
        _ => return None,
    })
}

pub fn tab_width(
    size: TabSize,
    advance: f32,
    glyph: f32,
    letter_spacing: f32,
    position: f32,
) -> f32 {
    let interval = match size {
        TabSize::Spaces(spaces) => spaces * advance,
        TabSize::Px(px) => px,
    };
    if interval <= 0.0 {
        return letter_spacing;
    }
    let distance = interval - position.rem_euclid(interval);
    if distance < glyph / 2.0 {
        distance + interval
    } else {
        distance
    }
}
