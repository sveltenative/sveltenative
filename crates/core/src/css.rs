use cssparser::{
    AtRuleParser, CowRcStr, DeclarationParser, Delimiter, ParseError, Parser, ParserState,
    QualifiedRuleParser, RuleBodyItemParser, RuleBodyParser, StyleSheetParser, Token,
    parse_important,
};
use selectors::parser::{Component, ParseRelative, Selector, SelectorList};

use crate::container::{self, ContainerQuery};
use crate::font::{self, FontFace};
use crate::motion::{self, Keyframes};
use crate::select::{Impl, Name, SelectorParser};

#[derive(Debug, Clone)]
pub struct Declaration {
    pub name: String,
    pub value: String,
    pub important: bool,
}

#[derive(Debug, Clone)]
pub struct Rule {
    pub selectors: Vec<Selector<Impl>>,
    pub tags: Vec<Option<[String; 2]>>,
    pub classes: Vec<Option<String>>,
    pub declarations: Vec<Declaration>,
    pub layer: Option<Vec<String>>,
    pub media: Vec<String>,
    pub containers: Vec<Vec<ContainerQuery>>,
    pub starting: bool,
}

#[derive(Debug, Clone)]
pub struct Registration {
    pub syntax: String,
    pub inherits: bool,
    pub initial: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct Sheet {
    pub rules: Vec<Rule>,
    pub layers: Vec<Vec<String>>,
    pub properties: Vec<(String, Registration)>,
    pub font_faces: Vec<FontFace>,
    pub keyframes: Vec<Keyframes>,
}

pub type Supports<'a> = &'a dyn Fn(&str, &str) -> bool;

type Fail<'i> = ParseError<()>;

fn rest_of_value(input: &mut Parser) -> Result<(String, bool), ParseError<()>> {
    let start = input.position();
    input.parse_until_before(Delimiter::Bang, |inner| {
        while inner.next_including_whitespace_and_comments().is_ok() {}
        Ok::<(), ParseError<()>>(())
    })?;
    let value = input.slice_from(start).trim().to_owned();
    let important = input.try_parse(parse_important).is_ok();
    input.expect_exhausted()?;
    Ok((value, important))
}

struct Declarations;

impl<'i> DeclarationParser<'i> for Declarations {
    type Declaration = Declaration;
    type Error = ();

    fn parse_value(
        &mut self,
        name: CowRcStr<'i>,
        input: &mut Parser<'i>,
        _start: &ParserState,
    ) -> Result<Declaration, Fail<'i>> {
        let (value, important) = rest_of_value(input)?;
        let name = if name.starts_with("--") {
            name.to_string()
        } else {
            name.to_ascii_lowercase()
        };
        Ok(Declaration {
            name,
            value,
            important,
        })
    }
}

impl<'i> AtRuleParser<'i> for Declarations {
    type Prelude = ();
    type AtRule = Declaration;
    type Error = ();
}

impl<'i> QualifiedRuleParser<'i> for Declarations {
    type Prelude = ();
    type QualifiedRule = Declaration;
    type Error = ();
}

impl<'i> RuleBodyItemParser<'i, Declaration, ()> for Declarations {
    fn parse_declarations(&self) -> bool {
        true
    }

    fn parse_qualified(&self) -> bool {
        false
    }
}

pub fn parse_declarations(input: &mut Parser) -> Vec<Declaration> {
    let mut parser = Declarations;
    RuleBodyParser::new(input, &mut parser)
        .filter_map(Result::ok)
        .collect()
}

pub fn parse_style_attribute(css: &str) -> Vec<Declaration> {
    parse_declarations(&mut Parser::new(css))
}

pub fn absolutize(css: &str, base: &url::Url) -> Option<String> {
    let mut urls = Vec::new();
    find_urls(&mut Parser::new(css), &mut urls);
    let mut out = String::with_capacity(css.len());
    let mut at = 0;
    for (start, end, written) in urls {
        if written.is_empty() || written.starts_with('#') {
            continue;
        }
        let Ok(resolved) = base.join(&written) else {
            continue;
        };
        out.push_str(&css[at..start]);
        out.push_str(&format!("url(\"{resolved}\")"));
        at = end;
    }
    if at == 0 {
        return None;
    }
    out.push_str(&css[at..]);
    Some(out)
}

