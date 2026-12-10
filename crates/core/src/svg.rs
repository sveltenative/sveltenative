use std::rc::Rc;

use crate::values::{self, ColorValue, Len, Rgba, Units};

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Fallback {
    None,
    Color(ColorValue),
}

#[derive(Debug, Clone, PartialEq)]
pub enum SvgPaint {
    None,
    Color(ColorValue),
    Url(Rc<str>, Option<Fallback>),
}

#[derive(Debug, Clone, PartialEq)]
pub struct Svg {
    pub fill: SvgPaint,
    pub fill_opacity: f32,
    pub fill_rule: u8,
    pub stroke: SvgPaint,
    pub stroke_width: Len,
    pub stroke_opacity: f32,
    pub linecap: u8,
    pub linejoin: u8,
    pub miterlimit: f32,
    pub dasharray: Vec<Len>,
    pub dashoffset: Len,
    pub non_scaling_stroke: bool,
    pub stop_color: ColorValue,
    pub stop_opacity: f32,
    pub transform_box: u8,
}

impl Default for Svg {
    fn default() -> Self {
        Self {
            fill: SvgPaint::Color(ColorValue::Rgba(Rgba::BLACK)),
            fill_opacity: 1.0,
            fill_rule: 0,
            stroke: SvgPaint::None,
            stroke_width: Len::px(1.0),
            stroke_opacity: 1.0,
            linecap: 0,
            linejoin: 0,
            miterlimit: 4.0,
            dasharray: Vec::new(),
            dashoffset: Len::ZERO,
            non_scaling_stroke: false,
            stop_color: ColorValue::Rgba(Rgba::BLACK),
            stop_opacity: 1.0,
            transform_box: 0,
        }
    }
}

impl Svg {
    pub fn inherited(parent: &Rc<Self>) -> Rc<Self> {
        let initial = Self::default();
        if parent.non_scaling_stroke == initial.non_scaling_stroke
            && parent.stop_color == initial.stop_color
            && parent.stop_opacity == initial.stop_opacity
            && parent.transform_box == initial.transform_box
        {
            return parent.clone();
        }
        Rc::new(Self {
            non_scaling_stroke: initial.non_scaling_stroke,
            stop_color: initial.stop_color,
            stop_opacity: initial.stop_opacity,
            transform_box: initial.transform_box,
            ..(**parent).clone()
        })
    }
}

pub const FILL_RULES: [&str; 2] = ["nonzero", "evenodd"];
pub const LINECAPS: [&str; 3] = ["butt", "round", "square"];
pub const LINEJOINS: [&str; 3] = ["miter", "round", "bevel"];
pub const TRANSFORM_BOXES: [&str; 5] = [
    "view-box",
    "fill-box",
    "stroke-box",
    "content-box",
    "border-box",
];

pub const INHERITED: [&str; 11] = [
    "fill",
    "fill-opacity",
    "fill-rule",
    "stroke",
    "stroke-width",
    "stroke-opacity",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-miterlimit",
    "stroke-dasharray",
    "stroke-dashoffset",
];

pub const PRESENTATION: [&str; 18] = [
    "fill",
    "fill-opacity",
    "fill-rule",
    "stroke",
    "stroke-width",
    "stroke-opacity",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-miterlimit",
    "stroke-dasharray",
    "stroke-dashoffset",
    "vector-effect",
    "stop-color",
    "stop-opacity",
    "opacity",
    "color",
    "display",
    "visibility",
];

pub fn is_longhand(name: &str) -> bool {
    INHERITED.contains(&name)
        || matches!(
            name,
            "vector-effect" | "stop-color" | "stop-opacity" | "transform-box"
        )
}

fn keyword(list: &[&str], value: &str) -> Option<u8> {
    list.iter()
        .position(|word| word.eq_ignore_ascii_case(value))
        .and_then(|index| u8::try_from(index).ok())
}

