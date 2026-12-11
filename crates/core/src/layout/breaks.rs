use unicode_linebreak::{BreakClass, BreakOpportunity, break_property, linebreaks};

use crate::style::LineBreak;

pub(super) const SOFT_HYPHEN: char = '\u{ad}';
const RIGHT_SINGLE_QUOTE: char = '\u{2019}';
const NEXT_LINE: char = '\u{85}';
const FAST_MIN: char = '!';
const FAST_MAX: char = '\u{ff}';

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Break {
    Soft,
    Hard,
}

fn is_breakable_space(ch: char) -> bool {
    matches!(ch, ' ' | '\n' | '\t')
}

fn ascii_pair(last: char, next: char) -> bool {
    let breaks_before = matches!(next, '(' | '<' | '[' | '{');
    let breaks_after = matches!(last, '-' | '?');
    let never_before = matches!(
        next,
        '!' | ')' | ',' | '.' | '/' | ':' | ';' | '?' | ']' | '}'
    );
    let never_after = matches!(
        last,
        '$' | '\'' | '(' | '/' | '<' | '@' | '[' | '{' | '\u{7f}'
    ) || last.is_ascii_alphanumeric()
        || ('^'..='`').contains(&last);
    let blocked = (last == '-' && (next == '$' || next.is_ascii_digit()))
        || (last == '?' && matches!(next, '"' | '\''));
    (breaks_before || breaks_after) && !never_before && !never_after && !blocked
}

fn pair(last: char, next: char) -> bool {
    use BreakClass::{
        Alphabetic, Ambiguous, CloseParenthesis, ClosePunctuation, HebrewLetter, Hyphen,
        OpenPunctuation, Postfix, Prefix,
    };
    match (break_property(last as u32), break_property(next as u32)) {
        (Hyphen, Alphabetic | HebrewLetter | Ambiguous) => return false,
        (Postfix | Prefix, OpenPunctuation)
        | (ClosePunctuation | CloseParenthesis, Postfix | Prefix) => return true,
        _ => {}
    }
    let mut text = String::with_capacity(8);
    text.push(last);
    text.push(next);
    linebreaks(&text).any(|(position, _)| position == last.len_utf8())
}

fn is_conditional_starter(ch: char) -> bool {
    matches!(
        ch,
        '\u{3041}'
            | '\u{3043}'
            | '\u{3045}'
            | '\u{3047}'
            | '\u{3049}'
            | '\u{3063}'
            | '\u{3083}'
            | '\u{3085}'
            | '\u{3087}'
            | '\u{308e}'
            | '\u{3095}'
            | '\u{3096}'
            | '\u{30a1}'
            | '\u{30a3}'
            | '\u{30a5}'
            | '\u{30a7}'
            | '\u{30a9}'
            | '\u{30c3}'
            | '\u{30e3}'
            | '\u{30e5}'
            | '\u{30e7}'
            | '\u{30ee}'
            | '\u{30f5}'
            | '\u{30f6}'
            | '\u{30fc}'
            | '\u{31f0}'..='\u{31ff}'
            | '\u{ff67}'..='\u{ff70}'
    )
}

fn is_iteration_mark(ch: char) -> bool {
    matches!(
        ch,
        '\u{3005}' | '\u{303b}' | '\u{309d}' | '\u{309e}' | '\u{30fd}' | '\u{30fe}'
    )
}

fn breaks_before_loosely(ch: char) -> bool {
    matches!(
        ch,
        '\u{30fb}' | '\u{ff1a}' | '\u{ff1b}' | '\u{ff65}' | '\u{203c}' | '\u{2047}'
            ..='\u{2049}'
                | '\u{ff01}'
                | '\u{ff1f}'
                | '\u{2010}'
                | '\u{2013}'
                | '\u{b0}'
                | '\u{2030}'
                | '\u{2032}'
                | '\u{2033}'
                | '\u{2103}'
                | '\u{ff05}'
                | '\u{ffe0}'
    )
}

