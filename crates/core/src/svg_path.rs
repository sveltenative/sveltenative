use kurbo::{BezPath, Point};

pub type P = [f32; 2];

#[derive(Clone, Copy)]
pub enum Verb {
    Move(P),
    Line(P),
    Conic(P, P, f32),
    Cubic(P, P, P),
    Close,
}

const WEIGHT: f32 = std::f32::consts::FRAC_1_SQRT_2;
const MAX_T: i32 = 0x3FFF_FFFF;
const TOLERANCE: f32 = 0.5;

pub fn build(text: &str) -> Vec<Verb> {
    match text.strip_prefix('#') {
        Some(shape) => shape_verbs(shape),
        None => parse(text, false),
    }
}

pub fn build_drawn(text: &str) -> Vec<Verb> {
    match text.strip_prefix('#') {
        Some(shape) => shape_verbs(shape),
        None => parse(text, true),
    }
}

fn shape_verbs(shape: &str) -> Vec<Verb> {
    let mut words = shape.split(' ');
    let kind = words.next().unwrap_or_default();
    let numbers: Vec<f32> = words.filter_map(|word| word.parse().ok()).collect();
    match (kind, numbers.as_slice()) {
        ("ellipse", &[cx, cy, rx, ry]) if rx >= 0.0 && ry >= 0.0 && rx + ry > 0.0 => {
            oval([cx - rx, cy - ry, cx + rx, cy + ry], 1)
        }
        ("rect", &[x, y, width, height, rx, ry]) if width > 0.0 && height > 0.0 => {
            rect(x, y, width, height, rx, ry)
        }
        _ => Vec::new(),
    }
}

fn oval([left, top, right, bottom]: [f32; 4], start: usize) -> Vec<Verb> {
    let (cx, cy) = ((left + right) / 2.0, (top + bottom) / 2.0);
    let points = [[cx, top], [right, cy], [cx, bottom], [left, cy]];
    let corners = [[left, top], [right, top], [right, bottom], [left, bottom]];
    let mut verbs = vec![Verb::Move(points[start % 4])];
    for step in 1..=4 {
        verbs.push(Verb::Conic(
            corners[(start + step) % 4],
            points[(start + step) % 4],
            WEIGHT,
        ));
    }
    verbs.push(Verb::Close);
    verbs
}

fn rect(x: f32, y: f32, width: f32, height: f32, rx: f32, ry: f32) -> Vec<Verb> {
    let (right, bottom) = (x + width, y + height);
    let (rx, ry) = (
        if rx < 0.0 { ry } else { rx }.min(width / 2.0),
        if ry < 0.0 { rx } else { ry }.min(height / 2.0),
    );
    if rx <= 0.0 || ry <= 0.0 {
        return vec![
            Verb::Move([x, y]),
            Verb::Line([right, y]),
            Verb::Line([right, bottom]),
            Verb::Line([x, bottom]),
            Verb::Close,
        ];
    }
    if rx >= width / 2.0 && ry >= height / 2.0 {
        return oval([x, y, right, bottom], 0);
    }
    vec![
        Verb::Move([x + rx, y]),
        Verb::Line([right - rx, y]),
        Verb::Conic([right, y], [right, y + ry], WEIGHT),
        Verb::Line([right, bottom - ry]),
        Verb::Conic([right, bottom], [right - rx, bottom], WEIGHT),
        Verb::Line([x + rx, bottom]),
        Verb::Conic([x, bottom], [x, bottom - ry], WEIGHT),
        Verb::Line([x, y + ry]),
        Verb::Conic([x, y], [x + rx, y], WEIGHT),
        Verb::Close,
    ]
}

