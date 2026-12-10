use cssparser::{ParseError, Parser, Token, UnicodeRange};

use crate::css::Declaration;

#[derive(Debug, Clone, PartialEq)]
pub struct Source {
    pub url: String,
    pub local: bool,
    pub format: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct FontFace {
    pub family: String,
    pub sources: Vec<Source>,
    pub weight: [f32; 2],
    pub style: u8,
    pub oblique: [f32; 2],
    pub stretch: [f32; 2],
    pub ranges: Vec<[u32; 2]>,
    pub display: u8,
    pub declared: [Option<String>; 3],
}

impl FontFace {
    pub fn key(&self) -> String {
        let urls: Vec<&str> = self
            .sources
            .iter()
            .map(|source| source.url.as_str())
            .collect();
        format!(
            "{}|{}|{:?}|{}|{:?}|{:?}|{:?}",
            self.family,
            urls.join(","),
            self.weight,
            self.style,
            self.oblique,
            self.stretch,
            self.ranges
        )
    }

    pub fn describe(&self) -> serde_json::Value {
        let declared = |index: usize| {
            self.declared[index]
                .clone()
                .unwrap_or_else(|| "normal".to_owned())
        };
        let ranges: Vec<String> = self
            .ranges
            .iter()
            .map(|[start, end]| {
                if start == end {
                    format!("U+{start:X}")
                } else {
                    format!("U+{start:X}-{end:X}")
                }
            })
            .collect();
        serde_json::json!({
            "family": self.family,
            "weight": declared(0),
            "style": declared(1),
            "stretch": declared(2),
            "unicodeRange": ranges.join(", "),
            "display": DISPLAYS[usize::from(self.display.min(4))],
        })
    }
}

fn declared(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_lowercase()
}

pub const NORMAL: u8 = 0;
pub const ITALIC: u8 = 1;
pub const OBLIQUE: u8 = 2;

const DISPLAYS: [&str; 5] = ["auto", "block", "swap", "fallback", "optional"];

pub fn periods(display: u8) -> (f64, f64) {
    match display {
        2 => (0.0, f64::INFINITY),
        3 => (100.0, 3000.0),
        4 => (100.0, 0.0),
        _ => (3000.0, f64::INFINITY),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Gate {
    Usable,
    Blocked,
    Swap,
    Dropped,
}

pub fn unquoted(family: &str) -> String {
    family
        .trim()
        .trim_matches(|c| c == '"' || c == '\'')
        .to_ascii_lowercase()
}

type Fail = ParseError<()>;

fn whole<T>(value: &str, parse: impl FnOnce(&mut Parser) -> Result<T, Fail>) -> Option<T> {
    Parser::new(value).parse_entirely(parse).ok()
}

fn family(value: &str) -> Option<String> {
    whole(value, |input| {
        if let Ok(name) = input.try_parse(|i| i.expect_string().map(|s| s.to_string())) {
            return Ok(name);
        }
        let mut words = Vec::new();
        while !input.is_exhausted() {
            words.push(input.expect_ident()?.to_string());
        }
        if words.is_empty() {
            return Err(ParseError::custom(()));
        }
        Ok(words.join(" "))
    })
}

fn source(input: &mut Parser) -> Result<Source, Fail> {
    let token = input.next()?.clone();
    let (url, local) = match token {
        Token::UnquotedUrl(url) => (url.to_string(), false),
        Token::Function(name) if name.eq_ignore_ascii_case("url") => (
            input.parse_nested_block(|inner| {
                inner
                    .expect_string()
                    .map(|s| s.to_string())
                    .map_err(Into::into)
            })?,
            false,
        ),
        Token::Function(name) if name.eq_ignore_ascii_case("local") => (
            input.parse_nested_block(|inner| {
                if let Ok(name) = inner.try_parse(|i| i.expect_string().map(|s| s.to_string())) {
                    return Ok(name);
                }
                let mut words = Vec::new();
                while !inner.is_exhausted() {
                    words.push(inner.expect_ident()?.to_string());
                }
                Ok::<String, Fail>(words.join(" "))
            })?,
            true,
        ),
        _ => return Err(ParseError::custom(())),
    };
    let mut format = String::new();
    while !input.is_exhausted() {
        match input.next()?.clone() {
            Token::Function(name) if name.eq_ignore_ascii_case("format") => {
                format = input.parse_nested_block(|inner| {
                    let token = inner.next()?.clone();
                    match token {
                        Token::QuotedString(text) | Token::Ident(text) => {
                            Ok(text.to_ascii_lowercase())
                        }
                        _ => Err(ParseError::custom(())),
                    }
                })?;
            }
            Token::Function(_) => {
                input.parse_nested_block(|inner| {
                    while inner.next().is_ok() {}
                    Ok::<(), Fail>(())
                })?;
            }
            _ => return Err(ParseError::custom(())),
        }
    }
    Ok(Source { url, local, format })
}

fn weight(word: &str) -> Option<f32> {
    match word {
        "normal" => Some(400.0),
        "bold" => Some(700.0),
        _ => word
            .parse::<f32>()
            .ok()
            .filter(|value| (1.0..=1000.0).contains(value)),
    }
}

pub(crate) const STRETCHES: [(&str, f32); 9] = [
    ("ultra-condensed", 50.0),
    ("extra-condensed", 62.5),
    ("condensed", 75.0),
    ("semi-condensed", 87.5),
    ("normal", 100.0),
    ("semi-expanded", 112.5),
    ("expanded", 125.0),
    ("extra-expanded", 150.0),
    ("ultra-expanded", 200.0),
];

pub(crate) fn stretch(word: &str) -> Option<f32> {
    match STRETCHES.iter().find(|(name, _)| *name == word) {
        Some((_, percent)) => Some(*percent),
        None => word.strip_suffix('%')?.parse::<f32>().ok(),
    }
}

fn range(value: &str, parse: fn(&str) -> Option<f32>) -> Option<[f32; 2]> {
    let words: Vec<&str> = value.split_whitespace().collect();
    match words.as_slice() {
        ["auto"] => None,
        [one] => parse(one).map(|v| [v, v]),
        [low, high] => {
            let (low, high) = (parse(low)?, parse(high)?);
            Some([low.min(high), low.max(high)])
        }
        _ => None,
    }
}

fn angle(word: &str) -> Option<f32> {
    word.strip_suffix("deg")?.parse::<f32>().ok()
}

pub fn parse(declarations: &[Declaration]) -> Option<FontFace> {
    let mut face = FontFace {
        family: String::new(),
        sources: Vec::new(),
        weight: [400.0, 400.0],
        style: NORMAL,
        oblique: [0.0, 0.0],
        stretch: [100.0, 100.0],
        ranges: vec![[0, 0x0010_FFFF]],
        display: 0,
        declared: [None, None, None],
    };
    for declaration in declarations {
        let raw = declaration.value.trim();
        let lower = raw.to_ascii_lowercase();
        let value = if matches!(declaration.name.as_str(), "font-family" | "src") {
            raw
        } else {
            lower.as_str()
        };
        match declaration.name.as_str() {
            "font-family" => face.family = family(value)?,
            "src" => {
                let parsed =
                    Parser::new(value).parse_comma_separated_ignoring_errors(|input| source(input));
                if !parsed.is_empty() {
                    face.sources = parsed;
                }
            }
            "font-weight" => {
                if let Some(weight) = range(value, weight) {
                    face.weight = weight;
                    face.declared[0] = Some(declared(value));
                }
            }
            "font-stretch" | "font-width" => {
                if let Some(stretch) = range(value, stretch) {
                    face.stretch = stretch;
                    face.declared[2] = Some(declared(value));
                }
            }
            "font-style" => {
                let words: Vec<&str> = value.split_whitespace().collect();
                let accepted = match words.as_slice() {
                    ["normal"] => Some((NORMAL, [0.0, 0.0])),
                    ["italic"] => Some((ITALIC, [0.0, 0.0])),
                    ["oblique"] => Some((OBLIQUE, [14.0, 14.0])),
                    ["oblique", rest @ ..] => {
                        range(&rest.join(" "), angle).map(|angles| (OBLIQUE, angles))
                    }
                    _ => None,
                };
                if let Some((style, oblique)) = accepted {
                    face.style = style;
                    face.oblique = oblique;
                    face.declared[1] = Some(declared(value));
                }
            }
            "unicode-range" => {
                let ranges = whole(value, |input| {
                    input.parse_comma_separated(|i| {
                        UnicodeRange::parse(i)
                            .map(|range| [range.start, range.end])
                            .map_err(Into::into)
                    })
                });
                if let Some(ranges) = ranges {
                    face.ranges = ranges;
                }
            }
            "font-display" => {
                if let Some(index) = DISPLAYS.iter().position(|display| *display == value) {
                    face.display = u8::try_from(index).unwrap_or(0);
                }
            }
            _ => {}
        }
    }
    (!face.family.is_empty() && !face.sources.is_empty()).then_some(face)
}

const MAC_ROMAN: [u16; 128] = [
    0xC4, 0xC5, 0xC7, 0xC9, 0xD1, 0xD6, 0xDC, 0xE1, 0xE0, 0xE2, 0xE4, 0xE3, 0xE5, 0xE7, 0xE9, 0xE8,
    0xEA, 0xEB, 0xED, 0xEC, 0xEE, 0xEF, 0xF1, 0xF3, 0xF2, 0xF4, 0xF6, 0xF5, 0xFA, 0xF9, 0xFB, 0xFC,
    0x2020, 0xB0, 0xA2, 0xA3, 0xA7, 0x2022, 0xB6, 0xDF, 0xAE, 0xA9, 0x2122, 0xB4, 0xA8, 0x2260,
    0xC6, 0xD8, 0x221E, 0xB1, 0x2264, 0x2265, 0xA5, 0xB5, 0x2202, 0x2211, 0x220F, 0x3C0, 0x222B,
    0xAA, 0xBA, 0x3A9, 0xE6, 0xF8, 0xBF, 0xA1, 0xAC, 0x221A, 0x192, 0x2248, 0x2206, 0xAB, 0xBB,
    0x2026, 0xA0, 0xC0, 0xC3, 0xD5, 0x152, 0x153, 0x2013, 0x2014, 0x201C, 0x201D, 0x2018, 0x2019,
    0xF7, 0x25CA, 0xFF, 0x178, 0x2044, 0x20AC, 0x2039, 0x203A, 0xFB01, 0xFB02, 0x2021, 0xB7,
    0x201A, 0x201E, 0x2030, 0xC2, 0xCA, 0xC1, 0xCB, 0xC8, 0xCD, 0xCE, 0xCF, 0xCC, 0xD3, 0xD4,
    0xF8FF, 0xD2, 0xDA, 0xDB, 0xD9, 0x131, 0x2C6, 0x2DC, 0xAF, 0x2D8, 0x2D9, 0x2DA, 0xB8, 0x2DD,
    0x2DB, 0x2C7,
];

const VARIATION_SELECTORS: [[u32; 2]; 2] = [[0xFE00, 0xFE0F], [0xE0100, 0xE01EF]];

pub fn coverage(data: &[u8]) -> Option<Vec<[u32; 2]>> {
    use ttf_parser::PlatformId;
    use ttf_parser::cmap::{Format, Subtable};
    let face = ttf_parser::RawFace::parse(data, 0).ok()?;
    let table = ttf_parser::cmap::Table::parse(face.table(ttf_parser::Tag::from_bytes(b"cmap"))?)?;
    let is_unicode = |subtable: &Subtable| match subtable.platform_id {
        PlatformId::Unicode => true,
        PlatformId::Windows => matches!(subtable.encoding_id, 1 | 10),
        _ => false,
    };
    let collect = |subtable: &Subtable, points: &mut Vec<u32>| {
        subtable.codepoints(|point| {
            if subtable
                .glyph_index(point)
                .is_some_and(|glyph| glyph.0 != 0)
            {
                points.push(point);
            }
        });
    };
    let mut points = Vec::new();
    let mut variations = false;
    for subtable in table.subtables {
        if matches!(subtable.format, Format::UnicodeVariationSequences(_)) {
            variations = true;
        } else if is_unicode(&subtable) {
            collect(&subtable, &mut points);
        }
    }
    if points.is_empty() {
        for subtable in table.subtables {
            let mut found = Vec::new();
            match (subtable.platform_id, subtable.encoding_id) {
                (PlatformId::Windows, 0) => {
                    collect(&subtable, &mut found);
                    let low: Vec<u32> = found
                        .iter()
                        .filter(|&&point| (0xF020..=0xF0FF).contains(&point))
                        .map(|&point| point - 0xF000)
                        .collect();
                    found.extend(low);
                }
                (PlatformId::Macintosh, 0) => {
                    collect(&subtable, &mut found);
                    for point in &mut found {
                        if let Some(&mapped) = MAC_ROMAN.get((*point as usize).wrapping_sub(0x80)) {
                            *point = u32::from(mapped);
                        }
                    }
                }
                _ => {}
            }
            points.extend(found);
        }
    }
    if points.is_empty() {
        return None;
    }
    points.sort_unstable();
    points.dedup();
    let mut ranges: Vec<[u32; 2]> = Vec::new();
    for point in points {
        match ranges.last_mut() {
            Some(last) if last[1] + 1 == point => last[1] = point,
            _ => ranges.push([point, point]),
        }
    }
    if variations {
        ranges.extend(VARIATION_SELECTORS);
        ranges.sort_unstable();
    }
    Some(ranges)
}
