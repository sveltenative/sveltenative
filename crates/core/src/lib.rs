pub mod css;
pub mod ffi;
pub mod layout;
pub mod select;
pub mod style;
pub mod text;
pub mod tree;
pub mod values;

use layout::{Frame, Layout, RenderNode};
use style::{ComputedStyle, Env, Styler};
use taffy::style::Overflow;
use text::TextMeasurer;
use tree::{Element, HTML, Kind, NodeId, State, Tree};

pub mod op {
    pub const CREATE_ELEMENT: u32 = 1;
    pub const CREATE_TEXT: u32 = 2;
    pub const CREATE_COMMENT: u32 = 3;
    pub const CREATE_FRAGMENT: u32 = 4;
    pub const INSERT: u32 = 5;
    pub const REMOVE: u32 = 6;
    pub const SET_TEXT: u32 = 7;
    pub const SET_ATTR: u32 = 8;
    pub const REMOVE_ATTR: u32 = 9;
    pub const SET_STATE: u32 = 10;
    pub const ADD_SHEET: u32 = 11;
    pub const REMOVE_SHEET: u32 = 12;
    pub const DESTROY: u32 = 13;
    pub const NONE: u32 = u32::MAX;
}

#[derive(Debug)]
pub enum OpError {
    Truncated(usize),
    Unknown(u32, usize),
    MissingString(u32),
    MissingNode(u32, usize),
}

pub struct Core {
    tree: Tree,
    styler: Styler,
    env: Env,
    styles: Vec<Option<ComputedStyle>>,
    render: Vec<RenderNode>,
    dirty: bool,
    measurer: Box<dyn TextMeasurer>,
    scroll: std::collections::HashMap<NodeId, (f32, f32)>,
}

impl Core {
    pub fn new(measurer: Box<dyn TextMeasurer>) -> Self {
        Self {
            tree: Tree::new(),
            styler: Styler::new(),
            env: Env::default(),
            styles: Vec::new(),
            render: Vec::new(),
            dirty: true,
            measurer,
            scroll: std::collections::HashMap::new(),
        }
    }

    pub fn tree(&self) -> &Tree {
        &self.tree
    }

    pub fn set_env(&mut self, env: Env) {
        self.env = env;
        self.dirty = true;
    }

    pub fn env(&self) -> Env {
        self.env
    }

    pub fn apply(&mut self, words: &[u32], strings: &[String]) -> Result<(), OpError> {
        let text = |index: u32| {
            strings
                .get(index as usize)
                .ok_or(OpError::MissingString(index))
        };
        let mut at = 0;
        while at < words.len() {
            let code = words[at];
            let arity = match code {
                op::CREATE_COMMENT
                | op::CREATE_FRAGMENT
                | op::REMOVE
                | op::REMOVE_SHEET
                | op::DESTROY => 1,
                op::CREATE_ELEMENT
                | op::CREATE_TEXT
                | op::SET_TEXT
                | op::REMOVE_ATTR
                | op::SET_STATE
                | op::ADD_SHEET => 2,
                op::INSERT | op::SET_ATTR => 3,
                _ => return Err(OpError::Unknown(code, at)),
            };
            let args = words
                .get(at + 1..at + 1 + arity)
                .ok_or(OpError::Truncated(at))?;
            match code {
                op::CREATE_ELEMENT => self
                    .tree
                    .create(args[0], Kind::Element(Element::new(text(args[1])?))),
                op::CREATE_TEXT => self
                    .tree
                    .create(args[0], Kind::Text(text(args[1])?.clone())),
                op::CREATE_COMMENT => self.tree.create(args[0], Kind::Comment),
                op::CREATE_FRAGMENT => self.tree.create(args[0], Kind::Fragment),
                op::INSERT => {
                    let anchor = (args[2] != op::NONE).then_some(args[2]);
                    for id in [Some(args[0]), Some(args[1]), anchor].into_iter().flatten() {
                        if self.tree.get(id).is_none() {
                            return Err(OpError::MissingNode(id, at));
                        }
                    }
                    self.tree.insert(args[0], args[1], anchor);
                }
                op::REMOVE if self.tree.get(args[0]).is_none() => {
                    return Err(OpError::MissingNode(args[0], at));
                }
                op::REMOVE => self.tree.detach(args[0]),
                op::SET_TEXT => {
                    if let Some(node) = self.tree.get_mut(args[0]) {
                        node.kind = Kind::Text(text(args[1])?.clone());
                    }
                }
                op::SET_ATTR => {
                    let (name, value) = (text(args[1])?, text(args[2])?);
                    if let Some(element) = self.tree.element_mut(args[0]) {
                        element.set_attr(name, value);
                    }
                }
                op::REMOVE_ATTR => {
                    let name = text(args[1])?;
                    if let Some(element) = self.tree.element_mut(args[0]) {
                        element.remove_attr(name);
                    }
                }
                op::SET_STATE => {
                    if let Some(element) = self.tree.element_mut(args[0]) {
                        element.state = State(
                            (element.state.0 & State::ACTIVE) | (args[1] as u8 & !State::ACTIVE),
                        );
                    }
                }
                op::ADD_SHEET => self.styler.add_sheet(args[0], text(args[1])?),
                op::REMOVE_SHEET => self.styler.remove_sheet(args[0]),
                _ => {
                    self.scroll.remove(&args[0]);
                    if self.tree.get(args[0]).is_none() {
                        return Err(OpError::MissingNode(args[0], at));
                    }
                    self.tree.destroy(args[0]);
                }
            }
            at += 1 + arity;
        }
        self.dirty = true;
        Ok(())
    }