fn parse(text: &str, is_drawn: bool) -> Vec<Verb> {
    use svgtypes::PathSegment as S;
    let mut verbs = Vec::new();
    let mut current = [0.0f32; 2];
    let mut start = [0.0f32; 2];
    let mut cubic_control: Option<P> = None;
    let mut quad_control: Option<P> = None;
    let mut closed = false;
    for segment in svgtypes::PathParser::from(text) {
        let Ok(segment) = segment else { break };
        let at = |abs: bool, x: f64, y: f64| -> P {
            let (x, y) = (x as f32, y as f32);
            if abs {
                [x, y]
            } else {
                [current[0] + x, current[1] + y]
            }
        };
        let reflect = |control: Option<P>| {
            control.map_or(current, |[x, y]| {
                [2.0 * current[0] - x, 2.0 * current[1] - y]
            })
        };
        if closed && !matches!(segment, S::MoveTo { .. } | S::ClosePath { .. }) {
            verbs.push(Verb::Move(start));
        }
        closed = false;
        let (mut next_cubic, mut next_quad) = (None, None);
        match segment {
            S::MoveTo { abs, x, y } => {
                current = at(abs, x, y);
                start = current;
                verbs.push(Verb::Move(current));
            }
            S::LineTo { abs, x, y } => {
                current = at(abs, x, y);
                verbs.push(Verb::Line(current));
            }
            S::HorizontalLineTo { abs, x } => {
                current = [
                    if abs { x as f32 } else { current[0] + x as f32 },
                    current[1],
                ];
                verbs.push(Verb::Line(current));
            }
            S::VerticalLineTo { abs, y } => {
                current = [
                    current[0],
                    if abs { y as f32 } else { current[1] + y as f32 },
                ];
                verbs.push(Verb::Line(current));
            }
            S::CurveTo {
                abs,
                x1,
                y1,
                x2,
                y2,
                x,
                y,
            } => {
                let (one, two) = (at(abs, x1, y1), at(abs, x2, y2));
                current = at(abs, x, y);
                verbs.push(Verb::Cubic(one, two, current));
                next_cubic = Some(two);
            }
            S::SmoothCurveTo { abs, x2, y2, x, y } => {
                let one = reflect(cubic_control);
                let two = at(abs, x2, y2);
                current = at(abs, x, y);
                verbs.push(Verb::Cubic(one, two, current));
                next_cubic = Some(two);
            }
            S::Quadratic { abs, x1, y1, x, y } => {
                let one = at(abs, x1, y1);
                let to = at(abs, x, y);
                verbs.push(elevate(current, one, to));
                current = to;
                next_quad = Some(one);
            }
            S::SmoothQuadratic { abs, x, y } => {
                let one = reflect(quad_control);
                let to = at(abs, x, y);
                verbs.push(elevate(current, one, to));
                current = to;
                next_quad = Some(one);
            }
            S::EllipticalArc {
                abs,
                rx,
                ry,
                x_axis_rotation,
                large_arc,
                sweep,
                x,
                y,
            } => {
                let target = at(abs, x, y);
                if is_drawn {
                    match conic_arc(
                        current,
                        rx as f32,
                        ry as f32,
                        x_axis_rotation as f32,
                        large_arc,
                        sweep,
                        target,
                    ) {
                        Some(conics) => {
                            verbs.extend(
                                conics
                                    .into_iter()
                                    .map(|(one, end, weight)| Verb::Conic(one, end, weight)),
                            );
                        }
                        None => verbs.push(Verb::Line(target)),
                    }
                    current = target;
                    cubic_control = None;
                    quad_control = None;
                    continue;
                }
                match arc(
                    current,
                    rx as f32,
                    ry as f32,
                    x_axis_rotation as f32,
                    large_arc,
                    sweep,
                    target,
                ) {
                    Some(cubics) => {
                        for [one, two, end] in cubics {
                            verbs.push(Verb::Cubic(one, two, end));
                        }
                    }
                    None => verbs.push(Verb::Line(target)),
                }
                current = target;
            }
            S::ClosePath { .. } => {
                verbs.push(Verb::Close);
                current = start;
                closed = true;
            }
        }
        cubic_control = next_cubic;
        quad_control = next_quad;
    }
    verbs
}

fn elevate(from: P, control: P, to: P) -> Verb {
    let blend = |a: P| {
        [
            (a[0] + 2.0 * control[0]) / 3.0,
            (a[1] + 2.0 * control[1]) / 3.0,
        ]
    };
    Verb::Cubic(blend(from), blend(to), to)
}

fn rotation(degrees: f32) -> [f64; 4] {
    let (sin, cos) = (f64::from(degrees) * std::f64::consts::PI / 180.0).sin_cos();
    [cos, sin, -sin, cos]
}

fn map([a, b, c, d]: [f64; 4], [x, y]: P) -> P {
    let (x, y) = (f64::from(x), f64::from(y));
    [(x * a + y * c) as f32, (x * b + y * d) as f32]
}

