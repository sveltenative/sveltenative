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

impl Ahem {
    pub fn advance(size: f32, letter_spacing: f32) -> f64 {
        (f64::from(size) * 100.0 + 1e-3).floor() / 100.0 + f64::from(letter_spacing)
    }

    pub fn run_width(chars: usize, advance: f64) -> f32 {
        ((chars as f64 * advance * 64.0 - 1e-3).ceil() / 64.0) as f32
    }

    pub fn ascent_descent(size: f32) -> (f32, f32) {
        ((size * 0.8).round(), (size * 0.2).round())
    }
}

impl TextMeasurer for Ahem {
    fn measure(&self, text: &str, style: &ComputedStyle, max_width: Option<f32>) -> Measured {
        let size = style.font_size;
        let advance = Self::advance(size, style.letter_spacing);
        let (ascent, descent) = Self::ascent_descent(size);
        let line_height = style.used_line_height(ascent + descent);
        let wraps = matches!(
            style.white_space,
            WhiteSpace::Normal | WhiteSpace::PreWrap | WhiteSpace::PreLine
        );
        let mut widest = 0.0f32;
        let mut lines = 0usize;
        for paragraph in text.split('\n') {
            let mut current = 0usize;
            let mut first = true;
            for word in paragraph.split(' ') {
                let length = word.chars().count();
                let candidate = if first { length } else { current + 1 + length };
                if !first
                    && wraps
                    && max_width.is_some_and(|max| Self::run_width(candidate, advance) > max)
                {
                    widest = widest.max(Self::run_width(current, advance));
                    lines += 1;
                    current = length;
                } else {
                    current = candidate;
                }
                first = false;
            }
            widest = widest.max(Self::run_width(current, advance));
            lines += 1;
        }
        Measured {
            width: widest,
            height: lines as f32 * line_height,
            baseline: (line_height - ascent - descent) / 2.0 + ascent,
        }
    }
}
