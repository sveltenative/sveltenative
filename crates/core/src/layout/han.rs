use unicode_linebreak::{BreakClass, break_property};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Other,
    Open,
    Close,
    Middle,
    OpenNarrow,
    CloseNarrow,
}

fn wide_open(ch: char) -> bool {
    matches!(
        ch,
        '\u{3008}'
            | '\u{300A}'
            | '\u{300C}'
            | '\u{300E}'
            | '\u{3010}'
            | '\u{3014}'
            | '\u{3016}'
            | '\u{3018}'
            | '\u{301A}'
            | '\u{301D}'
            | '\u{FF08}'
            | '\u{FF3B}'
            | '\u{FF5B}'
            | '\u{FF5F}'
    )
}

fn wide_close(ch: char) -> bool {
    matches!(
        ch,
        '\u{3009}'
            | '\u{300B}'
            | '\u{300D}'
            | '\u{300F}'
            | '\u{3011}'
            | '\u{3015}'
            | '\u{3017}'
            | '\u{3019}'
            | '\u{301B}'
            | '\u{301E}'
            | '\u{301F}'
            | '\u{FF09}'
            | '\u{FF3D}'
            | '\u{FF5D}'
            | '\u{FF60}'
    )
}

pub fn kind(ch: char) -> Kind {
    if ch.is_ascii_alphanumeric() || ch.is_ascii_whitespace() {
        return Kind::Other;
    }
    if wide_open(ch) {
        return Kind::Open;
    }
    if wide_close(ch) {
        return Kind::Close;
    }
    match ch {
        '\u{3001}' | '\u{3002}' | '\u{FF0C}' | '\u{FF0E}' | '\u{FF1A}' | '\u{FF1B}' => Kind::Close,
        '\u{3000}' | '\u{00B7}' | '\u{2027}' | '\u{30FB}' => Kind::Middle,
        '\u{2018}' | '\u{201C}' => Kind::OpenNarrow,
        '\u{2019}' | '\u{201D}' => Kind::CloseNarrow,
        _ => match break_property(ch as u32) {
            BreakClass::OpenPunctuation => Kind::OpenNarrow,
            BreakClass::ClosePunctuation | BreakClass::CloseParenthesis if !matches!(ch, '\u{3001}'..='\u{303F}' | '\u{FE10}'..='\u{FE6F}' | '\u{FF61}'..='\u{FF65}') => {
                Kind::CloseNarrow
            }
            _ => Kind::Other,
        },
    }
}

pub fn opens(ch: char) -> bool {
    wide_open(ch) || matches!(ch, '\u{2018}' | '\u{201C}')
}

pub fn closes(ch: char) -> bool {
    wide_close(ch) || matches!(ch, '\u{2019}' | '\u{201D}')
}

pub fn kerns(kind: Kind, last: Kind) -> bool {
    kind == Kind::Open
        && matches!(
            last,
            Kind::Open | Kind::Middle | Kind::Close | Kind::OpenNarrow
        )
}

pub fn kerns_last(kind: Kind, last: Kind) -> bool {
    last == Kind::Close && matches!(kind, Kind::Close | Kind::Middle | Kind::CloseNarrow)
}

pub fn exclusive(settings: &str) -> bool {
    settings.split(',').any(|entry| {
        entry.split_once('=').is_some_and(|(tag, value)| {
            value != "0"
                && matches!(
                    tag,
                    "halt" | "hwid" | "palt" | "pwid" | "qwid" | "twid" | "valt" | "vhal" | "vpal"
                )
        })
    })
}