fn arc(
    current: P,
    rx: f32,
    ry: f32,
    angle: f32,
    large: bool,
    sweep: bool,
    target: P,
) -> Option<Vec<[P; 3]>> {
    let (mut rx, mut ry) = (rx.abs(), ry.abs());
    if rx == 0.0 || ry == 0.0 || target == current {
        return None;
    }
    let mid = map(
        rotation(-angle),
        [
            (current[0] - target[0]) * 0.5,
            (current[1] - target[1]) * 0.5,
        ],
    );
    let scale = mid[0] * mid[0] / (rx * rx) + mid[1] * mid[1] / (ry * ry);
    if scale > 1.0 {
        rx *= scale.sqrt();
        ry *= scale.sqrt();
    }
    let [cos, sin, minus_sin, _] = rotation(-angle);
    let (sx, sy) = (f64::from(1.0 / rx), f64::from(1.0 / ry));
    let to_unit = [cos * sx, sin * sy, minus_sin * sx, cos * sy];
    let one = map(to_unit, current);
    let two = map(to_unit, target);
    let delta = [two[0] - one[0], two[1] - one[1]];
    let d = delta[0] * delta[0] + delta[1] * delta[1];
    let mut factor = (1.0 / d - 0.25).max(0.0).sqrt();
    if sweep == large {
        factor = -factor;
    }
    let delta = [delta[0] * factor, delta[1] * factor];
    let center = [
        (one[0] + two[0]) * 0.5 - delta[1],
        (one[1] + two[1]) * 0.5 + delta[0],
    ];
    let theta1 = (one[1] - center[1]).atan2(one[0] - center[0]);
    let theta2 = (two[1] - center[1]).atan2(two[0] - center[0]);
    let mut theta = theta2 - theta1;
    if theta < 0.0 && sweep {
        theta += std::f32::consts::TAU;
    } else if theta > 0.0 && !sweep {
        theta -= std::f32::consts::TAU;
    }
    let [cos, sin, minus_sin, _] = rotation(angle);
    let (sx, sy) = (f64::from(rx), f64::from(ry));
    let from_unit = |point: P| map([cos * sx, sin * sx, minus_sin * sy, cos * sy], point);
    let segments = (theta / (std::f32::consts::FRAC_PI_2 + 0.001)).abs().ceil() as usize;
    let mut out = Vec::with_capacity(segments);
    for index in 0..segments {
        let start = theta1 + index as f32 * theta / segments as f32;
        let end = theta1 + (index + 1) as f32 * theta / segments as f32;
        let t = (8.0 / 6.0) * (0.25 * (end - start)).tan();
        if !t.is_finite() {
            return None;
        }
        let (sin_start, cos_start) = start.sin_cos();
        let (sin_end, cos_end) = end.sin_cos();
        let first = [
            cos_start - t * sin_start + center[0],
            sin_start + t * cos_start + center[1],
        ];
        let point = [cos_end + center[0], sin_end + center[1]];
        let second = [point[0] + t * sin_end, point[1] - t * cos_end];
        out.push([from_unit(first), from_unit(second), from_unit(point)]);
    }
    Some(out)
}

fn sin_cos_snapped(radians: f32) -> (f32, f32) {
    let snap = |value: f32| {
        if value.abs() <= 1.0 / 4096.0 {
            0.0
        } else {
            value
        }
    };
    (snap(radians.sin()), snap(radians.cos()))
}

