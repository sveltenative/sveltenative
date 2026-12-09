use cssparser::color::PredefinedColorSpace;
use cssparser::{ParseError, Parser, Token};
use cssparser_color::Color;

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Len {
    pub px: f32,
    pub pct: f32,
}

impl Len {
    pub const ZERO: Self = Self { px: 0.0, pct: 0.0 };

    pub fn px(px: f32) -> Self {
        Self { px, pct: 0.0 }
    }

    pub fn resolve(self, basis: f32) -> f32 {
        self.px + self.pct / 100.0 * basis
    }

    pub const ZERO_PERCENT: Self = Self { px: 0.0, pct: -0.0 };

    pub fn css(self) -> String {
        let px = |v: f32| format!("{}px", serialize_number(v));
        if self.px == 0.0 && self.pct == 0.0 && self.pct.is_sign_negative() {
            "0%".to_owned()
        } else if self.pct == 0.0 {
            px(self.px)
        } else if self.px == 0.0 {
            format!("{}%", serialize_number(self.pct))
        } else if self.px < 0.0 {
            format!("calc({}% - {})", serialize_number(self.pct), px(-self.px))
        } else {
            format!("calc({}% + {})", serialize_number(self.pct), px(self.px))
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Units {
    pub medium: f32,
    pub em: f32,
    pub rem: f32,
    pub vw: f32,
    pub vh: f32,
    pub cqw: f32,
    pub cqh: f32,
}

impl Units {
    pub fn viewport(viewport: [f32; 2], font_size: f32) -> Self {
        Self {
            medium: font_size,
            em: font_size,
            rem: font_size,
            vw: viewport[0],
            vh: viewport[1],
            cqw: viewport[0],
            cqh: viewport[1],
        }
    }
}

#[derive(Debug, Clone, Copy)]
enum Term {
    Num(f32),
    Len(Len),
}

type Fail = ParseError<()>;

fn fail() -> Fail {
    ParseError::custom(())
}

fn unit_to_px(value: f32, unit: &str, units: &Units) -> Option<f32> {
    Some(match &*unit.to_ascii_lowercase() {
        "px" => value,
        "rem" => value * units.rem,
        "em" => value * units.em,
        "ex" => value * units.em * 0.5,
        "ch" => value * units.em * 0.5,
        "vw" | "svw" | "lvw" | "dvw" => value * units.vw / 100.0,
        "vh" | "svh" | "lvh" | "dvh" => value * units.vh / 100.0,
        "vmin" => value * units.vw.min(units.vh) / 100.0,
        "vmax" => value * units.vw.max(units.vh) / 100.0,
        "cqw" | "cqi" => value * units.cqw / 100.0,
        "cqh" | "cqb" => value * units.cqh / 100.0,
        "cqmin" => value * units.cqw.min(units.cqh) / 100.0,
        "cqmax" => value * units.cqw.max(units.cqh) / 100.0,
        "pt" => value * 4.0 / 3.0,
        "pc" => value * 16.0,
        "in" => value * 96.0,
        "cm" => value * 96.0 / 2.54,
        "mm" => value * 96.0 / 25.4,
        "q" => value * 96.0 / 101.6,
        _ => return None,
    })
}

fn term(input: &mut Parser, units: &Units) -> Result<Term, Fail> {
    let token = input.next()?.clone();
    match token {
        Token::Number { value, .. } => Ok(Term::Num(value)),
        Token::Percentage { unit_value, .. } => Ok(Term::Len(Len {
            px: 0.0,
            pct: unit_value * 100.0,
        })),
        Token::Dimension { value, unit, .. } => unit_to_px(value, &unit, units)
            .map(|px| Term::Len(Len::px(px)))
            .ok_or_else(fail),
        Token::ParenthesisBlock => input.parse_nested_block(|inner| sum(inner, units)),
        Token::Function(name) => {
            let name = name.to_ascii_lowercase();
            input.parse_nested_block(|inner| function(&name, inner, units))
        }
        _ => Err(fail()),
    }
}

fn function(name: &str, input: &mut Parser, units: &Units) -> Result<Term, Fail> {
    match name {
        "calc" => sum(input, units),
        "min" | "max" => {
            let terms = input.parse_comma_separated(|arg| sum(arg, units))?;
            let mut result: Option<Term> = None;
            for current in terms {
                result = Some(match (result, current) {
                    (None, term) => term,
                    (Some(Term::Num(a)), Term::Num(b)) => {
                        Term::Num(if name == "min" { a.min(b) } else { a.max(b) })
                    }
                    (Some(Term::Len(a)), Term::Len(b)) if a.pct == 0.0 && b.pct == 0.0 => {
                        Term::Len(Len::px(if name == "min" {
                            a.px.min(b.px)
                        } else {
                            a.px.max(b.px)
                        }))
                    }
                    _ => return Err(fail()),
                });
            }
            result.ok_or_else(fail)
        }
        "clamp" => {
            let terms = input.parse_comma_separated(|arg| sum(arg, units))?;
            match terms.as_slice() {
                [Term::Num(lo), Term::Num(v), Term::Num(hi)] => Ok(Term::Num(v.min(*hi).max(*lo))),
                [Term::Len(lo), Term::Len(v), Term::Len(hi)]
                    if lo.pct == 0.0 && v.pct == 0.0 && hi.pct == 0.0 =>
                {
                    Ok(Term::Len(Len::px(v.px.min(hi.px).max(lo.px))))
                }
                _ => Err(fail()),
            }
        }
        _ => Err(fail()),
    }
}

fn product(input: &mut Parser, units: &Units) -> Result<Term, Fail> {
    let mut left = term(input, units)?;
    loop {
        let state = input.state();
        let op = match input.next() {
            Ok(Token::Delim('*')) => '*',
            Ok(Token::Delim('/')) => '/',
            _ => {
                input.reset(&state);
                return Ok(left);
            }
        };
        let right = term(input, units)?;
        left = match (left, right, op) {
            (Term::Num(a), Term::Num(b), '*') => Term::Num(a * b),
            (Term::Num(a), Term::Num(b), _) => Term::Num(a / b),
            (Term::Len(a), Term::Num(b), '*') | (Term::Num(b), Term::Len(a), '*') => {
                Term::Len(Len {
                    px: a.px * b,
                    pct: a.pct * b,
                })
            }
            (Term::Len(a), Term::Num(b), '/') => Term::Len(Len {
                px: a.px / b,
                pct: a.pct / b,
            }),
            _ => return Err(fail()),
        };
    }
}

fn sum(input: &mut Parser, units: &Units) -> Result<Term, Fail> {
    let mut left = product(input, units)?;
    loop {
        let state = input.state();
        let sign = match input.next() {
            Ok(Token::Delim('+')) => 1.0,
            Ok(Token::Delim('-')) => -1.0,
            _ => {
                input.reset(&state);
                return Ok(left);
            }
        };
        let right = product(input, units)?;
        left = match (left, right) {
            (Term::Num(a), Term::Num(b)) => Term::Num(a + sign * b),
            (Term::Len(a), Term::Len(b)) => Term::Len(Len {
                px: a.px + sign * b.px,
                pct: a.pct + sign * b.pct,
            }),
            (Term::Len(a), Term::Num(b)) | (Term::Num(b), Term::Len(a)) if b == 0.0 => Term::Len(a),
            _ => return Err(fail()),
        };
    }
}

fn whole<T>(value: &str, parse: impl FnOnce(&mut Parser) -> Result<T, Fail>) -> Option<T> {
    Parser::new(value).parse_entirely(parse).ok()
}

pub fn length(value: &str, units: &Units) -> Option<Len> {
    whole(value, |input| match term(input, units)? {
        Term::Len(len) => Ok(len),
        Term::Num(0.0) => Ok(Len::ZERO),
        Term::Num(_) => Err(fail()),
    })
}

pub fn number(value: &str, units: &Units) -> Option<f32> {
    whole(value, |input| match term(input, units)? {
        Term::Num(number) => Ok(number),
        Term::Len(_) => Err(fail()),
    })
}

pub fn integer(value: &str, units: &Units) -> Option<i32> {
    value.parse::<i32>().ok().or_else(|| {
        number(value, units)
            .filter(|_| value.contains('('))
            .map(|n| n.round() as i32)
    })
}

pub fn number_or_length(value: &str, units: &Units) -> Option<Result<f32, Len>> {
    whole(value, |input| match term(input, units)? {
        Term::Num(number) => Ok(Ok(number)),
        Term::Len(len) => Ok(Err(len)),
    })
}

pub fn split_top_level(value: &str, separator: char) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut depth = 0i32;
    let mut quote: Option<char> = None;
    let mut start = 0;
    for (index, ch) in value.char_indices() {
        match (quote, ch) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), _) => {}
            (None, '"' | '\'') => quote = Some(ch),
            (None, '(') => depth += 1,
            (None, ')') => depth -= 1,
            (None, c)
                if depth == 0 && (c == separator || (separator == ' ' && c.is_whitespace())) =>
            {
                if index > start {
                    parts.push(&value[start..index]);
                }
                start = index + ch.len_utf8();
            }
            _ => {}
        }
    }
    if start < value.len() {
        parts.push(&value[start..]);
    }
    parts
        .into_iter()
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Modern {
    pub prefix: &'static str,
    pub channels: [f32; 3],
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rgba {
    pub r: f32,
    pub g: f32,
    pub b: f32,
    pub a: f32,
    pub modern: Option<Modern>,
}

pub fn serialize_number(value: f32) -> String {
    if value == 0.0 || !value.is_finite() {
        return "0".to_owned();
    }
    let magnitude = f64::from(value).abs().log10().floor() as i32;
    let decimals = (5 - magnitude).max(0) as usize;
    let text = format!("{:.*}", decimals, f64::from(value));
    let text = if text.contains('.') {
        text.trim_end_matches('0').trim_end_matches('.')
    } else {
        &text
    };
    if text == "-0" {
        "0".to_owned()
    } else {
        text.to_owned()
    }
}

impl Rgba {
    pub const TRANSPARENT: Self = Self {
        r: 0.0,
        g: 0.0,
        b: 0.0,
        a: 0.0,
        modern: None,
    };
    pub const BLACK: Self = Self {
        r: 0.0,
        g: 0.0,
        b: 0.0,
        a: 1.0,
        modern: None,
    };

    pub fn rgb8(r: u8, g: u8, b: u8) -> Self {
        Self {
            r: f32::from(r) / 255.0,
            g: f32::from(g) / 255.0,
            b: f32::from(b) / 255.0,
            a: 1.0,
            modern: None,
        }
    }

    pub fn to_css(self) -> String {
        let channel = |value: f32| (value.clamp(0.0, 1.0) * 255.0).round() as u8;
        let (r, g, b) = (channel(self.r), channel(self.g), channel(self.b));
        if let Some(modern) = self.modern {
            let [first, second, third] = modern.channels.map(serialize_number);
            let alpha = if self.a >= 1.0 {
                String::new()
            } else {
                format!(" / {}", serialize_number(self.a))
            };
            return format!("{}{first} {second} {third}{alpha})", modern.prefix);
        }
        if self.a >= 1.0 {
            format!("rgb({r}, {g}, {b})")
        } else {
            let byte = (self.a.clamp(0.0, 1.0) * 255.0).round();
            let short = (byte / 255.0 * 100.0).round() / 100.0;
            let alpha = if (short * 255.0).round() == byte {
                short
            } else {
                (byte / 255.0 * 1000.0).round() / 1000.0
            };
            format!("rgba({r}, {g}, {b}, {alpha})")
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum ColorValue {
    Current,
    Rgba(Rgba),
}

impl ColorValue {
    pub fn resolve(self, current: Rgba) -> Rgba {
        match self {
            Self::Current => current,
            Self::Rgba(rgba) => rgba,
        }
    }
}

fn srgb_encode(linear: f32) -> f32 {
    if linear.abs() <= 0.003_130_8 {
        linear * 12.92
    } else {
        linear.signum() * (1.055 * linear.abs().powf(1.0 / 2.4) - 0.055)
    }
}

fn srgb_decode(encoded: f32) -> f32 {
    if encoded.abs() <= 0.040_45 {
        encoded / 12.92
    } else {
        encoded.signum() * ((encoded.abs() + 0.055) / 1.055).powf(2.4)
    }
}

fn oklab_to_linear(l: f32, a: f32, b: f32) -> [f32; 3] {
    let l_ = (l + 0.396_337_78 * a + 0.215_803_76 * b).powi(3);
    let m_ = (l - 0.105_561_346 * a - 0.063_854_17 * b).powi(3);
    let s_ = (l - 0.089_484_18 * a - 1.291_485_5 * b).powi(3);
    [
        4.076_741_7 * l_ - 3.307_711_6 * m_ + 0.230_969_94 * s_,
        -1.268_438 * l_ + 2.609_757_4 * m_ - 0.341_319_38 * s_,
        -0.004_196_086_3 * l_ - 0.703_418_6 * m_ + 1.707_614_7 * s_,
    ]
}

fn linear_to_oklab(rgb: [f32; 3]) -> [f32; 3] {
    let [r, g, b] = rgb;
    let l = (0.412_221_46 * r + 0.536_332_55 * g + 0.051_445_995 * b).cbrt();
    let m = (0.211_903_5 * r + 0.680_699_5 * g + 0.107_396_96 * b).cbrt();
    let s = (0.088_302_46 * r + 0.281_718_85 * g + 0.629_978_7 * b).cbrt();
    [
        0.210_454_26 * l + 0.793_617_8 * m - 0.004_072_047 * s,
        1.977_998_5 * l - 2.428_592_2 * m + 0.450_593_7 * s,
        0.025_904_037 * l + 0.782_771_77 * m - 0.808_675_77 * s,
    ]
}

fn lab_to_linear(l: f32, a: f32, b: f32) -> [f32; 3] {
    const K: f32 = 24389.0 / 27.0;
    const E: f32 = 216.0 / 24389.0;
    let fy = (l + 16.0) / 116.0;
    let fx = a / 500.0 + fy;
    let fz = fy - b / 200.0;
    let inverse = |f: f32| {
        if f.powi(3) > E {
            f.powi(3)
        } else {
            (116.0 * f - 16.0) / K
        }
    };
    let x = inverse(fx) * 0.964_22;
    let y = if l > K * E { fy.powi(3) } else { l / K };
    let z = inverse(fz) * 0.825_21;
    let x65 = 0.955_473_4 * x - 0.023_098_54 * y + 0.063_259_31 * z;
    let y65 = -0.028_369_7 * x + 1.009_995_5 * y + 0.021_041_4 * z;
    let z65 = 0.012_314_01 * x - 0.020_507_7 * y + 1.330_365_9 * z;
    [
        3.240_97 * x65 - 1.537_383_2 * y65 - 0.498_610_76 * z65,
        -0.969_243_6 * x65 + 1.875_967_5 * y65 + 0.041_555_06 * z65,
        0.055_630_08 * x65 - 0.203_976_96 * y65 + 1.056_971_5 * z65,
    ]
}

fn p3_to_linear_srgb(rgb: [f32; 3]) -> [f32; 3] {
    let [r, g, b] = rgb;
    [
        1.224_940_2 * r - 0.224_940_18 * g,
        -0.042_056_955 * r + 1.042_057 * g,
        -0.019_637_555 * r - 0.078_636_05 * g + 1.098_273_6 * b,
    ]
}

fn from_linear(rgb: [f32; 3], alpha: f32) -> Rgba {
    Rgba {
        r: srgb_encode(rgb[0]).clamp(0.0, 1.0),
        g: srgb_encode(rgb[1]).clamp(0.0, 1.0),
        b: srgb_encode(rgb[2]).clamp(0.0, 1.0),
        a: alpha.clamp(0.0, 1.0),
        modern: None,
    }
}

fn hsl(hue: f32, saturation: f32, lightness: f32) -> [f32; 3] {
    let channel = |n: f32| {
        let k = (n + hue / 30.0) % 12.0;
        let a = saturation * lightness.min(1.0 - lightness);
        lightness - a * (k - 3.0).min(9.0 - k).clamp(-1.0, 1.0)
    };
    [channel(0.0), channel(8.0), channel(4.0)]
}

fn to_hsl(rgb: [f32; 3]) -> [f32; 3] {
    let [r, g, b] = rgb;
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    let lightness = (max + min) / 2.0;
    let delta = max - min;
    if delta <= 1e-6 {
        return [f32::NAN, 0.0, lightness];
    }
    let saturation = delta / (1.0 - (2.0 * lightness - 1.0).abs()).max(1e-6);
    let hue = if max == r {
        ((g - b) / delta).rem_euclid(6.0)
    } else if max == g {
        (b - r) / delta + 2.0
    } else {
        (r - g) / delta + 4.0
    };
    [hue * 60.0, saturation, lightness]
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Space {
    Srgb,
    Linear,
    Oklab,
    Oklch,
    Hsl,
}

fn space_of(name: &str) -> Space {
    match name {
        "srgb" => Space::Srgb,
        "oklab" | "lab" => Space::Oklab,
        "oklch" | "lch" => Space::Oklch,
        "hsl" | "hwb" => Space::Hsl,
        _ => Space::Linear,
    }
}

fn channels(color: Rgba, space: Space) -> [f32; 3] {
    let encoded = [color.r, color.g, color.b];
    let linear = encoded.map(srgb_decode);
    match space {
        Space::Srgb => encoded,
        Space::Linear => linear,
        Space::Oklab => linear_to_oklab(linear),
        Space::Oklch => {
            let [l, a, b] = linear_to_oklab(linear);
            let chroma = a.hypot(b);
            let hue = if chroma < 1e-4 {
                f32::NAN
            } else {
                b.atan2(a).to_degrees().rem_euclid(360.0)
            };
            [l, chroma, hue]
        }
        Space::Hsl => to_hsl(encoded),
    }
}

fn from_channels(values: [f32; 3], alpha: f32, space: Space) -> Rgba {
    match space {
        Space::Srgb => Rgba {
            r: values[0].clamp(0.0, 1.0),
            g: values[1].clamp(0.0, 1.0),
            b: values[2].clamp(0.0, 1.0),
            a: alpha.clamp(0.0, 1.0),
            modern: None,
        },
        Space::Linear => from_linear(values, alpha),
        Space::Oklab => from_linear(oklab_to_linear(values[0], values[1], values[2]), alpha),
        Space::Oklch => {
            let (sin, cos) = values[2].to_radians().sin_cos();
            from_linear(
                oklab_to_linear(values[0], values[1] * cos, values[1] * sin),
                alpha,
            )
        }
        Space::Hsl => {
            let rgb = hsl(values[0].rem_euclid(360.0), values[1], values[2]);
            from_channels(rgb, alpha, Space::Srgb)
        }
    }
}

fn hues(a: f32, b: f32, method: Option<&str>) -> (f32, f32) {
    match (a.is_nan(), b.is_nan()) {
        (true, true) => return (0.0, 0.0),
        (true, false) => return (b, b),
        (false, true) => return (a, a),
        _ => {}
    }
    let delta = b - a;
    let b = match method.unwrap_or("shorter") {
        "longer" if delta > 0.0 && delta < 180.0 => b - 360.0,
        "longer" if delta < 0.0 && delta > -180.0 => b + 360.0,
        "increasing" if delta < 0.0 => b + 360.0,
        "decreasing" if delta > 0.0 => b - 360.0,
        "shorter" if delta > 180.0 => b - 360.0,
        "shorter" if delta < -180.0 => b + 360.0,
        _ => b,
    };
    (a, b)
}

pub fn is_srgb_space(name: &str) -> bool {
    space_of(name) == Space::Srgb
}

pub fn interpolate(a: Rgba, b: Rgba, t: f32, space: &str, hue: Option<&str>) -> Rgba {
    let space = space_of(space);
    let alpha = a.a + (b.a - a.a) * t;
    let (mut ca, mut cb) = (channels(a, space), channels(b, space));
    let polar = match space {
        Space::Oklch => Some(2),
        Space::Hsl => Some(0),
        _ => None,
    };
    if let Some(index) = polar {
        (ca[index], cb[index]) = hues(ca[index], cb[index], hue);
    }
    let mixed: [f32; 3] = std::array::from_fn(|i| {
        if Some(i) == polar {
            return ca[i] + (cb[i] - ca[i]) * t;
        }
        let (pa, pb) = (ca[i] * a.a, cb[i] * b.a);
        let value = pa + (pb - pa) * t;
        if alpha > 0.0 {
            value / alpha
        } else {
            ca[i] + (cb[i] - ca[i]) * t
        }
    });
    from_channels(mixed, alpha, space)
}

fn convert(color: Color) -> ColorValue {
    let v = |value: Option<f32>| value.unwrap_or(0.0);
    let modern: Option<Modern> = match &color {
        Color::Lab(c) => Some(("lab(", [c.lightness, c.a, c.b])),
        Color::Lch(c) => Some(("lch(", [c.lightness, c.chroma, c.hue])),
        Color::Oklab(c) => Some(("oklab(", [c.lightness, c.a, c.b])),
        Color::Oklch(c) => Some(("oklch(", [c.lightness, c.chroma, c.hue])),
        Color::ColorFunction(c) => Some((
            match c.color_space {
                PredefinedColorSpace::Srgb => "color(srgb ",
                PredefinedColorSpace::SrgbLinear => "color(srgb-linear ",
                PredefinedColorSpace::DisplayP3 => "color(display-p3 ",
                PredefinedColorSpace::DisplayP3Linear => "color(display-p3-linear ",
                PredefinedColorSpace::A98Rgb => "color(a98-rgb ",
                PredefinedColorSpace::ProphotoRgb => "color(prophoto-rgb ",
                PredefinedColorSpace::Rec2020 => "color(rec2020 ",
                PredefinedColorSpace::XyzD50 => "color(xyz-d50 ",
                PredefinedColorSpace::XyzD65 => "color(xyz-d65 ",
            },
            [c.c1, c.c2, c.c3],
        )),
        _ => None,
    }
    .map(|(prefix, channels)| Modern {
        prefix,
        channels: channels.map(v),
    });
    match convert_rgba(color) {
        ColorValue::Rgba(rgba) => ColorValue::Rgba(Rgba { modern, ..rgba }),
        current => current,
    }
}

fn convert_rgba(color: Color) -> ColorValue {
    let v = |value: Option<f32>| value.unwrap_or(0.0);
    let alpha = |value: Option<f32>| value.unwrap_or(1.0);
    ColorValue::Rgba(match color {
        Color::CurrentColor => return ColorValue::Current,
        Color::Rgba(rgba) => Rgba {
            r: f32::from(rgba.red) / 255.0,
            g: f32::from(rgba.green) / 255.0,
            b: f32::from(rgba.blue) / 255.0,
            a: rgba.alpha,
            modern: None,
        },
        Color::Hsl(c) => {
            let [r, g, b] = hsl(v(c.hue), v(c.saturation), v(c.lightness));
            Rgba {
                r,
                g,
                b,
                a: alpha(c.alpha),
                modern: None,
            }
        }
        Color::Hwb(c) => {
            let (white, black) = (v(c.whiteness), v(c.blackness));
            let [r, g, b] = if white + black >= 1.0 {
                let gray = white / (white + black);
                [gray; 3]
            } else {
                hsl(v(c.hue), 1.0, 0.5).map(|channel| channel * (1.0 - white - black) + white)
            };
            Rgba {
                r,
                g,
                b,
                a: alpha(c.alpha),
                modern: None,
            }
        }
        Color::Lab(c) => from_linear(
            lab_to_linear(v(c.lightness), v(c.a), v(c.b)),
            alpha(c.alpha),
        ),
        Color::Lch(c) => {
            let hue = v(c.hue).to_radians();
            let chroma = v(c.chroma);
            from_linear(
                lab_to_linear(v(c.lightness), chroma * hue.cos(), chroma * hue.sin()),
                alpha(c.alpha),
            )
        }
        Color::Oklab(c) => from_linear(
            oklab_to_linear(v(c.lightness), v(c.a), v(c.b)),
            alpha(c.alpha),
        ),
        Color::Oklch(c) => {
            let hue = v(c.hue).to_radians();
            let chroma = v(c.chroma);
            from_linear(
                oklab_to_linear(v(c.lightness), chroma * hue.cos(), chroma * hue.sin()),
                alpha(c.alpha),
            )
        }
        Color::ColorFunction(c) => {
            let channels = [v(c.c1), v(c.c2), v(c.c3)];
            let linear = match c.color_space {
                PredefinedColorSpace::SrgbLinear => channels,
                PredefinedColorSpace::DisplayP3 => p3_to_linear_srgb(channels.map(srgb_decode)),
                PredefinedColorSpace::DisplayP3Linear => p3_to_linear_srgb(channels),
                _ => channels.map(srgb_decode),
            };
            from_linear(linear, alpha(c.alpha))
        }
    })
}

fn mix_part(input: &mut Parser) -> Result<(Color, Option<f32>), Fail> {
    let mut percentage = input.try_parse(Parser::expect_percentage).ok();
    let color = Color::parse(input).map_err(|_| fail())?;
    if percentage.is_none() {
        percentage = input.try_parse(Parser::expect_percentage).ok();
    }
    Ok((color, percentage))
}

fn color_mix(input: &mut Parser, current: Rgba) -> Result<Rgba, Fail> {
    input.expect_ident_matching("in")?;
    let space = input.expect_ident()?.to_ascii_lowercase();
    let _ = input.try_parse(|i| {
        i.expect_ident()?;
        i.expect_ident_matching("hue")
    });
    input.expect_comma()?;
    let (first, p1) = mix_part(input)?;
    input.expect_comma()?;
    let (second, p2) = mix_part(input)?;
    let (p1, p2) = match (p1, p2) {
        (None, None) => (0.5, 0.5),
        (Some(a), None) => (a, 1.0 - a),
        (None, Some(b)) => (1.0 - b, b),
        (Some(a), Some(b)) => (a, b),
    };
    let total = p1 + p2;
    if total <= 0.0 {
        return Err(fail());
    }
    let alpha_scale = total.min(1.0);
    let (w1, w2) = (p1 / total, p2 / total);
    let a = convert(first).resolve(current);
    let b = convert(second).resolve(current);
    let alpha = a.a * w1 + b.a * w2;
    let premultiplied = |c: Rgba| -> [f32; 3] {
        let linear = [srgb_decode(c.r), srgb_decode(c.g), srgb_decode(c.b)];
        match space.as_str() {
            "srgb" => [c.r, c.g, c.b],
            "srgb-linear" => linear,
            _ => linear_to_oklab(linear),
        }
        .map(|channel| channel * c.a)
    };
    let (ma, mb) = (premultiplied(a), premultiplied(b));
    let mixed: [f32; 3] = std::array::from_fn(|i| {
        if alpha > 0.0 {
            (ma[i] * w1 + mb[i] * w2) / alpha
        } else {
            0.0
        }
    });
    let out_alpha = alpha * alpha_scale;
    Ok(match space.as_str() {
        "srgb" => Rgba {
            r: mixed[0].clamp(0.0, 1.0),
            g: mixed[1].clamp(0.0, 1.0),
            b: mixed[2].clamp(0.0, 1.0),
            a: out_alpha,
            modern: None,
        },
        "srgb-linear" => from_linear(mixed, out_alpha),
        _ => from_linear(oklab_to_linear(mixed[0], mixed[1], mixed[2]), out_alpha),
    })
}

fn system_color(name: &str, dark: bool) -> Option<Rgba> {
    let name = name.to_ascii_lowercase();
    if dark {
        let dark = match name.as_str() {
            "canvas" => Some(Rgba::rgb8(18, 18, 18)),
            "field" => Some(Rgba::rgb8(59, 59, 59)),
            "canvastext" | "fieldtext" | "buttontext" | "highlighttext" | "selecteditemtext"
            | "marktext" => Some(Rgba::rgb8(255, 255, 255)),
            "buttonface" | "buttonborder" => Some(Rgba::rgb8(107, 107, 107)),
            "graytext" => Some(Rgba::rgb8(128, 128, 128)),
            "linktext" => Some(Rgba::rgb8(158, 158, 255)),
            "visitedtext" => Some(Rgba::rgb8(208, 173, 240)),
            "activetext" => Some(Rgba::rgb8(255, 158, 158)),
            "accentcolor" => Some(Rgba::rgb8(153, 200, 255)),
            "accentcolortext" => Some(Rgba::rgb8(0, 0, 0)),
            _ => None,
        };
        if dark.is_some() {
            return dark;
        }
    }
    Some(match name.as_str() {
        "canvas" | "field" => Rgba::rgb8(255, 255, 255),
        "canvastext" | "fieldtext" | "buttontext" => Rgba::rgb8(0, 0, 0),
        "buttonface" => Rgba::rgb8(239, 239, 239),
        "buttonborder" => Rgba::rgb8(0, 0, 0),
        "threedface" => Rgba::rgb8(192, 192, 192),
        "graytext" => Rgba::rgb8(128, 128, 128),
        "linktext" => Rgba::rgb8(0, 0, 238),
        "visitedtext" => Rgba::rgb8(85, 26, 139),
        "activetext" => Rgba::rgb8(255, 0, 0),
        "highlight" => Rgba {
            a: 0.6,
            ..Rgba::rgb8(128, 188, 254)
        },
        "highlighttext" | "selecteditemtext" => Rgba::rgb8(0, 0, 0),
        "selecteditem" => Rgba::rgb8(179, 215, 255),
        "accentcolor" => Rgba::rgb8(0, 117, 255),
        "accentcolortext" => Rgba::rgb8(255, 255, 255),
        "mark" => Rgba::rgb8(255, 255, 0),
        "marktext" => Rgba::rgb8(0, 0, 0),
        _ => return None,
    })
}

pub fn color(value: &str, current: Rgba, dark: bool) -> Option<ColorValue> {
    let value = value.trim();
    if let Some(rgba) = system_color(value, dark) {
        return Some(ColorValue::Rgba(rgba));
    }
    if let Some(inner) = value
        .strip_prefix("light-dark(")
        .and_then(|rest| rest.strip_suffix(')'))
    {
        let [light, night] = split_top_level(inner, ',')[..] else {
            return None;
        };
        let light = color(light, current, dark)?;
        let night = color(night, current, dark)?;
        return Some(if dark { night } else { light });
    }
    whole(value, |input| {
        let state = input.state();
        if let Ok(Token::Function(name)) = input.next()
            && name.eq_ignore_ascii_case("color-mix")
        {
            return input
                .parse_nested_block(|inner| color_mix(inner, current))
                .map(ColorValue::Rgba);
        }
        input.reset(&state);
        Color::parse(input).map(convert).map_err(|_| fail())
    })
}

pub fn position(value: &str, units: &Units) -> Option<[Len; 2]> {
    let percent = |pct: f32| Len { px: 0.0, pct };
    let component = |word: &str| -> Option<(Len, Option<bool>)> {
        match word {
            "left" => Some((percent(0.0), Some(true))),
            "right" => Some((percent(100.0), Some(true))),
            "top" => Some((percent(0.0), Some(false))),
            "bottom" => Some((percent(100.0), Some(false))),
            "center" => Some((percent(50.0), None)),
            _ => length(word, units).map(|len| (len, None)),
        }
    };
    match split_top_level(value, ' ').as_slice() {
        [only] => {
            let (len, horizontal) = component(only)?;
            Some(if horizontal == Some(false) {
                [percent(50.0), len]
            } else {
                [len, percent(50.0)]
            })
        }
        [first, second] => {
            let (a, a_axis) = component(first)?;
            let (b, b_axis) = component(second)?;
            match (a_axis, b_axis) {
                (Some(false), Some(false)) | (Some(true), Some(true)) => None,
                (Some(false), _) | (_, Some(true)) => Some([b, a]),
                _ => Some([a, b]),
            }
        }
        _ => None,
    }
}

pub fn to_oklab(color: Rgba) -> [f32; 3] {
    match color.modern {
        Some(Modern {
            prefix: "oklab(",
            channels,
        }) => channels,
        Some(Modern {
            prefix: "oklch(",
            channels: [l, c, h],
        }) => {
            let (sin, cos) = h.to_radians().sin_cos();
            [l, c * cos, c * sin]
        }
        _ => linear_to_oklab([color.r, color.g, color.b].map(srgb_decode)),
    }
}

pub fn from_oklab(lab: [f32; 3], alpha: f32) -> Rgba {
    Rgba {
        modern: Some(Modern {
            prefix: "oklab(",
            channels: lab,
        }),
        ..from_linear(oklab_to_linear(lab[0], lab[1], lab[2]), alpha)
    }
}
