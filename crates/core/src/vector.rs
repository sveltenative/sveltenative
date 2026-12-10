use rustc_hash::{FxHashMap as HashMap, FxHashSet as HashSet};
use std::ops::Range;

use usvg::tiny_skia_path::{self, PathSegment};

use crate::paint::{self, Affine};
use crate::style::{ComputedStyle, Display};
use crate::svg::{Fallback, SvgPaint};
use crate::text::TextMeasurer;
use crate::tree::{Kind, NodeId, Tree};
use crate::values::{Len, Rgba};

pub const MOVE: u8 = 0;
pub const LINE: u8 = 1;
pub const QUAD: u8 = 2;
pub const CUBIC: u8 = 3;
pub const CLOSE: u8 = 4;

const PASSTHROUGH: &[&str] = &[
    "d",
    "x",
    "y",
    "width",
    "height",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "x1",
    "y1",
    "x2",
    "y2",
    "points",
    "pathLength",
    "offset",
    "gradientUnits",
    "gradientTransform",
    "spreadMethod",
    "fx",
    "fy",
    "fr",
    "href",
    "xlink:href",
    "clipPathUnits",
    "maskUnits",
    "maskContentUnits",
    "patternUnits",
    "patternContentUnits",
    "patternTransform",
    "viewBox",
    "preserveAspectRatio",
    "refX",
    "refY",
    "markerWidth",
    "markerHeight",
    "markerUnits",
    "orient",
    "marker-start",
    "marker-mid",
    "marker-end",
    "mask-type",
    "filter",
    "filterUnits",
    "primitiveUnits",
    "in",
    "in2",
    "result",
    "stdDeviation",
    "dx",
    "dy",
    "flood-color",
    "flood-opacity",
    "lighting-color",
    "color-interpolation-filters",
    "operator",
    "k1",
    "k2",
    "k3",
    "k4",
    "values",
    "type",
    "mode",
    "radius",
    "baseFrequency",
    "numOctaves",
    "seed",
    "stitchTiles",
    "scale",
    "xChannelSelector",
    "yChannelSelector",
    "edgeMode",
    "tableValues",
    "slope",
    "intercept",
    "amplitude",
    "exponent",
    "kernelMatrix",
    "order",
    "divisor",
    "bias",
    "targetX",
    "targetY",
    "preserveAlpha",
    "surfaceScale",
    "diffuseConstant",
    "specularConstant",
    "specularExponent",
    "kernelUnitLength",
    "azimuth",
    "elevation",
    "pointsAtX",
    "pointsAtY",
    "pointsAtZ",
    "limitingConeAngle",
    "z",
];

const SKIPPED: [&str; 5] = ["style", "title", "desc", "metadata", "script"];

const GENERATED: &str = "__sn";

pub(crate) const RUN_PREFIX: &str = "__snrun";

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Markup {
    pub text: String,
    pub ids: HashMap<String, NodeId>,
    pub non_scaling: HashSet<NodeId>,
    pub wide: HashMap<(NodeId, bool), Rgba>,
    pub boxes: HashMap<NodeId, [f32; 4]>,
    pub viewports: HashMap<NodeId, [f32; 2]>,
    pub images: HashMap<NodeId, Picture>,
    pub runs: HashMap<String, crate::svg_text::Run>,
    pub foreign: HashSet<NodeId>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Picture {
    pub href: String,
    pub align: u8,
    pub slice: bool,
}

fn picture(element: &crate::tree::Element) -> Picture {
    let aspect = element
        .attr("preserveAspectRatio")
        .and_then(|value| value.parse::<svgtypes::AspectRatio>().ok())
        .unwrap_or_default();
    Picture {
        href: element
            .attr("href")
            .or_else(|| element.attr("xlink:href"))
            .unwrap_or_default()
            .trim()
            .to_owned(),
        align: match aspect.align {
            svgtypes::Align::None => 0,
            svgtypes::Align::XMinYMin => 1,
            svgtypes::Align::XMidYMin => 2,
            svgtypes::Align::XMaxYMin => 3,
            svgtypes::Align::XMinYMid => 4,
            svgtypes::Align::XMidYMid => 5,
            svgtypes::Align::XMaxYMid => 6,
            svgtypes::Align::XMinYMax => 7,
            svgtypes::Align::XMidYMax => 8,
            svgtypes::Align::XMaxYMax => 9,
        },
        slice: aspect.slice,
    }
}

fn escape(out: &mut String, value: &str) {
    for c in value.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(c),
        }
    }
}

fn attribute(out: &mut String, name: &str, value: &str) {
    out.push(' ');
    out.push_str(name);
    out.push_str("=\"");
    escape(out, value);
    out.push('"');
}

fn hex(color: Rgba) -> String {
    let channel = |value: f32| (value.clamp(0.0, 1.0) * 255.0).round() as u8;
    format!(
        "#{:02x}{:02x}{:02x}",
        channel(color.r),
        channel(color.g),
        channel(color.b)
    )
}

fn length(len: Len) -> String {
    if len.pct != 0.0 && len.px == 0.0 {
        format!("{}%", len.pct)
    } else {
        len.px.to_string()
    }
}