    fn restyle(&mut self) {
        self.styler.prepare(&self.env);
        self.styles = vec![None; self.tree.capacity()];
        let initial = ComputedStyle::initial(&self.env);
        let html = self.styler.compute(
            &self.tree,
            HTML,
            &initial,
            &initial,
            &self.env,
            self.env.medium(),
        );
        let rem = html.font_size;
        let mut stack: Vec<NodeId> = self.tree.element_children(HTML).collect();
        self.styles[HTML as usize] = Some(html);
        while let Some(id) = stack.pop() {
            let parent = self.tree.node(id).parent.expect("attached");
            let parent_style = self.styles[parent as usize].clone().expect("parent styled");
            let style =
                self.styler
                    .compute(&self.tree, id, &parent_style, &initial, &self.env, rem);
            self.styles[id as usize] = Some(style);
            stack.extend(self.tree.element_children(id));
        }
    }

    pub fn update(&mut self) {
        if !self.dirty {
            return;
        }
        self.restyle();
        self.render = Layout::new(&self.tree, &self.styles).run(
            self.env.width,
            self.env.height,
            self.measurer.as_ref(),
        );
        self.dirty = false;
    }

    pub fn render_nodes(&mut self) -> &[RenderNode] {
        self.update();
        &self.render
    }

    pub fn css_value(&mut self, id: NodeId, name: &str) -> Option<String> {
        self.update();
        let style = self.styles.get(id as usize).and_then(Option::as_ref)?;
        let side = |prefix: &str| match name.strip_prefix(prefix)? {
            "top" => Some(0),
            "right" => Some(1),
            "bottom" => Some(2),
            "left" => Some(3),
            _ => None,
        };
        let used = match (side("margin-"), side("padding-")) {
            (Some(i), _) if style.margin[i].is_none_or(|len| len.pct != 0.0) => Some((i, true)),
            (_, Some(i)) if style.padding[i].pct != 0.0 => Some((i, false)),
            _ => None,
        };
        if let Some((i, is_margin)) = used
            && style.display != style::Display::None
            && let Some(node) = self.render.iter().find(|node| node.id == id)
        {
            let value = if is_margin {
                node.margin[i]
            } else {
                node.padding[i]
            };
            return Some(format!("{}px", values::serialize_number(value)));
        }
        style.css_value(name)
    }

    pub fn rendered(&self) -> &[RenderNode] {
        &self.render
    }

    pub fn style(&self, id: NodeId) -> Option<&ComputedStyle> {
        self.styles.get(id as usize).and_then(Option::as_ref)
    }

    pub fn computed(&mut self, id: NodeId) -> Option<&ComputedStyle> {
        self.update();
        self.styles.get(id as usize).and_then(Option::as_ref)
    }

    pub fn frame(&mut self, id: NodeId) -> Option<Frame> {
        self.update();
        self.render
            .iter()
            .find(|node| node.id == id)
            .map(|node| node.frame)
    }

    pub fn tag(&self, id: NodeId) -> Option<&str> {
        self.tree.element(id).map(|element| element.tag.as_str())
    }

    pub fn is_disabled(&self, id: NodeId) -> bool {
        self.tree.element(id).is_some_and(|element| {
            matches!(
                &*element.tag,
                "button" | "input" | "select" | "textarea" | "option" | "optgroup" | "fieldset"
            ) && element.attr("disabled").is_some()
        })
    }

    pub fn press(&mut self, id: Option<NodeId>) {
        let mut current = Some(HTML);
        let mut stack = Vec::new();
        while let Some(node) = current {
            stack.extend(self.tree.element_children(node));
            if let Some(element) = self.tree.element_mut(node) {
                element.state = State(element.state.0 & !State::ACTIVE);
            }
            current = stack.pop();
        }
        let mut current = id.filter(|&id| !self.is_disabled(id));
        while let Some(node) = current {
            if let Some(element) = self.tree.element_mut(node) {
                element.state = State(element.state.0 | State::ACTIVE);
            }
            current = self.tree.node(node).parent;
        }
        self.dirty = true;
    }

