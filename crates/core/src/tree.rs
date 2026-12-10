pub type NodeId = u32;

pub const HTML: NodeId = 0;
pub const BODY: NodeId = 1;
pub const PSEUDO: NodeId = 0x4000_0000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Pseudo {
    Marker,
    Before,
    After,
}

impl Pseudo {
    pub const ALL: [Self; 3] = [Self::Marker, Self::Before, Self::After];

    pub fn tag(self) -> &'static str {
        match self {
            Self::Marker => "::marker",
            Self::Before => "::before",
            Self::After => "::after",
        }
    }

    pub fn of_tag(tag: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|pseudo| pseudo.tag() == tag)
    }
}

pub fn is_pseudo(id: NodeId) -> bool {
    id & PSEUDO != 0
}

#[derive(Debug, Clone, Default)]
pub struct NodeVec<T> {
    real: Vec<T>,
    pseudo: Vec<T>,
}

impl<T: Clone> NodeVec<T> {
    pub fn new() -> Self {
        Self {
            real: Vec::new(),
            pseudo: Vec::new(),
        }
    }

    pub fn ensure(&mut self, tree: &Tree, fill: T) {
        if self.real.len() < tree.nodes.len() {
            self.real.resize(tree.nodes.len(), fill.clone());
        }
        if self.pseudo.len() < tree.pseudo.len() {
            self.pseudo.resize(tree.pseudo.len(), fill);
        }
    }

    pub fn get(&self, id: NodeId) -> Option<&T> {
        if is_pseudo(id) {
            self.pseudo.get((id & !PSEUDO) as usize)
        } else {
            self.real.get(id as usize)
        }
    }

    pub fn get_mut(&mut self, id: NodeId) -> Option<&mut T> {
        if is_pseudo(id) {
            self.pseudo.get_mut((id & !PSEUDO) as usize)
        } else {
            self.real.get_mut(id as usize)
        }
    }

    pub fn clear(&mut self) {
        self.real.clear();
        self.pseudo.clear();
    }
}

impl<T: Clone> std::ops::Index<NodeId> for NodeVec<T> {
    type Output = T;

    fn index(&self, id: NodeId) -> &T {
        self.get(id).expect("node out of range")
    }
}