fn paint_attributes(out: &mut String, name: &str, paint: &SvgPaint, opacity: f32, current: Rgba) {
    let opacity_name = format!("{name}-opacity");
    match paint {
        SvgPaint::None => attribute(out, name, "none"),
        SvgPaint::Color(color) => {
            let rgba = color.resolve(current);
            attribute(out, name, &hex(rgba));
            attribute(out, &opacity_name, &(opacity * rgba.a).to_string());
        }
        SvgPaint::Url(url, fallback) => {
            let fallback = match fallback {
                None => String::new(),
                Some(Fallback::None) => " none".to_owned(),
                Some(Fallback::Color(color)) => format!(" {}", hex(color.resolve(current))),
            };
            attribute(out, name, &format!("url({url}){fallback}"));
            attribute(out, &opacity_name, &opacity.to_string());
        }
    }
}

struct Writer<'a> {
    tree: &'a Tree,
    styles: &'a crate::tree::NodeVec<Option<ComputedStyle>>,
    measurer: &'a dyn TextMeasurer,
    root: NodeId,
    reference: [f32; 2],
    objects: Option<&'a HashMap<String, [[f32; 4]; 2]>>,
    pending: bool,
    markup: Markup,
}

impl Writer<'_> {
    fn runs(&mut self, id: NodeId) {
        let runs = crate::svg_text::layout(
            self.tree,
            self.styles,
            self.root,
            id,
            self.reference,
            self.measurer,
        );
        for run in runs {
            let name = format!("{RUN_PREFIX}{}", self.markup.runs.len());
            let out = &mut self.markup.text;
            out.push_str("<rect");
            attribute(out, "id", &name);
            attribute(out, "x", &run.x.to_string());
            attribute(out, "y", &(run.y - run.ascent).to_string());
            attribute(out, "width", &run.width.max(0.001).to_string());
            attribute(
                out,
                "height",
                &(run.ascent + run.descent).max(0.001).to_string(),
            );
            attribute(out, "fill", "#000000");
            attribute(out, "fill-opacity", "0");
            attribute(out, "stroke", "none");
            if let Some(local) = run.local {
                let values: Vec<String> = local.iter().map(f32::to_string).collect();
                attribute(out, "transform", &format!("matrix({})", values.join(" ")));
            }
            out.push_str("/>");
            self.markup.runs.insert(name, run);
        }
    }

    fn element(&mut self, id: NodeId, size: Option<[f32; 2]>) {
        let Some(element) = self.tree.element(id) else {
            return;
        };
        let Some(style) = self.styles.get(id).and_then(Option::as_ref) else {
            return;
        };
        if !element.svg || SKIPPED.contains(&element.tag.as_str()) {
            return;
        }
        let is_image = element.tag == "image";
        if is_image {
            self.markup.images.insert(id, picture(element));
        }
        let is_text = element.tag == "text";
        let is_foreign = element.tag == "foreignObject";
        if is_foreign {
            self.markup.foreign.insert(id);
        }
        let written = match element.tag.as_str() {
            "image" | "foreignObject" => "rect",
            "text" => "g",
            tag => tag,
        };
        let out = &mut self.markup.text;
        out.push('<');
        out.push_str(written);
        let name = element
            .id
            .clone()
            .unwrap_or_else(|| format!("{GENERATED}{id}"));
        attribute(out, "id", &name);
        self.markup.ids.insert(name.clone(), id);
        if let Some([width, height]) = size {
            attribute(out, "xmlns", "http://www.w3.org/2000/svg");
            attribute(out, "width", &width.to_string());
            attribute(out, "height", &height.to_string());
        }
        for (key, value) in &element.attrs {
            let is_root_size = size.is_some() && matches!(key.as_str(), "width" | "height");
            if is_root_size
                || !PASSTHROUGH.contains(&key.as_str())
                || crate::svg::maps(&element.tag, key)
                || (key == "filter" && size.is_none() && !style.paint.filters.is_empty())
            {
                continue;
            }
            attribute(out, key.strip_prefix("xlink:").unwrap_or(key), value);
        }
        let svg = &style.svg;
        let tag = element.tag.as_str();
        for (key, value) in [
            ("cx", Some(svg.cx)),
            ("cy", Some(svg.cy)),
            ("r", Some(svg.r)),
            ("rx", svg.rx),
            ("ry", svg.ry),
            ("x", Some(svg.x)),
            ("y", Some(svg.y)),
            ("width", style.width),
            ("height", style.height),
        ] {
            if let Some(len) = value
                && crate::svg::maps(tag, key)
                && (size.is_none() || !matches!(key, "x" | "y"))
            {
                attribute(out, key, &length(len));
            }
        }
        if tag == "path"
            && let Some(data) = &svg.d
        {
            attribute(out, "d", data);
        }
        if size.is_none()
            && !style.paint.filters.is_empty()
            && let Some(filters) = style.css_value("filter")
        {
            attribute(out, "filter", &filters);
        }
        for (key, url) in [("clip-path", &svg.clip_path), ("mask", &svg.mask)] {
            if let Some(url) = url {
                attribute(out, key, &format!("url({url})"));
            }
        }
        attribute(
            out,
            "clip-rule",
            crate::svg::FILL_RULES[usize::from(svg.clip_rule)],
        );
        let current = style.color;
        if style.display == Display::None {
            attribute(out, "display", "none");
        }
        if !style.visible {
            attribute(out, "visibility", "hidden");
        }
        if is_image || is_foreign {
            attribute(out, "fill", "#000000");
            attribute(out, "fill-opacity", "0");
            attribute(out, "stroke", "none");
        } else {
            paint_attributes(out, "fill", &svg.fill, svg.fill_opacity, current);
            paint_attributes(out, "stroke", &svg.stroke, svg.stroke_opacity, current);
        }
        for (paint, is_stroke) in [(&svg.fill, false), (&svg.stroke, true)] {
            if let SvgPaint::Color(color) = paint
                && color.resolve(current).modern.is_some()
            {
                self.markup
                    .wide
                    .insert((id, is_stroke), color.resolve(current));
            }
        }
        attribute(
            out,
            "fill-rule",
            crate::svg::FILL_RULES[usize::from(svg.fill_rule)],
        );
        attribute(out, "stroke-width", &length(svg.stroke_width));
        attribute(
            out,
            "stroke-linecap",
            crate::svg::LINECAPS[usize::from(svg.linecap)],
        );
        attribute(
            out,
            "stroke-linejoin",
            crate::svg::LINEJOINS[usize::from(svg.linejoin)],
        );
        attribute(out, "stroke-miterlimit", &svg.miterlimit.to_string());
        if !svg.dasharray.is_empty() {
            let dashes: Vec<String> = svg.dasharray.iter().map(|len| length(*len)).collect();
            attribute(out, "stroke-dasharray", &dashes.join(" "));
            attribute(out, "stroke-dashoffset", &length(svg.dashoffset));
        }
        if style.opacity < 1.0 {
            attribute(out, "opacity", &style.opacity.to_string());
        }
        if element.tag == "stop" {
            let color = svg.stop_color.resolve(current);
            attribute(out, "stop-color", &hex(color));
            attribute(
                out,
                "stop-opacity",
                &(svg.stop_opacity * color.a).to_string(),
            );
        }
        let [width, height] = self.reference;
        let reference = match style.svg.transform_box {
            0 => Some([0.0, 0.0, width, height]),
            kind => self
                .objects
                .and_then(|objects| objects.get(&name))
                .map(|boxes| boxes[usize::from(kind % 2 == 0)]),
        };
        if size.is_none() {
            self.markup.viewports.insert(id, self.reference);
        }
        if size.is_none()
            && let Some(reference) = reference
        {
            self.markup.boxes.insert(id, reference);
        }
        if size.is_none() && style.paint.has_transform() {
            if let Some([x, y, width, height]) = reference {
                let (x, y) = (f64::from(x), f64::from(y));
                let matrix = paint::multiply(
                    &paint::multiply(
                        &paint::translation(x, y, 0.0),
                        &paint::full_matrix(&style.paint, [width, height]),
                    ),
                    &paint::translation(-x, -y, 0.0),
                );
                let values: Vec<String> =
                    paint::affine(&matrix).iter().map(f32::to_string).collect();
                attribute(out, "transform", &format!("matrix({})", values.join(" ")));
            } else {
                self.pending = true;
            }
        }
        if svg.non_scaling_stroke {
            self.markup.non_scaling.insert(id);
        }
        self.markup.text.push('>');
        if is_text {
            self.runs(id);
            self.markup.text.push_str("</g>");
            return;
        }
        if is_foreign {
            self.markup.text.push_str("</rect>");
            return;
        }
        let children: Vec<NodeId> = self
            .tree
            .children(id)
            .filter(|&child| matches!(self.tree.node(child).kind, Kind::Element(_)))
            .collect();
        let outer = self.reference;
        if size.is_none() && element.tag == "svg" {
            self.reference = viewport(element, outer);
        }
        for child in children {
            self.element(child, None);
        }
        self.reference = outer;
        let out = &mut self.markup.text;
        out.push_str("</");
        out.push_str(written);
        out.push('>');
    }
}

