use std::ops::Range;

use taffy::style::Overflow;

use crate::Core;
use crate::layout::{Paint, RenderNode};
use crate::paint::{self, Projective};
use crate::style::{Display, Position};
use crate::tree::{BODY, HTML, NodeId};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Layer {
    pub order: i32,
    pub layered: bool,
    pub stacking: bool,
    pub boundary: bool,
}

pub struct PaintTree {
    pub start: usize,
    pub layers: Vec<Layer>,
    pub parents: Vec<Option<usize>>,
    pub offsets: Vec<[f32; 2]>,
    pub children: Vec<Vec<usize>>,
    pub roots: Vec<usize>,
}

impl PaintTree {
    pub fn layer(&self, index: usize) -> Layer {
        self.layers[index - self.start]
    }

    pub fn parent(&self, index: usize) -> Option<usize> {
        self.parents[index - self.start]
    }

    pub fn offset(&self, index: usize) -> [f32; 2] {
        self.offsets[index - self.start]
    }

    pub fn children(&self, index: usize) -> &[usize] {
        &self.children[index - self.start]
    }

    pub fn ordinals(&self) -> Vec<u32> {
        let mut out = vec![0; self.layers.len()];
        for list in self.children.iter().chain(std::iter::once(&self.roots)) {
            for (ordinal, &child) in list.iter().enumerate() {
                out[child - self.start] = ordinal as u32;
            }
        }
        out
    }

    pub fn painted(&self) -> Vec<usize> {
        let mut out = Vec::with_capacity(self.layers.len());
        let mut stack: Vec<usize> = self.roots.iter().rev().copied().collect();
        while let Some(index) = stack.pop() {
            out.push(index);
            stack.extend(self.children(index).iter().rev());
        }
        out
    }
}

pub fn placed(
    local: &paint::Matrix,
    offset: [f32; 2],
    perspective: Option<&paint::Matrix>,
) -> Projective {
    let full = paint::multiply(
        &paint::translation(f64::from(offset[0]), f64::from(offset[1]), 0.0),
        local,
    );
    paint::flatten(&perspective.map_or(full, |perspective| paint::multiply(perspective, &full)))
}