impl<T: Clone> std::ops::IndexMut<NodeId> for NodeVec<T> {
    fn index_mut(&mut self, id: NodeId) -> &mut T {
        self.get_mut(id).expect("node out of range")
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct State(pub u16);

impl State {
    pub const HOVER: u16 = 1;
    pub const ACTIVE: u16 = 2;
    pub const FOCUS: u16 = 4;
    pub const FOCUS_VISIBLE: u16 = 8;
    pub const VALID: u16 = 16;
    pub const INVALID: u16 = 32;
    pub const USER_VALIDITY: u16 = 64;
    pub const IN_RANGE: u16 = 128;
    pub const OUT_OF_RANGE: u16 = 256;
    pub const CONTEXT_MENU: u16 = 512;

    pub fn has(self, flag: u16) -> bool {
        self.0 & flag != 0
    }
}

#[derive(Debug, Clone)]
pub struct Element {
    pub tag: String,
    pub id: Option<String>,
    pub classes: Vec<String>,
    pub attrs: Vec<(String, String)>,
    pub style_attr: String,
    pub state: State,
    pub natural: Option<(f32, f32)>,
    pub label: Option<String>,
    pub svg: bool,
}

pub const NO_FILE: &str = "No file chosen";

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum LabeledInput {
    Submit,
    Reset,
    Button,
    File,
}

const SVG_MIXED_CASE: [&str; 32] = [
    "animateMotion",
    "animateTransform",
    "clipPath",
    "feBlend",
    "feColorMatrix",
    "feComponentTransfer",
    "feComposite",
    "feConvolveMatrix",
    "feDiffuseLighting",
    "feDisplacementMap",
    "feDistantLight",
    "feDropShadow",
    "feFlood",
    "feFuncA",
    "feFuncB",
    "feFuncG",
    "feFuncR",
    "feGaussianBlur",
    "feImage",
    "feMerge",
    "feMergeNode",
    "feMorphology",
    "feOffset",
    "fePointLight",
    "feSpecularLighting",
    "feSpotLight",
    "feTile",
    "feTurbulence",
    "foreignObject",
    "linearGradient",
    "radialGradient",
    "textPath",
];

impl Element {
    pub fn new(tag: &str) -> Self {
        let tag = if SVG_MIXED_CASE.contains(&tag) {
            tag.to_owned()
        } else {
            tag.to_ascii_lowercase()
        };
        Self {
            svg: tag == "svg",
            tag,
            id: None,
            classes: Vec::new(),
            attrs: Vec::new(),
            style_attr: String::new(),
            state: State::default(),
            natural: None,
            label: None,
        }
    }

    pub fn labeled_input(&self) -> Option<LabeledInput> {
        if self.tag != "input" || self.svg {
            return None;
        }
        match self.attr("type")?.to_ascii_lowercase().as_str() {
            "submit" => Some(LabeledInput::Submit),
            "reset" => Some(LabeledInput::Reset),
            "button" => Some(LabeledInput::Button),
            "file" => Some(LabeledInput::File),
            _ => None,
        }
    }

    pub fn file_status(&self) -> &str {
        self.label.as_deref().unwrap_or(NO_FILE)
    }

    pub fn file_button(&self) -> &'static str {
        if self.attr("multiple").is_some() {
            "Choose Files"
        } else {
            "Choose File"
        }
    }

    pub fn button_label(&self) -> &str {
        match (self.attr("value"), self.labeled_input()) {
            (Some(value), _) => value,
            (None, Some(LabeledInput::Submit)) => "Submit",
            (None, Some(LabeledInput::Reset)) => "Reset",
            _ => "",
        }
    }

    pub fn attr(&self, name: &str) -> Option<&str> {
        self.attrs
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }

    pub fn set_attr(&mut self, name: &str, value: &str) {
        match name {
            "class" => {
                self.classes = value.split_ascii_whitespace().map(str::to_owned).collect();
            }
            "id" => self.id = Some(value.to_owned()),
            "style" => self.style_attr = value.to_owned(),
            _ => {}
        }
        if let Some(entry) = self.attrs.iter_mut().find(|(key, _)| key == name) {
            entry.1 = value.to_owned();
        } else {
            self.attrs.push((name.to_owned(), value.to_owned()));
        }
    }

    pub fn remove_attr(&mut self, name: &str) {
        match name {
            "class" => self.classes.clear(),
            "id" => self.id = None,
            "style" => self.style_attr.clear(),
            _ => {}
        }
        self.attrs.retain(|(key, _)| key != name);
    }
}

#[derive(Debug, Clone)]
pub enum Kind {
    Element(Element),
    Text(String),
    Comment,
    Fragment,
}

#[derive(Debug, Clone)]
pub struct Node {
    pub kind: Kind,
    pub parent: Option<NodeId>,
    pub first_child: Option<NodeId>,
    pub last_child: Option<NodeId>,
    pub prev: Option<NodeId>,
    pub next: Option<NodeId>,
    pub anchors: std::cell::Cell<u8>,
}

pub const ANCHORS_HAS: u8 = 1;
pub const ANCHORS_HAS_NON_SUBJECT: u8 = 2;

impl Node {
    fn new(kind: Kind) -> Self {
        Self {
            kind,
            parent: None,
            first_child: None,
            last_child: None,
            prev: None,
            next: None,
            anchors: std::cell::Cell::new(0),
        }
    }

