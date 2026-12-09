pub mod css;
pub mod ffi;
pub mod layout;
pub mod select;
pub mod style;
pub mod text;
pub mod tree;
pub mod values;

use layout::{Frame, Layout, LayoutState, RenderNode};
use style::{ComputedStyle, Env, Reach, Styler};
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
    pub const SET_NATURAL_SIZE: u32 = 14;
    pub const NONE: u32 = u32::MAX;
}

const RESTYLE_SELF: u8 = 1;
const RESTYLE_SUBTREE: u8 = 2;
const RESTYLE_DESCENDANTS: u8 = 4;

#[derive(Default)]
pub struct Changes {
    pub layout: bool,
    pub styles: Vec<NodeId>,
    pub attributes: Vec<NodeId>,
}

#[derive(Debug)]
pub enum OpError {
    Truncated(usize),
    Unknown(u32, usize),
    MissingString(u32),
    MissingNode(u32, usize),
    Hierarchy(usize),
}

pub struct Core {
    tree: Tree,
    styler: Styler,
    env: Env,
    styles: Vec<Option<ComputedStyle>>,
    restyle: Vec<u8>,
    full_restyle: bool,
    active: Vec<NodeId>,
    focused: Vec<NodeId>,
    layout: LayoutState,
    changes: Changes,
    render: Vec<RenderNode>,
    render_index: std::collections::HashMap<NodeId, usize>,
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
            restyle: Vec::new(),
            full_restyle: true,
            active: Vec::new(),
            focused: Vec::new(),
            layout: LayoutState::default(),
            changes: Changes {
                layout: true,
                ..Changes::default()
            },
            render: Vec::new(),
            render_index: std::collections::HashMap::new(),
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
        self.full_restyle = true;
        self.layout.invalidate(&self.tree, HTML);
        self.dirty = true;
    }

    fn invalidate(&mut self, id: NodeId, bits: u8) {
        if self.full_restyle || self.tree.get(id).is_none() {
            return;
        }
        if self.restyle.len() < self.tree.capacity() {
            self.restyle.resize(self.tree.capacity(), 0);
        }
        self.restyle[id as usize] |= bits;
        let mut current = self.tree.node(id).parent;
        while let Some(parent) = current {
            let flags = &mut self.restyle[parent as usize];
            if *flags & RESTYLE_DESCENDANTS != 0 {
                break;
            }
            *flags |= RESTYLE_DESCENDANTS;
            current = self.tree.node(parent).parent;
        }
    }

    fn children_changed(&mut self, parent: NodeId) {
        self.invalidate(parent, RESTYLE_SELF);
        self.content_changed(parent);
    }

    fn content_changed(&mut self, parent: NodeId) {
        let mut current = Some(parent);
        while let Some(id) = current {
            if auto_direction(&self.tree, id).is_some() {
                self.invalidate(id, RESTYLE_SUBTREE);
            }
            current = self.tree.get(id).and_then(|node| node.parent);
        }
    }

    fn focus_moved(&mut self, moved: &[NodeId]) {
        if !self.styler.dependencies().focus_within {
            return;
        }
        let holds_focus = self.focused.iter().any(|&focused| {
            std::iter::successors(Some(focused), |&id| {
                self.tree.get(id).and_then(|node| node.parent)
            })
            .any(|id| moved.contains(&id))
        });
        if holds_focus {
            for &id in moved {
                let ancestors: Vec<NodeId> =
                    std::iter::successors(self.tree.node(id).parent, |&id| {
                        self.tree.node(id).parent
                    })
                    .collect();
                self.ancestors_changed(&ancestors);
            }
        }
    }

    fn sibling_bits(&self) -> u8 {
        if self.styler.dependencies().sibling_descendants {
            RESTYLE_SUBTREE
        } else {
            RESTYLE_SELF
        }
    }

    fn element_siblings(&self, id: NodeId, reach: Reach, forward: bool) -> Vec<NodeId> {
        let step = |id: NodeId| {
            let node = self.tree.node(id);
            if forward { node.next } else { node.prev }
        };
        let siblings = std::iter::successors(step(id), |&id| step(id))
            .filter(|&id| self.tree.element(id).is_some());
        match reach {
            Reach::None => Vec::new(),
            Reach::Adjacent => siblings.take(1).collect(),
            Reach::All => siblings.collect(),
        }
    }

    fn position_changed(&mut self, id: NodeId) {
        let dependencies = self.styler.dependencies();
        let bits = self.sibling_bits();
        let following = dependencies.following.max(dependencies.siblings);
        for sibling in self
            .element_siblings(id, following, true)
            .into_iter()
            .chain(self.element_siblings(id, dependencies.preceding, false))
        {
            self.invalidate(sibling, bits);
        }
    }

    fn element_changed(&mut self, id: NodeId) {
        self.invalidate(id, RESTYLE_SUBTREE);
        let bits = self.sibling_bits();
        for sibling in self.element_siblings(id, self.styler.dependencies().siblings, true) {
            self.invalidate(sibling, bits);
        }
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
                op::INSERT | op::SET_ATTR | op::SET_NATURAL_SIZE => 3,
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
                    let is_cycle = std::iter::successors(Some(args[0]), |&id| {
                        self.tree.get(id).and_then(|node| node.parent)
                    })
                    .any(|id| id == args[1]);
                    if is_cycle
                        || anchor.is_some_and(|anchor| {
                            anchor == args[1] || self.tree.node(anchor).parent != Some(args[0])
                        })
                    {
                        return Err(OpError::Hierarchy(at));
                    }
                    let moved: Vec<NodeId> = match self.tree.node(args[1]).kind {
                        Kind::Fragment => self.tree.children(args[1]).collect(),
                        _ => vec![args[1]],
                    };
                    for &id in &moved {
                        if self.tree.node(id).parent.is_some() {
                            self.position_changed(id);
                        }
                    }
                    self.focus_moved(&moved);
                    self.tree.insert(args[0], args[1], anchor);
                    self.layout.invalidate(&self.tree, args[0]);
                    for &id in &moved {
                        self.invalidate(id, RESTYLE_SUBTREE);
                        self.position_changed(id);
                    }
                    self.focus_moved(&moved);
                    self.children_changed(args[0]);
                }
                op::REMOVE if self.tree.get(args[0]).is_none() => {
                    return Err(OpError::MissingNode(args[0], at));
                }
                op::REMOVE => {
                    let parent = self.tree.node(args[0]).parent;
                    if let Some(parent) = parent {
                        self.layout.invalidate(&self.tree, parent);
                    }
                    self.position_changed(args[0]);
                    self.focus_moved(&[args[0]]);
                    self.tree.detach(args[0]);
                    if let Some(parent) = parent {
                        self.children_changed(parent);
                    }
                }
                op::SET_TEXT => {
                    if let Some(node) = self.tree.get_mut(args[0]) {
                        node.kind = Kind::Text(text(args[1])?.clone());
                    }
                    if let Some(parent) = self.tree.get(args[0]).and_then(|node| node.parent) {
                        self.invalidate(parent, RESTYLE_SELF);
                        self.content_changed(parent);
                        self.layout.invalidate(&self.tree, parent);
                    }
                }
                op::SET_ATTR => {
                    let (name, value) = (text(args[1])?, text(args[2])?);
                    if let Some(element) = self.tree.element_mut(args[0]) {
                        element.set_attr(name, value);
                    }
                    self.attribute_changed(args[0]);
                }
                op::REMOVE_ATTR => {
                    let name = text(args[1])?;
                    if let Some(element) = self.tree.element_mut(args[0]) {
                        element.remove_attr(name);
                    }
                    self.attribute_changed(args[0]);
                }
                op::SET_STATE => {
                    if let Some(element) = self.tree.element_mut(args[0]) {
                        element.state = State(
                            (element.state.0 & State::ACTIVE) | (args[1] as u8 & !State::ACTIVE),
                        );
                        self.focused.retain(|&id| id != args[0]);
                        if element.state.has(State::FOCUS) {
                            self.focused.push(args[0]);
                        }
                    }
                    self.state_changed(args[0]);
                }
                op::SET_NATURAL_SIZE => {
                    if let Some(element) = self.tree.element_mut(args[0]) {
                        element.natural =
                            (args[1] > 0 && args[2] > 0).then(|| (args[1] as f32, args[2] as f32));
                    }
                    self.layout.invalidate(&self.tree, args[0]);
                }
                op::ADD_SHEET => {
                    self.styler.add_sheet(args[0], text(args[1])?);
                    self.full_restyle = true;
                }
                op::REMOVE_SHEET => {
                    self.styler.remove_sheet(args[0]);
                    self.full_restyle = true;
                }
                _ => {
                    self.scroll.remove(&args[0]);
                    if self.tree.get(args[0]).is_none() {
                        return Err(OpError::MissingNode(args[0], at));
                    }
                    if let Some(parent) = self.tree.node(args[0]).parent {
                        self.layout.invalidate(&self.tree, parent);
                        self.position_changed(args[0]);
                        self.focus_moved(&[args[0]]);
                        self.tree.detach(args[0]);
                        self.children_changed(parent);
                    }
                    self.tree.destroy(args[0]);
                    self.focused.retain(|&id| self.tree.get(id).is_some());
                    self.active.retain(|&id| self.tree.get(id).is_some());
                }
            }
            at += 1 + arity;
        }
        if self.styler.dependencies().relative {
            self.full_restyle = true;
        }
        self.dirty = true;
        Ok(())
    }

    fn attribute_changed(&mut self, id: NodeId) {
        self.element_changed(id);
        self.changes.attributes.push(id);
        if self
            .tree
            .element(id)
            .is_some_and(|element| matches!(element.tag.as_str(), "img" | "input" | "textarea"))
        {
            self.layout.invalidate(&self.tree, id);
        }
    }

    fn state_changed(&mut self, id: NodeId) {
        self.element_changed(id);
        let ancestors: Vec<NodeId> =
            std::iter::successors(self.tree.node(id).parent, |&id| self.tree.node(id).parent)
                .collect();
        self.ancestors_changed(&ancestors);
    }

    fn ancestors_changed(&mut self, ancestors: &[NodeId]) {
        let bits = if self.styler.dependencies().ancestor_states {
            RESTYLE_SUBTREE
        } else {
            RESTYLE_SELF
        };
        for &ancestor in ancestors {
            self.invalidate(ancestor, bits);
        }
    }

    fn restyle(&mut self) {
        let capacity = self.tree.capacity();
        self.styles.resize(capacity, None);
        self.restyle.resize(capacity, 0);
        let full = std::mem::take(&mut self.full_restyle);
        if full {
            self.styler.prepare(&self.env);
        }
        let initial = ComputedStyle::initial(&self.env);
        let mut rem = self.styles[HTML as usize]
            .as_ref()
            .map_or(self.env.medium(), |style| style.font_size);
        let mut stack = vec![(HTML, full)];
        while let Some((id, forced)) = stack.pop() {
            let flags = std::mem::take(&mut self.restyle[id as usize]);
            let mut force_children = forced || flags & RESTYLE_SUBTREE != 0;
            if force_children || flags & RESTYLE_SELF != 0 || self.styles[id as usize].is_none() {
                let mut style = match self.tree.node(id).parent.filter(|_| id != HTML) {
                    Some(parent) => {
                        let parent_style =
                            self.styles[parent as usize].clone().expect("parent styled");
                        self.styler
                            .compute(&self.tree, id, &parent_style, &initial, &self.env, rem)
                    }
                    None => self.styler.compute(
                        &self.tree,
                        id,
                        &initial,
                        &initial,
                        &self.env,
                        self.env.medium(),
                    ),
                };
                if let Some(rtl) = auto_direction(&self.tree, id) {
                    style.rtl = rtl;
                }
                if id == HTML && style.font_size != rem {
                    rem = style.font_size;
                    force_children = true;
                }
                if let Some(previous) = &self.styles[id as usize] {
                    if *previous != style {
                        force_children = true;
                        self.changes.styles.push(id);
                        if layout::affects_layout(previous, &style) {
                            self.layout.invalidate(&self.tree, id);
                        }
                        if layout::changes_box(previous, &style)
                            && let Some(parent) = self.tree.node(id).parent
                        {
                            self.layout.invalidate(&self.tree, parent);
                        }
                    }
                } else {
                    force_children = true;
                    self.layout.invalidate(&self.tree, id);
                }
                self.styles[id as usize] = Some(style);
            }
            if force_children || flags & RESTYLE_DESCENDANTS != 0 {
                stack.extend(
                    self.tree
                        .element_children(id)
                        .map(|child| (child, force_children)),
                );
            }
        }
    }

    pub fn update(&mut self) {
        if !self.dirty {
            return;
        }
        self.restyle();
        self.dirty = false;
        if !self.layout.needs_layout() {
            return;
        }
        self.render = Layout::new(
            &self.tree,
            &self.styles,
            &mut self.layout,
            self.measurer.as_ref(),
        )
        .run(self.env.width, self.env.height);
        self.changes.layout = true;
        self.render_index.clear();
        for (index, node) in self.render.iter().enumerate() {
            self.render_index.entry(node.id).or_insert(index);
        }
        self.dirty = false;
    }

    pub fn take_changes(&mut self) -> Changes {
        self.update();
        std::mem::take(&mut self.changes)
    }

    pub fn render_node(&self, id: NodeId) -> Option<&RenderNode> {
        self.render.get(*self.render_index.get(&id)?)
    }

    pub fn fragments(&self, node: NodeId) -> &[RenderNode] {
        let Some(&start) = self.render_index.get(&node) else {
            return &[];
        };
        let end = self.render[start..]
            .iter()
            .position(|fragment| fragment.node != node)
            .map_or(self.render.len(), |count| start + count);
        &self.render[start..end]
    }

    fn union(&self, node: NodeId) -> Option<RenderNode> {
        let fragments = self.fragments(node);
        let first = fragments.first()?;
        let mut union = first.clone();
        for fragment in &fragments[1..] {
            if fragment.paint.class() == first.paint.class() {
                union.frame = union.frame.union(fragment.frame);
            }
        }
        Some(union)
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
            && let Some(node) = self.render_node(id)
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
        self.union(id).map(|node| node.frame)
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
        let previous = std::mem::take(&mut self.active);
        for &node in &previous {
            if let Some(element) = self.tree.element_mut(node) {
                element.state = State(element.state.0 & !State::ACTIVE);
            }
        }
        let target = id.filter(|&id| !self.is_disabled(id));
        let mut current = target;
        while let Some(node) = current {
            if let Some(element) = self.tree.element_mut(node) {
                element.state = State(element.state.0 | State::ACTIVE);
                self.active.push(node);
            }
            current = self.tree.node(node).parent;
        }
        let chain = std::mem::take(&mut self.active);
        for nodes in [&previous, &chain] {
            if let Some((&target, ancestors)) = nodes.split_first() {
                self.element_changed(target);
                self.ancestors_changed(ancestors);
            }
        }
        self.active = chain;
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
            let visible = !node.hidden
                && self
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
        let frame = self.union(id)?;
        self.to_absolute(frame.parent, frame.frame)
    }

    pub fn absolute_fragments(&mut self, id: NodeId) -> Vec<Frame> {
        self.update();
        let fragments = self.fragments(id);
        let class = fragments.first().map(|fragment| fragment.paint.class());
        let fragments: Vec<(Option<NodeId>, Frame)> = fragments
            .iter()
            .filter(|fragment| Some(fragment.paint.class()) == class)
            .map(|fragment| (fragment.parent, fragment.frame))
            .collect();
        fragments
            .into_iter()
            .filter_map(|(parent, frame)| self.to_absolute(parent, frame))
            .collect()
    }

    fn to_absolute(&self, mut parent: Option<NodeId>, mut frame: Frame) -> Option<Frame> {
        while let Some(id) = parent {
            let parent_node = &self.render[*self.render_index.get(&id)?];
            let (sx, sy) = self.child_shift(id);
            frame.x += parent_node.frame.x - sx;
            frame.y += parent_node.frame.y - sy;
            parent = parent_node.parent;
        }
        let (vx, vy) = self.scroll_offset(HTML);
        frame.x -= vx;
        frame.y -= vy;
        Some(frame)
    }
}