fn breaks_after_loosely(ch: char) -> bool {
    matches!(ch, '\u{ff04}' | '\u{ffe1}' | '\u{ffe5}' | '\u{2116}')
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Rules {
    Strict,
    Normal,
    NormalCjk,
    Loose,
    LooseCjk,
}

impl Rules {
    pub(super) fn new(line_break: LineBreak, language: Option<&str>) -> Self {
        let primary = language
            .and_then(|language| language.split(['-', '_']).next())
            .map(str::to_ascii_lowercase);
        let cjk = matches!(primary.as_deref(), Some("ja" | "zh" | "ko"));
        match line_break {
            LineBreak::Strict if primary.as_deref() != Some("ko") => Self::Strict,
            LineBreak::Auto | LineBreak::AfterWhiteSpace if primary.as_deref() == Some("zh") => {
                Self::NormalCjk
            }
            LineBreak::Normal if cjk => Self::NormalCjk,
            LineBreak::Loose if cjk => Self::LooseCjk,
            LineBreak::Loose => Self::Loose,
            _ => Self::Normal,
        }
    }

    fn ideograph(self, ch: char) -> bool {
        (self != Self::Strict && is_conditional_starter(ch))
            || (matches!(self, Self::NormalCjk | Self::LooseCjk)
                && matches!(ch, '\u{301c}' | '\u{30a0}'))
            || (matches!(self, Self::Loose | Self::LooseCjk) && is_iteration_mark(ch))
    }

    fn class(self, ch: char) -> BreakClass {
        if self.ideograph(ch) {
            BreakClass::Ideographic
        } else {
            break_property(ch as u32)
        }
    }

    fn relaxes(self, last: char, next: char) -> bool {
        let loose = matches!(self, Self::Loose | Self::LooseCjk);
        let inseparable = loose
            && break_property(last as u32) == BreakClass::Inseparable
            && break_property(next as u32) == BreakClass::Inseparable;
        let cjk = self == Self::LooseCjk
            && ((self.class(last) == BreakClass::Ideographic && breaks_before_loosely(next))
                || (breaks_after_loosely(last) && self.class(next) == BreakClass::Ideographic));
        inseparable || cjk
    }

    fn slot(self) -> usize {
        self as usize
    }
}

fn unicode(text: &str, rules: Rules) -> Vec<(usize, Break)> {
    let substituted;
    let source = if text.chars().any(|ch| rules.ideograph(ch)) {
        substituted = text
            .chars()
            .map(|ch| if rules.ideograph(ch) { '\u{4e00}' } else { ch })
            .collect::<String>();
        substituted.as_str()
    } else {
        text
    };
    let mut breaks: Vec<(usize, Break)> = linebreaks(source)
        .map(|(position, opportunity)| {
            let kind = match opportunity {
                BreakOpportunity::Mandatory => Break::Hard,
                BreakOpportunity::Allowed => Break::Soft,
            };
            (position, kind)
        })
        .collect();
    let quotes = east_asian_quote_breaks(text);
    if !quotes.is_empty() {
        for position in quotes {
            if let Err(at) = breaks.binary_search_by_key(&position, |&(at, _)| at) {
                breaks.insert(at, (position, Break::Soft));
            }
        }
    }
    breaks
}

fn is_east_asian(ch: char) -> bool {
    matches!(
        ch,
        '\u{1100}'..='\u{115F}'
            | '\u{2E80}'..='\u{303E}'
            | '\u{3041}'..='\u{33FF}'
            | '\u{3400}'..='\u{4DBF}'
            | '\u{4E00}'..='\u{9FFF}'
            | '\u{A000}'..='\u{A4CF}'
            | '\u{AC00}'..='\u{D7A3}'
            | '\u{F900}'..='\u{FAFF}'
            | '\u{FE30}'..='\u{FE4F}'
            | '\u{FF00}'..='\u{FF60}'
            | '\u{FFE0}'..='\u{FFE6}'
            | '\u{20000}'..='\u{3FFFD}'
    )
}

fn east_asian_quote_breaks(text: &str) -> Vec<usize> {
    use BreakClass::{
        CloseParenthesis, ClosePunctuation, CombiningMark, Exclamation, InfixSeparator,
        NonBreakingGlue, NonStarter, OpenPunctuation, Quotation, Symbol, WordJoiner,
        ZeroWidthSpace,
    };
    let mut found = Vec::new();
    let chars: Vec<(usize, char)> = text.char_indices().collect();
    for (index, &(offset, ch)) in chars.iter().enumerate() {
        if break_property(ch as u32) != Quotation {
            continue;
        }
        let (Some(&(_, previous)), Some(&(next_offset, next))) = (
            index.checked_sub(1).and_then(|at| chars.get(at)),
            chars.get(index + 1),
        ) else {
            continue;
        };
        if !is_east_asian(previous) || !is_east_asian(next) {
            continue;
        }
        let closing = matches!(ch, '\u{2019}' | '\u{201D}' | '\u{00BB}' | '\u{203A}');
        let opening = matches!(
            ch,
            '\u{2018}' | '\u{201C}' | '\u{201B}' | '\u{201F}' | '\u{00AB}' | '\u{2039}'
        );
        if closing
            && !matches!(
                break_property(next as u32),
                CloseParenthesis
                    | ClosePunctuation
                    | CombiningMark
                    | Exclamation
                    | NonBreakingGlue
                    | InfixSeparator
                    | NonStarter
                    | Quotation
                    | Symbol
                    | WordJoiner
                    | ZeroWidthSpace
            )
        {
            found.push(next_offset);
        }
        if opening
            && !matches!(
                break_property(previous as u32),
                OpenPunctuation | NonBreakingGlue | Quotation | WordJoiner | ZeroWidthSpace
            )
        {
            found.push(offset);
        }
    }
    found
}

pub(super) struct Breaks {
    text_breaks: Vec<Vec<(usize, Break)>>,
}

impl Breaks {
    pub(super) fn new(text: &str, rules: impl Iterator<Item = Rules>) -> Self {
        let all = [
            Rules::Strict,
            Rules::Normal,
            Rules::NormalCjk,
            Rules::Loose,
            Rules::LooseCjk,
        ];
        let mut wanted = [false; 5];
        wanted[Rules::Normal.slot()] = true;
        for value in rules {
            wanted[value.slot()] = true;
        }
        let text_breaks = all
            .into_iter()
            .zip(wanted)
            .map(|(value, needed)| {
                if needed {
                    unicode(text, value)
                } else {
                    Vec::new()
                }
            })
            .collect();
        Self { text_breaks }
    }

    pub(super) fn hard(&self) -> impl Iterator<Item = usize> + '_ {
        self.text_breaks[Rules::Normal.slot()]
            .iter()
            .filter(|(_, kind)| *kind == Break::Hard)
            .map(|(position, _)| *position)
    }

    pub(super) fn soft(
        &self,
        text: &str,
        position: usize,
        rules: Rules,
        soft_hyphen: bool,
    ) -> bool {
        let mut before = text[..position].chars().rev();
        let (Some(last), Some(next)) = (before.next(), text[position..].chars().next()) else {
            return false;
        };
        if is_breakable_space(next) {
            return false;
        }
        if is_breakable_space(last) {
            return true;
        }
        if last == SOFT_HYPHEN && !soft_hyphen {
            return false;
        }
        if last < FAST_MIN || next < FAST_MIN {
            return false;
        }
        if last <= FAST_MAX && next <= FAST_MAX {
            if last == '-' && next.is_ascii_digit() {
                return before.next().is_some_and(|ch| ch.is_ascii_alphanumeric());
            }
            return if last.is_ascii() && next.is_ascii() {
                ascii_pair(last, next)
            } else {
                pair(last, next)
            };
        }
        if (next == RIGHT_SINGLE_QUOTE && last <= FAST_MAX && last != NEXT_LINE)
            || (last == RIGHT_SINGLE_QUOTE && next <= FAST_MAX)
        {
            return false;
        }
        rules.relaxes(last, next)
            || self.text_breaks[rules.slot()]
                .binary_search_by_key(&position, |(at, _)| *at)
                .is_ok()
    }
}

