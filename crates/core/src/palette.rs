use std::rc::Rc;

use cssparser::{ParseError, Parser};
use rustc_hash::FxHashMap;

use crate::values::{self, Rgba};

#[derive(Clone, Debug, PartialEq)]
pub enum Palette {
    Normal,
    Light,
    Dark,
    Named(Rc<str>),
    Mix(Rc<Mix>),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Mix {
    space: String,
    hue: Option<String>,
    first: Palette,
    second: Palette,
    weights: (Option<f32>, Option<f32>),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Base {
    Normal,
    Light,
    Dark,
    Index(u32),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Values {
    pub base: Base,
    pub overrides: Vec<(u32, Rgba)>,
}

pub type Rules = FxHashMap<(String, String), Rc<Values>>;

type Fail = ParseError<()>;

fn fail() -> Fail {
    ParseError::custom(())
}

fn palette(input: &mut Parser) -> Result<Palette, Fail> {
    if input
        .try_parse(|i| i.expect_function_matching("palette-mix"))
        .is_ok()
    {
        return input.parse_nested_block(mix);
    }
    let name = input.expect_ident()?.clone();
    if name.starts_with("--") {
        return Ok(Palette::Named(Rc::from(&*name)));
    }
    match name.to_ascii_lowercase().as_str() {
        "normal" => Ok(Palette::Normal),
        "light" => Ok(Palette::Light),
        "dark" => Ok(Palette::Dark),
        _ => Err(fail()),
    }
}

fn part(input: &mut Parser) -> Result<(Palette, Option<f32>), Fail> {
    let mut weight = input.try_parse(Parser::expect_percentage).ok();
    let found = palette(input)?;
    if weight.is_none() {
        weight = input.try_parse(Parser::expect_percentage).ok();
    }
    if weight.is_some_and(|value| !(0.0..=1.0).contains(&value)) {
        return Err(fail());
    }
    Ok((found, weight))
}

fn mix(input: &mut Parser) -> Result<Palette, Fail> {
    input.expect_ident_matching("in")?;
    let space = input.expect_ident()?.to_ascii_lowercase();
    if !values::is_interpolation_space(&space) {
        return Err(fail());
    }
    let hue = input
        .try_parse(|i| {
            let method = i.expect_ident()?.to_ascii_lowercase();
            i.expect_ident_matching("hue")?;
            Ok::<_, Fail>(method)
        })
        .ok();
    if hue.as_ref().is_some_and(|hue| {
        !values::is_polar_space(&space)
            || !matches!(
                hue.as_str(),
                "shorter" | "longer" | "increasing" | "decreasing"
            )
    }) {
        return Err(fail());
    }
    input.expect_comma()?;
    let (first, p1) = part(input)?;
    input.expect_comma()?;
    let (second, p2) = part(input)?;
    input.expect_exhausted()?;
    Ok(Palette::Mix(Rc::new(Mix {
        space,
        hue,
        first,
        second,
        weights: (p1, p2),
    })))
}

pub fn parse(value: &str) -> Option<Palette> {
    let mut parser = Parser::new(value);
    let found = palette(&mut parser).ok()?;
    parser.expect_exhausted().ok()?;
    Some(found)
}

fn percent(value: f32) -> String {
    format!("{}%", values::serialize_number(value * 100.0))
}

fn weights(mix: &Mix) -> (Option<f32>, Option<f32>) {
    match mix.weights {
        (None, None) => (None, None),
        (Some(a), None) => (Some(a), Some(1.0 - a)),
        (None, Some(b)) => (Some(1.0 - b), Some(b)),
        both => (both.0, both.1),
    }
}

pub fn serialize(palette: &Palette, computed: bool) -> String {
    match palette {
        Palette::Normal => "normal".to_owned(),
        Palette::Light => "light".to_owned(),
        Palette::Dark => "dark".to_owned(),
        Palette::Named(name) => name.to_string(),
        Palette::Mix(mix) => {
            if computed && mix.first == mix.second {
                return serialize(&mix.first, computed);
            }
            let (mut p1, mut p2) = weights(mix);
            if p1 == Some(0.5) && p2 == Some(0.5) {
                (p1, p2) = (None, None);
            }
            let side = |palette: &Palette, weight: Option<f32>| match weight {
                Some(weight) => format!("{} {}", serialize(palette, computed), percent(weight)),
                None => serialize(palette, computed),
            };
            let hue = mix
                .hue
                .as_ref()
                .map_or_else(String::new, |hue| format!(" {hue} hue"));
            format!(
                "palette-mix(in {}{hue}, {}, {})",
                mix.space,
                side(&mix.first, p1),
                side(&mix.second, p2)
            )
        }
    }
}

pub fn values(declarations: &[crate::css::Declaration]) -> Values {
    let mut out = Values {
        base: Base::Normal,
        overrides: Vec::new(),
    };
    for declaration in declarations {
        let value = declaration.value.trim();
        match declaration.name.as_str() {
            "base-palette" => {
                out.base = match value.to_ascii_lowercase().as_str() {
                    "light" => Base::Light,
                    "dark" => Base::Dark,
                    number => match number.parse::<u32>() {
                        Ok(index) => Base::Index(index),
                        Err(_) => continue,
                    },
                };
            }
            "override-colors" => {
                let mut overrides = Vec::new();
                for item in value.split(',') {
                    let item = item.trim();
                    let Some((index, color)) = item.split_once(char::is_whitespace) else {
                        overrides.clear();
                        break;
                    };
                    let color = color.trim();
                    let resolved = index.parse::<u32>().ok().and_then(|index| {
                        if color.eq_ignore_ascii_case("currentcolor") {
                            return None;
                        }
                        match values::color(color, Rgba::TRANSPARENT, false)? {
                            values::ColorValue::Rgba(rgba) => Some((index, rgba)),
                            values::ColorValue::Current => None,
                        }
                    });
                    let Some(entry) = resolved else {
                        overrides.clear();
                        break;
                    };
                    overrides.push(entry);
                }
                out.overrides = overrides;
            }
            _ => {}
        }
    }
    out
}

fn hex(color: Rgba) -> String {
    let byte = |value: f32| (value.clamp(0.0, 1.0) * 255.0).round() as u8;
    format!(
        "{:02x}{:02x}{:02x}{:02x}",
        byte(color.r),
        byte(color.g),
        byte(color.b),
        byte(color.a)
    )
}

fn program(palette: &Palette, family: &str, rules: &Rules, out: &mut Vec<String>) -> bool {
    match palette {
        Palette::Normal => {
            out.push("n".to_owned());
            false
        }
        Palette::Light => {
            out.push("l".to_owned());
            false
        }
        Palette::Dark => {
            out.push("d".to_owned());
            false
        }
        Palette::Named(name) => {
            let Some(found) = rules.get(&(name.to_string(), family.to_owned())) else {
                out.push("n".to_owned());
                return false;
            };
            out.push(match found.base {
                Base::Normal => "n".to_owned(),
                Base::Light => "l".to_owned(),
                Base::Dark => "d".to_owned(),
                Base::Index(index) => format!("i{index}"),
            });
            for (index, color) in &found.overrides {
                out.push(format!("o{index}={}", hex(*color)));
            }
            true
        }
        Palette::Mix(mix) => {
            let (p1, p2) = match weights(mix) {
                (Some(a), Some(b)) if a + b > 0.0 => (a, b),
                (Some(_), Some(_)) => (0.5, 0.5),
                _ => (0.5, 0.5),
            };
            out.push(format!(
                "m{}~{}~{}",
                p2 / (p1 + p2),
                mix.space,
                mix.hue.as_deref().unwrap_or("")
            ));
            let first = program(&mix.first, family, rules, out);
            let second = program(&mix.second, family, rules, out);
            first || second
        }
    }
}

pub fn directive(palette: &Palette, families: &str, rules: &Rules) -> Vec<String> {
    if *palette == Palette::Normal {
        return Vec::new();
    }
    let mut out = Vec::new();
    let mut fallback = Vec::new();
    program(palette, "", &Rules::default(), &mut fallback);
    if fallback.join(" ") != "n" {
        out.push(format!("*:{}", fallback.join(" ")));
    }
    if rules.is_empty() {
        return out;
    }
    for family in families.split(',') {
        let family = family
            .trim_matches(|ch: char| ch.is_whitespace() || ch == '"' || ch == '\'')
            .to_lowercase();
        let mut steps = Vec::new();
        if program(palette, &family, rules, &mut steps) {
            out.push(format!("*{family}:{}", steps.join(" ")));
        }
    }
    out
}

struct Table<'a> {
    bytes: &'a [u8],
    entries: usize,
    palettes: usize,
}

impl Table<'_> {
    fn u16(&self, at: usize) -> Option<usize> {
        let pair = self.bytes.get(at..at + 2)?;
        Some(usize::from(u16::from_be_bytes([pair[0], pair[1]])))
    }

    fn u32(&self, at: usize) -> Option<usize> {
        let quad = self.bytes.get(at..at + 4)?;
        usize::try_from(u32::from_be_bytes([quad[0], quad[1], quad[2], quad[3]])).ok()
    }

    fn themed(&self, bit: usize) -> usize {
        let offset = if self.u16(0) == Some(1) {
            self.u32(12 + 2 * self.palettes).unwrap_or(0)
        } else {
            0
        };
        if offset == 0 {
            return 0;
        }
        (0..self.palettes)
            .find(|palette| {
                self.u32(offset + 4 * palette)
                    .is_some_and(|kind| kind & bit != 0)
            })
            .unwrap_or(0)
    }

    fn colors(&self, palette: usize) -> Option<Vec<Rgba>> {
        let records = self.u32(8)?;
        let first = self.u16(12 + 2 * palette)?;
        (0..self.entries)
            .map(|entry| {
                let at = records + 4 * (first + entry);
                let bgra = self.bytes.get(at..at + 4)?;
                let channel = |value: u8| f32::from(value) / 255.0;
                Some(Rgba {
                    r: channel(bgra[2]),
                    g: channel(bgra[1]),
                    b: channel(bgra[0]),
                    a: channel(bgra[3]),
                    modern: None,
                })
            })
            .collect()
    }
}

fn evaluate<'p>(
    steps: &mut std::iter::Peekable<std::str::SplitWhitespace<'p>>,
    table: &Table,
) -> Option<Vec<Rgba>> {
    let step = steps.next()?;
    if let Some(rest) = step.strip_prefix('m') {
        let mut parts = rest.split('~');
        let t = parts.next()?.parse::<f32>().ok()?;
        let space = parts.next()?;
        let hue = parts.next().filter(|hue| !hue.is_empty());
        let first = evaluate(steps, table)?;
        let second = evaluate(steps, table)?;
        return Some(
            first
                .into_iter()
                .zip(second)
                .map(|(a, b)| values::interpolate(a, b, t, space, hue))
                .collect(),
        );
    }
    let index = match step {
        "n" => 0,
        "l" => table.themed(1),
        "d" => table.themed(2),
        _ => step
            .strip_prefix('i')?
            .parse::<usize>()
            .ok()
            .filter(|index| *index < table.palettes)
            .unwrap_or(0),
    };
    let mut colors = table.colors(index)?;
    while let Some(entry) = steps.next_if(|next| next.starts_with('o')) {
        let (index, color) = entry[1..].split_once('=')?;
        let index = index.parse::<usize>().ok()?;
        let packed = u32::from_str_radix(color, 16).ok()?;
        if let Some(slot) = colors.get_mut(index) {
            let channel = |shift: u32| ((packed >> shift) & 255) as f32 / 255.0;
            *slot = Rgba {
                r: channel(24),
                g: channel(16),
                b: channel(8),
                a: channel(0),
                modern: None,
            };
        }
    }
    Some(colors)
}

pub fn colors(program: &str, cpal: &[u8]) -> Option<Vec<u32>> {
    let mut table = Table {
        bytes: cpal,
        entries: 0,
        palettes: 0,
    };
    table.entries = table.u16(2)?;
    table.palettes = table.u16(4)?;
    if table.palettes == 0 {
        return None;
    }
    let mut steps = program.split_whitespace().peekable();
    let colors = evaluate(&mut steps, &table)?;
    let byte = |value: f32| u32::from((value.clamp(0.0, 1.0) * 255.0).round() as u8);
    Some(
        colors
            .into_iter()
            .map(|color| {
                byte(color.r) << 24 | byte(color.g) << 16 | byte(color.b) << 8 | byte(color.a)
            })
            .collect(),
    )
}
