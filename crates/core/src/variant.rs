use std::rc::Rc;

const KERNING: [&str; 3] = ["auto", "normal", "none"];
const LIGATURES: [&str; 4] = ["common", "discretionary", "historical", "contextual"];
pub const CAPS: [&str; 7] = [
    "normal",
    "small-caps",
    "all-small-caps",
    "petite-caps",
    "all-petite-caps",
    "unicase",
    "titling-caps",
];
const FORMS: [&str; 7] = [
    "",
    "jis78",
    "jis83",
    "jis90",
    "jis04",
    "simplified",
    "traditional",
];
const FORM_TAGS: [&str; 7] = ["", "jp78", "jp83", "jp90", "jp04", "smpl", "trad"];
const WIDTHS: [&str; 3] = ["", "full-width", "proportional-width"];
const POSITIONS: [&str; 3] = ["normal", "sub", "super"];
const EMOJI: [&str; 4] = ["normal", "text", "emoji", "unicode"];
const SYNTHESIS: [&str; 3] = ["weight", "style", "small-caps"];
const ALTERNATES: [&str; 7] = [
    "stylistic",
    "historical-forms",
    "swash",
    "ornaments",
    "annotation",
    "styleset",
    "character-variant",
];

pub const LONGHANDS: [&str; 13] = [
    "font-kerning",
    "font-variant-ligatures",
    "font-variant-caps",
    "font-variant-east-asian",
    "font-variant-position",
    "font-variant-alternates",
    "font-variant-emoji",
    "font-synthesis-weight",
    "font-synthesis-style",
    "font-synthesis-small-caps",
    "font-language-override",
    "font-size-adjust",
    "font-palette",
];

pub const VARIANT: [&str; 7] = [
    "font-variant-ligatures",
    "font-variant-caps",
    "font-variant-alternates",
    "font-variant-numeric",
    "font-variant-east-asian",
    "font-variant-position",
    "font-variant-emoji",
];