fn fraction(value: &str, units: &Units) -> Option<f32> {
    let value = match values::number_or_length(value, units)? {
        Ok(number) => number,
        Err(len) if len.px == 0.0 => len.pct / 100.0,
        Err(_) => return None,
    };
    Some(value.clamp(0.0, 1.0))
}

fn length(value: &str, units: &Units) -> Option<Len> {
    match values::number_or_length(value, units)? {
        Ok(number) => Some(Len::px(number)),
        Err(len) => Some(len),
    }
}

fn paint(value: &str, dark: bool) -> Option<SvgPaint> {
    if value.eq_ignore_ascii_case("none") {
        return Some(SvgPaint::None);
    }
    if value.len() > 4 && value[..4].eq_ignore_ascii_case("url(") {
        let close = value.find(')')?;
        let url = value[4..close].trim().trim_matches(['"', '\'']);
        let rest = value[close + 1..].trim();
        let fallback = match rest {
            "" => None,
            _ if rest.eq_ignore_ascii_case("none") => Some(Fallback::None),
            _ => Some(Fallback::Color(values::color(rest, Rgba::BLACK, dark)?)),
        };
        return Some(SvgPaint::Url(Rc::from(url), fallback));
    }
    values::color(value, Rgba::BLACK, dark).map(SvgPaint::Color)
}

fn dashes(value: &str, units: &Units) -> Option<Vec<Len>> {
    if value.eq_ignore_ascii_case("none") {
        return Some(Vec::new());
    }
    value
        .split([',', ' ', '\t', '\n'])
        .filter(|part| !part.is_empty())
        .map(|part| length(part, units).filter(|len| len.px >= 0.0 && len.pct >= 0.0))
        .collect()
}

pub fn set(svg: &mut Svg, name: &str, value: &str, units: &Units, dark: bool) -> bool {
    match name {
        "fill" => paint(value, dark).map(|paint| svg.fill = paint).is_some(),
        "stroke" => paint(value, dark).map(|paint| svg.stroke = paint).is_some(),
        "fill-opacity" => fraction(value, units)
            .map(|v| svg.fill_opacity = v)
            .is_some(),
        "stroke-opacity" => fraction(value, units)
            .map(|v| svg.stroke_opacity = v)
            .is_some(),
        "stop-opacity" => fraction(value, units)
            .map(|v| svg.stop_opacity = v)
            .is_some(),
        "fill-rule" => keyword(&FILL_RULES, value)
            .map(|v| svg.fill_rule = v)
            .is_some(),
        "stroke-linecap" => keyword(&LINECAPS, value).map(|v| svg.linecap = v).is_some(),
        "stroke-linejoin" => keyword(&LINEJOINS, value)
            .map(|v| svg.linejoin = v)
            .is_some(),
        "stroke-width" => length(value, units)
            .filter(|len| len.px >= 0.0 && len.pct >= 0.0)
            .map(|v| svg.stroke_width = v)
            .is_some(),
        "stroke-dashoffset" => length(value, units).map(|v| svg.dashoffset = v).is_some(),
        "stroke-miterlimit" => values::number(value, units)
            .filter(|v| *v >= 1.0)
            .map(|v| svg.miterlimit = v)
            .is_some(),
        "stroke-dasharray" => dashes(value, units).map(|v| svg.dasharray = v).is_some(),
        "vector-effect" => keyword(&["none", "non-scaling-stroke"], value)
            .map(|v| svg.non_scaling_stroke = v == 1)
            .is_some(),
        "stop-color" => values::color(value, Rgba::BLACK, dark)
            .map(|v| svg.stop_color = v)
            .is_some(),
        "transform-box" => keyword(&TRANSFORM_BOXES, value)
            .map(|v| svg.transform_box = v)
            .is_some(),
        _ => false,
    }
}