    pub fn set_scroll(&mut self, id: NodeId, x: f32, y: f32) {
        if x == 0.0 && y == 0.0 {
            self.scroll.remove(&id);
        } else {
            self.scroll.insert(id, (x, y));
        }
    }

    pub fn scroll_offset(&self, id: NodeId) -> (f32, f32) {
        self.scroll.get(&id).copied().unwrap_or((0.0, 0.0))
    }

    fn child_shift(&self, parent: NodeId) -> (f32, f32) {
        if parent == HTML {
            (0.0, 0.0)
        } else {
            self.scroll_offset(parent)
        }
    }

    fn viewport_overflow(&self) -> (Overflow, Overflow) {
        let of = |id: NodeId| {
            self.style(id)
                .map_or((Overflow::Visible, Overflow::Visible), |style| {
                    (style.overflow_x, style.overflow_y)
                })
        };
        let root = of(HTML);
        if root == (Overflow::Visible, Overflow::Visible) {
            of(tree::BODY)
        } else {
            root
        }
    }

    pub fn scroll_axes(&self, node: &RenderNode) -> u8 {
        let id = node.id;
        let scrolls = |overflow: Overflow| overflow == Overflow::Scroll;
        if id == HTML {
            let (x, y) = self.viewport_overflow();
            let open =
                |overflow: Overflow| matches!(overflow, Overflow::Visible | Overflow::Scroll);
            let horizontal = open(x) && node.content[0] > self.env.width + 0.5;
            let vertical = open(y) && node.content[1] > self.env.height + 0.5;
            return u8::from(horizontal) | (u8::from(vertical) << 1);
        }
        let Some(style) = self.style(id) else {
            return 0;
        };
        if id == tree::BODY
            && self.style(HTML).is_some_and(|html| {
                (html.overflow_x, html.overflow_y) == (Overflow::Visible, Overflow::Visible)
            })
        {
            return 0;
        }
        u8::from(scrolls(style.overflow_x)) | (u8::from(scrolls(style.overflow_y)) << 1)
    }

    pub fn control(&self, id: NodeId) -> Option<layout::Control> {
        layout::Control::of(&self.tree, id)
    }

    pub fn query(&self, scope: NodeId, selector: &str) -> Option<Vec<NodeId>> {
        self.tree.get(scope)?;
        select::query(&self.tree, scope, selector)
    }

    pub fn attribute(&self, id: NodeId, name: &str) -> Option<&str> {
        self.tree.element(id)?.attr(name)
    }

    pub fn hit_test(&mut self, x: f32, y: f32) -> Option<NodeId> {
        self.update();
        let mut origins = std::collections::HashMap::new();
        let mut hit = None;
        let viewport = self.scroll_offset(HTML);
        for node in &self.render {
            let (px, py) = match node.parent {
                Some(parent) => {
                    let (ox, oy) = origins.get(&parent).copied().unwrap_or((0.0, 0.0));
                    let (sx, sy) = self.child_shift(parent);
                    (ox - sx, oy - sy)
                }
                None => (-viewport.0, -viewport.1),
            };
            let (ax, ay) = (px + node.frame.x, py + node.frame.y);
            origins.insert(node.id, (ax, ay));
            let visible = self
                .styles
                .get(node.style_of as usize)
                .and_then(Option::as_ref)
                .is_some_and(|style| style.visible);
            if visible
                && x >= ax
                && y >= ay
                && x < ax + node.frame.width
                && y < ay + node.frame.height
            {
                hit = Some(node.style_of);
            }
        }
        let in_viewport = x >= 0.0 && y >= 0.0 && x < self.env.width && y < self.env.height;
        hit.or(in_viewport.then_some(HTML))
    }

    pub fn absolute_frame(&mut self, id: NodeId) -> Option<Frame> {
        self.update();
        let mut frame = self.render.iter().find(|node| node.id == id)?.clone();
        while let Some(parent) = frame.parent {
            let parent_node = self.render.iter().find(|node| node.id == parent)?;
            let (sx, sy) = self.child_shift(parent);
            frame.frame.x += parent_node.frame.x - sx;
            frame.frame.y += parent_node.frame.y - sy;
            frame.parent = parent_node.parent;
        }
        let (vx, vy) = self.scroll_offset(HTML);
        frame.frame.x -= vx;
        frame.frame.y -= vy;
        Some(frame.frame)
    }
}