pub fn creates_stacking(name: &str) -> bool {
    matches!(
        name,
        "transform"
            | "translate"
            | "scale"
            | "rotate"
            | "opacity"
            | "filter"
            | "backdrop-filter"
            | "mix-blend-mode"
            | "perspective"
            | "isolation"
    )
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Slot {
    pub parent: Option<NodeId>,
    pub offset: [f32; 2],
    pub layer: Layer,
}

impl Core {
    pub fn layer(&self, node: &RenderNode) -> Layer {
        let Some(style) =
            (node.id == node.node && node.node == node.style_of && node.paint == Paint::Box)
                .then(|| self.style(node.node))
                .flatten()
        else {
            return Layer::default();
        };
        let positioned = style.position != Position::Static;
        let item = node
            .parent
            .and_then(|parent| self.style(parent))
            .is_some_and(|parent| {
                matches!(
                    parent.display,
                    Display::Flex | Display::InlineFlex | Display::Grid | Display::InlineGrid
                )
            });
        let z = style.z_index.filter(|_| positioned || item);
        let paint = &style.paint;
        let promised = paint.animated
            || (&*paint.will_change != "auto"
                && paint.will_change.split(", ").any(creates_stacking));
        let stacking = node.id == HTML
            || z.is_some()
            || matches!(style.position, Position::Fixed | Position::Sticky)
            || style.opacity < 1.0
            || paint.has_transform()
            || !paint.filters.is_empty()
            || !paint.backdrop.is_empty()
            || paint.blend != 0
            || paint.isolate
            || paint.perspective.is_some()
            || promised
            || crate::container::used_contain(style, false) & crate::container::CONTAIN_GROUPS != 0;
        let layered = positioned || stacking;
        let clips = node.id != BODY
            && (style.overflow_x != Overflow::Visible || style.overflow_y != Overflow::Visible);
        let order = match z {
            Some(z) if z < 0 => z,
            Some(z) if z > 0 => z.saturating_add(1),
            _ => i32::from(layered),
        };
        Layer {
            order,
            layered,
            stacking,
            boundary: stacking || clips,
        }
    }

    pub fn paint_order(&self, node: &RenderNode) -> i32 {
        self.layer(node).order
    }

    pub fn is_stacking_context(&self, node: &RenderNode) -> bool {
        self.layer(node).stacking
    }

    pub fn paint_tree(&self, range: Range<usize>) -> PaintTree {
        let start = range.start;
        let length = range.len();
        let mut layers = Vec::with_capacity(length);
        let mut parents = Vec::with_capacity(length);
        let mut offsets = Vec::with_capacity(length);
        let mut boundaries: Vec<usize> = Vec::with_capacity(length);
        let mut reaches: Vec<[f32; 2]> = Vec::with_capacity(length);
        let mut children: Vec<Vec<(i32, usize)>> = vec![Vec::new(); length];
        let mut roots = Vec::new();
        for index in range {
            let node = &self.render[index];
            let layer = self.layer(node);
            let frame = [node.frame.x, node.frame.y];
            let parent = self.parent_index(index).filter(|&parent| parent >= start);
            let (paint_parent, offset, reach, boundary) = match parent {
                None => (None, frame, frame, index),
                Some(parent) => {
                    let local = parent - start;
                    let enclosing = boundaries[local];
                    let base = if enclosing == parent {
                        [0.0, 0.0]
                    } else {
                        reaches[local]
                    };
                    let reach = [base[0] + frame[0], base[1] + frame[1]];
                    let (paint_parent, offset) = if layer.layered && enclosing != parent {
                        (enclosing, reach)
                    } else {
                        (parent, frame)
                    };
                    let boundary = if layer.boundary { index } else { enclosing };
                    (Some(paint_parent), offset, reach, boundary)
                }
            };
            match paint_parent {
                Some(paint_parent) => children[paint_parent - start].push((layer.order, index)),
                None => roots.push(index),
            }
            layers.push(layer);
            parents.push(paint_parent);
            offsets.push(offset);
            reaches.push(reach);
            boundaries.push(boundary);
        }
        let children = children
            .into_iter()
            .map(|mut list| {
                list.sort_by_key(|&(order, index)| (order, index));
                list.into_iter().map(|(_, index)| index).collect()
            })
            .collect();
        PaintTree {
            start,
            layers,
            parents,
            offsets,
            children,
            roots,
        }
    }

    fn enclosing_boundary(&self, mut index: usize) -> usize {
        while let Some(parent) = self.parent_index(index) {
            if self.layer(&self.render[index]).boundary {
                break;
            }
            index = parent;
        }
        index
    }

    pub fn slot(&self, index: usize) -> Slot {
        let node = &self.render[index];
        let layer = self.layer(node);
        let frame = [node.frame.x, node.frame.y];
        let Some(parent) = self.parent_index(index) else {
            return Slot {
                parent: node.parent,
                offset: frame,
                layer,
            };
        };
        if !layer.layered {
            return Slot {
                parent: node.parent,
                offset: frame,
                layer,
            };
        }
        let mut offset = frame;
        let mut current = parent;
        while !self.layer(&self.render[current]).boundary {
            let Some(next) = self.parent_index(current) else {
                break;
            };
            let frame = self.render[current].frame;
            offset = [offset[0] + frame.x, offset[1] + frame.y];
            current = next;
        }
        Slot {
            parent: Some(self.render[current].id),
            offset,
            layer,
        }
    }

    pub fn paint_children(&self, parent: NodeId) -> Vec<NodeId> {
        let Some(&start) = self.render_index.get(&parent) else {
            return Vec::new();
        };
        let owner = self.layer(&self.render[start]);
        let hoists = owner.boundary || self.parent_index(start).is_none();
        let mut seen: Vec<(bool, bool)> = vec![(false, owner.boundary)];
        let mut list: Vec<(i32, usize)> = Vec::new();
        let owner_node = self.render[start].node;
        for index in start + 1..self.render.len() {
            if self.render[index].node == owner_node {
                seen.push((true, false));
                continue;
            }
            let Some(up) = self.parent_index(index).filter(|&up| up >= start) else {
                break;
            };
            let (blocked, boundary) = seen[up - start];
            let layer = self.layer(&self.render[index]);
            let inner = up != start && (blocked || boundary);
            seen.push((inner, layer.boundary));
            if up == start && !layer.layered || hoists && layer.layered && !inner {
                list.push((layer.order, index));
            }
        }
        list.sort_by_key(|&(order, index)| (order, index));
        list.into_iter()
            .map(|(_, index)| self.render[index].id)
            .collect()
    }

    pub fn render_subtree(&self, position: usize) -> Range<usize> {
        let owner = self.render[position].node;
        let mut end = position + 1;
        while end < self.render.len()
            && (self.render[end].node == owner
                || self
                    .parent_index(end)
                    .is_some_and(|parent| parent >= position))
        {
            end += 1;
        }
        position..end
    }

    pub fn boundary_of(&self, id: NodeId) -> Option<NodeId> {
        let index = *self.render_index.get(&id)?;
        Some(self.render[self.enclosing_boundary(index)].id)
    }

    pub(crate) fn perspective_of(&self, index: usize) -> Option<paint::Matrix> {
        let parent = self.parent_index(index)?;
        let node = &self.render[parent];
        let style = self.style(node.style_of)?;
        paint::perspective_matrix(&style.paint, [node.frame.width, node.frame.height])
    }

    pub(crate) fn local(&self, index: usize, offset: [f32; 2]) -> Projective {
        let node = &self.render[index];
        let Some(local) = self.local_transform(node) else {
            return paint::shift(offset[0], offset[1]);
        };
        placed(&local, offset, self.perspective_of(index).as_ref())
    }

    pub fn host_transform(&self, index: usize) -> Projective {
        let node = &self.render[index];
        if self.local_transform(node).is_none() {
            return paint::IDENTITY_PROJECTIVE;
        }
        let offset = [node.frame.x, node.frame.y];
        paint::project(
            &paint::shift(-offset[0], -offset[1]),
            &self.local(index, offset),
        )
    }

    pub fn paint_layers(&mut self) -> Vec<(NodeId, u32)> {
        self.update();
        let mut out = Vec::new();
        let mut counter = 0;
        let mut ends = vec![self.main_len];
        for (_, nodes) in &self.surface_nodes {
            ends.push(ends[ends.len() - 1] + nodes.len());
        }
        for (at, &end) in ends.iter().enumerate() {
            let range = if at == 0 { 0 } else { ends[at - 1] }..end;
            let tree = self.paint_tree(range.clone());
            let mut layer_of: Vec<u32> = vec![0; range.len()];
            for index in tree.painted() {
                let layer = tree.layer(index);
                let starts = tree.parent(index).is_none() || layer.layered || layer.boundary;
                layer_of[index - range.start] = if starts {
                    counter += 1;
                    counter
                } else {
                    tree.parent(index)
                        .map_or(counter, |parent| layer_of[parent - range.start])
                };
                let node = &self.render[index];
                if node.id == node.node && !matches!(node.paint, Paint::Text { .. }) {
                    out.push((node.node, layer_of[index - range.start]));
                }
            }
        }
        out
    }
}
