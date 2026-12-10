use kurbo::{Cap, Join, Point, Shape, Stroke, StrokeOpts};

use crate::svg_path;

use crate::Core;
use crate::paint::{self, Affine};
use crate::tree::NodeId;
use crate::vector::concat;

pub const TRANSFORM: u32 = 0;
pub const TEXT: u32 = 1;
pub const LENGTH: u32 = 2;
pub const POINT: u32 = 3;
pub const FILL: u32 = 4;
pub const STROKE: u32 = 5;
pub const BOUNDS: u32 = 6;
pub const VIEWPORT: u32 = 7;

impl Core {
    pub fn svg_query(&mut self, id: NodeId, op: u32, text: &str, args: &[f32]) -> Option<Vec<f32>> {
        match op {
            TRANSFORM => {
                self.update();
                let (transform, offset) = self.svg_transform(id, text.parse().ok())?;
                let mut out = transform.to_vec();
                out.extend(offset);
                Some(out)
            }
            TEXT => {
                self.update();
                self.svg_chars(id)
            }
            VIEWPORT => {
                self.update();
                let root = self.tree.svg_root(id)?;
                let drawing = self.drawings.get(&root)?;
                let element = self.tree.element(id)?;
                let size = if id == root {
                    drawing.size
                } else {
                    crate::vector::viewport_size(element, *drawing.markup.viewports.get(&id)?)
                };
                let size = match element.attr("viewBox").and_then(crate::svg::view_box) {
                    Some([_, _, width, height]) => [width, height],
                    None => size,
                };
                Some(size.to_vec())
            }
            FILL | STROKE => {
                self.update();
                let root = self.tree.svg_root(id)?;
                let viewport = self
                    .drawings
                    .get(&root)?
                    .markup
                    .viewports
                    .get(&id)
                    .copied()
                    .unwrap_or([0.0, 0.0]);
                let svg = &self.style(id)?.svg;
                let point = Point::new(
                    f64::from(args.first().copied().unwrap_or(0.0)),
                    f64::from(args.get(1).copied().unwrap_or(0.0)),
                );
                let verbs = svg_path::build_drawn(text);
                let path = svg_path::bezier(&verbs);
                let inside = if op == FILL {
                    let winding = path.winding(point);
                    if svg.fill_rule == 0 {
                        winding != 0
                    } else {
                        winding % 2 != 0
                    }
                } else {
                    let diagonal =
                        ((viewport[0] * viewport[0] + viewport[1] * viewport[1]) / 2.0).sqrt();
                    let width = f64::from(svg.stroke_width.resolve(diagonal));
                    if width <= 0.0 || verbs.is_empty() {
                        false
                    } else {
                        let caps =
                            [Cap::Butt, Cap::Round, Cap::Square][usize::from(svg.linecap).min(2)];
                        let join = [Join::Miter, Join::Round, Join::Bevel]
                            [usize::from(svg.linejoin).min(2)];
                        let dashes: Vec<f64> = svg
                            .dasharray
                            .iter()
                            .map(|dash| f64::from(dash.resolve(diagonal)))
                            .collect();
                        let mut style = Stroke::new(width)
                            .with_caps(caps)
                            .with_join(join)
                            .with_miter_limit(f64::from(svg.miterlimit));
                        if dashes.iter().any(|&dash| dash > 0.0)
                            && dashes.iter().all(|&dash| dash >= 0.0)
                        {
                            let dashes = if dashes.len() % 2 == 1 {
                                [dashes.clone(), dashes].concat()
                            } else {
                                dashes
                            };
                            style = style
                                .with_dashes(f64::from(svg.dashoffset.resolve(diagonal)), dashes);
                        }
                        kurbo::stroke(path, &style, &StrokeOpts::default(), 0.01).winding(point)
                            != 0
                    }
                };
                Some(vec![if inside { 1.0 } else { 0.0 }])
            }
            _ => path_query(op, text, args),
        }
    }

