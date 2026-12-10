use crate::style::{ComputedStyle, Display};
use crate::svg::{Fallback, SvgPaint};
use crate::text::TextMeasurer;
use crate::tree::{Kind, NodeId, NodeVec, Tree};
use crate::values::{self, Rgba, Units};

#[derive(Debug, Clone, PartialEq)]
pub struct Run {
    pub owner: NodeId,
    pub text: String,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub ascent: f32,
    pub descent: f32,
    pub local: Option<[f32; 6]>,
    pub family: String,
    pub size: f32,
    pub weight: u16,
    pub italic: bool,
    pub letter_spacing: f32,
    pub fill: Option<Rgba>,
    pub stroke: Option<(Rgba, f32)>,
}

#[derive(Default, Clone)]
struct Char {
    ch: char,
    owner: NodeId,
    on_path: Option<NodeId>,
    x: Option<f32>,
    y: Option<f32>,
    dx: Option<f32>,
    dy: Option<f32>,
    rotate: Option<f32>,
}

struct Collector<'a> {
    tree: &'a Tree,
    styles: &'a NodeVec<Option<ComputedStyle>>,
    chars: Vec<Char>,
    ranges: Vec<(NodeId, usize, usize)>,
    space: bool,
}

impl Collector<'_> {
    fn walk(&mut self, id: NodeId, on_path: Option<NodeId>) {
        let start = self.chars.len();
        for child in self.tree.children(id) {
            match &self.tree.node(child).kind {
                Kind::Text(text) => {
                    for ch in text.chars() {
                        let ch = if ch.is_whitespace() { ' ' } else { ch };
                        if ch == ' ' && (self.space || self.chars.is_empty()) {
                            continue;
                        }
                        self.space = ch == ' ';
                        self.chars.push(Char {
                            ch,
                            owner: id,
                            on_path,
                            ..Char::default()
                        });
                    }
                }
                Kind::Element(element)
                    if matches!(element.tag.as_str(), "tspan" | "textPath" | "a")
                        && self
                            .styles
                            .get(child)
                            .and_then(Option::as_ref)
                            .is_some_and(|style| style.display != Display::None) =>
                {
                    let on_path = if element.tag == "textPath" {
                        Some(child)
                    } else {
                        on_path
                    };
                    self.walk(child, on_path);
                }
                _ => {}
            }
        }
        self.ranges.push((id, start, self.chars.len()));
    }
}

fn numbers(value: Option<&str>, units: &Units, reference: f32) -> Vec<f32> {
    value
        .unwrap_or_default()
        .split([',', ' ', '\t', '\n', '\r'])
        .filter(|part| !part.is_empty())
        .filter_map(|part| match values::number_or_length(part, units)? {
            Ok(number) => Some(number),
            Err(len) => Some(len.resolve(reference)),
        })
        .collect()
}

fn color(paint: &SvgPaint, opacity: f32, current: Rgba) -> Option<Rgba> {
    let color = match paint {
        SvgPaint::None | SvgPaint::Url(_, None | Some(Fallback::None)) => return None,
        SvgPaint::Color(color) | SvgPaint::Url(_, Some(Fallback::Color(color))) => {
            color.resolve(current)
        }
    };
    Some(Rgba {
        a: color.a * opacity,
        ..color
    })
}

fn baseline_shift(kind: u8, ascent: f32, descent: f32, x_height: f32) -> f32 {
    match kind {
        2 | 8 => -descent,
        3 => x_height / 2.0,
        4 => (ascent - descent) / 2.0,
        5 => ascent / 2.0,
        6 => ascent * 0.8,
        7 => ascent,
        _ => 0.0,
    }
}

struct Polyline {
    points: Vec<[f32; 2]>,
    lengths: Vec<f32>,
}

