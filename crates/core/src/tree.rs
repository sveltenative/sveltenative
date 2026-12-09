pub type NodeId = u32;

pub const HTML: NodeId = 0;
pub const BODY: NodeId = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct State(pub u8);

impl State {
    pub const HOVER: u8 = 1;
    pub const ACTIVE: u8 = 2;
    pub const FOCUS: u8 = 4;
    pub const FOCUS_VISIBLE: u8 = 8;

    pub fn has(self, flag: u8) -> bool {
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
    pub svg: bool,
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
}

impl Node {
    fn new(kind: Kind) -> Self {
        Self {
            kind,
            parent: None,
            first_child: None,
            last_child: None,
            prev: None,
            next: None,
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
}

impl Default for Tree {
    fn default() -> Self {
        Self::new()
    }
}

impl Tree {
    pub fn new() -> Self {
        let mut tree = Self { nodes: Vec::new() };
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
        self.nodes.get(id as usize).and_then(Option::as_ref)
    }

    pub fn get_mut(&mut self, id: NodeId) -> Option<&mut Node> {
        self.nodes.get_mut(id as usize).and_then(Option::as_mut)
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
            .filter(|&child| self.element(child).is_some())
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
            self.nodes[current as usize] = None;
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
