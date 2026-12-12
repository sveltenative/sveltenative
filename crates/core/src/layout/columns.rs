use taffy::style::{AvailableSpace, BoxSizing, Display as TaffyDisplay, Position as TaffyPosition};
use taffy::{
    LayoutInput, LayoutOutput, MaybeResolve, Point, RequestedAxis, RunMode, Size, SizingMode,
};

use super::{Content, EdgePaint, Layout, TablePaint, edges, resolve_calc};
use crate::multicol::Multicol;
use crate::style::{BorderStyle, ComputedStyle};
use crate::values::Rgba;

const EPSILON: f32 = 0.01;

pub(super) const UNTAGGED: u64 = u64::MAX;

#[derive(Clone, Copy)]
pub(super) struct Frag {
    pub container: usize,
    pub origin: (f32, f32),
    pub item: usize,
    pub pin: Option<usize>,
    pub shift: (f32, f32),
}

pub(super) struct Piece {
    pub segment: usize,
    pub x: f32,
    pub y: f32,
    pub height: f32,
    pub from: f32,
    pub span: [f32; 2],
    pub cut: u8,
}

impl Frag {
    pub fn tag(&self, segment: usize) -> u64 {
        ((self.container as u64) << 32) | segment as u64
    }

    pub fn with_pin(self, pin: Option<usize>) -> Self {
        Self {
            pin: pin.or(self.pin),
            ..self
        }
    }