#[derive(Clone, Debug, PartialEq, Default)]
pub struct Alternate {
    pub kind: u8,
    pub names: Vec<Rc<str>>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum SizeAdjust {
    None,
    Number(u8, f32),
    FromFont(u8),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Variant {
    kerning: u8,
    ligatures: [u8; 4],
    pub caps: u8,
    form: u8,
    width: u8,
    ruby: bool,
    pub position: u8,
    pub alternates: Rc<[Alternate]>,
    pub emoji: u8,
    synthesis: u8,
    pub language: Option<Rc<str>>,
    pub size_adjust: SizeAdjust,
    pub family_features: Rc<str>,
    pub palette: crate::palette::Palette,
}

pub type FeatureValues =
    rustc_hash::FxHashMap<String, rustc_hash::FxHashMap<(u8, String), Vec<u32>>>;

impl Default for Variant {
    fn default() -> Self {
        Self {
            kerning: 0,
            ligatures: [0; 4],
            caps: 0,
            form: 0,
            width: 0,
            ruby: false,
            position: 0,
            alternates: Rc::from([]),
            emoji: 0,
            synthesis: 0,
            language: None,
            size_adjust: SizeAdjust::None,
            family_features: Rc::from(""),
            palette: crate::palette::Palette::Normal,
        }
    }
}

pub fn is_longhand(name: &str) -> bool {
    LONGHANDS.contains(&name)
}

fn index(list: &[&str], value: &str) -> Option<u8> {
    list.iter()
        .position(|item| !item.is_empty() && item.eq_ignore_ascii_case(value))
        .map(|at| at as u8)
}

fn ligatures(value: &str) -> Option<[u8; 4]> {
    if value.eq_ignore_ascii_case("normal") {
        return Some([0; 4]);
    }
    if value.eq_ignore_ascii_case("none") {
        return Some([2; 4]);
    }
    let mut states = [0; 4];
    for word in value.split_ascii_whitespace() {
        let word = word.to_ascii_lowercase();
        let (off, rest) = match word.strip_prefix("no-") {
            Some(rest) => (true, rest),
            None => (false, word.as_str()),
        };
        let slot = LIGATURES.iter().position(|name| {
            rest == *name || rest.strip_suffix("-ligatures") == Some(*name) && *name != "contextual"
        })?;
        if states[slot] != 0 {
            return None;
        }
        states[slot] = if off { 2 } else { 1 };
    }
    Some(states)
}

fn east_asian(value: &str) -> Option<(u8, u8, bool)> {
    if value.eq_ignore_ascii_case("normal") {
        return Some((0, 0, false));
    }
    let (mut form, mut width, mut ruby) = (0, 0, false);
    for word in value.split_ascii_whitespace() {
        if let Some(found) = index(&FORMS, word) {
            if form != 0 {
                return None;
            }
            form = found;
        } else if let Some(found) = index(&WIDTHS, word) {
            if width != 0 {
                return None;
            }
            width = found;
        } else if word.eq_ignore_ascii_case("ruby") && !ruby {
            ruby = true;
        } else {
            return None;
        }
    }
    Some((form, width, ruby))
}

fn ident(text: &str) -> Option<Rc<str>> {
    let text = text.trim();
    let mut chars = text.chars();
    let first = chars.next()?;
    let starts = first.is_alphabetic() || first == '_' || first == '-' && text.len() > 1;
    (starts
        && text
            .chars()
            .all(|ch| ch.is_alphanumeric() || ch == '-' || ch == '_'))
    .then(|| Rc::from(text))
}

fn alternates(value: &str) -> Option<Vec<Alternate>> {
    if value.eq_ignore_ascii_case("normal") {
        return Some(Vec::new());
    }
    let mut found: Vec<Alternate> = Vec::new();
    let mut rest = value.trim();
    while !rest.is_empty() {
        let end = rest
            .find(|ch: char| ch.is_ascii_whitespace() || ch == '(')
            .unwrap_or(rest.len());
        let name = rest[..end].to_ascii_lowercase();
        let kind = ALTERNATES.iter().position(|known| *known == name)? as u8;
        rest = &rest[end..];
        let mut names = Vec::new();
        if kind == 1 {
            if rest.starts_with('(') {
                return None;
            }
        } else {
            let inner = rest.strip_prefix('(')?;
            let close = inner.find(')')?;
            for item in inner[..close].split(',') {
                names.push(ident(item)?);
            }
            if kind < 5 && names.len() != 1 {
                return None;
            }
            rest = &inner[close + 1..];
        }
        if found.iter().any(|alternate| alternate.kind == kind) {
            return None;
        }
        found.push(Alternate { kind, names });
        rest = rest.trim_start();
    }
    found.sort_by_key(|alternate| alternate.kind);
    Some(found)
}

fn size_adjust(value: &str) -> Option<SizeAdjust> {
    let words: Vec<&str> = value.split_ascii_whitespace().collect();
    let (metric, rest) = match words.as_slice() {
        [single] if single.eq_ignore_ascii_case("none") => return Some(SizeAdjust::None),
        [single] => (0, *single),
        [metric, rest] => (
            [
                "ex-height",
                "cap-height",
                "ch-width",
                "ic-width",
                "ic-height",
            ]
            .iter()
            .position(|known| known.eq_ignore_ascii_case(metric))? as u8,
            *rest,
        ),
        _ => return None,
    };
    if rest.eq_ignore_ascii_case("from-font") {
        return Some(SizeAdjust::FromFont(metric));
    }
    let number = rest
        .parse::<f32>()
        .ok()
        .filter(|n| *n >= 0.0 && n.is_finite())?;
    Some(SizeAdjust::Number(metric, number))
}

pub fn set(variant: &mut Variant, name: &str, value: &str) -> bool {
    let value = value.trim();
    let synthesis = |variant: &mut Variant, bit: u8| match value.to_ascii_lowercase().as_str() {
        "auto" => {
            variant.synthesis &= !bit;
            true
        }
        "none" => {
            variant.synthesis |= bit;
            true
        }
        _ => false,
    };
    match name {
        "font-kerning" => index(&KERNING, value)
            .map(|at| variant.kerning = at)
            .is_some(),
        "font-variant-ligatures" => ligatures(value)
            .map(|states| variant.ligatures = states)
            .is_some(),
        "font-variant-caps" => index(&CAPS, value).map(|at| variant.caps = at).is_some(),
        "font-variant-east-asian" => east_asian(value)
            .map(|(form, width, ruby)| {
                variant.form = form;
                variant.width = width;
                variant.ruby = ruby;
            })
            .is_some(),
        "font-variant-position" => index(&POSITIONS, value)
            .map(|at| variant.position = at)
            .is_some(),
        "font-variant-alternates" => alternates(value)
            .map(|list| variant.alternates = Rc::from(list))
            .is_some(),
        "font-variant-emoji" => index(&EMOJI, value).map(|at| variant.emoji = at).is_some(),
        "font-synthesis-weight" => synthesis(variant, 1),
        "font-synthesis-style" => synthesis(variant, 2),
        "font-synthesis-small-caps" => synthesis(variant, 4),
        "font-language-override" => {
            if value.eq_ignore_ascii_case("normal") {
                variant.language = None;
                return true;
            }
            let Some(quote) = value.chars().next().filter(|&ch| ch == '"' || ch == '\'') else {
                return false;
            };
            let Some(inner) = value[1..].strip_suffix(quote) else {
                return false;
            };
            if inner.is_empty() || inner.chars().count() > 4 || !inner.is_ascii() {
                return false;
            }
            variant.language = Some(Rc::from(inner));
            true
        }
        "font-size-adjust" => size_adjust(value)
            .map(|adjust| variant.size_adjust = adjust)
            .is_some(),
        "font-palette" => crate::palette::parse(value)
            .map(|palette| variant.palette = palette)
            .is_some(),
        _ => false,
    }
}

pub fn copy(variant: &mut Variant, name: &str, from: &Variant) {
    match name {
        "font-kerning" => variant.kerning = from.kerning,
        "font-variant-ligatures" => variant.ligatures = from.ligatures,
        "font-variant-caps" => variant.caps = from.caps,
        "font-variant-east-asian" => {
            variant.form = from.form;
            variant.width = from.width;
            variant.ruby = from.ruby;
        }
        "font-variant-position" => variant.position = from.position,
        "font-variant-alternates" => variant.alternates = from.alternates.clone(),
        "font-variant-emoji" => variant.emoji = from.emoji,
        "font-synthesis-weight" => variant.synthesis = variant.synthesis & !1 | from.synthesis & 1,
        "font-synthesis-style" => variant.synthesis = variant.synthesis & !2 | from.synthesis & 2,
        "font-synthesis-small-caps" => {
            variant.synthesis = variant.synthesis & !4 | from.synthesis & 4;
        }
        "font-language-override" => variant.language = from.language.clone(),
        "font-size-adjust" => variant.size_adjust = from.size_adjust,
        "font-palette" => variant.palette = from.palette.clone(),
        _ => {}
    }
}

fn serialize_alternates(list: &[Alternate]) -> String {
    if list.is_empty() {
        return "normal".to_owned();
    }
    list.iter()
        .map(|alternate| {
            let name = ALTERNATES[usize::from(alternate.kind)];
            if alternate.names.is_empty() {
                name.to_owned()
            } else {
                let names: Vec<&str> = alternate.names.iter().map(|name| &**name).collect();
                format!("{name}({})", names.join(", "))
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn css_value(variant: &Variant, name: &str, adjusted: Option<f32>) -> Option<String> {
    let synthesis = |bit: u8| {
        if variant.synthesis & bit == 0 {
            "auto"
        } else {
            "none"
        }
    };
    Some(match name {
        "font-kerning" => KERNING[usize::from(variant.kerning)].to_owned(),
        "font-variant-ligatures" => match variant.ligatures {
            [0, 0, 0, 0] => "normal".to_owned(),
            [2, 2, 2, 2] => "none".to_owned(),
            states => states
                .iter()
                .zip(LIGATURES)
                .filter(|(state, _)| **state != 0)
                .map(|(state, name)| {
                    let word = if name == "contextual" {
                        name.to_owned()
                    } else {
                        format!("{name}-ligatures")
                    };
                    if *state == 2 {
                        format!("no-{word}")
                    } else {
                        word
                    }
                })
                .collect::<Vec<_>>()
                .join(" "),
        },
        "font-variant-caps" => CAPS[usize::from(variant.caps)].to_owned(),
        "font-variant-east-asian" => {
            let mut parts = Vec::new();
            if variant.form != 0 {
                parts.push(FORMS[usize::from(variant.form)]);
            }
            if variant.width != 0 {
                parts.push(WIDTHS[usize::from(variant.width)]);
            }
            if variant.ruby {
                parts.push("ruby");
            }
            if parts.is_empty() {
                "normal".to_owned()
            } else {
                parts.join(" ")
            }
        }
        "font-variant-position" => POSITIONS[usize::from(variant.position)].to_owned(),
        "font-variant-alternates" => serialize_alternates(&variant.alternates),
        "font-variant-emoji" => EMOJI[usize::from(variant.emoji)].to_owned(),
        "font-synthesis-weight" => synthesis(1).to_owned(),
        "font-synthesis-style" => synthesis(2).to_owned(),
        "font-synthesis-small-caps" => synthesis(4).to_owned(),
        "font-synthesis" => {
            let on: Vec<&str> = SYNTHESIS
                .iter()
                .enumerate()
                .filter(|(bit, _)| variant.synthesis & (1 << bit) == 0)
                .map(|(_, name)| *name)
                .collect();
            if on.is_empty() {
                "none".to_owned()
            } else {
                on.join(" ")
            }
        }
        "font-palette" => crate::palette::serialize(&variant.palette, true),
        "font-language-override" => variant
            .language
            .as_ref()
            .map_or_else(|| "normal".to_owned(), |tag| format!("\"{tag}\"")),
        "font-size-adjust" => {
            let (metric, number) = match variant.size_adjust {
                SizeAdjust::None => return Some("none".to_owned()),
                SizeAdjust::Number(metric, number) => (metric, number),
                SizeAdjust::FromFont(metric) => (metric, adjusted?),
            };
            let number = crate::values::serialize_number(number);
            match metric {
                0 => number,
                _ => format!(
                    "{} {number}",
                    ["", "cap-height", "ch-width", "ic-width", "ic-height"][usize::from(metric)]
                ),
            }
        }
        _ => return None,
    })
}

pub fn expand(name: &str, value: &str) -> Option<Vec<(String, String)>> {
    let value = value.trim();
    let wide = matches!(
        value.to_ascii_lowercase().as_str(),
        "inherit" | "initial" | "unset" | "revert" | "revert-layer"
    );
    match name {
        "font-synthesis" => {
            let longhands = [
                "font-synthesis-weight",
                "font-synthesis-style",
                "font-synthesis-small-caps",
            ];
            if wide {
                return Some(
                    longhands
                        .map(|name| (name.to_owned(), value.to_owned()))
                        .to_vec(),
                );
            }
            let mut on = [false; 3];
            if !value.eq_ignore_ascii_case("none") {
                for word in value.split_ascii_whitespace() {
                    let slot = SYNTHESIS
                        .iter()
                        .position(|known| known.eq_ignore_ascii_case(word))?;
                    if on[slot] {
                        return None;
                    }
                    on[slot] = true;
                }
            }
            Some(
                longhands
                    .iter()
                    .zip(on)
                    .map(|(name, on)| {
                        (
                            (*name).to_owned(),
                            if on { "auto" } else { "none" }.to_owned(),
                        )
                    })
                    .collect(),
            )
        }
        "font-variant" => {
            if wide {
                return Some(
                    VARIANT
                        .map(|name| (name.to_owned(), value.to_owned()))
                        .to_vec(),
                );
            }
            let mut slots: [Vec<&str>; 7] = Default::default();
            if value.eq_ignore_ascii_case("none") {
                slots[0].push("none");
            } else if !value.eq_ignore_ascii_case("normal") {
                let mut rest = value;
                while !rest.is_empty() {
                    let end = match rest.find('(') {
                        Some(open) if !rest[..open].contains(char::is_whitespace) => {
                            rest[open..].find(')')? + open + 1
                        }
                        _ => rest.find(char::is_whitespace).unwrap_or(rest.len()),
                    };
                    let word = &rest[..end];
                    let slot = (0..7).find(|&slot| {
                        let probe = |text: &str| {
                            let mut scratch = Variant::default();
                            match VARIANT[slot] {
                                "font-variant-numeric" => {
                                    crate::style::numeric_bits(text).is_some()
                                }
                                longhand => set(&mut scratch, longhand, text),
                            }
                        };
                        !matches!(word.to_ascii_lowercase().as_str(), "normal" | "none")
                            && probe(word)
                    })?;
                    slots[slot].push(word);
                    rest = rest[end..].trim_start();
                }
            }
            let mut out = Vec::new();
            for (slot, words) in slots.iter().enumerate() {
                let joined = if words.is_empty() {
                    "normal".to_owned()
                } else {
                    words.join(" ")
                };
                if !words.is_empty() {
                    let mut scratch = Variant::default();
                    let valid = match VARIANT[slot] {
                        "font-variant-numeric" => crate::style::numeric_bits(&joined).is_some(),
                        longhand => set(&mut scratch, longhand, &joined),
                    };
                    if !valid {
                        return None;
                    }
                }
                out.push((VARIANT[slot].to_owned(), joined));
            }
            Some(out)
        }
        _ => None,
    }
}

pub fn shorthand(name: &str, read: &dyn Fn(&str) -> Option<String>) -> Option<Option<String>> {
    match name {
        "font-synthesis" => Some(Some({
            let on: Vec<&str> = [
                "font-synthesis-weight",
                "font-synthesis-style",
                "font-synthesis-small-caps",
            ]
            .iter()
            .zip(SYNTHESIS)
            .filter(|(longhand, _)| read(longhand).as_deref() == Some("auto"))
            .map(|(_, name)| name)
            .collect();
            if on.is_empty() {
                "none".to_owned()
            } else {
                on.join(" ")
            }
        })),
        "font-variant" => {
            let mut values = Vec::new();
            for longhand in VARIANT {
                let Some(value) = read(longhand) else {
                    return Some(None);
                };
                values.push(value);
            }
            let ligatures_none = values[0] == "none";
            let rest: Vec<&String> = values
                .iter()
                .skip(1)
                .filter(|value| *value != "normal")
                .collect();
            Some(Some(if ligatures_none {
                if rest.is_empty() {
                    "none".to_owned()
                } else {
                    String::new()
                }
            } else {
                let parts: Vec<&str> = values
                    .iter()
                    .filter(|value| *value != "normal")
                    .map(String::as_str)
                    .collect();
                if parts.is_empty() {
                    "normal".to_owned()
                } else {
                    parts.join(" ")
                }
            }))
        }
        _ => None,
    }
}

pub const SMCP: u8 = 1;
pub const C2SC: u8 = 2;
pub const PCAP: u8 = 4;
pub const C2PC: u8 = 8;
pub const UNIC: u8 = 16;
pub const TITL: u8 = 32;
pub fn small_caps_size(size: f32) -> f32 {
    let scale = crate::device::scale();
    (size * scale * 0.7).round() / scale
}

pub fn caps_features(caps: u8) -> &'static [&'static str] {
    match caps {
        1 => &["smcp"],
        2 => &["c2sc", "smcp"],
        3 => &["pcap"],
        4 => &["c2pc", "pcap"],
        5 => &["unic"],
        6 => &["titl"],
        _ => &[],
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct CapsRun {
    pub upper: bool,
    pub lower: bool,
    pub synthetic: bool,
    pub caps: u8,
}

impl CapsRun {
    fn bits(self) -> u16 {
        u16::from(self.upper)
            | u16::from(self.lower) << 1
            | u16::from(self.synthetic) << 2
            | u16::from(self.caps) << 3
    }
}

pub fn plan(caps: u8, allowed: bool, support: u8) -> Option<[CapsRun; 2]> {
    let has = |bits: u8| support & bits == bits;
    let (full, fallback, lower_to, upper_to) = match caps {
        1 => (has(SMCP), false, true, false),
        2 => (has(SMCP | C2SC), false, true, true),
        3 => (has(PCAP), has(SMCP), true, false),
        4 => (has(PCAP | C2PC), has(SMCP | C2SC), true, true),
        5 => (has(UNIC), has(SMCP), false, true),
        _ => return None,
    };
    if full {
        return None;
    }
    let fallback_caps = |same_case: bool| match caps {
        4 => 2,
        3 => 1,
        5 if same_case => 1,
        _ => 0,
    };
    let run = |same_case: bool| CapsRun {
        upper: allowed && !same_case && !fallback && lower_to,
        lower: allowed && same_case && fallback && caps == 5,
        synthetic: allowed && !fallback && if same_case { upper_to } else { lower_to },
        caps: if fallback {
            fallback_caps(same_case)
        } else {
            0
        },
    };
    Some([run(false), run(true)])
}

pub fn plan_bits(caps: u8, allowed: bool, support: u8) -> u16 {
    plan(caps, allowed, support).map_or(0, |[changes, same]| {
        1 | changes.bits() << 1 | same.bits() << 7
    })
}

pub fn synthesize(text: &str, caps: u8, allowed: bool, support: u8) -> Vec<(String, bool)> {
    let Some(plan) = plan(caps, allowed, support) else {
        return vec![(text.to_owned(), false)];
    };
    caps_segments(text)
        .into_iter()
        .map(|(start, end, same)| {
            let run = plan[usize::from(same)];
            let part = &text[start..end];
            let mapped = if run.upper {
                part.to_uppercase()
            } else if run.lower {
                part.to_lowercase()
            } else {
                part.to_owned()
            };
            (mapped, run.synthetic)
        })
        .collect()
}

pub fn changes_when_uppercased(ch: char) -> bool {
    let mut upper = ch.to_uppercase();
    !(upper.next() == Some(ch) && upper.next().is_none())
}

pub fn caps_segments(text: &str) -> Vec<(usize, usize, bool)> {
    let mut out: Vec<(usize, usize, bool)> = Vec::new();
    let mut current: Option<bool> = None;
    for (at, ch) in text.char_indices() {
        if !is_combining(ch) {
            current = Some(!changes_when_uppercased(ch));
        }
        let same = current.unwrap_or(true);
        match out.last_mut() {
            Some(last) if last.2 == same => last.1 = at + ch.len_utf8(),
            _ => out.push((at, at + ch.len_utf8(), same)),
        }
    }
    out
}

fn is_combining(ch: char) -> bool {
    matches!(ch, '\u{300}'..='\u{36F}' | '\u{1AB0}'..='\u{1AFF}' | '\u{1DC0}'..='\u{1DFF}' | '\u{20D0}'..='\u{20FF}' | '\u{FE20}'..='\u{FE2F}')
}

pub const AHEM_ASPECTS: [f32; 5] = [0.8, 0.8, 1.0, 1.0, 1.0];

pub fn adjusted_size(size: f32, features: &str, aspects: &[f32; 5]) -> f32 {
    features
        .split(',')
        .find_map(|part| part.strip_prefix('@'))
        .and_then(|rest| rest.split_once(':'))
        .and_then(|(metric, number)| {
            let aspect = aspects.get(metric.parse::<usize>().ok()?)?;
            let number = number.parse::<f32>().ok()?;
            (*aspect > 0.0).then(|| size * number / aspect)
        })
        .unwrap_or(size)
}

impl Variant {
    pub fn family_directives(
        &self,
        family: &str,
        values: &FeatureValues,
        palettes: &crate::palette::Rules,
    ) -> String {
        let mut out = vec![self.resolve_alternates(family, values)];
        out.extend(crate::palette::directive(&self.palette, family, palettes));
        out.retain(|part| !part.is_empty());
        out.join(",")
    }

    fn resolve_alternates(&self, family: &str, values: &FeatureValues) -> String {
        let named = || {
            self.alternates
                .iter()
                .filter(|alternate| alternate.kind != 1)
        };
        if values.is_empty() || named().next().is_none() {
            return String::new();
        }
        let mut out = Vec::new();
        for family in family.split(',') {
            let family = family
                .trim_matches(|ch: char| ch.is_whitespace() || ch == '"' || ch == '\'')
                .to_lowercase();
            let Some(defined) = values.get(&family) else {
                continue;
            };
            let mut features = Vec::new();
            for kind in [0, 2, 3, 4, 5, 6] {
                for alternate in named().filter(|alternate| alternate.kind == kind) {
                    for name in &alternate.names {
                        let Some(numbers) = defined.get(&(kind, name.to_string())) else {
                            continue;
                        };
                        match kind {
                            0 => features.push(format!("salt={}", numbers[0])),
                            2 => {
                                features.push(format!("swsh={}", numbers[0]));
                                features.push(format!("cswh={}", numbers[0]));
                            }
                            3 => features.push(format!("ornm={}", numbers[0])),
                            4 => features.push(format!("nalt={}", numbers[0])),
                            5 => features.extend(
                                numbers
                                    .iter()
                                    .filter(|set| (1..=20).contains(*set))
                                    .map(|set| format!("ss{set:02}=1")),
                            ),
                            _ => {
                                if (1..=99).contains(&numbers[0]) {
                                    features.push(format!(
                                        "cv{:02}={}",
                                        numbers[0],
                                        numbers.get(1).copied().unwrap_or(1)
                                    ));
                                }
                            }
                        }
                    }
                }
            }
            if !features.is_empty() {
                out.push(format!("${family}:{}", features.join(";")));
            }
        }
        out.join(",")
    }

    pub fn adjust_directive(&self) -> Option<String> {
        match self.size_adjust {
            SizeAdjust::Number(metric, number) => Some(format!("@{metric}:{number}")),
            _ => None,
        }
    }

    pub fn caps_directive(&self) -> Option<String> {
        (self.caps != 0).then(|| {
            format!(
                "^{}{}",
                self.caps,
                if self.synthesizes(4) { "" } else { "!" }
            )
        })
    }

    pub fn features(&self, spaced: bool, out: &mut Vec<String>) {
        let mut push = |tag: &str, value: u32| out.push(format!("{tag}={value}"));
        if self.kerning == 2 {
            push("kern", 0);
        }
        let [common, discretionary, historical, contextual] = self.ligatures;
        if spaced || common == 2 {
            push("liga", 0);
            push("clig", 0);
        }
        if !spaced && discretionary == 1 {
            push("dlig", 1);
        }
        if !spaced && historical == 1 {
            push("hlig", 1);
        }
        if spaced || contextual == 2 {
            push("calt", 0);
        }
        if self.form != 0 {
            push(FORM_TAGS[usize::from(self.form)], 1);
        }
        match self.width {
            1 => push("fwid", 1),
            2 => push("pwid", 1),
            _ => {}
        }
        if self.ruby {
            push("ruby", 1);
        }
        if self.alternates.iter().any(|alternate| alternate.kind == 1) {
            push("hist", 1);
        }
    }

    pub fn position(&self) -> Option<&'static str> {
        match self.position {
            1 => Some("subs"),
            2 => Some("sups"),
            _ => None,
        }
    }

    pub fn presentation(&self) -> Option<&'static str> {
        match self.emoji {
            1 => Some("text"),
            2 => Some("emoji"),
            _ => None,
        }
    }

    pub fn synthesizes(&self, bit: u8) -> bool {
        self.synthesis & bit == 0
    }

    pub fn synthesis_directive(&self) -> Option<String> {
        (self.synthesis & 3 != 0).then(|| format!("~{}", self.synthesis & 3))
    }

    pub fn shaping_language(&self) -> Option<&'static str> {
        let tag: String = self.language.as_deref()?.chars().take(4).collect();
        ot_language(tag.trim_end_matches(' '))
    }
}

fn ot_language(tag: &str) -> Option<&'static str> {
    static TABLE: std::sync::OnceLock<rustc_hash::FxHashMap<&'static str, &'static str>> =
        std::sync::OnceLock::new();
    TABLE
        .get_or_init(|| {
            include_str!("../data/ot-languages.txt")
                .lines()
                .filter(|line| !line.starts_with('#'))
                .filter_map(|line| line.split_once(' '))
                .collect()
        })
        .get(tag)
        .copied()
}
