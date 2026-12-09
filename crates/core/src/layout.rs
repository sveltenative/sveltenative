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
}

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
                || style.overflow_y != taffy::Overflow::Visible =>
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
        aspect_ratio: style.aspect_ratio,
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

pub struct Layout<'a> {
    tree: &'a Tree,
    styles: &'a [Option<ComputedStyle>],
    taffy: TaffyTree<Leaf>,
    owners: Vec<(taffy::NodeId, Owner)>,
}

impl<'a> Layout<'a> {
    pub fn new(tree: &'a Tree, styles: &'a [Option<ComputedStyle>]) -> Self {
        Self {
            tree,
            styles,
            taffy: {
                let mut taffy = TaffyTree::new();
                taffy.disable_rounding();
                taffy
            },
            owners: Vec::new(),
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
            .taffy
            .new_leaf_with_context(
                style,
                Leaf {
                    text,
                    style_of,
                    boxed,
                    sizing: None,
                },
            )
            .expect("taffy leaf");
        self.owners.push((node, owner));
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
                    let node = self
                        .taffy
                        .new_with_children(line, &children)
                        .expect("taffy node");
                    self.owners.push((node, Owner::Element(id)));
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

    fn control(&mut self, id: NodeId, style: &ComputedStyle) -> Option<taffy::NodeId> {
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
        let node = self
            .taffy
            .new_leaf_with_context(
                taffy_style(style),
                Leaf {
                    text: String::new(),
                    style_of: id,
                    boxed: true,
                    sizing: Some(Sizing {
                        control,
                        columns,
                        rows,
                    }),
                },
            )
            .expect("taffy leaf");
        self.owners.push((node, Owner::Element(id)));
        Some(node)
    }

    fn element(&mut self, id: NodeId) -> Option<taffy::NodeId> {
        let style = self.style(id)?;
        if style.display == Display::None {
            return None;
        }
        if let Some(node) = self.control(id, style) {
            return Some(node);
        }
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
        } else {
            let mut run: Vec<Item> = Vec::new();
            let flush =
                |layout: &mut Self, run: &mut Vec<Item>, children: &mut Vec<taffy::NodeId>| {
                    if run.iter().all(|item| layout.blank(*item)) {
                        run.clear();
                        return;
                    }
                    let line_children = layout.inline_run(run, id);
                    run.clear();
                    if line_children.is_empty() {
                        return;
                    }
                    let node = layout
                        .taffy
                        .new_with_children(line_style(style), &line_children)
                        .expect("taffy line");
                    layout.owners.push((node, Owner::Anonymous));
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
        }
        let node = self
            .taffy
            .new_with_children(taffy_style(style), &children)
            .expect("taffy node");
        self.owners.push((node, Owner::Element(id)));
        Some(node)
    }

    pub fn run(mut self, width: f32, height: f32, measurer: &dyn TextMeasurer) -> Vec<RenderNode> {
        let Some(html) = self.element(HTML) else {
            return Vec::new();
        };
        let root = self
            .taffy
            .new_with_children(
                Style {
                    display: TaffyDisplay::Block,
                    size: Size {
                        width: length(width),
                        height: length(height),
                    },
                    ..Style::default()
                },
                &[html],
            )
            .expect("taffy root");
        let styles = self.styles;
        self.taffy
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
                    let mut baseline = 0.0;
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
                            let measured = match leaf.sizing {
                                Some(sizing) => intrinsic(sizing, text_style, measurer),
                                None => measurer.measure(&leaf.text, text_style, max_width),
                            };
                            baseline = measured.baseline;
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
                    output.baselines.first = Some(baseline + top);
                    output
                },
            )
            .expect("taffy compute");

        let viewport = self.taffy.layout(root).expect("layout");
        let viewport_content = Size {
            width: width + viewport.scroll_width(),
            height: height + viewport.scroll_height(),
        };
        let mut absolute = std::collections::HashMap::new();
        let mut stack = vec![(root, 0.0f32, 0.0f32)];
        while let Some((node, x, y)) = stack.pop() {
            let layout = self.taffy.layout(node).expect("layout");
            let (ax, ay) = (x + layout.location.x, y + layout.location.y);
            absolute.insert(node, (ax, ay, layout.size.width, layout.size.height));
            for child in self.taffy.children(node).expect("children") {
                stack.push((child, ax, ay));
            }
        }

        let mut element_origin = std::collections::HashMap::new();
        for (node, owner) in &self.owners {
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
        for (node, owner) in &self.owners {
            let (x, y, width, height) = absolute[node];
            let (id, text, style_of) = match owner {
                Owner::Anonymous => continue,
                Owner::Element(id) => {
                    let text = self
                        .taffy
                        .get_node_context(*node)
                        .filter(|leaf| leaf.sizing.is_none())
                        .map(|leaf| leaf.text.clone());
                    (*id, text, *id)
                }
                Owner::Text(id) => {
                    let leaf = self.taffy.get_node_context(*node);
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
            let used = self.taffy.layout(*node).expect("layout");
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
        out.sort_by_key(|node| order_key(self.tree, node.id));
        out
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

fn order_key(tree: &Tree, id: NodeId) -> Vec<u32> {
    let mut path = Vec::new();
    let mut current = id;
    while let Some(parent) = tree.node(current).parent {
        let index = tree
            .children(parent)
            .position(|child| child == current)
            .unwrap_or(0);
        path.push(index as u32);
        current = parent;
    }
    path.reverse();
    path
}