    fn svg_transform(&self, id: NodeId, from: Option<NodeId>) -> Option<(Affine, [f32; 2])> {
        let root = self.tree.svg_root(id)?;
        let drawing = self.drawings.get(&root)?;
        let from = from.unwrap_or(root);
        let mut chain = Vec::new();
        let mut current = Some(id);
        while let Some(node) = current {
            chain.push(node);
            if node == from {
                break;
            }
            if node == root {
                return None;
            }
            current = self.tree.node(node).parent;
        }
        let mut transform = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];
        for &node in chain.iter().rev() {
            let Some(element) = self.tree.element(node) else {
                continue;
            };
            if node == root {
                transform = concat(&transform, &view_box_transform(element, drawing.size));
                continue;
            }
            let outer = drawing
                .markup
                .viewports
                .get(&node)
                .copied()
                .unwrap_or(drawing.size);
            if let Some(style) = self.style(node)
                && style.paint.has_transform()
            {
                let [x, y, width, height] = drawing
                    .markup
                    .boxes
                    .get(&node)
                    .copied()
                    .unwrap_or([0.0, 0.0, outer[0], outer[1]]);
                let (x, y) = (f64::from(x), f64::from(y));
                let matrix = paint::multiply(
                    &paint::multiply(
                        &paint::translation(x, y, 0.0),
                        &paint::full_matrix(&style.paint, [width, height]),
                    ),
                    &paint::translation(-x, -y, 0.0),
                );
                transform = concat(&transform, &paint::affine(&matrix));
            }
            if element.tag == "svg" {
                let (x, y) = self.style(node).map_or((0.0, 0.0), |style| {
                    (style.svg.x.resolve(outer[0]), style.svg.y.resolve(outer[1]))
                });
                transform = concat(&transform, &[1.0, 0.0, 0.0, 1.0, x, y]);
                let size = crate::vector::viewport_size(element, outer);
                transform = concat(&transform, &view_box_transform(element, size));
            }
        }
        Some((transform, drawing.offset))
    }

    fn svg_chars(&self, id: NodeId) -> Option<Vec<f32>> {
        let root = self.tree.svg_root(id)?;
        let drawing = self.drawings.get(&root)?;
        let mut runs: Vec<(usize, &crate::svg_text::Run)> = drawing
            .markup
            .runs
            .iter()
            .filter_map(|(name, run)| {
                let index = name.strip_prefix(crate::vector::RUN_PREFIX)?.parse().ok()?;
                Some((index, run))
            })
            .collect();
        runs.sort_unstable_by_key(|&(index, _)| index);
        let mut out = Vec::new();
        for (_, run) in runs {
            let within =
                std::iter::successors(Some(run.owner), |&node| self.tree.node(node).parent)
                    .any(|node| node == id);
            if !within {
                continue;
            }
            let Some(style) = self.style(run.owner) else {
                continue;
            };
            let local = run.local.unwrap_or([1.0, 0.0, 0.0, 1.0, 0.0, 0.0]);
            let rotation = ((f64::from(local[1]).atan2(f64::from(local[0])).to_degrees() * 1e4)
                .round()
                / 1e4) as f32;
            let height = run.ascent + run.descent;
            let mut start = 0.0;
            for (index, ch) in run.text.char_indices() {
                let end = self
                    .measurer
                    .measure(&run.text[..index + ch.len_utf8()], style)
                    .width;
                let x0 = run.x + start;
                let x1 = run.x + end;
                let (sx, sy) = paint::apply(&local, x0, run.y);
                let (ex, ey) = paint::apply(&local, x1, run.y);
                let top = run.y - run.ascent;
                let corners = [(x0, top), (x1, top), (x0, top + height), (x1, top + height)]
                    .map(|(x, y)| paint::apply(&local, x, y));
                let (mut bx0, mut by0, mut bx1, mut by1) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
                for (x, y) in corners {
                    (bx0, by0, bx1, by1) = (bx0.min(x), by0.min(y), bx1.max(x), by1.max(y));
                }
                for _ in 0..ch.len_utf16() {
                    out.extend([sx, sy, ex, ey, rotation, bx0, by0, bx1 - bx0, by1 - by0]);
                }
                start = end;
            }
        }
        Some(out)
    }
}

fn view_box_transform(element: &crate::tree::Element, size: [f32; 2]) -> Affine {
    let Some([x, y, width, height]) = element.attr("viewBox").and_then(crate::svg::view_box) else {
        return [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];
    };
    let aspect = element
        .attr("preserveAspectRatio")
        .and_then(|value| value.parse::<svgtypes::AspectRatio>().ok())
        .unwrap_or_default();
    let (sx, sy) = (size[0] / width, size[1] / height);
    let (fx, fy) = match aspect.align {
        svgtypes::Align::None => return [sx, 0.0, 0.0, sy, -x * sx, -y * sy],
        svgtypes::Align::XMinYMin => (0.0, 0.0),
        svgtypes::Align::XMidYMin => (0.5, 0.0),
        svgtypes::Align::XMaxYMin => (1.0, 0.0),
        svgtypes::Align::XMinYMid => (0.0, 0.5),
        svgtypes::Align::XMidYMid => (0.5, 0.5),
        svgtypes::Align::XMaxYMid => (1.0, 0.5),
        svgtypes::Align::XMinYMax => (0.0, 1.0),
        svgtypes::Align::XMidYMax => (0.5, 1.0),
        svgtypes::Align::XMaxYMax => (1.0, 1.0),
    };
    let scale = if aspect.slice { sx.max(sy) } else { sx.min(sy) };
    [
        scale,
        0.0,
        0.0,
        scale,
        -x * scale + (size[0] - width * scale) * fx,
        -y * scale + (size[1] - height * scale) * fy,
    ]
}

fn path_query(op: u32, text: &str, args: &[f32]) -> Option<Vec<f32>> {
    let verbs = svg_path::build(text);
    let is_shape = text.starts_with('#');
    match op {
        LENGTH if is_shape => Some(vec![
            svg_path::contours(&verbs)
                .iter()
                .map(|contour| contour.length)
                .sum(),
        ]),
        LENGTH => Some(vec![svg_path::traverse(&verbs, None).0]),
        POINT if verbs.is_empty() => None,
        POINT if is_shape => {
            svg_path::point_at(&verbs, args.first().copied().unwrap_or(0.0)).map(Vec::from)
        }
        POINT => {
            let (total, _) = svg_path::traverse(&verbs, None);
            let desired = args.first().copied().unwrap_or(0.0).clamp(0.0, total);
            Some(svg_path::traverse(&verbs, Some(desired)).1.to_vec())
        }
        BOUNDS => Some(svg_path::tight_bounds(&svg_path::build_drawn(text)).to_vec()),
        _ => None,
    }
}