    pub fn element(&self) -> Option<&Element> {
        match &self.kind {
            Kind::Element(element) => Some(element),
            _ => None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Tree {
    nodes: Vec<Option<Node>>,
    pseudo: Vec<Option<Node>>,
    vacant: Vec<NodeId>,
    retired: Vec<NodeId>,
}

impl Default for Tree {
    fn default() -> Self {
        Self::new()
    }
}

impl Tree {
    pub fn new() -> Self {
        let mut tree = Self {
            nodes: Vec::new(),
            pseudo: Vec::new(),
            vacant: Vec::new(),
            retired: Vec::new(),
        };
        tree.create(HTML, Kind::Element(Element::new("html")));
        tree.create(BODY, Kind::Element(Element::new("body")));
        tree.insert(HTML, BODY, None);
        tree
    }

    pub fn create(&mut self, id: NodeId, kind: Kind) {
        let index = id as usize;
        if self.nodes.len() <= index {
            self.nodes.resize(index + 1, None);
        }
        if self.get(id).is_some() {
            self.detach(id);
        }
        self.nodes[index] = Some(Node::new(kind));
    }

    pub fn get(&self, id: NodeId) -> Option<&Node> {
        if is_pseudo(id) {
            return self
                .pseudo
                .get((id & !PSEUDO) as usize)
                .and_then(Option::as_ref);
        }
        self.nodes.get(id as usize).and_then(Option::as_ref)
    }

    pub fn get_mut(&mut self, id: NodeId) -> Option<&mut Node> {
        if is_pseudo(id) {
            return self
                .pseudo
                .get_mut((id & !PSEUDO) as usize)
                .and_then(Option::as_mut);
        }
        self.nodes.get_mut(id as usize).and_then(Option::as_mut)
    }

    fn slot(&mut self, id: NodeId) -> &mut Option<Node> {
        if is_pseudo(id) {
            &mut self.pseudo[(id & !PSEUDO) as usize]
        } else {
            &mut self.nodes[id as usize]
        }
    }

    pub fn recycle(&mut self) {
        self.vacant.append(&mut self.retired);
    }

    pub fn create_pseudo(&mut self, kind: Kind) -> NodeId {
        let id = self.vacant.pop().unwrap_or_else(|| {
            self.pseudo.push(None);
            PSEUDO | (self.pseudo.len() - 1) as NodeId
        });
        *self.slot(id) = Some(Node::new(kind));
        id
    }

    pub fn is_button(&self, id: NodeId) -> bool {
        let Some(element) = self.element(id) else {
            return false;
        };
        match element.tag.as_str() {
            "button" => true,
            "input" => matches!(
                element.labeled_input(),
                Some(LabeledInput::Submit | LabeledInput::Reset | LabeledInput::Button)
            ),
            "::before" => self
                .node(id)
                .parent
                .and_then(|parent| self.element(parent))
                .is_some_and(|parent| parent.labeled_input() == Some(LabeledInput::File)),
            _ => false,
        }
    }

    pub fn pseudo(&self, id: NodeId, pseudo: Pseudo) -> Option<NodeId> {
        let node = self.get(id)?;
        let candidates = match pseudo {
            Pseudo::After => [node.last_child, None],
            Pseudo::Marker | Pseudo::Before => [
                node.first_child,
                node.first_child.and_then(|first| self.node(first).next),
            ],
        };
        candidates.into_iter().flatten().find(|&child| {
            is_pseudo(child)
                && self
                    .element(child)
                    .is_some_and(|element| Pseudo::of_tag(&element.tag) == Some(pseudo))
        })
    }

    pub fn originating(&self, id: NodeId) -> NodeId {
        let mut current = id;
        while is_pseudo(current) {
            match self.get(current).and_then(|node| node.parent) {
                Some(parent) => current = parent,
                None => break,
            }
        }
        current
    }

    pub fn node(&self, id: NodeId) -> &Node {
        self.get(id).expect("unknown node")
    }

    fn node_mut(&mut self, id: NodeId) -> &mut Node {
        self.get_mut(id).expect("unknown node")
    }

    pub fn element(&self, id: NodeId) -> Option<&Element> {
        self.get(id).and_then(Node::element)
    }

    pub fn is_disabled(&self, id: NodeId) -> bool {
        let Some(element) = self.element(id) else {
            return false;
        };
        let parent = self.node(id).parent.and_then(|parent| self.element(parent));
        element.attr("disabled").is_some()
            && matches!(
                &*element.tag,
                "button" | "input" | "select" | "textarea" | "fieldset" | "optgroup" | "option"
            )
            || match &*element.tag {
                "option" => parent.is_some_and(|parent| {
                    parent.tag == "optgroup" && parent.attr("disabled").is_some()
                }),
                "button" | "input" | "select" | "textarea" | "fieldset" => {
                    self.in_disabled_fieldset(id)
                }
                _ => false,
            }
    }

    fn in_disabled_fieldset(&self, id: NodeId) -> bool {
        let mut child = id;
        while let Some(parent) = self.node(child).parent {
            if self.element(parent).is_some_and(|element| {
                element.tag == "fieldset" && element.attr("disabled").is_some()
            }) && self.element_children(parent).find(|&legend| {
                self.element(legend)
                    .is_some_and(|element| element.tag == "legend")
            }) != Some(child)
            {
                return true;
            }
            child = parent;
        }
        false
    }

    pub fn element_mut(&mut self, id: NodeId) -> Option<&mut Element> {
        match self.get_mut(id).map(|node| &mut node.kind) {
            Some(Kind::Element(element)) => Some(element),
            _ => None,
        }
    }

    pub fn detach(&mut self, id: NodeId) {
        let (parent, prev, next) = {
            let node = self.node(id);
            (node.parent, node.prev, node.next)
        };
        let Some(parent) = parent else { return };
        match prev {
            Some(prev) => self.node_mut(prev).next = next,
            None => self.node_mut(parent).first_child = next,
        }
        match next {
            Some(next) => self.node_mut(next).prev = prev,
            None => self.node_mut(parent).last_child = prev,
        }
        let node = self.node_mut(id);
        node.parent = None;
        node.prev = None;
        node.next = None;
    }

    pub fn insert(&mut self, parent: NodeId, child: NodeId, anchor: Option<NodeId>) {
        let anchor = match anchor {
            None if !is_pseudo(child) => self.pseudo(parent, Pseudo::After),
            anchor => anchor,
        };
        if matches!(self.node(child).kind, Kind::Fragment) {
            while let Some(first) = self.node(child).first_child {
                self.insert(parent, first, anchor);
            }
            return;
        }
        self.detach(child);
        let prev = match anchor {
            Some(anchor) => self.node(anchor).prev,
            None => self.node(parent).last_child,
        };
        assert!(
            prev != Some(child) && anchor != Some(child),
            "node {child} cannot be inserted next to itself"
        );
        {
            let node = self.node_mut(child);
            node.parent = Some(parent);
            node.prev = prev;
            node.next = anchor;
        }
        match prev {
            Some(prev) => self.node_mut(prev).next = Some(child),
            None => self.node_mut(parent).first_child = Some(child),
        }
        match anchor {
            Some(anchor) => self.node_mut(anchor).prev = Some(child),
            None => self.node_mut(parent).last_child = Some(child),
        }
        let inside = self
            .element(parent)
            .is_some_and(|element| element.svg && element.tag != "foreignObject");
        self.adopt(child, inside);
    }

    fn adopt(&mut self, id: NodeId, inside: bool) {
        let Some(element) = self.element_mut(id) else {
            return;
        };
        let svg = inside || element.tag == "svg";
        if element.svg == svg {
            return;
        }
        element.svg = svg;
        let inner = svg && element.tag != "foreignObject";
        let children: Vec<NodeId> = self.children(id).collect();
        for child in children {
            self.adopt(child, inner);
        }
    }

    pub fn svg_root(&self, id: NodeId) -> Option<NodeId> {
        let mut root = None;
        let mut current = Some(id);
        while let Some(node) = current {
            if !self.element(node).is_some_and(|element| element.svg) {
                break;
            }
            root = Some(node);
            current = self.node(node).parent;
        }
        root.filter(|&root| {
            self.element(root)
                .is_some_and(|element| element.tag == "svg")
        })
    }

    pub fn children(&self, id: NodeId) -> Children<'_> {
        Children {
            tree: self,
            next: self.node(id).first_child,
        }
    }

    pub fn element_children(&self, id: NodeId) -> impl Iterator<Item = NodeId> + '_ {
        self.children(id)
            .filter(|&child| !is_pseudo(child) && self.element(child).is_some())
    }

    pub fn capacity(&self) -> usize {
        self.nodes.len()
    }

    pub fn destroy(&mut self, id: NodeId) {
        if self.get(id).is_none() {
            return;
        }
        self.detach(id);
        let mut stack = vec![id];
        while let Some(current) = stack.pop() {
            stack.extend(self.children(current));
            *self.slot(current) = None;
            if is_pseudo(current) {
                self.retired.push(current);
            }
        }
    }

    pub fn is_attached(&self, id: NodeId) -> bool {
        let mut current = Some(id);
        while let Some(node) = current {
            if node == HTML {
                return true;
            }
            current = self.get(node).and_then(|n| n.parent);
        }
        false
    }
}

pub struct Children<'a> {
    tree: &'a Tree,
    next: Option<NodeId>,
}

impl Iterator for Children<'_> {
    type Item = NodeId;

    fn next(&mut self) -> Option<NodeId> {
        let current = self.next?;
        self.next = self.tree.node(current).next;
        Some(current)
    }
}
