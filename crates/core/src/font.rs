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
