use taffy::prelude::{TaffyTree, length};
use taffy::style::{
    AlignItems, AvailableSpace, Dimension, Display as TaffyDisplay, FlexDirection, FlexWrap,
    JustifyContent, LengthPercentage, LengthPercentageAuto, Position as TaffyPosition, Style,
};
use taffy::{Point, Rect, Size};

use crate::style::{ComputedStyle, Display, Position, TextAlign, WhiteSpace};
use crate::text::{Measured, TextMeasurer, collapse};
use crate::tree::{HTML, Kind, NodeId, Tree};
use crate::values::Len;
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Frame {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct RenderNode {
    pub id: NodeId,
    pub parent: Option<NodeId>,
    pub frame: Frame,
    pub text: Option<String>,
    pub style_of: NodeId,
    pub margin: [f32; 4],
    pub padding: [f32; 4],
    pub content: [f32; 2],
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Control {
    TextField,
    TextArea,
    Checkbox,
    Radio,
}

impl Control {
    pub fn of(tree: &Tree, id: NodeId) -> Option<Self> {
        let element = tree.element(id)?;
        match element.tag.as_str() {
            "textarea" => Some(Self::TextArea),
            "input" => match element
                .attr("type")
                .unwrap_or("text")
                .to_ascii_lowercase()
                .as_str()
            {
                "checkbox" => Some(Self::Checkbox),
                "radio" => Some(Self::Radio),
                "hidden" | "button" | "submit" | "reset" | "image" | "file" | "color" | "range" => {
                    None
                }
                _ => Some(Self::TextField),
            },
            _ => None,
        }
    }

    pub fn code(self) -> u8 {
        match self {
            Self::TextField => 1,
            Self::TextArea => 2,
            Self::Checkbox => 3,
            Self::Radio => 4,
        }
    }
}

#[derive(Clone, Copy)]
struct Sizing {
    control: Control,
    columns: f32,
    rows: f32,
}

struct Leaf {
    text: String,
    style_of: NodeId,
    boxed: bool,
    sizing: Option<Sizing>,
    natural: Option<(f32, f32)>,
    vector: Option<Option<f32>>,
    strut: bool,
}

#[derive(Clone, Copy)]
enum Owner {
    Element(NodeId),
    Text(NodeId),
    Anonymous,
}

fn snap(px: f32) -> f32 {
    (px * 64.0).trunc() / 64.0
}

fn lpa(value: Option<Len>) -> LengthPercentageAuto {
    match value {
        None => LengthPercentageAuto::auto(),
        Some(len) if len.pct != 0.0 && len.px == 0.0 => {
            LengthPercentageAuto::percent(len.pct / 100.0)
        }
        Some(len) => LengthPercentageAuto::length(snap(len.px)),
    }
}

fn lp(len: Len) -> LengthPercentage {
    if len.pct != 0.0 && len.px == 0.0 {
        LengthPercentage::percent(len.pct / 100.0)
    } else {
        LengthPercentage::length(snap(len.px))
    }
}

fn dimension(value: Option<Len>) -> Dimension {
    match value {
        None => Dimension::auto(),
        Some(len) if len.pct != 0.0 && len.px == 0.0 => Dimension::percent(len.pct / 100.0),
        Some(len) => Dimension::length(snap(len.px)),
    }
}

fn taffy_style(style: &ComputedStyle) -> Style {
    let mut out = box_style(style);
    crate::grid::apply(&style.grid, &mut out);
    out
}

fn box_style(style: &ComputedStyle) -> Style {
    let side = |values: [Option<Len>; 4]| Rect {
        top: lpa(values[0]),
        right: lpa(values[1]),
        bottom: lpa(values[2]),
        left: lpa(values[3]),
    };
    Style {
        display: match style.display {
            Display::None => TaffyDisplay::None,
            Display::Flex | Display::InlineFlex => TaffyDisplay::Flex,
            Display::Grid | Display::InlineGrid => TaffyDisplay::Grid,
            Display::InlineBlock => TaffyDisplay::FlowRoot,
            _ if style.overflow_x != taffy::Overflow::Visible
                || style.overflow_y != taffy::Overflow::Visible
                || style.container_type != crate::container::NORMAL =>
            {
                TaffyDisplay::FlowRoot
            }
            _ => TaffyDisplay::Block,
        },
        position: match style.position {
            Position::Static => TaffyPosition::Static,
            Position::Relative => TaffyPosition::Relative,
            Position::Absolute => TaffyPosition::Absolute,
            Position::Fixed => TaffyPosition::Fixed,
            Position::Sticky => TaffyPosition::Sticky,
        },
        inset: side(style.inset),
        size: Size {
            width: dimension(style.width),
            height: dimension(style.height),
        },
        min_size: Size {
            width: lpa(style.min_width),
            height: lpa(style.min_height),
        },
        max_size: Size {
            width: lpa(style.max_width),
            height: lpa(style.max_height),
        },
        aspect_ratio: style.aspect_ratio.filter(|_| !has_definite_size(style)),
        margin: side(style.margin),
        padding: Rect {
            top: lp(style.padding[0]),
            right: lp(style.padding[1]),
            bottom: lp(style.padding[2]),
            left: lp(style.padding[3]),
        },
        border: Rect {
            top: length(style.border(0)),
            right: length(style.border(1)),
            bottom: length(style.border(2)),
            left: length(style.border(3)),
        },
        box_sizing: style.box_sizing,
        overflow: Point {
            x: style.overflow_x,
            y: style.overflow_y,
        },
        scrollbar_width: 0.0,
        flex_direction: style.flex_direction,
        flex_wrap: style.flex_wrap,
        flex_grow: style.flex_grow,
        flex_shrink: style.flex_shrink,
        flex_basis: dimension(style.flex_basis),
        justify_content: style.justify_content,
        align_items: style.align_items,
        align_self: style.align_self,
        align_content: style.align_content,
        justify_items: style.justify_items,
        justify_self: style.justify_self,
        gap: Size {
            width: lp(style.column_gap.unwrap_or(Len::ZERO)),
            height: lp(style.row_gap.unwrap_or(Len::ZERO)),
        },
        ..Style::default()
    }
}

fn has_definite_size(style: &ComputedStyle) -> bool {
    style.width.is_some() && style.height.is_some_and(|height| height.pct == 0.0)
}

fn line_style(style: &ComputedStyle) -> Style {
    Style {
        display: TaffyDisplay::Flex,
        flex_direction: FlexDirection::Row,
        flex_wrap: if style.white_space == WhiteSpace::NoWrap
            || style.white_space == WhiteSpace::Pre
        {
            FlexWrap::NoWrap
        } else {
            FlexWrap::Wrap
        },
        align_items: AlignItems::BASELINE,
        justify_content: match style.text_align {
            TextAlign::Center => JustifyContent::CENTER,
            TextAlign::Right | TextAlign::End => JustifyContent::FLEX_END,
            _ => JustifyContent::FLEX_START,
        },
        ..Style::default()
    }
}

#[derive(Clone, Copy)]
enum Item {
    Element(NodeId),
    Text(NodeId),
}

fn container(
    taffy: &mut TaffyTree<Leaf>,
    style: Style,
    children: &[taffy::NodeId],
) -> taffy::NodeId {
    let node = taffy.new_leaf(style).expect("taffy node");
    taffy.set_children(node, children).expect("taffy children");
    node
}

const DIRTY: u8 = 1;
const DIRTY_DESCENDANTS: u8 = 2;

struct Built {
    node: taffy::NodeId,
    owned: Vec<(taffy::NodeId, Owner)>,
    roots: Vec<NodeId>,
}

#[derive(Default)]
struct Build {
    owned: Vec<(taffy::NodeId, Owner)>,
    roots: Vec<NodeId>,
}

pub struct LayoutState {
    taffy: TaffyTree<Leaf>,
    viewport: Option<taffy::NodeId>,
    built: HashMap<NodeId, Built>,
    flags: Vec<u8>,
    marked: Vec<NodeId>,
}

impl Default for LayoutState {
    fn default() -> Self {
        let mut taffy = TaffyTree::new();
        taffy.disable_rounding();
        Self {
            taffy,
            viewport: None,
            built: HashMap::new(),
            flags: Vec::new(),
            marked: Vec::new(),
        }
    }
}

impl LayoutState {
    pub fn needs_layout(&self) -> bool {
        self.viewport.is_none() || !self.marked.is_empty()
    }

    pub fn invalidate(&mut self, tree: &Tree, id: NodeId) {
        if self.viewport.is_none() {
            return;
        }
        let mut current = Some(id);
        while let Some(node) = current {
            if self.built.contains_key(&node) {
                break;
            }
            current = tree.get(node).and_then(|node| node.parent);
        }
        let Some(root) = current else { return };
        let mut bits = DIRTY;
        let mut current = Some(root);
        while let Some(node) = current {
            let index = node as usize;
            if self.flags.len() <= index {
                self.flags.resize(tree.capacity().max(index + 1), 0);
            }
            if self.flags[index] == 0 {
                self.marked.push(node);
            }
            self.flags[index] |= bits;
            bits = DIRTY_DESCENDANTS;
            current = tree.get(node).and_then(|node| node.parent);
        }
    }

    fn flags(&self, id: NodeId) -> u8 {
        self.flags.get(id as usize).copied().unwrap_or(0)
    }

    pub fn detailed(&self, id: NodeId) -> Option<&taffy::DetailedLayoutInfo> {
        Some(self.taffy.detailed_layout_info(self.built.get(&id)?.node))
    }
}

pub fn affects_layout(a: &ComputedStyle, b: &ComputedStyle) -> bool {
    a.display != b.display
        || a.position != b.position
        || a.font_size != b.font_size
        || a.font_weight != b.font_weight
        || a.italic != b.italic
        || a.font_family != b.font_family
        || a.line_height != b.line_height
        || a.letter_spacing != b.letter_spacing
        || a.white_space != b.white_space
        || a.text_transform != b.text_transform
        || a.text_align != b.text_align
        || a.appearance != b.appearance
        || taffy_style(a) != taffy_style(b)
}

pub fn changes_box(a: &ComputedStyle, b: &ComputedStyle) -> bool {
    a.display != b.display || a.position != b.position
}

pub struct Layout<'a> {
    tree: &'a Tree,
    styles: &'a [Option<ComputedStyle>],
    state: &'a mut LayoutState,
    building: Vec<Build>,
    claimed: HashSet<NodeId>,
    dropped: Vec<NodeId>,
}

impl<'a> Layout<'a> {
    pub fn new(
        tree: &'a Tree,
        styles: &'a [Option<ComputedStyle>],
        state: &'a mut LayoutState,
    ) -> Self {
        Self {
            tree,
            styles,
            state,
            building: Vec::new(),
            claimed: HashSet::new(),
            dropped: Vec::new(),
        }
    }

    fn own(&mut self, node: taffy::NodeId, owner: Owner) {
        if let Some(build) = self.building.last_mut() {
            build.owned.push((node, owner));
        }
    }

    fn style(&self, id: NodeId) -> Option<&'a ComputedStyle> {
        self.styles.get(id as usize).and_then(Option::as_ref)
    }

    fn items(&self, id: NodeId, out: &mut Vec<Item>) {
        for child in self.tree.children(id) {
            match &self.tree.node(child).kind {
                Kind::Text(_) => out.push(Item::Text(child)),
                Kind::Element(_) => match self.style(child).map(|s| s.display) {
                    Some(Display::None) | None => {}
                    Some(Display::Contents) => self.items(child, out),
                    Some(_) => out.push(Item::Element(child)),
                },
                Kind::Comment | Kind::Fragment => {}
            }
        }
    }

    fn only_text(&self, id: NodeId) -> bool {
        self.tree
            .children(id)
            .all(|child| !matches!(self.tree.node(child).kind, Kind::Element(_)))
    }

    fn text_of(&self, id: NodeId) -> String {
        let mut out = String::new();
        for child in self.tree.children(id) {
            if let Kind::Text(text) = &self.tree.node(child).kind {
                out.push_str(text);
            }
        }
        out
    }

    fn leaf(
        &mut self,
        style: Style,
        text: String,
        style_of: NodeId,
        owner: Owner,
    ) -> taffy::NodeId {
        let boxed = matches!(owner, Owner::Element(_));
        let node = self
            .state
            .taffy
            .new_leaf_with_context(
                style,
                Leaf {
                    text,
                    style_of,
                    boxed,
                    sizing: None,
                    natural: None,
                    vector: None,
                    strut: false,
                },
            )
            .expect("taffy leaf");
        self.own(node, owner);
        node
    }

    fn inline_item(
        &mut self,
        item: Item,
        parent: NodeId,
        trim_start: bool,
        trim_end: bool,
    ) -> Option<taffy::NodeId> {
        match item {
            Item::Text(id) => {
                let style = self.style(parent)?;
                let Kind::Text(raw) = &self.tree.node(id).kind else {
                    return None;
                };
                let mut text = collapse(raw, style);
                if matches!(style.white_space, WhiteSpace::Normal | WhiteSpace::NoWrap) {
                    if trim_start {
                        text = text.trim_start().to_owned();
                    }
                    if trim_end {
                        text = text.trim_end().to_owned();
                    }
                }
                if text.is_empty() {
                    return None;
                }
                Some(self.leaf(Style::default(), text, parent, Owner::Text(id)))
            }
            Item::Element(id) => {
                let style = self.style(id)?;
                if self.tree.element(id).is_some_and(is_replaced) {
                    return self.element(id);
                }
                if style.display == Display::Inline && self.only_text(id) {
                    let mut text = collapse(&self.text_of(id), style);
                    if matches!(style.white_space, WhiteSpace::Normal | WhiteSpace::NoWrap) {
                        if trim_start {
                            text = text.trim_start().to_owned();
                        }
                        if trim_end {
                            text = text.trim_end().to_owned();
                        }
                    }
                    let mut taffy_style = taffy_style(style);
                    taffy_style.display = TaffyDisplay::Block;
                    taffy_style.size = Size::auto();
                    return Some(self.leaf(taffy_style, text, id, Owner::Element(id)));
                }
                if style.display == Display::Inline {
                    let mut items = Vec::new();
                    self.items(id, &mut items);
                    let children = self.inline_run(&items, id);
                    let boxed = taffy_style(style);
                    let line = Style {
                        margin: boxed.margin,
                        padding: boxed.padding,
                        border: boxed.border,
                        ..line_style(style)
                    };
                    let node = container(&mut self.state.taffy, line, &children);
                    self.own(node, Owner::Element(id));
                    return Some(node);
                }
                self.element(id)
            }
        }
    }

    fn inline_run(&mut self, items: &[Item], parent: NodeId) -> Vec<taffy::NodeId> {
        let count = items.len();
        items
            .iter()
            .enumerate()
            .filter_map(|(index, item)| {
                self.inline_item(*item, parent, index == 0, index + 1 == count)
            })
            .collect()
    }

    fn is_inline_level(&self, item: Item) -> bool {
        match item {
            Item::Text(_) => true,
            Item::Element(id) => self.style(id).is_some_and(|s| {
                s.display.is_inline_level()
                    && !matches!(s.position, Position::Absolute | Position::Fixed)
            }),
        }
    }

    fn blank(&self, item: Item) -> bool {
        match item {
            Item::Text(id) => match &self.tree.node(id).kind {
                Kind::Text(text) => text.chars().all(char::is_whitespace),
                _ => true,
            },
            Item::Element(_) => false,
        }
    }

    fn control(&self, id: NodeId) -> Option<Leaf> {
        let control = Control::of(self.tree, id)?;
        let element = self.tree.element(id)?;
        let number = |name: &str, fallback: f32| {
            element
                .attr(name)
                .and_then(|value| value.trim().parse::<f32>().ok())
                .filter(|value| *value > 0.0)
                .unwrap_or(fallback)
        };
        let (columns, rows) = match control {
            Control::TextField => (number("size", 20.0), 1.0),
            Control::TextArea => (number("cols", 20.0), number("rows", 2.0)),
            Control::Checkbox | Control::Radio => (0.0, 0.0),
        };
        Some(Leaf {
            text: String::new(),
            style_of: id,
            boxed: true,
            sizing: Some(Sizing {
                control,
                columns,
                rows,
            }),
            natural: None,
            vector: None,
            strut: false,
        })
    }

    fn image(&self, id: NodeId, style: &ComputedStyle) -> Option<(Style, Leaf)> {
        let element = self
            .tree
            .element(id)
            .filter(|element| element.tag == "img")?;
        let natural = element.natural.unwrap_or((0.0, 0.0));
        let mut taffy_style = taffy_style(style);
        taffy_style.item_is_replaced = true;
        if style.aspect_ratio.is_none() && !has_definite_size(style) {
            let attribute = |name: &str| {
                element
                    .attr(name)
                    .and_then(|value| value.trim().parse::<f32>().ok())
                    .filter(|value| *value > 0.0)
            };
            taffy_style.aspect_ratio =
                match (element.natural, attribute("width"), attribute("height")) {
                    (Some((width, height)), _, _) => Some(width / height),
                    (None, Some(width), Some(height)) => Some(width / height),
                    _ => None,
                };
        }
        Some((
            taffy_style,
            Leaf {
                text: String::new(),
                style_of: id,
                boxed: true,
                sizing: None,
                natural: Some(natural),
                vector: None,
                strut: false,
            },
        ))
    }

    fn vector(&self, id: NodeId, style: &ComputedStyle) -> Option<(Style, Leaf)> {
        let element = self
            .tree
            .element(id)
            .filter(|element| element.svg && element.tag == "svg")?;
        let ratio = element
            .attr("viewBox")
            .and_then(crate::svg::view_box)
            .map(|[_, _, width, height]| width / height);
        let mut taffy_style = taffy_style(style);
        taffy_style.item_is_replaced = true;
        if style.aspect_ratio.is_none() && !has_definite_size(style) {
            taffy_style.aspect_ratio = ratio;
        }
        if ratio.is_some() && style.width.is_none() && style.height.is_none() {
            taffy_style.size.width = Dimension::percent(1.0);
        }
        Some((
            taffy_style,
            Leaf {
                text: String::new(),
                style_of: id,
                boxed: true,
                sizing: None,
                natural: None,
                vector: Some(ratio),
                strut: false,
            },
        ))
    }

    fn element(&mut self, id: NodeId) -> Option<taffy::NodeId> {
        let node = self.visit(id)?;
        if let Some(build) = self.building.last_mut() {
            build.roots.push(id);
        }
        Some(node)
    }

    fn visit(&mut self, id: NodeId) -> Option<taffy::NodeId> {
        let flags = self.state.flags(id);
        if flags & DIRTY == 0
            && let Some(built) = self.state.built.get(&id)
        {
            let node = built.node;
            self.claimed.insert(id);
            if flags & DIRTY_DESCENDANTS != 0 {
                for root in built.roots.clone() {
                    if self.state.flags(root) != 0 {
                        self.visit(root);
                    }
                }
            }
            return Some(node);
        }
        let node = self.build(id)?;
        self.claimed.insert(id);
        Some(node)
    }

    fn build(&mut self, id: NodeId) -> Option<taffy::NodeId> {
        let style = self.style(id)?;
        if style.display == Display::None {
            return None;
        }
        let previous = self.state.built.remove(&id);
        if let Some(previous) = &previous {
            for (node, _) in &previous.owned {
                let _ = self.state.taffy.remove(*node);
            }
            self.dropped.extend(previous.roots.iter().copied());
        }
        self.building.push(Build::default());
        let (node_style, children, context) = if let Some(leaf) = self.control(id) {
            let node_style = Style {
                item_is_compressible_replaced: true,
                ..taffy_style(style)
            };
            (node_style, Vec::new(), Some(leaf))
        } else if let Some((node_style, leaf)) =
            self.image(id, style).or_else(|| self.vector(id, style))
        {
            (node_style, Vec::new(), Some(leaf))
        } else {
            (taffy_style(style), self.contents(id, style), None)
        };
        let build = self.building.pop().unwrap_or_default();
        let taffy = &mut self.state.taffy;
        let node = match previous {
            Some(previous) => {
                let node = previous.node;
                taffy.set_style(node, node_style).expect("taffy style");
                taffy.set_children(node, &children).expect("taffy children");
                taffy
                    .set_node_context(node, context)
                    .expect("taffy context");
                let mut current = taffy.parent(node);
                while let Some(parent) = current {
                    taffy.mark_dirty(parent).expect("taffy dirty");
                    current = taffy.parent(parent);
                }
                node
            }
            None => {
                let node = container(taffy, node_style, &children);
                if context.is_some() {
                    taffy
                        .set_node_context(node, context)
                        .expect("taffy context");
                }
                node
            }
        };
        self.state.built.insert(
            id,
            Built {
                node,
                owned: build.owned,
                roots: build.roots,
            },
        );
        Some(node)
    }

    fn contents(&mut self, id: NodeId, style: &'a ComputedStyle) -> Vec<taffy::NodeId> {
        let mut items = Vec::new();
        self.items(id, &mut items);
        let is_container = matches!(
            style.display,
            Display::Flex | Display::InlineFlex | Display::Grid | Display::InlineGrid
        );
        let mut children = Vec::new();
        if is_container {
            for item in items {
                if self.blank(item) {
                    continue;
                }
                if let Some(node) = self.inline_item(item, id, true, true) {
                    children.push(node);
                }
            }
            return children;
        }
        let mut run: Vec<Item> = Vec::new();
        let flush = |layout: &mut Self, run: &mut Vec<Item>, children: &mut Vec<taffy::NodeId>| {
            if run.iter().all(|item| layout.blank(*item)) {
                run.clear();
                return;
            }
            let has_own_text = run
                .iter()
                .any(|item| matches!(item, Item::Text(_)) && !layout.blank(*item));
            let mut line_children = layout.inline_run(run, id);
            run.clear();
            if line_children.is_empty() {
                return;
            }
            if !has_own_text {
                layout.strut(id, &mut line_children);
            }
            let node = container(&mut layout.state.taffy, line_style(style), &line_children);
            layout.own(node, Owner::Anonymous);
            children.push(node);
        };
        for item in items {
            if self.is_inline_level(item) {
                run.push(item);
            } else {
                flush(self, &mut run, &mut children);
                if let Item::Element(child) = item
                    && let Some(node) = self.element(child)
                {
                    children.push(node);
                }
            }
        }
        flush(self, &mut run, &mut children);
        children
    }

    fn strut(&mut self, id: NodeId, line: &mut [taffy::NodeId]) {
        let Some(first) = line.first_mut() else {
            return;
        };
        let strut = self
            .state
            .taffy
            .new_leaf_with_context(
                Style::default(),
                Leaf {
                    text: String::new(),
                    style_of: id,
                    boxed: false,
                    sizing: None,
                    natural: None,
                    vector: None,
                    strut: true,
                },
            )
            .expect("taffy strut");
        self.own(strut, Owner::Anonymous);
        let full = self
            .state
            .taffy
            .style(*first)
            .is_ok_and(|style| style.size.width == Dimension::percent(1.0));
        let group = container(
            &mut self.state.taffy,
            Style {
                display: TaffyDisplay::Flex,
                flex_direction: FlexDirection::Row,
                flex_wrap: FlexWrap::NoWrap,
                align_items: AlignItems::BASELINE,
                min_size: Size {
                    width: LengthPercentageAuto::length(0.0),
                    height: LengthPercentageAuto::auto(),
                },
                size: Size {
                    width: if full {
                        Dimension::percent(1.0)
                    } else {
                        Dimension::auto()
                    },
                    height: Dimension::auto(),
                },
                ..Style::default()
            },
            &[strut, *first],
        );
        self.own(group, Owner::Anonymous);
        *first = group;
    }

    fn free(&mut self, id: NodeId) {
        if self.claimed.contains(&id) {
            return;
        }
        let Some(built) = self.state.built.remove(&id) else {
            return;
        };
        let _ = self.state.taffy.remove(built.node);
        for (node, _) in built.owned {
            let _ = self.state.taffy.remove(node);
        }
        for root in built.roots {
            self.free(root);
        }
    }

    pub fn run(mut self, width: f32, height: f32, measurer: &dyn TextMeasurer) -> Vec<RenderNode> {
        let html = self.visit(HTML);
        for id in std::mem::take(&mut self.dropped) {
            self.free(id);
        }
        for id in std::mem::take(&mut self.state.marked) {
            if let Some(flags) = self.state.flags.get_mut(id as usize) {
                *flags = 0;
            }
        }
        let Some(html) = html else {
            *self.state = LayoutState::default();
            return Vec::new();
        };
        let viewport_style = Style {
            display: TaffyDisplay::Block,
            size: Size {
                width: length(width),
                height: length(height),
            },
            ..Style::default()
        };
        let taffy = &mut self.state.taffy;
        let root = match self.state.viewport {
            Some(root) => {
                if taffy
                    .style(root)
                    .is_ok_and(|style| *style != viewport_style)
                {
                    taffy.set_style(root, viewport_style).expect("taffy style");
                }
                if taffy
                    .children(root)
                    .is_ok_and(|children| children != [html])
                {
                    taffy.set_children(root, &[html]).expect("taffy children");
                }
                root
            }
            None => container(taffy, viewport_style, &[html]),
        };
        self.state.viewport = Some(root);
        let styles = self.styles;
        self.state
            .taffy
            .compute_layout_with_measure(
                root,
                Size {
                    width: AvailableSpace::Definite(width),
                    height: AvailableSpace::Definite(height),
                },
                |inputs, _node, context, style| {
                    let Some(leaf) = context else {
                        return taffy::compute_leaf_layout(
                            inputs,
                            style,
                            |_, _| 0.0,
                            |_, _| Size::ZERO,
                        );
                    };
                    let Some(text_style) =
                        styles.get(leaf.style_of as usize).and_then(Option::as_ref)
                    else {
                        return taffy::compute_leaf_layout(
                            inputs,
                            style,
                            |_, _| 0.0,
                            |_, _| Size::ZERO,
                        );
                    };
                    let mut baseline = None;
                    let mut output = taffy::compute_leaf_layout(
                        inputs,
                        style,
                        |_, _| 0.0,
                        |known, available| {
                            let max_width = known.width.or(match available.width {
                                AvailableSpace::Definite(w) => Some(w),
                                AvailableSpace::MinContent => Some(0.0),
                                AvailableSpace::MaxContent => None,
                            });
                            let measured = match (leaf.natural, leaf.sizing) {
                                _ if leaf.strut => Measured {
                                    width: 0.0,
                                    ..measurer.measure("0", text_style, None)
                                },
                                _ if let Some(ratio) = leaf.vector => {
                                    let fill = match available.width {
                                        AvailableSpace::Definite(width) => width,
                                        _ => 0.0,
                                    };
                                    vector(ratio, known, fill)
                                }
                                (Some(natural), _) => replaced(natural, known),
                                (None, Some(sizing)) => intrinsic(sizing, text_style, measurer),
                                (None, None) => measurer.measure(&leaf.text, text_style, max_width),
                            };
                            baseline = Some(measured.baseline);
                            Size {
                                width: known.width.unwrap_or(measured.width),
                                height: known.height.unwrap_or(measured.height),
                            }
                        },
                    );
                    let top = if leaf.boxed {
                        text_style.padding[0].px + text_style.border(0)
                    } else {
                        0.0
                    };
                    output.baselines.first = Some(match (leaf.natural, leaf.sizing) {
                        _ if leaf.vector.is_some() => {
                            output.size.height
                                + text_style.margin[2].map_or(0.0, |margin| margin.px)
                        }
                        (Some(_), _) => {
                            output.size.height
                                + text_style.margin[2].map_or(0.0, |margin| margin.px)
                        }
                        (None, Some(sizing)) => {
                            top + baseline
                                .unwrap_or_else(|| intrinsic(sizing, text_style, measurer).baseline)
                        }
                        (None, None) => top + baseline.unwrap_or(0.0),
                    });
                    if leaf.boxed {
                        output.scrollable_overflow_rect = taffy::tree::ScrollableOverflow::ZERO;
                    }
                    output
                },
            )
            .expect("taffy compute");

        let taffy = &self.state.taffy;
        let viewport = taffy.layout(root).expect("layout");
        let viewport_content = Size {
            width: width + viewport.scroll_width(),
            height: height + viewport.scroll_height(),
        };
        let mut absolute = std::collections::HashMap::new();
        let mut stack = vec![(root, 0.0f32, 0.0f32)];
        while let Some((node, x, y)) = stack.pop() {
            let layout = taffy.layout(node).expect("layout");
            let (ax, ay) = (x + layout.location.x, y + layout.location.y);
            absolute.insert(node, (ax, ay, layout.size.width, layout.size.height));
            for child in taffy.children(node).expect("children") {
                stack.push((child, ax, ay));
            }
        }

        let mut owners = Vec::with_capacity(absolute.len());
        for (id, built) in &self.state.built {
            owners.push((built.node, Owner::Element(*id)));
            owners.extend(built.owned.iter().copied());
        }
        owners.retain(|(node, _)| absolute.contains_key(node));
        let mut element_origin = std::collections::HashMap::new();
        for (node, owner) in &owners {
            if let Owner::Element(id) = owner {
                let (x, y, _, _) = absolute[node];
                element_origin.insert(*id, (x, y));
            }
        }
        let render_parent = |id: NodeId| -> Option<NodeId> {
            let mut current = self.tree.node(id).parent;
            while let Some(parent) = current {
                if element_origin.contains_key(&parent) {
                    return Some(parent);
                }
                current = self.tree.node(parent).parent;
            }
            None
        };
        let mut out = Vec::new();
        for (node, owner) in &owners {
            let (x, y, width, height) = absolute[node];
            let (id, text, style_of) = match owner {
                Owner::Anonymous => continue,
                Owner::Element(id) => {
                    let text = taffy
                        .get_node_context(*node)
                        .filter(|leaf| leaf.sizing.is_none())
                        .map(|leaf| leaf.text.clone());
                    (*id, text, *id)
                }
                Owner::Text(id) => {
                    let leaf = taffy.get_node_context(*node);
                    (
                        *id,
                        leaf.map(|l| l.text.clone()),
                        leaf.map_or(*id, |l| l.style_of),
                    )
                }
            };
            let parent = render_parent(id);
            let (px, py) = parent
                .and_then(|p| element_origin.get(&p).copied())
                .unwrap_or((0.0, 0.0));
            let used = taffy.layout(*node).expect("layout");
            let sides =
                |rect: taffy::geometry::Rect<f32>| [rect.top, rect.right, rect.bottom, rect.left];
            let content = if id == HTML {
                [
                    viewport_content.width.max(width),
                    viewport_content.height.max(height),
                ]
            } else {
                let client = |size: f32, a: f32, b: f32, bar: f32| (size - a - b - bar).max(0.0);
                [
                    used.scroll_width()
                        + client(
                            width,
                            used.border.left,
                            used.border.right,
                            used.scrollbar_size.width,
                        ),
                    used.scroll_height()
                        + client(
                            height,
                            used.border.top,
                            used.border.bottom,
                            used.scrollbar_size.height,
                        ),
                ]
            };
            out.push(RenderNode {
                content,
                margin: sides(used.margin),
                padding: sides(used.padding),
                id,
                parent,
                frame: Frame {
                    x: x - px,
                    y: y - py,
                    width,
                    height,
                },
                text,
                style_of,
            });
        }
        tree_order(self.tree, out)
    }
}

