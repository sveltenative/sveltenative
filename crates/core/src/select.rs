use std::borrow::Borrow;
use std::fmt;

use cssparser::{ParseError, Parser, ToCss};
use precomputed_hash::PrecomputedHash;
use selectors::attr::{AttrSelectorOperation, CaseSensitivity, NamespaceConstraint};
use selectors::bloom::BloomFilter;
use selectors::context::{
    MatchingContext, MatchingForInvalidation, MatchingMode, NeedsSelectorFlags, QuirksMode,
    SelectorCaches,
};
use selectors::matching::{ElementSelectorFlags, matches_selector_list};
use selectors::parser::{ParseRelative, SelectorList, SelectorParseErrorKind};
use selectors::{OpaqueElement, SelectorImpl};

use crate::tree::{Element as Data, HTML, NodeId, State, Tree};

#[derive(Debug, Clone, PartialEq, Eq, Default, Hash, PartialOrd, Ord)]
pub struct Name(pub String);

impl From<&str> for Name {
    fn from(value: &str) -> Self {
        Self(value.to_owned())
    }
}

impl AsRef<str> for Name {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

impl Borrow<str> for Name {
    fn borrow(&self) -> &str {
        &self.0
    }
}

impl ToCss for Name {
    fn to_css<W: fmt::Write>(&self, dest: &mut W) -> fmt::Result {
        dest.write_str(&self.0)
    }
}

impl PrecomputedHash for Name {
    fn precomputed_hash(&self) -> u32 {
        let mut hash: u32 = 0x811c_9dc5;
        for byte in self.0.bytes() {
            hash ^= u32::from(byte);
            hash = hash.wrapping_mul(0x0100_0193);
        }
        hash
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PseudoClass {
    Hover,
    Active,
    Focus,
    FocusVisible,
    FocusWithin,
    Disabled,
    Enabled,
    Checked,
    Placeholder,
    AnyLink,
    Defined,
    ReadWrite,
    ReadOnly,
    Required,
    Optional,
    Valid,
    Invalid,
    UserValid,
    UserInvalid,
    InRange,
    OutOfRange,
    Open,
    Dir(bool),
    Never(&'static str),
}

const NEVER_PSEUDO_CLASSES: &[&str] = &[
    "visited",
    "target",
    "target-within",
    "indeterminate",
    "default",
    "autofill",
    "-webkit-autofill",
    "fullscreen",
    "modal",
    "popover-open",
    "picture-in-picture",
    "playing",
    "paused",
    "local-link",
];

const UNRENDERED_PSEUDO_ELEMENTS: &[&str] = &[
    "backdrop",
    "selection",
    "first-line",
    "first-letter",
    "cue",
    "grammar-error",
    "spelling-error",
    "target-text",
    "search-text",
    "details-content",
    "scroll-marker",
    "scroll-marker-group",
    "view-transition",
];

impl ToCss for PseudoClass {
    fn to_css<W: fmt::Write>(&self, dest: &mut W) -> fmt::Result {
        dest.write_str(match self {
            Self::Hover => ":hover",
            Self::Active => ":active",
            Self::Focus => ":focus",
            Self::FocusVisible => ":focus-visible",
            Self::FocusWithin => ":focus-within",
            Self::Disabled => ":disabled",
            Self::Enabled => ":enabled",
            Self::Checked => ":checked",
            Self::Placeholder => ":placeholder-shown",
            Self::AnyLink => ":any-link",
            Self::Defined => ":defined",
            Self::ReadWrite => ":read-write",
            Self::ReadOnly => ":read-only",
            Self::Required => ":required",
            Self::Optional => ":optional",
            Self::Valid => ":valid",
            Self::Invalid => ":invalid",
            Self::UserValid => ":user-valid",
            Self::UserInvalid => ":user-invalid",
            Self::InRange => ":in-range",
            Self::OutOfRange => ":out-of-range",
            Self::Open => ":open",
            Self::Dir(rtl) => {
                if *rtl {
                    ":dir(rtl)"
                } else {
                    ":dir(ltr)"
                }
            }
            Self::Never(name) => return write!(dest, ":{name}"),
        })
    }
}

impl selectors::parser::NonTSPseudoClass for PseudoClass {
    fn is_active_or_hover(&self) -> bool {
        matches!(self, Self::Hover | Self::Active)
    }

    fn is_user_action_state(&self) -> bool {
        matches!(
            self,
            Self::Hover | Self::Active | Self::Focus | Self::FocusVisible | Self::FocusWithin
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PseudoElement {
    Before,
    After,
    Placeholder,
    Marker,
    FileSelectorButton,
    Unrendered(&'static str),
}

impl ToCss for PseudoElement {
    fn to_css<W: fmt::Write>(&self, dest: &mut W) -> fmt::Result {
        dest.write_str(match self {
            Self::Before => "::before",
            Self::After => "::after",
            Self::Placeholder => "::placeholder",
            Self::Marker => "::marker",
            Self::FileSelectorButton => "::file-selector-button",
            Self::Unrendered(name) => return write!(dest, "::{name}"),
        })
    }
}

impl selectors::parser::PseudoElement for PseudoElement {}

impl PseudoElement {
    pub fn of(pseudo: crate::tree::Pseudo) -> Self {
        match pseudo {
            crate::tree::Pseudo::Marker => Self::Marker,
            crate::tree::Pseudo::Before => Self::Before,
            crate::tree::Pseudo::After => Self::After,
        }
    }

    pub fn generated(self) -> Option<crate::tree::Pseudo> {
        match self {
            Self::Marker => Some(crate::tree::Pseudo::Marker),
            Self::Before => Some(crate::tree::Pseudo::Before),
            Self::After => Some(crate::tree::Pseudo::After),
            _ => None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Impl;

impl SelectorImpl for Impl {
    type ExtraMatchingData<'a> = ();
    type AttrValue = Name;
    type Identifier = Name;
    type LocalName = Name;
    type NamespaceUrl = Name;
    type NamespacePrefix = Name;
    type BorrowedNamespaceUrl = str;
    type BorrowedLocalName = str;
    type NonTSPseudoClass = PseudoClass;
    type PseudoElement = PseudoElement;
}

pub const HTML_NAMESPACE: &str = "http://www.w3.org/1999/xhtml";
pub const SVG_NAMESPACE: &str = "http://www.w3.org/2000/svg";

#[derive(Debug, Clone, Default)]
pub struct SelectorParser {
    pub default: Option<Name>,
    pub prefixes: Vec<(String, Name)>,
}

impl<'i> selectors::parser::Parser<'i> for SelectorParser {
    type Impl = Impl;
    type Error = SelectorParseErrorKind;

    fn parse_is_and_where(&self) -> bool {
        true
    }

    fn default_namespace(&self) -> Option<Name> {
        self.default.clone()
    }

    fn namespace_for_prefix(&self, prefix: &Name) -> Option<Name> {
        self.prefixes
            .iter()
            .find(|(known, _)| *known == prefix.0)
            .map(|(_, url)| url.clone())
    }

    fn parse_has(&self) -> bool {
        true
    }

    fn parse_nth_child_of(&self) -> bool {
        true
    }

    fn parse_host(&self) -> bool {
        true
    }

    fn parse_slotted(&self) -> bool {
        true
    }

    fn parse_part(&self) -> bool {
        true
    }

    fn parse_non_ts_pseudo_class(
        &self,
        name: &str,
    ) -> Result<PseudoClass, ParseError<Self::Error>> {
        Ok(match &*name.to_ascii_lowercase() {
            "hover" => PseudoClass::Hover,
            "active" => PseudoClass::Active,
            "focus" => PseudoClass::Focus,
            "focus-visible" => PseudoClass::FocusVisible,
            "focus-within" => PseudoClass::FocusWithin,
            "disabled" => PseudoClass::Disabled,
            "enabled" => PseudoClass::Enabled,
            "checked" => PseudoClass::Checked,
            "placeholder-shown" => PseudoClass::Placeholder,
            "any-link" | "link" | "-webkit-any-link" => PseudoClass::AnyLink,
            "defined" => PseudoClass::Defined,
            "read-write" => PseudoClass::ReadWrite,
            "read-only" => PseudoClass::ReadOnly,
            "required" => PseudoClass::Required,
            "optional" => PseudoClass::Optional,
            "valid" => PseudoClass::Valid,
            "invalid" => PseudoClass::Invalid,
            "user-valid" => PseudoClass::UserValid,
            "user-invalid" => PseudoClass::UserInvalid,
            "in-range" => PseudoClass::InRange,
            "out-of-range" => PseudoClass::OutOfRange,
            "open" => PseudoClass::Open,
            other => {
                if let Some(name) = NEVER_PSEUDO_CLASSES.iter().find(|name| **name == other) {
                    return Ok(PseudoClass::Never(name));
                }
                return Err(ParseError::custom(
                    SelectorParseErrorKind::UnsupportedPseudoClassOrElement,
                ));
            }
        })
    }

    fn parse_non_ts_functional_pseudo_class(
        &self,
        name: &str,
        parser: &mut Parser<'i>,
        _after_part: bool,
    ) -> Result<PseudoClass, ParseError<Self::Error>> {
        if name.eq_ignore_ascii_case("dir") {
            let direction = parser.expect_ident()?.to_ascii_lowercase();
            match direction.as_str() {
                "ltr" => return Ok(PseudoClass::Dir(false)),
                "rtl" => return Ok(PseudoClass::Dir(true)),
                _ => {}
            }
        }
        Err(ParseError::custom(
            SelectorParseErrorKind::UnsupportedPseudoClassOrElement,
        ))
    }

    fn parse_pseudo_element(&self, name: &str) -> Result<PseudoElement, ParseError<Self::Error>> {
        Ok(match &*name.to_ascii_lowercase() {
            "before" => PseudoElement::Before,
            "after" => PseudoElement::After,
            "placeholder" => PseudoElement::Placeholder,
            "marker" => PseudoElement::Marker,
            "file-selector-button" | "-webkit-file-upload-button" => {
                PseudoElement::FileSelectorButton
            }
            other => {
                if let Some(name) = UNRENDERED_PSEUDO_ELEMENTS
                    .iter()
                    .find(|name| **name == other)
                {
                    return Ok(PseudoElement::Unrendered(name));
                }
                if other.starts_with("-webkit-") {
                    return Ok(PseudoElement::Unrendered("-webkit-"));
                }
                return Err(ParseError::custom(
                    SelectorParseErrorKind::UnsupportedPseudoClassOrElement,
                ));
            }
        })
    }
}

#[derive(Clone, Copy)]
pub struct El<'a> {
    pub tree: &'a Tree,
    pub id: NodeId,
}

impl fmt::Debug for El<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "El({})", self.id)
    }
}

impl<'a> El<'a> {
    pub fn new(tree: &'a Tree, id: NodeId) -> Self {
        Self { tree, id }
    }

    fn data(&self) -> &'a Data {
        self.tree.element(self.id).expect("not an element")
    }

    fn sibling(&self, forward: bool) -> Option<Self> {
        let mut current = self.tree.node(self.id);
        loop {
            let next = if forward { current.next } else { current.prev }?;
            if !crate::tree::is_pseudo(next) && self.tree.element(next).is_some() {
                return Some(Self::new(self.tree, next));
            }
            current = self.tree.node(next);
        }
    }

    fn is_required_control(&self) -> bool {
        let data = self.data();
        match &*data.tag {
            "select" | "textarea" => true,
            "input" => !matches!(
                data.attr("type").map(str::to_ascii_lowercase).as_deref(),
                Some("hidden" | "range" | "color" | "submit" | "image" | "reset" | "button")
            ),
            _ => false,
        }
    }

    fn is_read_write(&self) -> bool {
        let data = self.data();
        let is_editable = match &*data.tag {
            "textarea" => true,
            "input" => !matches!(
                data.attr("type").map(str::to_ascii_lowercase).as_deref(),
                Some(
                    "checkbox"
                        | "radio"
                        | "button"
                        | "submit"
                        | "reset"
                        | "image"
                        | "file"
                        | "hidden"
                        | "range"
                        | "color"
                )
            ),
            _ => {
                return data
                    .attr("contenteditable")
                    .is_some_and(|value| value != "false");
            }
        };
        is_editable && data.attr("readonly").is_none() && data.attr("disabled").is_none()
    }

    fn directionality(&self) -> bool {
        let mut current = Some(self.id);
        while let Some(id) = current {
            let Some(element) = self.tree.element(id) else {
                break;
            };
            match element.attr("dir").map(str::to_ascii_lowercase).as_deref() {
                Some("ltr") => return false,
                Some("rtl") => return true,
                _ => {}
            }
            if let Some(rtl) = crate::auto_direction(self.tree, id) {
                return rtl;
            }
            current = self.tree.node(id).parent;
        }
        false
    }

    fn has_focus_within(&self) -> bool {
        if self.data().state.has(State::FOCUS) {
            return true;
        }
        self.tree
            .element_children(self.id)
            .any(|child| Self::new(self.tree, child).has_focus_within())
    }
}

impl selectors::Element for El<'_> {
    type Impl = Impl;

    fn opaque(&self) -> OpaqueElement {
        OpaqueElement::new(self.tree.node(self.id))
    }

    fn parent_element(&self) -> Option<Self> {
        let parent = self.tree.node(self.id).parent?;
        self.tree
            .element(parent)
            .map(|_| Self::new(self.tree, parent))
    }

    fn parent_node_is_shadow_root(&self) -> bool {
        false
    }

    fn containing_shadow_host(&self) -> Option<Self> {
        None
    }

    fn is_pseudo_element(&self) -> bool {
        false
    }

    fn prev_sibling_element(&self) -> Option<Self> {
        self.sibling(false)
    }

    fn next_sibling_element(&self) -> Option<Self> {
        self.sibling(true)
    }

    fn first_element_child(&self) -> Option<Self> {
        self.tree
            .element_children(self.id)
            .next()
            .map(|child| Self::new(self.tree, child))
    }

    fn is_html_element_in_html_document(&self) -> bool {
        !self.data().svg
    }

    fn has_local_name(&self, local_name: &str) -> bool {
        self.data().tag == local_name
    }

    fn has_namespace(&self, ns: &str) -> bool {
        ns == if self.data().svg {
            SVG_NAMESPACE
        } else {
            HTML_NAMESPACE
        }
    }

    fn is_same_type(&self, other: &Self) -> bool {
        self.data().tag == other.data().tag
    }

    fn attr_matches(
        &self,
        _ns: &NamespaceConstraint<&Name>,
        local_name: &Name,
        operation: &AttrSelectorOperation<&Name>,
    ) -> bool {
        self.data()
            .attr(&local_name.0)
            .is_some_and(|value| operation.eval_str(value))
    }

    fn match_non_ts_pseudo_class(
        &self,
        pc: &PseudoClass,
        _context: &mut MatchingContext<Impl>,
    ) -> bool {
        let data = self.data();
        match pc {
            PseudoClass::Hover => data.state.has(State::HOVER),
            PseudoClass::Active => data.state.has(State::ACTIVE),
            PseudoClass::Focus => data.state.has(State::FOCUS),
            PseudoClass::FocusVisible => data.state.has(State::FOCUS_VISIBLE),
            PseudoClass::FocusWithin => self.has_focus_within(),
            PseudoClass::Disabled => self.tree.is_disabled(self.id),
            PseudoClass::Enabled => {
                matches!(
                    &*data.tag,
                    "button" | "input" | "select" | "textarea" | "fieldset" | "optgroup" | "option"
                ) && !self.tree.is_disabled(self.id)
            }
            PseudoClass::Checked => data.attr("checked").is_some(),
            PseudoClass::Placeholder => {
                data.attr("placeholder").is_some() && data.attr("value").is_none_or(str::is_empty)
            }
            PseudoClass::AnyLink => {
                matches!(&*data.tag, "a" | "area") && data.attr("href").is_some()
            }
            PseudoClass::Defined => true,
            PseudoClass::ReadWrite => self.is_read_write(),
            PseudoClass::ReadOnly => !self.is_read_write(),
            PseudoClass::Required => self.is_required_control() && data.attr("required").is_some(),
            PseudoClass::Optional => {
                data.tag == "button"
                    || data.tag == "input" && !self.is_required_control()
                    || self.is_required_control() && data.attr("required").is_none()
            }
            PseudoClass::Valid => data.state.has(State::VALID),
            PseudoClass::Invalid => data.state.has(State::INVALID),
            PseudoClass::UserValid => {
                data.state.has(State::VALID) && data.state.has(State::USER_VALIDITY)
            }
            PseudoClass::UserInvalid => {
                data.state.has(State::INVALID) && data.state.has(State::USER_VALIDITY)
            }
            PseudoClass::InRange => data.state.has(State::IN_RANGE),
            PseudoClass::OutOfRange => data.state.has(State::OUT_OF_RANGE),
            PseudoClass::Open => {
                matches!(&*data.tag, "details" | "dialog") && data.attr("open").is_some()
            }
            PseudoClass::Dir(rtl) => self.directionality() == *rtl,
            PseudoClass::Never(_) => false,
        }
    }

    fn match_pseudo_element(
        &self,
        _pe: &PseudoElement,
        _context: &mut MatchingContext<Impl>,
    ) -> bool {
        false
    }

    fn apply_selector_flags(&self, flags: ElementSelectorFlags) {
        let mut anchors = 0;
        if flags.contains(ElementSelectorFlags::ANCHORS_RELATIVE_SELECTOR) {
            anchors |= crate::tree::ANCHORS_HAS;
        }
        if flags.contains(ElementSelectorFlags::ANCHORS_RELATIVE_SELECTOR_NON_SUBJECT) {
            anchors |= crate::tree::ANCHORS_HAS_NON_SUBJECT;
        }
        if anchors != 0 {
            let cell = &self.tree.node(self.id).anchors;
            cell.set(cell.get() | anchors);
        }
    }

    fn is_link(&self) -> bool {
        let data = self.data();
        data.tag == "a" && data.attr("href").is_some()
    }

    fn is_html_slot_element(&self) -> bool {
        false
    }

    fn has_id(&self, id: &Name, case_sensitivity: CaseSensitivity) -> bool {
        self.data()
            .id
            .as_deref()
            .is_some_and(|own| case_sensitivity.eq(own.as_bytes(), id.0.as_bytes()))
    }

    fn has_class(&self, name: &Name, case_sensitivity: CaseSensitivity) -> bool {
        self.data()
            .classes
            .iter()
            .any(|class| case_sensitivity.eq(class.as_bytes(), name.0.as_bytes()))
    }

    fn has_custom_state(&self, _name: &Name) -> bool {
        false
    }

    fn imported_part(&self, _name: &Name) -> Option<Name> {
        None
    }

    fn is_part(&self, _name: &Name) -> bool {
        false
    }

    fn is_empty(&self) -> bool {
        self.tree
            .children(self.id)
            .filter(|&child| !crate::tree::is_pseudo(child))
            .all(|child| match &self.tree.node(child).kind {
                crate::tree::Kind::Text(text) => text.is_empty(),
                crate::tree::Kind::Element(_) => false,
                _ => true,
            })
    }

    fn is_root(&self) -> bool {
        self.id == HTML
    }

    fn add_element_unique_hashes(&self, _filter: &mut BloomFilter) -> bool {
        false
    }
}

fn parse_list(selector: &str) -> Option<SelectorList<Impl>> {
    SelectorList::parse(
        &SelectorParser::default(),
        &mut Parser::new(selector),
        ParseRelative::No,
    )
    .ok()
}

fn matching_context(caches: &mut SelectorCaches) -> MatchingContext<'_, Impl> {
    MatchingContext::new(
        MatchingMode::Normal,
        None,
        caches,
        QuirksMode::NoQuirks,
        NeedsSelectorFlags::No,
        MatchingForInvalidation::No,
    )
}

pub fn matches(tree: &Tree, id: NodeId, selector: &str) -> Option<bool> {
    let list = parse_list(selector)?;
    let mut caches = SelectorCaches::default();
    let mut context = matching_context(&mut caches);
    Some(matches_selector_list(
        &list,
        El::new(tree, id),
        &mut context,
    ))
}

pub fn query(tree: &Tree, scope: NodeId, selector: &str) -> Option<Vec<NodeId>> {
    let list = parse_list(selector)?;
    let mut caches = SelectorCaches::default();
    let mut context = matching_context(&mut caches);
    let mut found = Vec::new();
    let mut stack: Vec<NodeId> = tree.element_children(scope).collect();
    stack.reverse();
    while let Some(id) = stack.pop() {
        if matches_selector_list(&list, El::new(tree, id), &mut context) {
            found.push(id);
        }
        let start = stack.len();
        stack.extend(tree.element_children(id));
        stack[start..].reverse();
    }
    Some(found)
}
