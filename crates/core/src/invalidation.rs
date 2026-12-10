use rustc_hash::FxHashMap;
use selectors::parser::{Combinator, Component, Selector};

use crate::select::Impl;
use crate::style::Reach;

#[derive(Clone, Copy, Default, PartialEq, Eq)]
pub struct Scope {
    pub children: bool,
    pub descendants: bool,
    pub siblings: Reach,
    pub preceding: bool,
    pub sibling_descendants: bool,
}

impl Scope {
    const EVERYTHING: Scope = Scope {
        children: true,
        descendants: true,
        siblings: Reach::All,
        preceding: true,
        sibling_descendants: true,
    };

    pub fn merge(&mut self, other: Scope) {
        self.children |= other.children;
        self.descendants |= other.descendants;
        self.siblings = self.siblings.max(other.siblings);
        self.preceding |= other.preceding;
        self.sibling_descendants |= other.sibling_descendants;
    }

    fn of(path: &[Combinator]) -> Scope {
        let mut path = path
            .iter()
            .copied()
            .filter(|combinator| !combinator.is_pseudo_element());
        let Some(first) = path.next() else {
            return Scope::default();
        };
        let rest: Vec<Combinator> = path.collect();
        if !first.is_sibling() {
            return Scope {
                children: first == Combinator::Child && rest.is_empty(),
                descendants: first != Combinator::Child || !rest.is_empty(),
                ..Scope::default()
            };
        }
        let is_adjacent =
            first == Combinator::NextSibling && rest.first().is_none_or(|next| !next.is_sibling());
        Scope {
            siblings: if is_adjacent {
                Reach::Adjacent
            } else {
                Reach::All
            },
            sibling_descendants: rest.iter().any(|combinator| !combinator.is_sibling()),
            ..Scope::default()
        }
    }
}

#[derive(Default)]
pub struct Map {
    classes: FxHashMap<String, Scope>,
    ids: FxHashMap<String, Scope>,
    attributes: FxHashMap<String, Scope>,
}

#[derive(Clone, Copy)]
enum Key {
    Class,
    Id,
    Attribute,
}

impl Map {
    pub fn add(&mut self, selector: &Selector<Impl>) {
        self.walk(selector, &[], false);
    }

    fn walk(&mut self, selector: &Selector<Impl>, outer: &[Combinator], is_nth: bool) {
        let mut path = outer.to_vec();
        for component in selector.iter_raw_match_order() {
            match component {
                Component::Combinator(combinator) => path.insert(0, *combinator),
                Component::Class(name) => self.note(Key::Class, &name.0, &path, is_nth),
                Component::ID(name) => self.note(Key::Id, &name.0, &path, is_nth),
                Component::AttributeInNoNamespaceExists {
                    local_name,
                    local_name_lower,
                } => {
                    self.note(Key::Attribute, &local_name.0, &path, is_nth);
                    self.note(Key::Attribute, &local_name_lower.0, &path, is_nth);
                }
                Component::AttributeInNoNamespace { local_name, .. } => {
                    self.note(Key::Attribute, &local_name.0, &path, is_nth);
                }
                Component::AttributeOther(attribute) => {
                    self.note(Key::Attribute, &attribute.local_name.0, &path, is_nth);
                    self.note(Key::Attribute, &attribute.local_name_lower.0, &path, is_nth);
                }
                Component::Negation(list) | Component::Is(list) | Component::Where(list) => {
                    for inner in list.slice() {
                        self.walk(inner, &path, is_nth);
                    }
                }
                Component::NthOf(data) => {
                    for inner in data.selectors() {
                        self.walk(inner, &path, true);
                    }
                }
                Component::Host(Some(inner)) | Component::Slotted(inner) => {
                    self.walk(inner, &path, is_nth);
                }
                Component::NonTSPseudoClass(crate::select::PseudoClass::HostContext(list)) => {
                    let mut outer = vec![Combinator::Descendant];
                    outer.extend_from_slice(&path);
                    for inner in list.slice() {
                        self.walk(inner, &outer, is_nth);
                    }
                }
                _ => {}
            }
        }
    }

    fn note(&mut self, key: Key, name: &str, path: &[Combinator], is_nth: bool) {
        let map = match key {
            Key::Class => &mut self.classes,
            Key::Id => &mut self.ids,
            Key::Attribute => &mut self.attributes,
        };
        let scope = if is_nth {
            Scope::EVERYTHING
        } else {
            Scope::of(path)
        };
        map.entry(name.to_owned()).or_default().merge(scope);
    }

    pub fn class(&self, name: &str) -> Option<Scope> {
        self.classes.get(name).copied()
    }

    pub fn id(&self, name: &str) -> Option<Scope> {
        self.ids.get(name).copied()
    }

    pub fn attribute(&self, name: &str) -> Option<Scope> {
        self.attributes.get(name).copied()
    }
}