fn find_urls(input: &mut Parser, urls: &mut Vec<(usize, usize, String)>) {
    loop {
        let start = input.position().byte_index();
        let Ok(token) = input.next_including_whitespace_and_comments().cloned() else {
            return;
        };
        let end = |input: &Parser| input.position().byte_index();
        match token {
            Token::UnquotedUrl(url) => urls.push((start, end(input), url.to_string())),
            Token::Function(name) if name.eq_ignore_ascii_case("url") => {
                let written = input.parse_nested_block(|inner| {
                    let url = inner.expect_string()?.to_string();
                    inner.expect_exhausted()?;
                    Ok::<_, ParseError<()>>(url)
                });
                if let Ok(written) = written {
                    urls.push((start, end(input), written));
                }
            }
            Token::Function(_)
            | Token::ParenthesisBlock
            | Token::SquareBracketBlock
            | Token::CurlyBracketBlock => {
                let _ = input.parse_nested_block(|inner| {
                    find_urls(inner, urls);
                    Ok::<_, ParseError<()>>(())
                });
            }
            _ => {}
        }
    }
}

enum Prelude {
    Media(String),
    Container(Vec<ContainerQuery>),
    Supports(bool),
    Layer(Vec<Vec<String>>),
    Property(String),
    FontFace,
    Keyframes(String),
    Namespace(Option<String>, String),
    StartingStyle,
    Skip,
}

struct SheetParser<'s> {
    sheet: &'s mut Sheet,
    supports: Supports<'s>,
    layer: Vec<String>,
    media: Vec<String>,
    containers: Vec<Vec<ContainerQuery>>,
    anonymous: u32,
    starting: bool,
    selectors: SelectorParser,
}

impl SheetParser<'_> {
    fn register_layer(&mut self, path: Vec<String>) {
        for depth in 1..=path.len() {
            let prefix = &path[..depth];
            if !self.sheet.layers.iter().any(|known| known == prefix) {
                self.sheet.layers.push(prefix.to_vec());
            }
        }
    }

    fn nested(&mut self, input: &mut Parser) {
        let mut items = StyleSheetParser::new(input, self);
        while items.next().is_some() {}
    }
}

fn layer_name(input: &mut Parser) -> Result<Vec<String>, ParseError<()>> {
    let mut path = vec![input.expect_ident()?.to_string()];
    loop {
        let state = input.state();
        match input.next_including_whitespace() {
            Ok(Token::Delim('.')) => path.push(input.expect_ident()?.to_string()),
            _ => {
                input.reset(&state);
                return Ok(path);
            }
        }
    }
}

fn supports_in_parens(input: &mut Parser, supports: Supports) -> bool {
    match input.next().cloned() {
        Ok(Token::ParenthesisBlock) => input
            .parse_nested_block(|inner| {
                let state = inner.state();
                let declaration = inner.try_parse(|i| {
                    let name = i.expect_ident()?.to_string();
                    i.expect_colon()?;
                    let (value, _) = rest_of_value(i)?;
                    Ok::<_, ParseError<()>>((name, value))
                });
                Ok::<bool, ParseError<()>>(match declaration {
                    Ok((name, value)) => supports(&name.to_ascii_lowercase(), &value),
                    Err(_) => {
                        inner.reset(&state);
                        supports_condition(inner, supports)
                    }
                })
            })
            .unwrap_or(false),
        Ok(Token::Function(name)) if name.eq_ignore_ascii_case("selector") => input
            .parse_nested_block(|inner| {
                Ok::<bool, ParseError<()>>(
                    SelectorList::parse(&SelectorParser::default(), inner, ParseRelative::No)
                        .is_ok(),
                )
            })
            .unwrap_or(false),
        Ok(Token::Function(_)) => {
            let _ = input.parse_nested_block(|inner| {
                while inner.next().is_ok() {}
                Ok::<(), ParseError<()>>(())
            });
            false
        }
        _ => false,
    }
}