impl Polyline {
    fn new(data: &str) -> Self {
        let mut points: Vec<[f32; 2]> = Vec::new();
        let mut breaks = Vec::new();
        let mut current = [0.0f32; 2];
        for segment in svgtypes::SimplifyingPathParser::from(data) {
            let Ok(segment) = segment else { break };
            let mut curve = |end: [f32; 2], at: &dyn Fn(f32) -> [f32; 2]| {
                for step in 1..=16 {
                    points.push(at(step as f32 / 16.0));
                }
                end
            };
            current = match segment {
                svgtypes::SimplePathSegment::MoveTo { x, y } => {
                    breaks.push(points.len());
                    let point = [x as f32, y as f32];
                    points.push(point);
                    point
                }
                svgtypes::SimplePathSegment::LineTo { x, y } => {
                    let point = [x as f32, y as f32];
                    points.push(point);
                    point
                }
                svgtypes::SimplePathSegment::Quadratic { x1, y1, x, y } => {
                    let (p0, p1, p2) = (current, [x1 as f32, y1 as f32], [x as f32, y as f32]);
                    curve(p2, &|t| {
                        let u = 1.0 - t;
                        [0, 1].map(|i| u * u * p0[i] + 2.0 * u * t * p1[i] + t * t * p2[i])
                    })
                }
                svgtypes::SimplePathSegment::CurveTo {
                    x1,
                    y1,
                    x2,
                    y2,
                    x,
                    y,
                } => {
                    let (p0, p1, p2, p3) = (
                        current,
                        [x1 as f32, y1 as f32],
                        [x2 as f32, y2 as f32],
                        [x as f32, y as f32],
                    );
                    curve(p3, &|t| {
                        let u = 1.0 - t;
                        [0, 1].map(|i| {
                            u * u * u * p0[i]
                                + 3.0 * u * u * t * p1[i]
                                + 3.0 * u * t * t * p2[i]
                                + t * t * t * p3[i]
                        })
                    })
                }
                svgtypes::SimplePathSegment::ClosePath => {
                    let start = breaks.last().and_then(|&at| points.get(at)).copied();
                    if let Some(start) = start {
                        points.push(start);
                    }
                    start.unwrap_or(current)
                }
            };
        }
        let mut lengths = vec![0.0];
        for (index, pair) in points.windows(2).enumerate() {
            let jump = breaks.contains(&(index + 1));
            let step = if jump {
                0.0
            } else {
                (pair[1][0] - pair[0][0]).hypot(pair[1][1] - pair[0][1])
            };
            lengths.push(lengths[index] + step);
        }
        Self { points, lengths }
    }

    fn total(&self) -> f32 {
        self.lengths.last().copied().unwrap_or(0.0)
    }

    fn at(&self, distance: f32) -> Option<([f32; 2], f32)> {
        if distance < 0.0 || distance > self.total() || self.points.len() < 2 {
            return None;
        }
        let index = self
            .lengths
            .partition_point(|&length| length < distance)
            .clamp(1, self.points.len() - 1);
        let (a, b) = (self.points[index - 1], self.points[index]);
        let span = self.lengths[index] - self.lengths[index - 1];
        let t = if span > 0.0 {
            (distance - self.lengths[index - 1]) / span
        } else {
            0.0
        };
        Some((
            [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
            (b[1] - a[1]).atan2(b[0] - a[0]).to_degrees(),
        ))
    }
}

fn find(tree: &Tree, root: NodeId, name: &str) -> Option<NodeId> {
    for child in tree.children(root) {
        if let Some(element) = tree.element(child) {
            if element.id.as_deref() == Some(name) {
                return Some(child);
            }
            if let Some(found) = find(tree, child, name) {
                return Some(found);
            }
        }
    }
    None
}

struct TextLength {
    start: usize,
    end: usize,
    length: f32,
    glyphs: bool,
}

struct Placed {
    run: Run,
    start: usize,
    count: usize,
    first: Char,
    css: f32,
    pos: [f32; 2],
    measured: f32,
    extra: f32,
    scale: f32,
    stretch: f32,
    baseline: f32,
    resolved: bool,
    anchored: bool,
    chunk: bool,
    path_start: bool,
    hidden: bool,
}

impl Placed {
    fn width(&self) -> f32 {
        self.measured + (self.count as f32 - 1.0) * self.extra
    }