fn conic_arc(
    current: P,
    rx: f32,
    ry: f32,
    angle: f32,
    large: bool,
    sweep: bool,
    target: P,
) -> Option<Vec<(P, P, f32)>> {
    use std::f32::consts::PI;
    if rx == 0.0 || ry == 0.0 || current == target {
        return None;
    }
    let (mut rx, mut ry) = (rx.abs(), ry.abs());
    let (sin, cos) = sin_cos_snapped(-angle * (PI / 180.0));
    let mid = [
        (current[0] - target[0]) * 0.5,
        (current[1] - target[1]) * 0.5,
    ];
    let mid = [cos * mid[0] - sin * mid[1], sin * mid[0] + cos * mid[1]];
    let scale = mid[0] * mid[0] / (rx * rx) + mid[1] * mid[1] / (ry * ry);
    if scale > 1.0 {
        let scale = scale.sqrt();
        rx *= scale;
        ry *= scale;
    }
    let (sx, sy) = (1.0 / rx, 1.0 / ry);
    let to_unit = |[x, y]: P| [sx * (cos * x - sin * y), sy * (sin * x + cos * y)];
    let (mut one, mut two) = (to_unit(current), to_unit(target));
    let mut delta = [two[0] - one[0], two[1] - one[1]];
    let d = delta[0] * delta[0] + delta[1] * delta[1];
    let mut factor = (1.0 / d - 0.25).max(0.0).sqrt();
    if !sweep != large {
        factor = -factor;
    }
    delta = [delta[0] * factor, delta[1] * factor];
    let center = [
        (one[0] + two[0]) * 0.5 - delta[1],
        (one[1] + two[1]) * 0.5 + delta[0],
    ];
    one = [one[0] - center[0], one[1] - center[1]];
    two = [two[0] - center[0], two[1] - center[1]];
    let theta1 = one[1].atan2(one[0]);
    let mut theta = two[1].atan2(two[0]) - theta1;
    if theta < 0.0 && sweep {
        theta += PI * 2.0;
    } else if theta > 0.0 && !sweep {
        theta -= PI * 2.0;
    }
    if theta.abs() < PI / 1_000_000.0 {
        return None;
    }
    let (sin, cos) = sin_cos_snapped(angle * (PI / 180.0));
    let from_unit = |[x, y]: P| {
        let (x, y) = (x * rx, y * ry);
        [cos * x - sin * y, sin * x + cos * y]
    };
    let segments = (theta / (2.0 * PI / 3.0)).abs().ceil() as usize;
    let width = theta / segments as f32;
    let t = (0.5 * width).tan();
    if !t.is_finite() {
        return Some(Vec::new());
    }
    let weight = (0.5 + width.cos() * 0.5).sqrt();
    let is_integer = |value: f32| value == value.floor();
    let integers = (PI / 2.0 - width.abs()).abs() <= 1.0 / 4096.0
        && is_integer(rx)
        && is_integer(ry)
        && is_integer(target[0])
        && is_integer(target[1]);
    let mut start = theta1;
    let mut out = Vec::with_capacity(segments);
    for _ in 0..segments {
        let end = start + width;
        let (sin_end, cos_end) = sin_cos_snapped(end);
        let point = [cos_end + center[0], sin_end + center[1]];
        let control = [point[0] + t * sin_end, point[1] - t * cos_end];
        let mut mapped = [from_unit(control), from_unit(point)];
        if integers {
            mapped = mapped.map(|[x, y]| [x.round(), y.round()]);
        }
        out.push((mapped[0], mapped[1], weight));
        start = end;
    }
    if let Some(last) = out.last_mut() {
        last.1 = target;
    }
    Some(out)
}

fn unit_divide(numerator: f32, denominator: f32) -> Option<f32> {
    let (numerator, denominator) = if numerator < 0.0 {
        (-numerator, -denominator)
    } else {
        (numerator, denominator)
    };
    if denominator == 0.0 || numerator == 0.0 || numerator >= denominator {
        return None;
    }
    let ratio = numerator / denominator;
    (ratio.is_finite() && ratio != 0.0).then_some(ratio)
}

fn unit_roots(a: f32, b: f32, c: f32) -> Vec<f32> {
    if a == 0.0 {
        return unit_divide(-c, b).into_iter().collect();
    }
    let discriminant = f64::from(b) * f64::from(b) - 4.0 * f64::from(a) * f64::from(c);
    if discriminant < 0.0 {
        return Vec::new();
    }
    let root = discriminant.sqrt() as f32;
    if !root.is_finite() {
        return Vec::new();
    }
    let q = if b < 0.0 {
        -(b - root) / 2.0
    } else {
        -(b + root) / 2.0
    };
    let mut roots: Vec<f32> = unit_divide(q, a)
        .into_iter()
        .chain(unit_divide(c, q))
        .collect();
    roots.sort_by(f32::total_cmp);
    roots.dedup();
    roots
}