fn supports_condition(input: &mut Parser, supports: Supports) -> bool {
    if input.try_parse(|i| i.expect_ident_matching("not")).is_ok() {
        return !supports_in_parens(input, supports);
    }
    let mut result = supports_in_parens(input, supports);
    while let Ok(op) = input.try_parse(|i| i.expect_ident().map(|ident| ident.to_ascii_lowercase()))
    {
        let next = supports_in_parens(input, supports);
        result = if op == "and" {
            result && next
        } else {
            result || next
        };
    }
    result
}

impl<'i> AtRuleParser<'i> for SheetParser<'_> {
    type Prelude = Prelude;
    type AtRule = ();
    type Error = ();

    fn parse_prelude(
        &mut self,
        name: CowRcStr<'i>,
        input: &mut Parser<'i>,
    ) -> Result<Prelude, Fail<'i>> {
        let start = input.position();
        Ok(match &*name.to_ascii_lowercase() {
            "media" => {
                while input.next().is_ok() {}
                Prelude::Media(input.slice_from(start).trim().to_owned())
            }
            "container" => match input.try_parse(container::parse) {
                Ok(queries) => Prelude::Container(queries),
                Err(_) => {
                    while input.next().is_ok() {}
                    Prelude::Skip
                }
            },
            "supports" => {
                Prelude::Supports(supports_condition(input, self.supports) && input.is_exhausted())
            }
            "layer" => {
                let names = if input.is_exhausted() {
                    Vec::new()
                } else {
                    input.parse_comma_separated(layer_name)?
                };
                Prelude::Layer(names)
            }
            "property" => Prelude::Property(input.expect_ident()?.to_string()),
            "font-face" => Prelude::FontFace,
            "starting-style" => Prelude::StartingStyle,
            "namespace" => {
                let prefix = input
                    .try_parse(|i| i.expect_ident().map(|p| p.to_string()))
                    .ok();
                let url = match input.next()?.clone() {
                    Token::QuotedString(url) | Token::UnquotedUrl(url) => url.to_string(),
                    Token::Function(name) if name.eq_ignore_ascii_case("url") => input
                        .parse_nested_block(|inner| {
                            Ok::<String, ParseError<()>>(inner.expect_string()?.to_string())
                        })?,
                    _ => return Err(ParseError::custom(())),
                };
                Prelude::Namespace(prefix, url)
            }
            "keyframes" | "-webkit-keyframes" => {
                let token = input.next()?.clone();
                match token {
                    Token::Ident(name) | Token::QuotedString(name) => {
                        Prelude::Keyframes(name.to_string())
                    }
                    _ => return Err(ParseError::custom(())),
                }
            }
            _ => {
                while input.next().is_ok() {}
                Prelude::Skip
            }
        })
    }

    fn rule_without_block(&mut self, prelude: Prelude, _start: &ParserState) -> Result<(), ()> {
        if let Prelude::Namespace(prefix, url) = prelude {
            match prefix {
                Some(prefix) => self.selectors.prefixes.push((prefix, Name(url))),
                None => self.selectors.default = Some(Name(url)),
            }
            return Ok(());
        }
        if let Prelude::Layer(names) = prelude {
            for name in names {
                let mut path = self.layer.clone();
                path.extend(name);
                self.register_layer(path);
            }
        }
        Ok(())
    }

    fn parse_block(
        &mut self,
        prelude: Prelude,
        _start: &ParserState,
        input: &mut Parser<'i>,
    ) -> Result<(), Fail<'i>> {
        match prelude {
            Prelude::Media(query) => {
                self.media.push(query);
                self.nested(input);
                self.media.pop();
            }
            Prelude::Container(queries) => {
                self.containers.push(queries);
                self.nested(input);
                self.containers.pop();
            }
            Prelude::Supports(true) => self.nested(input),
            Prelude::StartingStyle => {
                let saved = self.starting;
                self.starting = true;
                self.nested(input);
                self.starting = saved;
            }
            Prelude::Layer(names) => {
                let saved = self.layer.clone();
                match names.as_slice() {
                    [] => {
                        self.anonymous += 1;
                        self.layer.push(format!("\u{0}anonymous{}", self.anonymous));
                    }
                    [name] => self.layer.extend(name.iter().cloned()),
                    _ => return Err(ParseError::custom(())),
                }
                self.register_layer(self.layer.clone());
                self.nested(input);
                self.layer = saved;
            }
            Prelude::Property(name) => {
                let mut registration = Registration {
                    syntax: "*".to_owned(),
                    inherits: true,
                    initial: None,
                };
                for declaration in parse_declarations(input) {
                    match declaration.name.as_str() {
                        "syntax" => {
                            registration.syntax = declaration
                                .value
                                .trim()
                                .trim_matches(|c| c == '"' || c == '\'')
                                .to_owned();
                        }
                        "inherits" => registration.inherits = declaration.value.trim() == "true",
                        "initial-value" => registration.initial = Some(declaration.value),
                        _ => {}
                    }
                }
                self.sheet.properties.push((name, registration));
            }
            Prelude::FontFace => {
                if let Some(face) = font::parse(&parse_declarations(input)) {
                    self.sheet.font_faces.push(face);
                }
            }
            Prelude::Keyframes(name) => {
                let keyframes = motion::parse_keyframes(name, input);
                self.sheet.keyframes.push(keyframes);
            }
            Prelude::Supports(false) | Prelude::Skip | Prelude::Namespace(..) => {}
        }
        Ok(())
    }
}