pub fn markup(
    tree: &Tree,
    styles: &crate::tree::NodeVec<Option<ComputedStyle>>,
    root: NodeId,
    size: [f32; 2],
    measurer: &dyn TextMeasurer,
) -> Markup {
    let reference = tree
        .element(root)
        .and_then(|element| element.attr("viewBox"))
        .and_then(crate::svg::view_box)
        .map_or(size, |[_, _, width, height]| [width, height]);
    let mut writer = Writer {
        tree,
        styles,
        measurer,
        root,
        reference,
        objects: None,
        pending: false,
        markup: Markup::default(),
    };
    writer.element(root, Some(size));
    if !writer.pending {
        return writer.markup;
    }
    let objects = object_boxes(&writer.markup.text);
    let mut writer = Writer {
        tree,
        styles,
        measurer,
        root,
        reference,
        objects: Some(&objects),
        pending: false,
        markup: Markup::default(),
    };
    writer.element(root, Some(size));
    writer.markup
}

fn viewport(element: &crate::tree::Element, outer: [f32; 2]) -> [f32; 2] {
    if let Some([_, _, width, height]) = element.attr("viewBox").and_then(crate::svg::view_box) {
        return [width, height];
    }
    viewport_size(element, outer)
}

pub(crate) fn viewport_size(element: &crate::tree::Element, outer: [f32; 2]) -> [f32; 2] {
    let side = |name: &str, outer: f32| {
        element
            .attr(name)
            .and_then(|value| {
                let value = value.trim();
                match value.strip_suffix('%') {
                    Some(pct) => pct
                        .trim()
                        .parse::<f32>()
                        .ok()
                        .map(|pct| pct / 100.0 * outer),
                    None => value.trim_end_matches("px").parse::<f32>().ok(),
                }
            })
            .unwrap_or(outer)
    };
    [side("width", outer[0]), side("height", outer[1])]
}