fn is_replaced(element: &crate::tree::Element) -> bool {
    element.tag == "img" || (element.svg && element.tag == "svg")
}

fn vector(ratio: Option<f32>, known: Size<Option<f32>>, fill: f32) -> Measured {
    let (width, height) = match (known.width, known.height, ratio) {
        (Some(width), Some(height), _) => (width, height),
        (Some(width), None, Some(ratio)) => (width, width / ratio),
        (Some(width), None, None) => (width, 150.0),
        (None, Some(height), Some(ratio)) => (height * ratio, height),
        (None, Some(height), None) => (300.0, height),
        (None, None, Some(ratio)) => (fill, fill / ratio),
        (None, None, None) => (300.0, 150.0),
    };
    Measured {
        width,
        height,
        baseline: height,
    }
}

fn replaced(natural: (f32, f32), known: Size<Option<f32>>) -> Measured {
    let (natural_width, natural_height) = natural;
    let ratio =
        (natural_width > 0.0 && natural_height > 0.0).then(|| natural_width / natural_height);
    let (width, height) = match (known.width, known.height) {
        (Some(width), Some(height)) => (width, height),
        (Some(width), None) => (width, ratio.map_or(natural_height, |ratio| width / ratio)),
        (None, Some(height)) => (ratio.map_or(natural_width, |ratio| height * ratio), height),
        (None, None) => (natural_width, natural_height),
    };
    Measured {
        width,
        height,
        baseline: height,
    }
}