#[cfg(test)]
mod tests {
    use super::{Breaks, Rules};
    use crate::style::LineBreak;

    const CHROMIUM: [(&str, &str); 46] = [
        ("あ〜い", "2 2 2 2 2 2 12 12 12 2 12 12 2 2 12 12"),
        ("あ゠い", "2 2 2 2 2 2 12 12 12 2 12 12 2 2 12 12"),
        ("あ々い", "2 2 2 12 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あゝい", "2 2 2 12 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あゞい", "2 2 2 12 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あヽい", "2 2 2 12 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あヾい", "2 2 2 12 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ〻い", "2 2 2 12 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ・い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ：い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ；い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ！い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ‼い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ？い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ⁇い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ⁈い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ⁉い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ･い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ‐い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ–い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ°い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ′い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ″い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ℃い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ％い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ￠い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ‰い", "2 2 2 2 2 2 2 12 2 2 2 12 2 2 2 12"),
        ("あ%い", "2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2"),
        ("あ¢い", "2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2"),
        ("あ、い", "2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2"),
        ("あ。い", "2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2"),
        ("あ…い", "2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2"),
        ("あーい", "12 2 12 12 12 2 12 12 12 2 12 12 12 12 12 12"),
        ("あ¥い", "1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1"),
        ("あ$い", "1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1"),
        ("あ£い", "1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1"),
        ("あ＄い", "1 1 1 1 1 1 1 12 1 1 1 12 1 1 1 12"),
        ("あ￡い", "1 1 1 1 1 1 1 12 1 1 1 12 1 1 1 12"),
        ("あ￥い", "1 1 1 1 1 1 1 12 1 1 1 12 1 1 1 12"),
        ("あ№い", "1 1 1 1 1 1 1 12 1 1 1 12 1 1 1 12"),
        ("あ……い", "3 3 3 23 3 3 3 23 3 3 3 23 3 3 3 23"),
        ("a‐b", "2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2"),
        ("1–2", "2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2"),
        ("a°b", "- - - - - - - - - - - - - - - -"),
        ("あ々々い", "3 3 3 123 3 3 3 123 3 3 3 123 3 3 3 123"),
        (
            "あぁぁい",
            "123 3 123 123 123 3 123 123 123 3 123 123 123 123 123 123",
        ),
    ];

    #[test]
    fn matches_chromium_cjk_breaks() {
        let mut columns = Vec::new();
        for language in [None, Some("ja"), Some("zh"), Some("ko")] {
            for line_break in [
                LineBreak::Auto,
                LineBreak::Strict,
                LineBreak::Normal,
                LineBreak::Loose,
            ] {
                columns.push(Rules::new(line_break, language));
            }
        }
        for (sample, expected) in CHROMIUM {
            for (rules, expected) in columns.iter().zip(expected.split(' ')) {
                let breaks = Breaks::new(sample, std::iter::once(*rules));
                let found: String = sample
                    .char_indices()
                    .enumerate()
                    .skip(1)
                    .filter(|(_, (position, _))| breaks.soft(sample, *position, *rules, true))
                    .map(|(index, _)| index.to_string())
                    .collect();
                let found = if found.is_empty() {
                    "-".to_owned()
                } else {
                    found
                };
                assert_eq!(found, expected, "{sample} with {}", rules.slot());
            }
        }
    }
}