impl<'i> QualifiedRuleParser<'i> for SheetParser<'_> {
    type Prelude = Vec<Selector<Impl>>;
    type QualifiedRule = ();
    type Error = ();

    fn parse_prelude(&mut self, input: &mut Parser<'i>) -> Result<Self::Prelude, Fail<'i>> {
        SelectorList::parse(&self.selectors, input, ParseRelative::No)
            .map(|list| list.slice().to_vec())
            .map_err(|_| ParseError::custom(()))
    }

    fn parse_block(
        &mut self,
        selectors: Self::Prelude,
        _start: &ParserState,
        input: &mut Parser<'i>,
    ) -> Result<(), Fail<'i>> {
        let declarations = parse_declarations(input);
        if !declarations.is_empty() {
            let tags = selectors.iter().map(rightmost_tag).collect();
            let classes = selectors.iter().map(rightmost_class).collect();
            self.sheet.rules.push(Rule {
                selectors,
                tags,
                classes,
                declarations,
                layer: (!self.layer.is_empty()).then(|| self.layer.clone()),
                media: self.media.clone(),
                containers: self.containers.clone(),
                starting: self.starting,
            });
        }
        Ok(())
    }
}

pub fn supports_text(text: &str, supports: Supports) -> bool {
    let mut parser = Parser::new(text);
    supports_condition(&mut parser, supports) && parser.is_exhausted()
}

pub fn parse_sheet(css: &str, supports: Supports) -> Sheet {
    let mut sheet = Sheet::default();
    let mut parser = Parser::new(css);
    let mut sheet_parser = SheetParser {
        sheet: &mut sheet,
        supports,
        layer: Vec::new(),
        media: Vec::new(),
        containers: Vec::new(),
        anonymous: 0,
        starting: false,
        selectors: SelectorParser::default(),
    };
    sheet_parser.nested(&mut parser);
    sheet
}

fn rightmost_class(selector: &Selector<Impl>) -> Option<String> {
    selector.iter().find_map(|component| match component {
        Component::Class(class) => Some(class.0.clone()),
        _ => None,
    })
}

fn rightmost_tag(selector: &Selector<Impl>) -> Option<[String; 2]> {
    selector.iter().find_map(|component| match component {
        Component::LocalName(local) => Some([local.name.0.clone(), local.lower_name.0.clone()]),
        _ => None,
    })
}