fn intrinsic(sizing: Sizing, style: &ComputedStyle, measurer: &dyn TextMeasurer) -> Measured {
    match sizing.control {
        Control::Checkbox | Control::Radio => {
            let side = if style.appearance { 13.0 } else { 0.0 };
            let inner = |a: usize, b: usize| {
                (side
                    - style.padding[a].px
                    - style.padding[b].px
                    - style.border(a)
                    - style.border(b))
                .max(0.0)
            };
            let height = inner(0, 2);
            Measured {
                width: inner(1, 3),
                height,
                baseline: height,
            }
        }
        Control::TextField | Control::TextArea => {
            let line = measurer.measure("0", style, None);
            Measured {
                width: (sizing.columns * line.width - 1e-3).ceil(),
                height: sizing.rows * line.height,
                baseline: line.baseline,
            }
        }
    }
}

fn tree_order(tree: &Tree, nodes: Vec<RenderNode>) -> Vec<RenderNode> {
    let mut by_id: std::collections::HashMap<NodeId, Vec<RenderNode>> =
        std::collections::HashMap::with_capacity(nodes.len());
    for node in nodes {
        by_id.entry(node.id).or_default().push(node);
    }
    let mut out = Vec::with_capacity(by_id.len());
    let mut stack = vec![HTML];
    while let Some(id) = stack.pop() {
        if let Some(group) = by_id.remove(&id) {
            out.extend(group);
        }
        let start = stack.len();
        stack.extend(tree.children(id));
        stack[start..].reverse();
    }
    out
}