pub fn tight_bounds(verbs: &[Verb]) -> [f32; 4] {
    let mut min = [f32::MAX; 2];
    let mut max = [f32::MIN; 2];
    let mut include = |[x, y]: P| {
        min = [min[0].min(x), min[1].min(y)];
        max = [max[0].max(x), max[1].max(y)];
    };
    let mut current = [0.0f32; 2];
    let mut start = current;
    for verb in verbs {
        match *verb {
            Verb::Move(to) => {
                include(to);
                (current, start) = (to, to);
            }
            Verb::Line(to) => {
                include(to);
                current = to;
            }
            Verb::Conic(control, to, weight) => {
                for axis in 0..2 {
                    let p20 = to[axis] - current[axis];
                    let wp10 = weight * (control[axis] - current[axis]);
                    for t in unit_roots(weight * p20 - p20, p20 - 2.0 * wp10, wp10) {
                        let u = 1.0 - t;
                        let (a, b, c) = (u * u, 2.0 * weight * t * u, t * t);
                        let denominator = a + b + c;
                        include([0, 1].map(|index| {
                            (a * current[index] + b * control[index] + c * to[index]) / denominator
                        }));
                    }
                }
                include(to);
                current = to;
            }
            Verb::Cubic(one, two, to) => {
                for axis in 0..2 {
                    let (a, b, c, d) = (current[axis], one[axis], two[axis], to[axis]);
                    for t in unit_roots(d - a + 3.0 * (b - c), 2.0 * (a - b - b + c), b - a) {
                        let u = 1.0 - t;
                        include([0, 1].map(|index| {
                            let (a, b, c, d) = (current[index], one[index], two[index], to[index]);
                            u * u * u * a
                                + 3.0 * u * u * t * b
                                + 3.0 * u * t * t * c
                                + t * t * t * d
                        }));
                    }
                }
                include(to);
                current = to;
            }
            Verb::Close => current = start,
        }
    }
    if min[0] > max[0] {
        return [0.0; 4];
    }
    [min[0], min[1], max[0] - min[0], max[1] - min[1]]
}

pub fn bezier(verbs: &[Verb]) -> BezPath {
    let point = |[x, y]: P| Point::new(f64::from(x), f64::from(y));
    let mut path = BezPath::new();
    let mut current = [0.0f32; 2];
    for verb in verbs {
        match *verb {
            Verb::Move(to) => {
                path.move_to(point(to));
                current = to;
            }
            Verb::Line(to) => {
                path.line_to(point(to));
                current = to;
            }
            Verb::Conic(control, to, weight) => {
                let k = 4.0 / 3.0 * weight / (1.0 + weight);
                let one = [
                    current[0] + k * (control[0] - current[0]),
                    current[1] + k * (control[1] - current[1]),
                ];
                let two = [
                    to[0] + k * (control[0] - to[0]),
                    to[1] + k * (control[1] - to[1]),
                ];
                path.curve_to(point(one), point(two), point(to));
                current = to;
            }
            Verb::Cubic(one, two, to) => {
                path.curve_to(point(one), point(two), point(to));
                current = to;
            }
            Verb::Close => path.close_path(),
        }
    }
    path
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Line,
    Conic,
    Cubic,
}

struct Segment {
    distance: f32,
    index: usize,
    t: i32,
    kind: Kind,
}

pub struct Contour {
    segments: Vec<Segment>,
    points: Vec<P>,
    pub length: f32,
}

fn distance(a: P, b: P) -> f32 {
    let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
    (dx * dx + dy * dy).sqrt()
}