pub fn copy(svg: &mut Svg, name: &str, from: &Svg) {
    match name {
        "fill" => svg.fill = from.fill.clone(),
        "stroke" => svg.stroke = from.stroke.clone(),
        "fill-opacity" => svg.fill_opacity = from.fill_opacity,
        "stroke-opacity" => svg.stroke_opacity = from.stroke_opacity,
        "stop-opacity" => svg.stop_opacity = from.stop_opacity,
        "fill-rule" => svg.fill_rule = from.fill_rule,
        "stroke-linecap" => svg.linecap = from.linecap,
        "stroke-linejoin" => svg.linejoin = from.linejoin,
        "stroke-width" => svg.stroke_width = from.stroke_width,
        "stroke-dashoffset" => svg.dashoffset = from.dashoffset,
        "stroke-miterlimit" => svg.miterlimit = from.miterlimit,
        "stroke-dasharray" => svg.dasharray = from.dasharray.clone(),
        "vector-effect" => svg.non_scaling_stroke = from.non_scaling_stroke,
        "stop-color" => svg.stop_color = from.stop_color,
        "transform-box" => svg.transform_box = from.transform_box,
        _ => {}
    }
}

pub fn paint_css(paint: &SvgPaint, current: Rgba) -> String {
    match paint {
        SvgPaint::None => "none".to_owned(),
        SvgPaint::Color(color) => color.resolve(current).to_css(),
        SvgPaint::Url(url, fallback) => {
            let url = format!("url(\"{url}\")");
            match fallback {
                None => url,
                Some(Fallback::None) => format!("{url} none"),
                Some(Fallback::Color(color)) => {
                    format!("{url} {}", color.resolve(current).to_css())
                }
            }
        }
    }
}

pub fn css_value(svg: &Svg, name: &str, current: Rgba) -> Option<String> {
    let number = values::serialize_number;
    Some(match name {
        "fill" => paint_css(&svg.fill, current),
        "stroke" => paint_css(&svg.stroke, current),
        "fill-opacity" => number(svg.fill_opacity),
        "stroke-opacity" => number(svg.stroke_opacity),
        "stop-opacity" => number(svg.stop_opacity),
        "fill-rule" => FILL_RULES[usize::from(svg.fill_rule)].to_owned(),
        "stroke-linecap" => LINECAPS[usize::from(svg.linecap)].to_owned(),
        "stroke-linejoin" => LINEJOINS[usize::from(svg.linejoin)].to_owned(),
        "stroke-width" => svg.stroke_width.css(),
        "stroke-dashoffset" => svg.dashoffset.css(),
        "stroke-miterlimit" => number(svg.miterlimit),
        "stroke-dasharray" if svg.dasharray.is_empty() => "none".to_owned(),
        "stroke-dasharray" => svg
            .dasharray
            .iter()
            .map(|len| len.css())
            .collect::<Vec<String>>()
            .join(", "),
        "vector-effect" => if svg.non_scaling_stroke {
            "non-scaling-stroke"
        } else {
            "none"
        }
        .to_owned(),
        "stop-color" => svg.stop_color.resolve(current).to_css(),
        "transform-box" => TRANSFORM_BOXES[usize::from(svg.transform_box)].to_owned(),
        _ => return None,
    })
}

pub fn transform_attribute(value: &str) -> Option<String> {
    let transform: svgtypes::Transform = value.parse().ok()?;
    let parts = [
        transform.a,
        transform.b,
        transform.c,
        transform.d,
        transform.e,
        transform.f,
    ];
    if parts.iter().any(|part| !part.is_finite()) {
        return None;
    }
    Some(format!(
        "matrix({})",
        parts.map(|part| part.to_string()).join(", ")
    ))
}

pub fn view_box(value: &str) -> Option<[f32; 4]> {
    let parts: Vec<f32> = value
        .split([',', ' ', '\t', '\n'])
        .filter(|part| !part.is_empty())
        .map(str::parse)
        .collect::<Result<_, _>>()
        .ok()?;
    let [x, y, width, height] = parts[..] else {
        return None;
    };
    (width > 0.0 && height > 0.0).then_some([x, y, width, height])
}