    pub fn pieces(
        &self,
        columns: &Columns,
        x: f32,
        y: f32,
        height: f32,
        clone: bool,
    ) -> Vec<Piece> {
        let flow = y - self.origin.1;
        let base = self.origin.1 + self.shift.1;
        if columns.segments.is_empty() {
            return vec![Piece {
                segment: 0,
                x: x + self.shift.0,
                y: y + self.shift.1,
                height,
                from: flow,
                span: [flow, flow + height],
                cut: 0,
            }];
        }
        let content = |segment: usize, at: f32| {
            let found = columns.segments[segment];
            found.top + found.lead + (at - found.start)
        };
        let x_of = |segment: usize| x + columns.segments[segment].dx + self.shift.0;
        if let Some(pin) = self.pin {
            return vec![Piece {
                segment: pin,
                x: x_of(pin),
                y: base + content(pin, flow),
                height,
                from: flow,
                span: [flow, flow + height],
                cut: 0,
            }];
        }
        let range = columns.segments_of(self.item, flow, flow + height);
        let (first, last) = (*range.start(), *range.end());
        let outer = |at: f32, edge: fn(&(f32, f32, f32, f32)) -> f32| -> f32 {
            columns
                .clones
                .iter()
                .filter(|clone| clone.0 < flow - EPSILON && clone.0 < at && at < clone.1)
                .map(edge)
                .sum()
        };
        range
            .map(|segment| {
                let found = columns.segments[segment];
                let next = columns
                    .segments
                    .get(segment + 1)
                    .map_or(f32::INFINITY, |next| next.start);
                let top = if segment == first {
                    content(segment, flow)
                } else {
                    found.top + outer(found.start + EPSILON, |clone| clone.2)
                };
                let bottom = if segment == last {
                    content(segment, flow + height)
                } else {
                    found.top + found.height - outer(next - EPSILON, |clone| clone.3)
                };
                let cut = if clone {
                    0
                } else {
                    (if segment > first { super::CUT_TOP } else { 0 })
                        | if segment < last { super::CUT_BOTTOM } else { 0 }
                };
                Piece {
                    segment,
                    x: x_of(segment),
                    y: base + top,
                    height: (bottom - top).max(0.0),
                    from: found.start + top - found.top - found.lead,
                    span: [
                        if segment == first { flow } else { found.start },
                        if segment == last { flow + height } else { next },
                    ],
                    cut,
                }
            })
            .collect()
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Segment {
    pub start: f32,
    pub top: f32,
    pub height: f32,
    pub dx: f32,
    pub lead: f32,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub(super) struct Columns {
    pub segments: Vec<Segment>,
    pub items: Vec<(Vec<usize>, usize, usize)>,
    pub clones: Vec<(f32, f32, f32, f32)>,
}

impl Columns {
    pub fn item_of(&self, child: usize) -> usize {
        self.items
            .iter()
            .position(|(children, _, _)| children.contains(&child))
            .unwrap_or(0)
    }

    pub fn segment_at(&self, item: usize, y: f32) -> usize {
        let Some(&(_, from, to)) = self.items.get(item) else {
            return 0;
        };
        let mut found = from;
        for index in from..to {
            if self.segments[index].start <= y + EPSILON {
                found = index;
            }
        }
        found.min(self.segments.len().saturating_sub(1))
    }

    pub fn segments_of(
        &self,
        item: usize,
        top: f32,
        bottom: f32,
    ) -> std::ops::RangeInclusive<usize> {
        let first = self.segment_at(item, top);
        let last = self.segment_at(item, (bottom - 2.0 * EPSILON).max(top));
        first..=last.max(first)
    }
}

#[derive(Clone, Copy)]
struct Point_ {
    pos: f32,
    end: f32,
    forced: bool,
    avoid: bool,
    orphan: f32,
    lead: f32,
    tail: f32,
}

impl Point_ {
    fn avoided(&self, start: f32) -> bool {
        self.avoid || self.orphan < start - EPSILON
    }
}

#[derive(Default)]
struct Flow {
    points: Vec<Point_>,
    clones: Vec<(f32, f32, f32, f32)>,
    slices: Vec<(f32, f32, bool)>,
    tallest: f32,
    end: f32,
    total: f32,
}

impl Flow {
    fn edges(&self, at: f32) -> (f32, f32) {
        let mut edges = (0.0, 0.0);
        for &(top, bottom, lead, tail) in &self.clones {
            if top + EPSILON < at && at < bottom - EPSILON {
                edges.0 += lead;
                edges.1 += tail;
            }
        }
        edges
    }
}

struct Fill {
    columns: Vec<[f32; 2]>,
    leads: Vec<f32>,
    shortage: f32,
    overflowed: bool,
}

fn fill(flow: &Flow, height: f32, strict: bool) -> Fill {
    let mut columns = Vec::new();
    let mut leads = Vec::new();
    let mut shortage = f32::INFINITY;
    let mut overflowed = false;
    let mut start = 0.0f32;
    let mut lead = 0.0f32;
    let mut short = |need: f32| {
        if need > EPSILON {
            shortage = shortage.min(need);
        }
    };
    loop {
        leads.push(lead);
        let room = height - lead;
        let limit = start + room + EPSILON;
        if flow.end <= limit || columns.len() > 1000 {
            columns.push([start, flow.end]);
            break;
        }
        let target = start + room - flow.edges(start + room).1;
        if let Some(&(from, _, _)) = flow.slices.iter().find(|&&(from, to, avoid)| {
            from.max(start) < target - EPSILON && to > target + EPSILON && (!strict || !avoid)
        }) && !flow
            .points
            .iter()
            .any(|point| point.forced && point.pos > start + EPSILON && point.pos <= from)
        {
            columns.push([start, target]);
            start = target;
            lead = flow.edges(target).0;
            continue;
        }
        let after: Vec<&Point_> = flow
            .points
            .iter()
            .filter(|point| point.pos > start + EPSILON)
            .collect();
        let forced = after
            .iter()
            .find(|point| point.forced)
            .filter(|point| point.end <= limit);
        let good = after
            .iter()
            .take_while(|point| point.end <= limit)
            .filter(|point| {
                point.end + point.tail <= limit && (!point.avoided(start) || point.forced)
            })
            .last();
        let any = after
            .iter()
            .take_while(|point| point.end <= limit)
            .filter(|point| point.end + point.tail <= limit)
            .last();
        let chosen = match forced {
            Some(point) => Some(**point),
            None if strict => good.map(|point| **point),
            None => good.or(any).map(|point| **point),
        };
        let chosen = match chosen {
            Some(point) => {
                if !point.forced {
                    let next = after
                        .iter()
                        .find(|next| {
                            next.end + next.tail > limit && (!strict || !next.avoided(start))
                        })
                        .map_or(flow.end, |next| next.end + next.tail);
                    short(next - start - room);
                }
                point
            }
            None => {
                let next = after
                    .iter()
                    .find(|point| !strict || !point.avoided(start) || point.forced);
                let need = next.map_or(flow.end, |point| point.end + point.tail);
                short(need - start - room);
                overflowed = true;
                match next {
                    Some(point) => **point,
                    None => {
                        columns.push([start, flow.end]);
                        break;
                    }
                }
            }
        };
        columns.push([start, chosen.end]);
        start = chosen.pos;
        lead = chosen.lead;
    }
    Fill {
        columns,
        leads,
        shortage,
        overflowed,
    }
}

fn balance(flow: &Flow, count: usize, max: Option<f32>) -> (f32, Fill) {
    let mut height =
        crate::device::ceil_unit(f64::from(flow.total) / count as f64).max(flow.tallest);
    if let Some(max) = max {
        height = height.min(max);
    }
    for _ in 0..200 {
        let attempt = fill(flow, height, true);
        if attempt.columns.len() <= count && !attempt.overflowed {
            return (height, attempt);
        }
        let mut step = attempt.shortage;
        if attempt.columns.len() > count {
            let extra: f32 = attempt.columns[count..]
                .iter()
                .map(|column| column[1] - column[0])
                .sum();
            step = step.min(extra.max(crate::device::units().recip()));
        }
        if !step.is_finite() {
            break;
        }
        let next = height + step;
        if let Some(max) = max
            && next > max
        {
            return (max, fill(flow, max, false));
        }
        height = next;
    }
    (height, fill(flow, height, false))
}

pub(super) fn used_columns(
    content: f32,
    width: Option<f32>,
    count: Option<u32>,
    gap: f32,
) -> (usize, f32) {
    let fit = |width: f32| ((content + gap) / (width + gap)).floor().max(1.0) as usize;
    let count = match (width, count) {
        (None, Some(count)) => count as usize,
        (Some(width), None) => fit(width),
        (Some(width), Some(count)) => (count as usize).min(fit(width)),
        (None, None) => 1,
    };
    let column = ((content + gap) / count as f32 - gap).max(0.0);
    (count, crate::device::floor_unit(column))
}

impl Layout<'_> {
    pub(super) fn is_multicol(&self, b: usize) -> bool {
        let node = &self.state.boxes[b];
        node.content == Content::Flow
            && !node.children.is_empty()
            && matches!(
                node.style.display,
                TaffyDisplay::Block | TaffyDisplay::FlowRoot
            )
            && node
                .element
                .filter(|&id| id == node.style_of)
                .and_then(|id| self.style(id))
                .is_some_and(|style| style.multicol.is_container())
    }

    fn box_style(&self, b: usize) -> Option<&ComputedStyle> {
        let node = &self.state.boxes[b];
        node.element
            .or(Some(node.style_of))
            .and_then(|id| self.style(id))
    }

    pub(super) fn is_monolithic(&self, b: usize) -> bool {
        let node = &self.state.boxes[b];
        if !matches!(node.content, Content::Flow | Content::Inline)
            || !matches!(
                node.style.display,
                TaffyDisplay::Block | TaffyDisplay::FlowRoot
            )
            || node.style.overflow.x.is_scroll_container()
            || node.style.overflow.y.is_scroll_container()
            || node.style.float != taffy::Float::None
            || node.columns.is_some()
        {
            return true;
        }
        node.element
            .filter(|&id| id == node.style_of)
            .and_then(|id| self.style(id))
            .is_some_and(|style| {
                crate::container::used_contain(style, false) & crate::container::CONTAIN_SIZE != 0
            })
    }

    fn gather(&self, b: usize, top: f32, avoid: bool, flow: &mut Flow) {
        let mut previous: Option<(f32, crate::multicol::Break)> = None;
        for &child in &self.state.boxes[b].children {
            let node = &self.state.boxes[child];
            if matches!(
                node.style.position,
                TaffyPosition::Absolute | TaffyPosition::Fixed
            ) {
                continue;
            }
            let layout = node.layout;
            let child_top = top + layout.location.y;
            let bottom = child_top + layout.size.height;
            if node.style.float != taffy::Float::None {
                flow.tallest = flow.tallest.max(layout.size.height);
                continue;
            }
            let style = self.box_style(child);
            let before = style.map_or_else(Default::default, |style| style.multicol.break_before);
            let after = style.map_or_else(Default::default, |style| style.multicol.break_after);
            let inside = style.is_some_and(|style| style.multicol.break_inside.avoids_column());
            match previous {
                Some((end, previous_after)) => {
                    let forced = previous_after.forces_column() || before.forces_column();
                    flow.points.push(Point_ {
                        pos: if forced {
                            end.max(child_top - layout.margin.top)
                        } else {
                            child_top
                        },
                        end,
                        forced,
                        avoid: avoid || previous_after.avoids_column() || before.avoids_column(),
                        orphan: f32::INFINITY,
                        lead: 0.0,
                        tail: 0.0,
                    });
                }
                None if before.forces_column() => {
                    let pos = top.max(child_top - layout.margin.top);
                    flow.points.push(Point_ {
                        pos,
                        end: pos,
                        forced: true,
                        avoid: false,
                        orphan: f32::INFINITY,
                        lead: 0.0,
                        tail: 0.0,
                    });
                }
                None => {}
            }
            if self.is_monolithic(child) {
                flow.tallest = flow.tallest.max(layout.size.height);
            } else if let Some(inline) = &node.inline {
                let lines = &inline.lines;
                let (orphans, widows) =
                    style.map_or((2, 2), |style| (style.text.orphans, style.text.widows));
                for (index, line) in lines.iter().enumerate() {
                    flow.tallest = flow.tallest.max(line[3]);
                    if index == 0 {
                        continue;
                    }
                    let previous = lines[index - 1];
                    let after_count = (lines.len() - index) as u32;
                    flow.points.push(Point_ {
                        pos: child_top + line[1],
                        end: child_top + previous[1] + previous[3],
                        forced: false,
                        avoid: avoid || inside || after_count < widows,
                        orphan: index
                            .checked_sub(orphans as usize)
                            .map_or(f32::NEG_INFINITY, |line| child_top + lines[line][1]),
                        lead: 0.0,
                        tail: 0.0,
                    });
                }
            } else {
                self.gather(child, child_top, avoid || inside, flow);
            }
            if !self.is_monolithic(child) {
                if style.is_some_and(|style| style.multicol.clone) {
                    flow.clones.push((
                        child_top,
                        bottom,
                        layout.border.top + layout.padding.top,
                        layout.border.bottom + layout.padding.bottom,
                    ));
                }
                let content_end = match &node.inline {
                    Some(inline) => inline.lines.last().map(|line| line[1] + line[3]),
                    None => node
                        .children
                        .iter()
                        .map(|&grandchild| &self.state.boxes[grandchild])
                        .filter(|grandchild| {
                            grandchild.style.float == taffy::Float::None
                                && !matches!(
                                    grandchild.style.position,
                                    TaffyPosition::Absolute | TaffyPosition::Fixed
                                )
                        })
                        .map(|grandchild| {
                            grandchild.layout.location.y + grandchild.layout.size.height
                        })
                        .reduce(f32::max),
                }
                .unwrap_or(layout.padding.top + layout.border.top);
                let content_bottom =
                    layout.size.height - layout.padding.bottom - layout.border.bottom;
                if content_bottom > content_end + EPSILON {
                    flow.slices.push((
                        child_top + content_end,
                        child_top + content_bottom,
                        avoid || inside,
                    ));
                }
            }
            previous = Some((bottom, after));
        }
    }

    fn intrinsic_multicol(
        &mut self,
        b: usize,
        inputs: &LayoutInput,
        inline_edges: f32,
        multicol: &Multicol,
        gap: f32,
    ) -> f32 {
        let node = taffy::NodeId::from(b);
        let styled = self.state.boxes[b]
            .style
            .size
            .width
            .maybe_resolve(inputs.parent_size.width, resolve_calc);
        let measure = |this: &mut Self, available: AvailableSpace| {
            taffy::compute_block_layout(
                this,
                node,
                LayoutInput {
                    run_mode: RunMode::ComputeSize,
                    axis: RequestedAxis::Horizontal,
                    known_dimensions: Size::NONE,
                    available_space: Size {
                        width: available,
                        height: AvailableSpace::MaxContent,
                    },
                    ..*inputs
                },
                None,
            )
            .size
            .width
        };
        if styled.is_some() {
            return measure(self, inputs.available_space.width);
        }
        let low = (measure(self, AvailableSpace::MinContent) - inline_edges).max(0.0);
        let high = (measure(self, AvailableSpace::MaxContent) - inline_edges).max(0.0);
        let (low, high) = match multicol.width {
            Some(width) => (low.min(width), low.max(width)),
            None => (low, high),
        };
        let count = multicol.count.unwrap_or(1) as f32;
        let spread = |size: f32| size * count + (count - 1.0) * gap;
        let (low, high) = (spread(low), spread(high));
        let content = match inputs.available_space.width {
            AvailableSpace::MinContent => low,
            AvailableSpace::MaxContent => high,
            AvailableSpace::Definite(space) => (space - inline_edges).min(high).max(low),
        };
        content + inline_edges
    }

    fn lay_out_flow(&mut self, b: usize, children: Vec<usize>, width: f32, inputs: &LayoutInput) {
        self.state.boxes[b].children = children;
        taffy::compute_block_layout(
            self,
            taffy::NodeId::from(b),
            LayoutInput {
                run_mode: RunMode::PerformLayout,
                sizing_mode: SizingMode::InherentSize,
                axis: RequestedAxis::Both,
                known_dimensions: Size {
                    width: Some(width),
                    height: None,
                },
                available_space: Size {
                    width: AvailableSpace::Definite(width),
                    height: AvailableSpace::MaxContent,
                },
                vertical_margins_are_collapsible: taffy::Line::FALSE,
                ..*inputs
            },
            None,
        );
    }

    pub(super) fn compute_multicol(&mut self, b: usize, inputs: LayoutInput) -> LayoutOutput {
        let node = taffy::NodeId::from(b);
        let Some(style) = self.state.boxes[b].element.and_then(|id| self.style(id)) else {
            return taffy::compute_block_layout(self, node, inputs, None);
        };
        let multicol = style.multicol.clone();
        let basis = inputs.parent_size.width.unwrap_or(0.0);
        let (padding, border) = edges(style, basis);
        let inline_edges = padding[1] + padding[3] + border[1] + border[3];
        let content_top = padding[0] + border[0];
        let block_edges = content_top + padding[2] + border[2];
        let gap_of = |content: f32| {
            style
                .column_gap
                .map_or(style.font_size, |gap| gap.resolve(content))
                .max(0.0)
        };
        let width = match inputs.known_dimensions.width {
            Some(width) => width,
            None => self.intrinsic_multicol(b, &inputs, inline_edges, &multicol, gap_of(0.0)),
        };
        if inputs.run_mode == RunMode::ComputeSize && inputs.axis == RequestedAxis::Horizontal {
            return LayoutOutput::from_outer_size(Size { width, height: 0.0 });
        }
        self.state.fragmented = true;
        let content = (width - inline_edges).max(0.0);
        let gap = gap_of(content);
        let (count, column) = used_columns(content, multicol.width, multicol.count, gap);
        let rtl = style.rtl;
        let taffy_style = &self.state.boxes[b].style;
        let content_box = taffy_style.box_sizing == BoxSizing::ContentBox;
        let to_content = |value: f32| {
            if content_box {
                value
            } else {
                (value - block_edges).max(0.0)
            }
        };
        let definite = inputs
            .known_dimensions
            .height
            .map(|height| (height - block_edges).max(0.0))
            .or_else(|| {
                taffy_style
                    .size
                    .height
                    .maybe_resolve(inputs.parent_size.height, resolve_calc)
                    .map(to_content)
            });
        let ceiling = definite.or_else(|| {
            taffy_style
                .max_size
                .height
                .maybe_resolve(inputs.parent_size.height, resolve_calc)
                .map(to_content)
        });
        let children = self.state.boxes[b].children.clone();
        let is_spanner = |this: &Self, child: usize| {
            let node = &this.state.boxes[child];
            !matches!(
                node.style.position,
                TaffyPosition::Absolute | TaffyPosition::Fixed
            ) && node.style.float == taffy::Float::None
                && node
                    .element
                    .and_then(|id| this.style(id))
                    .is_some_and(|style| style.multicol.span_all)
        };
        let mut items: Vec<(Vec<usize>, bool)> = Vec::new();
        for &child in &children {
            if is_spanner(self, child) {
                items.push((vec![child], true));
            } else {
                match items.last_mut() {
                    Some((run, false)) => run.push(child),
                    _ => items.push((vec![child], false)),
                }
            }
        }
        let mut columns = Columns::default();
        let mut rules = Vec::new();
        let mut cursor = content_top;
        let last_run = items.iter().rposition(|(_, spanner)| !spanner);
        for (index, (members, spanner)) in items.iter().enumerate() {
            let from = columns.segments.len();
            if *spanner {
                self.lay_out_flow(b, members.clone(), width, &inputs);
                let margin = self.state.boxes[members[0]].layout.margin;
                let height = self.state.boxes[members[0]].layout.size.height;
                columns.segments.push(Segment {
                    start: content_top,
                    top: cursor,
                    height: margin.top + height + margin.bottom,
                    dx: 0.0,
                    lead: 0.0,
                });
                cursor += margin.top + height + margin.bottom;
            } else {
                self.lay_out_flow(b, members.clone(), column + inline_edges, &inputs);
                let mut flow = Flow::default();
                self.gather(b, -content_top, false, &mut flow);
                flow.points.sort_by(|a, b| a.pos.total_cmp(&b.pos));
                for point in &mut flow.points {
                    for &(top, bottom, lead, tail) in &flow.clones {
                        if point.end > top + EPSILON && point.pos < bottom - EPSILON {
                            point.lead += lead;
                            point.tail += tail;
                        }
                    }
                }
                columns
                    .clones
                    .extend(flow.clones.iter().map(|&(top, bottom, lead, tail)| {
                        (top + content_top, bottom + content_top, lead, tail)
                    }));
                for &member in members {
                    let layout = self.state.boxes[member].layout;
                    if matches!(
                        self.state.boxes[member].style.position,
                        TaffyPosition::Absolute | TaffyPosition::Fixed
                    ) {
                        continue;
                    }
                    let bottom = layout.location.y - content_top + layout.size.height;
                    flow.end = flow.end.max(bottom);
                    flow.total = flow.total.max(bottom + layout.margin.bottom);
                }
                let remaining = ceiling.map(|ceiling| (ceiling - (cursor - content_top)).max(0.0));
                let (height, filled) = match multicol.height {
                    Some(height) => (height, fill(&flow, height, false)),
                    None if multicol.fill_auto && Some(index) == last_run && definite.is_some() => {
                        let height = remaining.unwrap_or(0.0);
                        (height, fill(&flow, height, false))
                    }
                    None => balance(&flow, count, remaining),
                };
                let spans = filled.columns;
                let wraps = multicol.wraps() && multicol.height.is_some();
                let row_gap = style
                    .row_gap
                    .map_or(style.font_size, |gap| gap.resolve(0.0))
                    .max(0.0);
                let mut rows = 1;
                for (column_index, span) in spans.iter().enumerate() {
                    let (row, slot) = if wraps {
                        (column_index / count, column_index % count)
                    } else {
                        (0, column_index)
                    };
                    rows = rows.max(row + 1);
                    let offset =
                        crate::device::round_unit(slot as f32 * (content + gap) / count as f32);
                    columns.segments.push(Segment {
                        start: span[0] + content_top,
                        top: cursor + row as f32 * (height + row_gap),
                        height,
                        dx: if rtl {
                            content - column - offset
                        } else {
                            offset
                        },
                        lead: filled.leads.get(column_index).copied().unwrap_or(0.0),
                    });
                }
                self.rules(
                    &multicol,
                    style.color,
                    &columns.segments[from..],
                    [padding[3] + border[3], column, gap],
                    &mut rules,
                );
                cursor += rows as f32 * height + (rows - 1) as f32 * row_gap;
            }
            columns
                .items
                .push((members.clone(), from, columns.segments.len()));
        }
        self.state.boxes[b].children = children;
        let mut height = cursor - content_top;
        if let Some(definite) = definite {
            height = definite;
        }
        let used = taffy::compute_block_layout(
            self,
            node,
            LayoutInput {
                run_mode: RunMode::ComputeSize,
                axis: RequestedAxis::Vertical,
                known_dimensions: Size {
                    width: Some(width),
                    height: Some(height + block_edges),
                },
                ..inputs
            },
            None,
        );
        let outer = Size {
            width,
            height: inputs.known_dimensions.height.unwrap_or(used.size.height),
        };
        let mut right = 0.0f32;
        let mut left = 0.0f32;
        let mut bottom = 0.0f32;
        for segment in &columns.segments {
            left = left.min(segment.dx);
            right = right.max(segment.dx + column);
            bottom = bottom.max(segment.top + segment.height - border[0]);
        }
        let mut output = LayoutOutput::from_outer_size(outer);
        output.scrollable_overflow_rect = taffy::ScrollableOverflow::new(
            taffy::Rect {
                left: (left + padding[3]).min(0.0),
                right: (right + padding[3] + padding[1]).max(0.0),
                top: 0.0,
                bottom: (bottom + padding[2]).max(0.0),
            },
            Point { x: rtl, y: false },
        );
        if let Some(element) = self.state.boxes[b].element {
            if rules.is_empty() {
                self.state.tables.remove(&element);
            } else {
                self.state.tables.insert(
                    element,
                    TablePaint {
                        edges: rules,
                        ..TablePaint::default()
                    },
                );
            }
        }
        self.state.boxes[b].columns = Some(Box::new(columns));
        output
    }

    fn rules(
        &self,
        multicol: &Multicol,
        color: Rgba,
        segments: &[Segment],
        [origin, column, gap]: [f32; 3],
        out: &mut Vec<EdgePaint>,
    ) {
        let width = multicol.used_rule_width();
        if width <= 0.0 || matches!(multicol.rule_style, BorderStyle::None | BorderStyle::Hidden) {
            return;
        }
        let color = multicol.rule_color.resolve(color);
        for pair in segments.windows(2) {
            let [a, b] = [pair[0], pair[1]];
            if (a.top - b.top).abs() > EPSILON {
                continue;
            }
            let left = origin + a.dx.min(b.dx) + column;
            let x = left + (gap - width) / 2.0;
            let snap = crate::device::snap;
            let rect = [
                snap(x),
                snap(a.top),
                snap(x) + width,
                snap(a.top + a.height),
            ];
            super::table::rule_paints(out, rect, multicol.rule_style, color);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lines(count: usize, orphans: usize, widows: usize) -> Flow {
        let mut flow = Flow {
            tallest: 10.0,
            end: count as f32 * 10.0,
            total: count as f32 * 10.0,
            ..Flow::default()
        };
        for index in 1..count {
            flow.points.push(Point_ {
                pos: index as f32 * 10.0,
                end: index as f32 * 10.0,
                forced: false,
                avoid: count - index < widows,
                orphan: index
                    .checked_sub(orphans)
                    .map_or(f32::NEG_INFINITY, |line| line as f32 * 10.0),
                lead: 0.0,
                tail: 0.0,
            });
        }
        flow
    }

    #[test]
    fn balances_lines_evenly() {
        let (height, Fill { columns, .. }) = balance(&lines(10, 1, 1), 3, None);
        assert_eq!(height, 40.0);
        assert_eq!(columns, vec![[0.0, 40.0], [40.0, 80.0], [80.0, 100.0]]);
    }

    #[test]
    fn honors_orphans_and_widows() {
        let (height, Fill { columns, .. }) = balance(&lines(5, 2, 2), 2, None);
        assert_eq!(height, 30.0);
        assert_eq!(columns, vec![[0.0, 30.0], [30.0, 50.0]]);
    }

    #[test]
    fn stops_at_the_available_height() {
        let (height, Fill { columns, .. }) = balance(&lines(10, 1, 1), 2, Some(30.0));
        assert_eq!(height, 30.0);
        assert_eq!(columns.len(), 4);
    }

    #[test]
    fn slices_empty_block_space() {
        let flow = Flow {
            slices: vec![(0.0, 96.0, false)],
            end: 96.0,
            total: 96.0,
            ..Flow::default()
        };
        let (height, Fill { columns, .. }) = balance(&flow, 3, None);
        assert_eq!(height, 32.0);
        assert_eq!(columns, vec![[0.0, 32.0], [32.0, 64.0], [64.0, 96.0]]);
    }

    #[test]
    fn counts_columns_from_width_and_count() {
        assert_eq!(used_columns(300.0, Some(90.0), None, 16.0), (2, 142.0));
        assert_eq!(used_columns(320.0, None, Some(3), 10.0).0, 3);
        assert_eq!(used_columns(300.0, Some(90.0), Some(5), 16.0).0, 2);
    }
}