    fn advance(&self) -> f32 {
        self.width() * self.scale
    }
}

fn stretch(placed: &mut [Placed], length: &TextLength, starts: &mut Vec<usize>) {
    let range = length.start..length.end;
    let (mut a, mut b) = (f32::INFINITY, f32::NEG_INFINITY);
    let mut last = None;
    for (index, item) in placed.iter().enumerate() {
        if range.contains(&item.start) {
            a = a.min(item.pos[0]);
            b = b.max(item.pos[0] + item.advance());
            last = Some(index);
        }
    }
    let Some(last) = last else {
        return;
    };
    let delta = length.length - (b - a);
    let members = placed.iter_mut().filter(|item| range.contains(&item.start));
    let shift = if length.glyphs {
        if a >= b {
            return;
        }
        let factor = length.length / (b - a);
        for item in members {
            let moved = a + (item.pos[0] - a) * factor;
            item.stretch += moved - item.pos[0];
            item.pos[0] = moved;
            if item.resolved {
                item.extra += (factor - 1.0) * (item.measured / item.count as f32 + item.extra);
            } else {
                item.scale *= factor;
            }
            item.resolved = true;
        }
        delta
    } else {
        let members: Vec<&mut Placed> = members.collect();
        let loose: usize = members
            .iter()
            .filter(|item| !item.resolved)
            .map(|item| item.count)
            .sum();
        let nested = starts.iter().filter(|start| range.contains(start)).count();
        let n = (loose + nested) as f32 - 1.0;
        let step = if n == 0.0 { 0.0 } else { delta / n };
        let mut shift = 0.0;
        for item in members {
            item.pos[0] += shift;
            item.stretch += shift;
            if !item.resolved {
                item.extra += step / item.scale;
                shift += step * item.count as f32;
            } else if starts.contains(&item.start) {
                shift += step;
            }
            item.resolved = true;
        }
        shift
    };
    for item in placed[last + 1..]
        .iter_mut()
        .take_while(|item| !item.anchored)
    {
        item.pos[0] += shift;
    }
    starts.retain(|start| !range.contains(start));
    starts.push(length.start);
}

pub fn layout(
    tree: &Tree,
    styles: &NodeVec<Option<ComputedStyle>>,
    root: NodeId,
    id: NodeId,
    viewport: [f32; 2],
    measurer: &dyn TextMeasurer,
) -> Vec<Run> {
    let style_of = |id: NodeId| styles.get(id).and_then(Option::as_ref);
    let mut collector = Collector {
        tree,
        styles,
        chars: Vec::new(),
        ranges: Vec::new(),
        space: false,
    };
    collector.walk(id, None);
    let Collector {
        mut chars,
        mut ranges,
        ..
    } = collector;
    if chars.last().is_some_and(|last| last.ch == ' ') {
        chars.pop();
    }
    let mut lengths: Vec<TextLength> = Vec::new();
    for &(element, start, end) in &ranges {
        let end = end.min(chars.len());
        let (Some(node), Some(style)) = (tree.element(element), style_of(element)) else {
            continue;
        };
        if start >= end || !matches!(node.tag.as_str(), "text" | "tspan" | "textPath") {
            continue;
        }
        let units = Units::viewport(viewport, style.font_size);
        let length = numbers(node.attr("textLength"), &units, viewport[0])
            .first()
            .copied()
            .unwrap_or(0.0);
        if length > 0.0 && length.is_finite() {
            lengths.push(TextLength {
                start,
                end,
                length,
                glyphs: node.attr("lengthAdjust") == Some("spacingAndGlyphs"),
            });
        }
    }
    ranges.reverse();
    for (element, start, end) in ranges {
        let (Some(node), Some(style)) = (tree.element(element), style_of(element)) else {
            continue;
        };
        let end = end.min(chars.len());
        if start >= end {
            continue;
        }
        let units = Units::viewport(viewport, style.font_size);
        let list = |name: &str, reference: f32| numbers(node.attr(name), &units, reference);
        let assign = |chars: &mut [Char], values: Vec<f32>, set: fn(&mut Char, f32)| {
            for (char, value) in chars.iter_mut().zip(values) {
                set(char, value);
            }
        };
        if node.tag != "textPath" {
            assign(&mut chars[start..end], list("x", viewport[0]), |c, v| {
                c.x = Some(v)
            });
            assign(&mut chars[start..end], list("y", viewport[1]), |c, v| {
                c.y = Some(v)
            });
        }
        assign(&mut chars[start..end], list("dx", viewport[0]), |c, v| {
            c.dx = Some(v)
        });
        assign(&mut chars[start..end], list("dy", viewport[1]), |c, v| {
            c.dy = Some(v)
        });
        let rotate = list("rotate", 0.0);
        if let Some(&last) = rotate.last() {
            for (index, char) in chars[start..end].iter_mut().enumerate() {
                char.rotate = Some(rotate.get(index).copied().unwrap_or(last));
            }
        }
    }
    struct Pending {
        owner: NodeId,
        start: usize,
        text: String,
        first: Char,
    }
    let nested: Vec<usize> = lengths
        .iter()
        .enumerate()
        .filter(|(index, inner)| {
            lengths[index + 1..]
                .iter()
                .any(|outer| outer.start <= inner.start && inner.end <= outer.end)
        })
        .map(|(_, inner)| inner.start + 1)
        .collect();
    let mut pending: Vec<Pending> = Vec::new();
    for (index, char) in chars.into_iter().enumerate() {
        let separate = nested.contains(&index)
            || char.x.is_some()
            || char.y.is_some()
            || char.dx.is_some_and(|dx| dx != 0.0)
            || char.dy.is_some_and(|dy| dy != 0.0)
            || char.rotate.is_some_and(|rotate| rotate != 0.0)
            || char.on_path.is_some();
        match pending.last_mut() {
            Some(last) if !separate && last.owner == char.owner && last.first.on_path.is_none() => {
                last.text.push(char.ch);
            }
            _ => pending.push(Pending {
                owner: char.owner,
                start: index,
                text: char.ch.to_string(),
                first: char,
            }),
        }
    }
    let mut placed: Vec<Placed> = Vec::new();
    let mut cursor = 0.0f32;
    for piece in pending {
        let Some(style) = style_of(piece.owner) else {
            continue;
        };
        let metrics = measurer.measure(&piece.text, style);
        let svg = &style.svg;
        let previous = placed.last().map(|item| item.first.on_path);
        let path_start = piece.first.on_path.is_some()
            && previous.is_none_or(|path| path != piece.first.on_path);
        let anchored =
            previous.is_none() || piece.first.x.is_some() || piece.first.y.is_some() || path_start;
        let chunk = anchored || previous.flatten().is_some() && piece.first.on_path.is_none();
        placed.push(Placed {
            run: Run {
                owner: piece.owner,
                text: piece.text,
                x: 0.0,
                y: 0.0,
                width: metrics.width,
                ascent: metrics.ascent,
                descent: metrics.descent,
                local: None,
                family: style.font_family.to_string(),
                size: style.font_size,
                weight: style.font_weight,
                italic: style.italic,
                letter_spacing: style.letter_spacing,
                fill: color(&svg.fill, svg.fill_opacity, style.color),
                stroke: color(&svg.stroke, svg.stroke_opacity, style.color)
                    .map(|color| (color, svg.stroke_width.resolve(viewport[0]))),
            },
            start: piece.start,
            count: 0,
            first: piece.first,
            css: cursor,
            pos: [0.0; 2],
            measured: metrics.width,
            extra: 0.0,
            scale: 1.0,
            stretch: 0.0,
            baseline: baseline_shift(
                svg.baseline,
                metrics.ascent,
                metrics.descent,
                metrics.x_height,
            ),
            resolved: false,
            anchored,
            chunk,
            path_start,
            hidden: false,
        });
        cursor += metrics.width;
    }
    let mut shift = [0.0f32; 2];
    for item in &mut placed {
        item.count = item.run.text.chars().count();
        let first = &item.first;
        if first.x.is_some() {
            shift[0] = 0.0;
        }
        if first.y.is_some() {
            shift[1] = 0.0;
        }
        if item.path_start {
            shift = [0.0; 2];
        }
        shift[0] += first.dx.unwrap_or(0.0);
        shift[1] += first.dy.unwrap_or(0.0);
        item.pos = [item.css + shift[0], shift[1]];
    }
    let mut starts = Vec::new();
    for length in &lengths {
        stretch(&mut placed, length, &mut starts);
    }
    let mut shift = [0.0f32; 2];
    for item in &mut placed {
        if let Some(x) = item.first.x {
            shift[0] = x - item.css - item.stretch;
        }
        if let Some(y) = item.first.y {
            shift[1] = y;
        }
        if item.path_start {
            shift[1] = 0.0;
        }
        item.pos[0] += shift[0];
        item.pos[1] += shift[1];
        item.run.width = item.width();
        item.run.letter_spacing += item.extra;
    }
    let mut start = 0;
    while start < placed.len() {
        let end = placed[start + 1..]
            .iter()
            .position(|item| item.chunk)
            .map_or(placed.len(), |at| start + 1 + at);
        if placed[start].first.on_path.is_none() {
            let (mut a, mut b) = (f32::INFINITY, f32::NEG_INFINITY);
            for item in &placed[start..end] {
                a = a.min(item.pos[0]);
                b = b.max(item.pos[0] + item.advance());
            }
            let anchor = style_of(placed[start].run.owner).map_or(0, |style| style.svg.text_anchor);
            let shift = placed[start].pos[0]
                - match anchor {
                    1 => (a + b) / 2.0,
                    2 => b,
                    _ => a,
                };
            for item in &mut placed[start..end] {
                item.pos[0] += shift;
            }
        }
        start = end;
    }
    let mut paths: Vec<NodeId> = placed
        .iter()
        .filter_map(|item| item.first.on_path)
        .collect();
    paths.dedup();
    for path in paths {
        let Some(node) = tree.element(path) else {
            continue;
        };
        let units = Units::viewport(
            viewport,
            style_of(path).map_or(16.0, |style| style.font_size),
        );
        let data = node
            .attr("href")
            .or_else(|| node.attr("xlink:href"))
            .map(|href| href.trim().trim_start_matches('#'))
            .and_then(|name| find(tree, root, name))
            .and_then(|target| style_of(target)?.svg.d.clone());
        let line = data.map(|data| Polyline::new(&data));
        let members = placed
            .iter_mut()
            .filter(|item| item.first.on_path == Some(path));
        let Some(line) = line else {
            for item in members {
                item.hidden = true;
            }
            continue;
        };
        let members: Vec<&mut Placed> = members.collect();
        let origin = members.first().map_or(0.0, |item| item.pos[0]);
        let total = members
            .last()
            .map_or(0.0, |item| item.pos[0] + item.advance())
            - origin;
        let offset = numbers(node.attr("startOffset"), &units, line.total())
            .first()
            .copied()
            .unwrap_or(0.0)
            - match style_of(path).map_or(0, |style| style.svg.text_anchor) {
                1 => total / 2.0,
                2 => total,
                _ => 0.0,
            };
        for item in members {
            let middle = offset + item.pos[0] - origin + item.advance() / 2.0;
            let Some(([px, py], angle)) = line.at(middle) else {
                item.hidden = true;
                continue;
            };
            let (sin, cos) = angle.to_radians().sin_cos();
            let turn = [cos, sin, -sin, cos, px, py];
            item.run.local = Some(crate::vector::concat(
                &turn,
                &[item.scale, 0.0, 0.0, 1.0, 0.0, 0.0],
            ));
            item.run.x = -item.run.width / 2.0;
            item.run.y = item.baseline + item.pos[1];
        }
    }
    placed
        .into_iter()
        .filter(|item| !item.hidden)
        .map(|mut item| {
            if item.first.on_path.is_some() {
                return item.run;
            }
            let (x, y) = (item.pos[0], item.pos[1] + item.baseline);
            item.run.x = x;
            item.run.y = y;
            let scale =
                (item.scale != 1.0).then_some([item.scale, 0.0, 0.0, 1.0, x - item.scale * x, 0.0]);
            item.run.local = match item.first.rotate.filter(|&rotate| rotate != 0.0) {
                Some(rotate) => {
                    let (sin, cos) = rotate.to_radians().sin_cos();
                    let turn = [
                        cos,
                        sin,
                        -sin,
                        cos,
                        x - cos * x + sin * y,
                        y - sin * x - cos * y,
                    ];
                    Some(scale.map_or(turn, |scale| crate::vector::concat(&turn, &scale)))
                }
                None => scale,
            };
            item.run
        })
        .collect()
}
