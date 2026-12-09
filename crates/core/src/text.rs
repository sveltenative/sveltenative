use crate::style::{ComputedStyle, TextTransform, WhiteSpace};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Measured {
    pub width: f32,
    pub height: f32,
    pub baseline: f32,
}

pub trait TextMeasurer {
    fn measure(&self, text: &str, style: &ComputedStyle, max_width: Option<f32>) -> Measured;
}

pub fn collapse(text: &str, style: &ComputedStyle) -> String {
    let collapsed = match style.white_space {
        WhiteSpace::Pre | WhiteSpace::PreWrap => text.to_owned(),
        WhiteSpace::PreLine => text
            .split('\n')
            .map(|line| line.split_whitespace().collect::<Vec<_>>().join(" "))
            .collect::<Vec<_>>()
            .join("\n"),
        WhiteSpace::Normal | WhiteSpace::NoWrap => {
            let mut out = String::with_capacity(text.len());
            let mut space = false;
            for ch in text.chars() {
                if ch.is_whitespace() {
                    space = true;
                } else {
                    if space {
                        out.push(' ');
                        space = false;
                    }
                    out.push(ch);
                }
            }
            if space {
                out.push(' ');
            }
            out
        }
    };
    match style.text_transform {
        TextTransform::None => collapsed,
        TextTransform::Uppercase => collapsed.to_uppercase(),
        TextTransform::Lowercase => collapsed.to_lowercase(),
        TextTransform::Capitalize => {
            let mut out = String::with_capacity(collapsed.len());
            let mut start = true;
            for ch in collapsed.chars() {
                if start && ch.is_alphanumeric() {
                    out.extend(ch.to_uppercase());
                    start = false;
                } else {
                    start = ch.is_whitespace();
                    out.push(ch);
                }
            }
            out
        }
    }
}

pub struct Ahem;

impl TextMeasurer for Ahem {
    fn measure(&self, text: &str, style: &ComputedStyle, max_width: Option<f32>) -> Measured {
        let size = style.font_size;
        let advance = size + style.letter_spacing;
        let line_height = style.used_line_height(size);
        let wraps = matches!(
            style.white_space,
            WhiteSpace::Normal | WhiteSpace::PreWrap | WhiteSpace::PreLine
        );
        let mut widest = 0.0f32;
        let mut lines = 0usize;
        for paragraph in text.split('\n') {
            let words: Vec<&str> = paragraph.split(' ').collect();
            let mut current = 0usize;
            let mut first = true;
            for word in &words {
                let length = word.chars().count();
                let candidate = if first { length } else { current + 1 + length };
                if !first
                    && wraps
                    && max_width.is_some_and(|max| candidate as f32 * advance > max + 0.01)
                {
                    widest = widest.max(current as f32 * advance);
                    lines += 1;
                    current = length;
                } else {
                    current = candidate;
                }
                first = false;
            }
            widest = widest.max(current as f32 * advance);
            lines += 1;
        }
        Measured {
            width: widest,
            height: lines as f32 * line_height,
            baseline: (line_height - size) / 2.0 + size * 0.8,
        }
    }
}