fn object_boxes(text: &str) -> HashMap<String, [[f32; 4]; 2]> {
    fn rect(rect: Option<usvg::Rect>) -> [f32; 4] {
        rect.map_or([0.0; 4], |rect| {
            [rect.x(), rect.y(), rect.width(), rect.height()]
        })
    }
    fn walk(group: &usvg::Group, out: &mut HashMap<String, [[f32; 4]; 2]>) {
        for node in group.children() {
            if !node.id().is_empty() {
                out.insert(
                    node.id().to_owned(),
                    [rect(node.bounding_box()), rect(node.stroke_bounding_box())],
                );
            }
            if let usvg::Node::Group(child) = node {
                walk(child, out);
            }
        }
    }
    let mut out = HashMap::default();
    if let Ok(tree) =
        usvg::Tree::from_str(text, &usvg::Options::default(), &usvg::Resolvers::default())
    {
        walk(tree.root(), &mut out);
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Shape {
    pub verbs: (usize, usize),
    pub points: (usize, usize),
    pub transform: Affine,
    pub rule: u8,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Paint {
    Color(Rgba),
    Linear {
        start: [f32; 2],
        end: [f32; 2],
        transform: Affine,
        spread: u8,
        stops: (usize, usize),
    },
    Radial {
        focal: [f32; 2],
        center: [f32; 2],
        radius: f32,
        focal_radius: f32,
        transform: Affine,
        spread: u8,
        stops: (usize, usize),
    },
}

#[derive(Debug, Clone, PartialEq)]
pub struct Stroke {
    pub width: f32,
    pub cap: u8,
    pub join: u8,
    pub miter: f32,
    pub dashes: (usize, usize),
    pub offset: f32,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Command {
    Fill {
        node: NodeId,
        shape: Shape,
        paint: Paint,
    },
    Stroke {
        node: NodeId,
        shape: Shape,
        paint: Paint,
        stroke: Stroke,
    },
    Push {
        opacity: f32,
        clips: (usize, usize),
    },
    Pop,
    Image {
        node: NodeId,
        rect: [f32; 4],
        bitmap: usize,
    },
    Shape {
        node: NodeId,
        shape: Shape,
    },
    Picture {
        node: NodeId,
        rect: [f32; 4],
        transform: Affine,
        picture: usize,
    },
    Text {
        node: NodeId,
        run: usize,
        transform: Affine,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub struct Bitmap {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<u8>,
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct DisplayList {
    pub commands: Vec<Command>,
    pub verbs: Vec<u8>,
    pub points: Vec<f32>,
    pub dashes: Vec<f32>,
    pub stops: Vec<(Rgba, f32)>,
    pub clips: Vec<Shape>,
    pub bitmaps: Vec<Bitmap>,
    pub pictures: Vec<Picture>,
    pub runs: Vec<crate::svg_text::Run>,
    pub foreign: Vec<(NodeId, Affine)>,
}

impl DisplayList {
    pub fn verbs(&self, shape: &Shape) -> &[u8] {
        &self.verbs[span(shape.verbs)]
    }

    pub fn points(&self, shape: &Shape) -> &[f32] {
        &self.points[span(shape.points)]
    }

    pub fn bounds(&self, shape: &Shape) -> Option<[f32; 4]> {
        let path = self.path(shape)?;
        let rect = path.compute_tight_bounds()?;
        Some([rect.x(), rect.y(), rect.width(), rect.height()])
    }

    fn path(&self, shape: &Shape) -> Option<tiny_skia_path::Path> {
        let mut builder = tiny_skia_path::PathBuilder::new();
        let (pairs, _) = self.points(shape).as_chunks::<2>();
        let mut points = pairs.iter();
        let mut next = || points.next().map_or((0.0, 0.0), |&[x, y]| (x, y));
        for &verb in self.verbs(shape) {
            match verb {
                MOVE => {
                    let (x, y) = next();
                    builder.move_to(x, y);
                }
                LINE => {
                    let (x, y) = next();
                    builder.line_to(x, y);
                }
                QUAD => {
                    let (x1, y1) = next();
                    let (x, y) = next();
                    builder.quad_to(x1, y1, x, y);
                }
                CUBIC => {
                    let (x1, y1) = next();
                    let (x2, y2) = next();
                    let (x, y) = next();
                    builder.cubic_to(x1, y1, x2, y2, x, y);
                }
                _ => builder.close(),
            }
        }
        builder.finish()
    }
}

pub fn concat(a: &Affine, b: &Affine) -> Affine {
    [
        a[0] * b[0] + a[2] * b[1],
        a[1] * b[0] + a[3] * b[1],
        a[0] * b[2] + a[2] * b[3],
        a[1] * b[2] + a[3] * b[3],
        a[0] * b[4] + a[2] * b[5] + a[4],
        a[1] * b[4] + a[3] * b[5] + a[5],
    ]
}

impl crate::svg_text::Run {
    pub fn bounds(&self) -> [f32; 4] {
        let rect = [
            self.x,
            self.y - self.ascent,
            self.width,
            self.ascent + self.descent,
        ];
        let Some(local) = self.local else {
            return rect;
        };
        let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
        for (x, y) in [
            (rect[0], rect[1]),
            (rect[0] + rect[2], rect[1]),
            (rect[0], rect[1] + rect[3]),
            (rect[0] + rect[2], rect[1] + rect[3]),
        ] {
            let (x, y) = paint::apply(&local, x, y);
            (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x), y1.max(y));
        }
        [x0, y0, x1 - x0, y1 - y0]
    }
}

pub fn span((start, count): (usize, usize)) -> Range<usize> {
    start..start + count
}

fn affine(transform: usvg::Transform) -> Affine {
    [
        transform.sx,
        transform.ky,
        transform.kx,
        transform.sy,
        transform.tx,
        transform.ty,
    ]
}

struct Flattener<'a> {
    markup: &'a Markup,
    offset: [f32; 2],
    scale: f32,
    list: DisplayList,
}

const MAX_BITMAP_SIDE: f32 = 4096.0;

fn rasterized(node: &usvg::Node) -> bool {
    let pattern = |paint: Option<&usvg::Paint>| matches!(paint, Some(usvg::Paint::Pattern(_)));
    match node {
        usvg::Node::Group(group) => group.mask().is_some() || !group.filters().is_empty(),
        usvg::Node::Path(path) => {
            pattern(path.fill().map(usvg::Fill::paint))
                || pattern(path.stroke().map(usvg::Stroke::paint))
        }
        usvg::Node::Image(_) | usvg::Node::Text(_) => true,
    }
}

impl Flattener<'_> {
    fn shape(&mut self, path: &tiny_skia_path::Path, transform: Affine, rule: u8) -> Shape {
        let (verb_start, point_start) = (self.list.verbs.len(), self.list.points.len());
        for segment in path.segments() {
            let (verb, points) = match segment {
                PathSegment::MoveTo(p) => (MOVE, vec![p]),
                PathSegment::LineTo(p) => (LINE, vec![p]),
                PathSegment::QuadTo(p1, p) => (QUAD, vec![p1, p]),
                PathSegment::CubicTo(p1, p2, p) => (CUBIC, vec![p1, p2, p]),
                PathSegment::Close => (CLOSE, Vec::new()),
            };
            self.list.verbs.push(verb);
            for point in points {
                self.list.points.extend([point.x, point.y]);
            }
        }
        Shape {
            verbs: (verb_start, self.list.verbs.len() - verb_start),
            points: (point_start, self.list.points.len() - point_start),
            transform,
            rule,
        }
    }

    fn paint(
        &mut self,
        paint: &usvg::Paint,
        opacity: f32,
        transform: usvg::Transform,
    ) -> Option<Paint> {
        let stops = |list: &mut DisplayList, base: &usvg::BaseGradient| {
            let start = list.stops.len();
            for stop in base.stops() {
                let color = stop.color();
                list.stops.push((
                    Rgba {
                        a: stop.opacity().get() * opacity,
                        ..Rgba::rgb8(color.red, color.green, color.blue)
                    },
                    stop.offset().get(),
                ));
            }
            (start, list.stops.len() - start)
        };
        let spread = |base: &usvg::BaseGradient| match base.spread_method() {
            usvg::SpreadMethod::Pad => 0,
            usvg::SpreadMethod::Reflect => 1,
            usvg::SpreadMethod::Repeat => 2,
        };
        Some(match paint {
            usvg::Paint::Color(color) => Paint::Color(Rgba {
                a: opacity,
                ..Rgba::rgb8(color.red, color.green, color.blue)
            }),
            usvg::Paint::LinearGradient(gradient) => Paint::Linear {
                start: [gradient.x1(), gradient.y1()],
                end: [gradient.x2(), gradient.y2()],
                transform: affine(transform.pre_concat(gradient.transform())),
                spread: spread(gradient),
                stops: stops(&mut self.list, gradient),
            },
            usvg::Paint::RadialGradient(gradient) => Paint::Radial {
                focal: [gradient.fx(), gradient.fy()],
                center: [gradient.cx(), gradient.cy()],
                radius: gradient.r().get(),
                focal_radius: gradient.fr().get(),
                transform: affine(transform.pre_concat(gradient.transform())),
                spread: spread(gradient),
                stops: stops(&mut self.list, gradient),
            },
            usvg::Paint::Pattern(_) => return None,
        })
    }

    fn wide(&self, node: NodeId, is_stroke: bool, paint: Paint) -> Paint {
        match (paint, self.markup.wide.get(&(node, is_stroke))) {
            (Paint::Color(color), Some(wide)) => Paint::Color(Rgba {
                a: color.a,
                ..*wide
            }),
            (paint, _) => paint,
        }
    }

    fn path(&mut self, path: &usvg::Path, transform: usvg::Transform) {
        if !path.is_visible() {
            return;
        }
        let node = self.markup.ids.get(path.id()).copied().unwrap_or(u32::MAX);
        if let Some(run) = self.markup.runs.get(path.id()) {
            if run.fill.is_some() || run.stroke.is_some() {
                self.list.runs.push(run.clone());
                let ctm = run.local.map_or(Some(transform), |[a, b, c, d, e, f]| {
                    usvg::Transform::from_row(a, b, c, d, e, f)
                        .invert()
                        .map(|inverse| transform.pre_concat(inverse))
                });
                self.list.commands.push(Command::Text {
                    node: run.owner,
                    run: self.list.runs.len() - 1,
                    transform: affine(ctm.unwrap_or(transform)),
                });
            }
            return;
        }
        if self.markup.foreign.contains(&node) {
            let bounds = path.data().bounds();
            self.list.foreign.push((
                node,
                affine(transform.pre_translate(bounds.x(), bounds.y())),
            ));
            return;
        }
        if let Some(picture) = self.markup.images.get(&node) {
            let bounds = path.data().bounds();
            self.list.pictures.push(picture.clone());
            self.list.commands.push(Command::Picture {
                node,
                rect: [bounds.x(), bounds.y(), bounds.width(), bounds.height()],
                transform: affine(transform),
                picture: self.list.pictures.len() - 1,
            });
            return;
        }
        let non_scaling = self.markup.non_scaling.contains(&node);
        let (data, shape_transform, paint_transform) = if non_scaling {
            let Some(data) = path.data().clone().transform(transform) else {
                return;
            };
            (data, usvg::Transform::identity(), transform)
        } else {
            (path.data().clone(), transform, usvg::Transform::identity())
        };
        let rule = path.fill().map_or(0, |fill| match fill.rule() {
            usvg::FillRule::NonZero => 0,
            usvg::FillRule::EvenOdd => 1,
        });
        let shape = self.shape(&data, affine(shape_transform), rule);
        let fill = |this: &mut Self| {
            let Some(fill) = path.fill() else { return };
            if let Some(paint) = this.paint(fill.paint(), fill.opacity().get(), paint_transform) {
                let paint = this.wide(node, false, paint);
                this.list
                    .commands
                    .push(Command::Fill { node, shape, paint });
            }
        };
        let stroke = |this: &mut Self| {
            let Some(stroke) = path.stroke() else { return };
            let Some(paint) = this.paint(stroke.paint(), stroke.opacity().get(), paint_transform)
            else {
                return;
            };
            let paint = this.wide(node, true, paint);
            let start = this.list.dashes.len();
            this.list
                .dashes
                .extend(stroke.dasharray().unwrap_or_default());
            this.list.commands.push(Command::Stroke {
                node,
                shape,
                paint,
                stroke: Stroke {
                    width: stroke.width().get(),
                    cap: match stroke.linecap() {
                        usvg::LineCap::Butt => 0,
                        usvg::LineCap::Round => 1,
                        usvg::LineCap::Square => 2,
                    },
                    join: match stroke.linejoin() {
                        usvg::LineJoin::Miter | usvg::LineJoin::MiterClip => 0,
                        usvg::LineJoin::Round => 1,
                        usvg::LineJoin::Bevel => 2,
                    },
                    miter: stroke.miterlimit().get(),
                    dashes: (start, this.list.dashes.len() - start),
                    offset: stroke.dashoffset(),
                },
            });
        };
        match path.paint_order() {
            usvg::PaintOrder::FillAndStroke => {
                fill(self);
                stroke(self);
            }
            usvg::PaintOrder::StrokeAndFill => {
                stroke(self);
                fill(self);
            }
        }
    }

    fn clip_shapes(&mut self, group: &usvg::Group, transform: usvg::Transform) {
        let transform = transform.pre_concat(group.transform());
        for child in group.children() {
            match child {
                usvg::Node::Group(group) => self.clip_shapes(group, transform),
                usvg::Node::Path(path) if path.is_visible() => {
                    let rule = path.fill().map_or(0, |fill| match fill.rule() {
                        usvg::FillRule::NonZero => 0,
                        usvg::FillRule::EvenOdd => 1,
                    });
                    let shape = self.shape(path.data(), affine(transform), rule);
                    self.list.clips.push(shape);
                }
                _ => {}
            }
        }
    }

    fn raster(&mut self, node: &usvg::Node, transform: usvg::Transform) {
        self.outlines(node, transform);
        let Some(bounds) = node.abs_layer_bounding_box() else {
            return;
        };
        let scale = self
            .scale
            .min(MAX_BITMAP_SIDE / bounds.width())
            .min(MAX_BITMAP_SIDE / bounds.height());
        let width = (bounds.width() * scale).ceil().max(1.0);
        let height = (bounds.height() * scale).ceil().max(1.0);
        let Some(mut pixmap) = resvg::tiny_skia::Pixmap::new(width as u32, height as u32) else {
            return;
        };
        let parent =
            usvg::Transform::from_translate(-self.offset[0], -self.offset[1]).pre_concat(transform);
        let placement =
            usvg::Transform::from_scale(width / bounds.width(), height / bounds.height())
                .pre_translate(-bounds.x(), -bounds.y())
                .pre_concat(parent)
                .pre_translate(bounds.x(), bounds.y());
        if resvg::render_node(node, placement, &mut pixmap.as_mut()).is_none() {
            return;
        }
        let node_id = self.first_id(node);
        self.list.bitmaps.push(Bitmap {
            width: pixmap.width(),
            height: pixmap.height(),
            pixels: pixmap.take(),
        });
        self.list.commands.push(Command::Image {
            node: node_id,
            rect: [
                bounds.x() + self.offset[0],
                bounds.y() + self.offset[1],
                bounds.width(),
                bounds.height(),
            ],
            bitmap: self.list.bitmaps.len() - 1,
        });
    }

    fn first_id(&self, node: &usvg::Node) -> NodeId {
        if let Some(&id) = self.markup.ids.get(node.id()) {
            return id;
        }
        if let usvg::Node::Group(group) = node {
            for child in group.children() {
                let id = self.first_id(child);
                if id != u32::MAX {
                    return id;
                }
            }
        }
        u32::MAX
    }

    fn outlines(&mut self, node: &usvg::Node, transform: usvg::Transform) {
        match node {
            usvg::Node::Group(group) => {
                let transform = transform.pre_concat(group.transform());
                for child in group.children() {
                    self.outlines(child, transform);
                }
            }
            usvg::Node::Path(path) => {
                let Some(&id) = self.markup.ids.get(path.id()) else {
                    return;
                };
                let shape = self.shape(path.data(), affine(transform), 0);
                self.list.commands.push(Command::Shape { node: id, shape });
            }
            _ => {}
        }
    }

    fn group(&mut self, group: &usvg::Group, transform: usvg::Transform) {
        let transform = transform.pre_concat(group.transform());
        let opacity = group.opacity().get();
        let mut layers = 0;
        let mut clip = group.clip_path();
        while let Some(path) = clip {
            let start = self.list.clips.len();
            self.clip_shapes(path.root(), transform.pre_concat(path.transform()));
            self.list.commands.push(Command::Push {
                opacity: 1.0,
                clips: (start, self.list.clips.len() - start),
            });
            layers += 1;
            clip = path.clip_path();
        }
        if opacity < 1.0 {
            self.list.commands.push(Command::Push {
                opacity,
                clips: (self.list.clips.len(), 0),
            });
            layers += 1;
        }
        for child in group.children() {
            match child {
                _ if rasterized(child) => self.raster(child, transform),
                usvg::Node::Group(child) => self.group(child, transform),
                usvg::Node::Path(path) => self.path(path, transform),
                _ => {}
            }
        }
        for _ in 0..layers {
            self.list.commands.push(Command::Pop);
        }
    }
}

pub fn build(markup: &Markup, offset: [f32; 2], scale: f32) -> DisplayList {
    let mut flattener = Flattener {
        markup,
        offset,
        scale,
        list: DisplayList::default(),
    };
    let options = usvg::Options::default();
    let resolvers = usvg::Resolvers::default();
    if let Ok(tree) = usvg::Tree::from_str(&markup.text, &options, &resolvers) {
        flattener.group(
            tree.root(),
            usvg::Transform::from_translate(offset[0], offset[1]),
        );
    }
    flattener.list
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tree_of(text: &str) -> Markup {
        Markup {
            text: text.to_owned(),
            ..Markup::default()
        }
    }

    #[test]
    fn lucide_check_flattens_to_one_stroke() {
        let markup = tree_of(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"><path id="check" d="M20 6 9 17l-5-5" fill="none" stroke="#ff0000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>"##,
        );
        let list = build(&markup, [1.0, 2.0], 1.0);
        assert_eq!(list.commands.len(), 1);
        let Command::Stroke {
            shape,
            paint,
            stroke,
            ..
        } = &list.commands[0]
        else {
            panic!("expected a stroke");
        };
        assert_eq!(list.verbs(shape), &[MOVE, LINE, LINE]);
        assert_eq!(list.points(shape), &[20.0, 6.0, 9.0, 17.0, 4.0, 12.0]);
        let scale = 16.0 / 24.0;
        assert_eq!(shape.transform, [scale, 0.0, 0.0, scale, 1.0, 2.0]);
        assert_eq!(*paint, Paint::Color(Rgba::rgb8(255, 0, 0)));
        assert_eq!((stroke.width, stroke.cap, stroke.join), (2.0, 1, 1));
    }

    #[test]
    fn circles_become_cubics_and_groups_keep_opacity() {
        let markup = tree_of(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><g opacity="0.5" transform="matrix(1 0 0 1 2 3)"><circle cx="12" cy="12" r="10" fill="#000000"/><rect width="4" height="4" fill="#000000"/></g></svg>"##,
        );
        let list = build(&markup, [0.0, 0.0], 1.0);
        assert!(matches!(
            list.commands[0],
            Command::Push { opacity: 0.5, .. }
        ));
        let Command::Fill { shape, .. } = &list.commands[1] else {
            panic!("expected a fill");
        };
        assert_eq!(list.verbs(shape).first(), Some(&MOVE));
        assert!(list.verbs(shape).contains(&CUBIC));
        assert_eq!(shape.transform, [1.0, 0.0, 0.0, 1.0, 2.0, 3.0]);
        assert_eq!(list.bounds(shape), Some([2.0, 2.0, 20.0, 20.0]));
        assert!(matches!(list.commands.last(), Some(Command::Pop)));
    }

    #[test]
    fn gradients_dashes_and_clips_survive() {
        let markup = tree_of(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff" stop-opacity="0.5"/></linearGradient><clipPath id="c"><rect width="5" height="5"/></clipPath></defs><g clip-path="url(#c)"><rect width="10" height="10" fill="url(#g)" stroke="#000000" stroke-dasharray="1 2 3"/></g></svg>"##,
        );
        let list = build(&markup, [0.0, 0.0], 1.0);
        let Command::Push { clips, .. } = list.commands[0] else {
            panic!("expected a clip");
        };
        assert_eq!(clips.1, 1);
        let Command::Fill {
            paint: Paint::Linear {
                stops, transform, ..
            },
            ..
        } = &list.commands[1]
        else {
            panic!("expected a gradient fill");
        };
        assert_eq!(list.stops[span(*stops)].len(), 2);
        assert_eq!(list.stops[stops.0 + 1].0.a, 0.5);
        assert_eq!(transform[0], 10.0);
        let Command::Stroke { stroke, .. } = &list.commands[2] else {
            panic!("expected a stroke");
        };
        assert_eq!(
            &list.dashes[span(stroke.dashes)],
            &[1.0, 2.0, 3.0, 1.0, 2.0, 3.0]
        );
    }

    fn sample(list: &DisplayList, x: f32, y: f32) -> [u8; 4] {
        let Some(&Command::Image { rect, bitmap, .. }) = list
            .commands
            .iter()
            .find(|command| matches!(command, Command::Image { .. }))
        else {
            panic!("expected an image");
        };
        let bitmap = &list.bitmaps[bitmap];
        let column = ((x - rect[0]) * bitmap.width as f32 / rect[2]) as usize;
        let row = ((y - rect[1]) * bitmap.height as f32 / rect[3]) as usize;
        let at = (row * bitmap.width as usize + column) * 4;
        [0, 1, 2, 3].map(|channel| bitmap.pixels[at + channel])
    }

    #[test]
    fn masks_filters_and_patterns_draw_as_bitmaps() {
        let mut markup = tree_of(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="40" height="10"><defs><mask id="m"><rect width="5" height="10" fill="#ffffff"/><rect x="5" width="5" height="10" fill="#808080"/></mask><filter id="f"><feFlood flood-color="#0000ff"/></filter><pattern id="p" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="2" height="4" fill="#00ff00"/></pattern></defs><g mask="url(#m)"><rect id="masked" width="10" height="10" fill="#ff0000"/></g><g filter="url(#f)"><rect x="20" width="5" height="5" fill="#ff0000"/></g><rect x="30" width="8" height="8" fill="url(#p)"/></svg>"##,
        );
        markup.ids.insert("masked".to_owned(), 9);
        let list = build(&markup, [0.0, 0.0], 2.0);
        let images = list
            .commands
            .iter()
            .filter(|command| matches!(command, Command::Image { .. }))
            .count();
        assert_eq!(images, 3);
        assert!(list.commands.iter().any(
            |command| matches!(command, Command::Shape { node: 9, shape } if list.bounds(shape) == Some([0.0, 0.0, 10.0, 10.0]))
        ));
        assert_eq!(sample(&list, 2.0, 5.0), [255, 0, 0, 255]);
        let half = sample(&list, 7.0, 5.0);
        assert!((100..=156).contains(&half[3]), "{half:?}");
        let mut filtered = list.clone();
        filtered
            .commands
            .retain(|command| !matches!(command, Command::Image { bitmap: 0, .. }));
        assert_eq!(sample(&filtered, 21.0, 1.0), [0, 0, 255, 255]);
        filtered
            .commands
            .retain(|command| !matches!(command, Command::Image { bitmap: 1, .. }));
        assert_eq!(sample(&filtered, 32.5, 1.0), [0, 255, 0, 255]);
        assert_eq!(sample(&filtered, 31.0, 1.0)[3], 0);
    }

    #[test]
    fn images_become_pictures_for_the_host() {
        let mut markup = tree_of(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><g opacity="0.5"><rect id="i" x="2" y="3" width="10" height="5" fill="#000000" fill-opacity="0" stroke="none" transform="matrix(2 0 0 2 1 1)"/></g></svg>"##,
        );
        markup.ids.insert("i".to_owned(), 4);
        markup.images.insert(
            4,
            Picture {
                href: "cat.png".to_owned(),
                align: 5,
                slice: true,
            },
        );
        let list = build(&markup, [0.0, 0.0], 1.0);
        assert!(matches!(
            list.commands[0],
            Command::Push { opacity: 0.5, .. }
        ));
        assert_eq!(
            list.commands[1],
            Command::Picture {
                node: 4,
                rect: [2.0, 3.0, 10.0, 5.0],
                transform: [2.0, 0.0, 0.0, 2.0, 1.0, 1.0],
                picture: 0,
            }
        );
        assert_eq!(list.pictures[0].href, "cat.png");
    }

    #[test]
    fn mid_markers_draw_at_every_inner_vertex() {
        let markup = tree_of(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="40" height="10"><defs><marker id="m" markerWidth="2" markerHeight="2" refX="1" refY="1" markerUnits="userSpaceOnUse"><rect width="2" height="2" fill="#ff0000"/></marker></defs><polyline points="0 5 10 5 20 5 30 5" fill="none" stroke="#000000" marker-mid="url(#m)"/></svg>"##,
        );
        let list = build(&markup, [0.0, 0.0], 1.0);
        let marks: Vec<[f32; 4]> = list
            .commands
            .iter()
            .filter_map(|command| match command {
                Command::Fill { shape, .. } => list.bounds(shape).map(|[x, y, w, h]| {
                    let [a, b, c, d, e, f] = shape.transform;
                    [a * x + c * y + e, b * x + d * y + f, w, h]
                }),
                _ => None,
            })
            .collect();
        assert_eq!(marks, [[9.0, 4.0, 2.0, 2.0], [19.0, 4.0, 2.0, 2.0]]);
    }

    #[test]
    fn wide_gamut_fills_keep_their_color() {
        let mut markup = tree_of(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect id="r" width="4" height="4" fill="#ff0000" fill-opacity="0.5"/></svg>"##,
        );
        let Some(crate::values::ColorValue::Rgba(wide)) =
            crate::values::color("color(display-p3 1 0 0)", Rgba::BLACK, false)
        else {
            panic!("expected a color");
        };
        markup.ids.insert("r".to_owned(), 7);
        markup.wide.insert((7, false), wide);
        let list = build(&markup, [0.0, 0.0], 1.0);
        let Command::Fill {
            paint: Paint::Color(color),
            ..
        } = &list.commands[0]
        else {
            panic!("expected a fill");
        };
        assert_eq!(color.a, 0.5);
        assert!(color.extended()[0] > 1.0);
    }
}
