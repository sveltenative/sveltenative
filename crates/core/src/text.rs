use rustc_hash::FxHashMap as HashMap;
use std::rc::Rc;

use crate::style::ComputedStyle;

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Measured {
    pub width: f32,
    pub ascent: f32,
    pub descent: f32,
    pub line_height: f32,
    pub x_height: f32,
    pub avg_char_width: f32,
    pub max_char_width: f32,
    pub vertical: f32,
    pub float_ascent: f32,
    pub underline_position: f32,
    pub underline_thickness: f32,
    pub cap_height: f32,
}

pub trait TextMeasurer {
    fn measure(&self, text: &str, style: &ComputedStyle) -> Measured;

    fn menu_list_arrow(&self) -> f32 {
        15.0
    }
}

#[derive(Hash, PartialEq, Eq)]
struct FontKey {
    family: Rc<str>,
    size: u32,
    weight: u16,
    italic: bool,
    letter_spacing: u32,
    numeric: u8,
    features: Rc<str>,
}

const WIDTH_CAPACITY: usize = 200_000;

#[derive(Default)]
pub struct Fonts {
    ids: HashMap<FontKey, u32>,
    metrics: Vec<Measured>,
    widths: Vec<HashMap<Box<str>, f32>>,
    entries: usize,
    halts: HashMap<(u32, char), f32>,
    contextual: HashMap<u32, bool>,
    pub hits: u32,
    pub misses: u32,
}

impl Fonts {
    pub fn id(&mut self, style: &ComputedStyle, measurer: &dyn TextMeasurer) -> u32 {
        let key = FontKey {
            family: style.font_family.clone(),
            size: style.font_size.to_bits(),
            weight: style.font_weight,
            italic: style.italic,
            letter_spacing: style.letter_spacing.to_bits(),
            numeric: style.numeric,
            features: style.font_settings.clone(),
        };
        if let Some(&id) = self.ids.get(&key) {
            return id;
        }
        let id = self.metrics.len() as u32;
        self.metrics.push(measurer.measure("", style));
        self.widths.push(HashMap::default());
        self.ids.insert(key, id);
        id
    }

    pub fn metrics(&self, id: u32) -> Measured {
        self.metrics[id as usize]
    }

    pub fn width(
        &mut self,
        id: u32,
        text: &str,
        style: &ComputedStyle,
        measurer: &dyn TextMeasurer,
    ) -> f32 {
        if let Some(&width) = self.widths[id as usize].get(text) {
            self.hits += 1;
            return width;
        }
        self.misses += 1;
        if self.entries >= WIDTH_CAPACITY {
            for widths in &mut self.widths {
                widths.clear();
            }
            self.entries = 0;
        }
        let width = measurer.measure(text, style).width;
        self.widths[id as usize].insert(text.into(), width);
        self.entries += 1;
        width
    }
}

impl Fonts {
    pub fn halt(
        &mut self,
        id: u32,
        ch: char,
        style: &ComputedStyle,
        measurer: &dyn TextMeasurer,
    ) -> f32 {
        if let Some(&delta) = self.halts.get(&(id, ch)) {
            return delta;
        }
        let mut buffer = [0; 4];
        let text = ch.encode_utf8(&mut buffer);
        let mut halted = style.clone();
        halted.font_settings = Rc::from(format!("{},halt=1", style.font_settings));
        let full = self.width(id, text, style, measurer);
        let half = measurer.measure(text, &halted).width;
        let delta = if full - half > 0.01 && full >= style.font_size * 0.9 {
            full - half
        } else {
            0.0
        };
        self.halts.insert((id, ch), delta);
        delta
    }

    pub fn contextual(
        &mut self,
        id: u32,
        style: &ComputedStyle,
        measurer: &dyn TextMeasurer,
    ) -> bool {
        if let Some(&known) = self.contextual.get(&id) {
            return known;
        }
        let pair = self.width(id, "\u{300D}\u{300C}", style, measurer);
        let apart = self.width(id, "\u{300D}", style, measurer)
            + self.width(id, "\u{300C}", style, measurer);
        let known = pair < apart - 0.01;
        self.contextual.insert(id, known);
        known
    }
}

pub struct Ahem;

pub fn is_invisible(ch: char) -> bool {
    matches!(ch, '\u{ad}' | '\u{200b}'..='\u{200f}' | '\u{2060}'..='\u{2064}' | '\u{feff}')
}

impl Ahem {
    pub fn advance(size: f32, letter_spacing: f32) -> f64 {
        let scale = f64::from(crate::device::scale());
        f64::from((size * crate::device::scale() * 100.0).trunc()) / 100.0 / scale
            + f64::from(letter_spacing)
    }

    pub fn ascent_descent(size: f32) -> (f32, f32) {
        let scale = crate::device::scale();
        (
            (size * 0.8 * scale - 0.5).ceil() / scale,
            crate::device::round(size * 0.2),
        )
    }
}

impl TextMeasurer for Ahem {
    fn measure(&self, text: &str, style: &ComputedStyle) -> Measured {
        let size = crate::variant::adjusted_size(
            style.font_size,
            &style.font_settings,
            &crate::variant::AHEM_ASPECTS,
        );
        let (ascent, descent) = Self::ascent_descent(size);
        let mut width = 0.0;
        for (part, synthetic) in
            crate::variant::synthesize(text, style.variant.caps, style.variant.synthesizes(4), 0)
        {
            let count = part.chars().filter(|&ch| !is_invisible(ch)).count() as f64;
            let size = if synthetic {
                crate::variant::small_caps_size(size)
            } else {
                size
            };
            width += count * Self::advance(size, style.letter_spacing);
        }
        Measured {
            width: width as f32,
            ascent,
            descent,
            line_height: ascent + descent,
            x_height: size * 0.8,
            avg_char_width: {
                let average = Self::advance(size, 0.0) as f32;
                average.max(crate::device::round(average))
            },
            max_char_width: ascent,
            vertical: 0.0,
            float_ascent: size * 0.8,
            underline_position: size * 0.1,
            underline_thickness: size * 0.05,
            cap_height: size * 0.8,
        }
    }

    fn menu_list_arrow(&self) -> f32 {
        11.0
    }
}