fn lerp(a: P, b: P, t: f32) -> P {
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

fn scalar_t(t: i32) -> f32 {
    t as f32 * (1.0 / MAX_T as f32)
}

fn conic_at([p0, p1, p2]: [P; 3], weight: f32, t: f32) -> P {
    let denom_b = 2.0 * (weight - 1.0);
    let denom = (-denom_b * t + denom_b) * t + 1.0;
    let axis = |i: usize| {
        let p1w = p1[i] * weight;
        let a = p2[i] - 2.0 * p1w + p0[i];
        let b = 2.0 * (p1w - p0[i]);
        ((a * t + b) * t + p0[i]) / denom
    };
    [axis(0), axis(1)]
}

fn cubic_at([p0, p1, p2, p3]: [P; 4], t: f32) -> P {
    let axis = |i: usize| {
        let a = p3[i] + 3.0 * (p1[i] - p2[i]) - p0[i];
        let b = 3.0 * (p2[i] - 2.0 * p1[i] + p0[i]);
        let c = 3.0 * (p1[i] - p0[i]);
        ((a * t + b) * t + c) * t + p0[i]
    };
    [axis(0), axis(1)]
}

fn big_enough(span: i32) -> bool {
    span >> 10 != 0
}

impl Contour {
    fn push(&mut self, length: f32, previous: f32, index: usize, t: i32, kind: Kind) -> f32 {
        let distance = previous + length;
        if distance > previous {
            self.segments.push(Segment {
                distance,
                index,
                t,
                kind,
            });
        }
        distance
    }

    #[allow(clippy::too_many_arguments)]
    fn conic(
        &mut self,
        points: [P; 3],
        weight: f32,
        total: f32,
        min: i32,
        min_point: P,
        max: i32,
        max_point: P,
        index: usize,
    ) -> f32 {
        let half = (min + max) >> 1;
        let half_point = conic_at(points, weight, scalar_t(half));
        if !half_point[0].is_finite() || !half_point[1].is_finite() {
            return total;
        }
        let mid = lerp(min_point, max_point, 0.5);
        let gap = (half_point[0] - mid[0])
            .abs()
            .max((half_point[1] - mid[1]).abs());
        if big_enough(max - min) && gap > TOLERANCE {
            let total = self.conic(
                points, weight, total, min, min_point, half, half_point, index,
            );
            return self.conic(
                points, weight, total, half, half_point, max, max_point, index,
            );
        }
        self.push(
            distance(min_point, max_point),
            total,
            index,
            max,
            Kind::Conic,
        )
    }

    fn cubic(&mut self, points: [P; 4], total: f32, min: i32, max: i32, index: usize) -> f32 {
        let [a, b, c, d] = points;
        let exceeds = |point: P, t: f32| {
            let target = lerp(a, d, t);
            (point[0] - target[0])
                .abs()
                .max((point[1] - target[1]).abs())
                > TOLERANCE
        };
        if big_enough(max - min) && (exceeds(b, 1.0 / 3.0) || exceeds(c, 2.0 / 3.0)) {
            let half = (min + max) >> 1;
            let ab = lerp(a, b, 0.5);
            let bc = lerp(b, c, 0.5);
            let cd = lerp(c, d, 0.5);
            let abc = lerp(ab, bc, 0.5);
            let bcd = lerp(bc, cd, 0.5);
            let abcd = lerp(abc, bcd, 0.5);
            let total = self.cubic([a, ab, abc, abcd], total, min, half, index);
            return self.cubic([abcd, bcd, cd, d], total, half, max, index);
        }
        self.push(distance(a, d), total, index, max, Kind::Cubic)
    }

    fn build(verbs: &[Verb]) -> Option<Self> {
        let mut contour = Self {
            segments: Vec::new(),
            points: Vec::new(),
            length: 0.0,
        };
        let mut total = 0.0f32;
        let mut index = 0usize;
        let mut current = [0.0f32; 2];
        let mut closed = false;
        for verb in verbs {
            let previous = total;
            match *verb {
                Verb::Move(to) => {
                    contour.points.push(to);
                    current = to;
                }
                Verb::Line(to) => {
                    total = contour.push(distance(current, to), total, index, MAX_T, Kind::Line);
                    if total > previous {
                        contour.points.push(to);
                        index += 1;
                    }
                    current = to;
                }
                Verb::Conic(one, to, weight) => {
                    total = contour.conic(
                        [current, one, to],
                        weight,
                        total,
                        0,
                        current,
                        MAX_T,
                        to,
                        index,
                    );
                    if total > previous {
                        contour.points.extend([[weight, 0.0], one, to]);
                        index += 3;
                    }
                    current = to;
                }
                Verb::Cubic(one, two, to) => {
                    total = contour.cubic([current, one, two, to], total, 0, MAX_T, index);
                    if total > previous {
                        contour.points.extend([one, two, to]);
                        index += 3;
                    }
                    current = to;
                }
                Verb::Close => closed = true,
            }
        }
        if !total.is_finite() || contour.segments.is_empty() {
            return None;
        }
        if closed {
            let previous = total;
            let first = contour.points[0];
            total = contour.push(
                distance(contour.points[index], first),
                total,
                index,
                MAX_T,
                Kind::Line,
            );
            if total > previous {
                contour.points.push(first);
            }
        }
        contour.length = total;
        Some(contour)
    }

    pub fn position(&self, distance: f32) -> P {
        let distance = distance.clamp(0.0, self.length);
        let found = self
            .segments
            .partition_point(|segment| segment.distance < distance)
            .min(self.segments.len() - 1);
        let segment = &self.segments[found];
        let (mut start_t, mut start_d) = (0.0, 0.0);
        if found > 0 {
            let previous = &self.segments[found - 1];
            start_d = previous.distance;
            if previous.index == segment.index {
                start_t = scalar_t(previous.t);
            }
        }
        let t = start_t
            + (scalar_t(segment.t) - start_t) * (distance - start_d) / (segment.distance - start_d);
        let p = &self.points[segment.index..];
        match segment.kind {
            Kind::Line => lerp(p[0], p[1], t),
            Kind::Conic => conic_at([p[0], p[2], p[3]], p[1][0], t),
            Kind::Cubic => cubic_at([p[0], p[1], p[2], p[3]], t),
        }
    }
}

pub fn contours(verbs: &[Verb]) -> Vec<Contour> {
    let mut out = Vec::new();
    let mut start = 0;
    for (index, verb) in verbs.iter().enumerate() {
        if index > start && matches!(verb, Verb::Move(_)) {
            out.extend(Contour::build(&verbs[start..index]));
            start = index;
        }
    }
    if start < verbs.len() {
        out.extend(Contour::build(&verbs[start..]));
    }
    out
}

pub fn point_at(verbs: &[Verb], distance: f32) -> Option<P> {
    if verbs.is_empty() {
        return None;
    }
    let contours = contours(verbs);
    let total: f32 = contours.iter().map(|contour| contour.length).sum();
    let distance = distance.max(0.0).min(total);
    let mut start = 0.0f32;
    for contour in &contours {
        let end = start + contour.length;
        if distance <= end {
            return Some(contour.position(distance - start));
        }
        start = end;
    }
    verbs.iter().find_map(|verb| match verb {
        Verb::Move(point) => Some(*point),
        _ => None,
    })
}

struct Traversal {
    start: P,
    current: P,
    previous: P,
    total: f32,
    desired: Option<f32>,
    done: bool,
}

fn midpoint(a: P, b: P) -> P {
    [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0]
}

fn magnitude(points: &[P]) -> f64 {
    points
        .iter()
        .map(|&[x, y]| f64::from(x) * f64::from(x) + f64::from(y) * f64::from(y))
        .sum::<f64>()
        / 16.0
}

impl Traversal {
    fn curve(&mut self, curve: [P; 4]) -> f32 {
        let scale = magnitude(&curve);
        if scale < 1e-16 {
            return 0.0;
        }
        let mut stack = vec![(curve, 0u16)];
        let mut total = 0.0f32;
        while let Some(([start, one, two, end], depth)) = stack.pop() {
            let length = distance(start, one) + distance(one, two) + distance(two, end);
            let discrepancy = f64::from(length) - f64::from(distance(start, end));
            if discrepancy * discrepancy / scale > 1e-16 && depth < 20 {
                let middle = midpoint(one, two);
                let left_one = midpoint(start, one);
                let left_two = midpoint(left_one, middle);
                let right_two = midpoint(two, end);
                let right_one = midpoint(right_two, middle);
                let split = midpoint(left_two, right_one);
                stack.push(([split, right_one, right_two, end], depth + 1));
                stack.push(([start, left_one, left_two, split], depth + 1));
                continue;
            }
            total += length;
            if let Some(desired) = self.desired {
                self.previous = start;
                self.current = end;
                if self.total + total > desired {
                    return total;
                }
            }
        }
        total
    }

    fn segment(&mut self, verb: Verb) {
        if self.done {
            return;
        }
        match verb {
            Verb::Move(to) => {
                self.start = to;
                self.current = to;
            }
            Verb::Line(to) => {
                self.total += distance(self.current, to);
                self.current = to;
            }
            Verb::Close => {
                self.total += distance(self.current, self.start);
                self.current = self.start;
            }
            Verb::Cubic(one, two, to) => {
                let length = self.curve([self.current, one, two, to]);
                self.total += length;
                if self.desired.is_none() {
                    self.current = to;
                }
            }
            Verb::Conic(..) => {}
        }
        if let Some(desired) = self.desired
            && self.total >= desired
        {
            let slope =
                (self.current[1] - self.previous[1]).atan2(self.current[0] - self.previous[0]);
            let offset = desired - self.total;
            self.current = [
                self.current[0] + offset * slope.cos(),
                self.current[1] + offset * slope.sin(),
            ];
            self.done = true;
        }
        self.previous = self.current;
    }
}

pub fn traverse(verbs: &[Verb], desired: Option<f32>) -> (f32, P) {
    let mut state = Traversal {
        start: [0.0; 2],
        current: [0.0; 2],
        previous: [0.0; 2],
        total: 0.0,
        desired,
        done: false,
    };
    for &verb in verbs {
        state.segment(verb);
        if state.done {
            break;
        }
    }
    (state.total, state.current)
}