pub fn auto_direction(tree: &Tree, id: NodeId) -> Option<bool> {
    let element = tree.element(id)?;
    let auto = match element.attr("dir").map(str::to_ascii_lowercase).as_deref() {
        Some("auto") => true,
        Some("ltr" | "rtl") => false,
        _ => element.tag == "bdi",
    };
    auto.then(|| first_strong(tree, id).unwrap_or(false))
}

fn first_strong(tree: &Tree, id: NodeId) -> Option<bool> {
    for child in tree.children(id) {
        match &tree.node(child).kind {
            Kind::Text(text) => {
                for ch in text.chars() {
                    match unicode_bidi::bidi_class(ch) {
                        unicode_bidi::BidiClass::L => return Some(false),
                        unicode_bidi::BidiClass::R | unicode_bidi::BidiClass::AL => {
                            return Some(true);
                        }
                        _ => {}
                    }
                }
            }
            Kind::Element(element) => {
                let skipped = matches!(
                    element.tag.as_str(),
                    "bdi" | "script" | "style" | "textarea"
                ) || element.attr("dir").is_some_and(|dir| {
                    ["ltr", "rtl", "auto"]
                        .iter()
                        .any(|valid| dir.eq_ignore_ascii_case(valid))
                });
                if !skipped && let Some(rtl) = first_strong(tree, child) {
                    return Some(rtl);
                }
            }
            Kind::Comment | Kind::Fragment => {}
        }
    }
    None
}
