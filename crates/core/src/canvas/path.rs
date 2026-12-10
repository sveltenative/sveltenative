use std::f32::consts::{FRAC_PI_2, PI, TAU};
use tiny_skia::{Path, PathBuilder, PathSegment, Point, Transform};

#[derive(Clone)]
pub struct CanvasPath {
    builder: PathBuilder,
    pub add: Transform,
    started: bool,
    start: Point,
    last: Point,
}

impl Default for CanvasPath {
    fn default() -> Self {
        Self {
            builder: PathBuilder::new(),
            add: Transform::identity(),
            started: false,
            start: Point::zero(),
            last: Point::zero(),
        }
    }
}

fn finite(values: &[f32]) -> bool {
    values.iter().all(|value| value.is_finite())
}

fn canonical(start: f32, end: f32, ccw: bool) -> (f32, f32) {
    let mut new_start = start % TAU;
    if new_start < 0.0 {
        new_start += TAU;
        if new_start >= TAU {
            new_start -= TAU;
        }
    }
    let end = end + (new_start - start);
    let start = new_start;
    let end = if !ccw && end - start >= TAU {
        start + TAU
    } else if ccw && start - end >= TAU {
        start - TAU
    } else if !ccw && start > end {
        start + (TAU - (start - end) % TAU)
    } else if ccw && start < end {
        start - (TAU - (end - start) % TAU)
    } else {
        end
    };
    (start, end)
}

impl CanvasPath {
    pub fn begin(&mut self) {
        let add = self.add;
        *self = Self {
            add,
            ..Self::default()
        };
    }

    pub fn has_subpath(&self) -> bool {
        self.started
    }

    pub fn last_device(&self) -> Point {
        self.last
    }

    fn map(&self, x: f32, y: f32) -> Point {
        let mut point = Point::from_xy(x, y);
        self.add.map_point(&mut point);
        point
    }

    fn device_move(&mut self, point: Point) {
        self.builder.move_to(point.x, point.y);
        self.started = true;
        self.start = point;
        self.last = point;
    }

    fn device_line(&mut self, point: Point) {
        if self.started {
            self.builder.line_to(point.x, point.y);
            self.last = point;
        } else {
            self.device_move(point);
        }
    }

    fn device_cubic(&mut self, c1: Point, c2: Point, end: Point) {
        self.builder.cubic_to(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
        self.last = end;
    }

    pub fn move_to(&mut self, x: f32, y: f32) {
        if finite(&[x, y]) {
            self.device_move(self.map(x, y));
        }
    }

    pub fn line_to(&mut self, x: f32, y: f32) {
        if finite(&[x, y]) {
            self.device_line(self.map(x, y));
        }
    }

    pub fn quad_to(&mut self, cx: f32, cy: f32, x: f32, y: f32) {
        if !finite(&[cx, cy, x, y]) {
            return;
        }
        if !self.started {
            self.device_move(self.map(cx, cy));
        }
        let control = self.map(cx, cy);
        let end = self.map(x, y);
        self.builder.quad_to(control.x, control.y, end.x, end.y);
        self.last = end;
    }

    pub fn cubic_to(&mut self, c1x: f32, c1y: f32, c2x: f32, c2y: f32, x: f32, y: f32) {
        if !finite(&[c1x, c1y, c2x, c2y, x, y]) {
            return;
        }
        if !self.started {
            self.device_move(self.map(c1x, c1y));
        }
        let (c1, c2, end) = (self.map(c1x, c1y), self.map(c2x, c2y), self.map(x, y));
        self.device_cubic(c1, c2, end);
    }

    pub fn close(&mut self) {
        if self.started {
            self.builder.close();
            self.last = self.start;
        }
    }

    pub fn rect(&mut self, x: f32, y: f32, width: f32, height: f32) {
        if !finite(&[x, y, width, height]) {
            return;
        }
        self.device_move(self.map(x, y));
        self.device_line(self.map(x + width, y));
        self.device_line(self.map(x + width, y + height));
        self.device_line(self.map(x, y + height));
        self.close();
    }

    #[allow(clippy::too_many_arguments)]
    pub fn ellipse(
        &mut self,
        x: f32,
        y: f32,
        rx: f32,
        ry: f32,
        rotation: f32,
        start: f32,
        end: f32,
        ccw: bool,
    ) {
        if !finite(&[x, y, rx, ry, rotation, start, end]) {
            return;
        }
        let (start, end) = canonical(start, end, ccw);
        let local = Transform::from_translate(x, y)
            .pre_concat(Transform::from_rotate(rotation.to_degrees()))
            .pre_concat(Transform::from_scale(rx, ry));
        let full = self.add.pre_concat(local);
        let at = |angle: f32| {
            let mut point = Point::from_xy(angle.cos(), angle.sin());
            full.map_point(&mut point);
            point
        };
        self.device_line(at(start));
        let sweep = end - start;
        if sweep == 0.0 {
            return;
        }
        let segments = (sweep.abs() / FRAC_PI_2).ceil().max(1.0) as usize;
        let step = sweep / segments as f32;
        let kappa = 4.0 / 3.0 * (step / 4.0).tan();
        let mut angle = start;
        for _ in 0..segments {
            let next = angle + step;
            let (sin_a, cos_a) = angle.sin_cos();
            let (sin_b, cos_b) = next.sin_cos();
            let mut c1 = Point::from_xy(cos_a - kappa * sin_a, sin_a + kappa * cos_a);
            let mut c2 = Point::from_xy(cos_b + kappa * sin_b, sin_b - kappa * cos_b);
            full.map_point(&mut c1);
            full.map_point(&mut c2);
            self.device_cubic(c1, c2, at(next));
            angle = next;
        }
    }

    pub fn arc_to(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, radius: f32) {
        if !finite(&[x1, y1, x2, y2, radius]) {
            return;
        }
        if !self.started {
            self.move_to(x1, y1);
        }
        let Some(inverse) = self.add.invert() else {
            return;
        };
        let mut p0 = self.last;
        inverse.map_point(&mut p0);
        let p1 = Point::from_xy(x1, y1);
        let p2 = Point::from_xy(x2, y2);
        let near = |a: Point, b: Point| (a.x - b.x).abs() < 1e-6 && (a.y - b.y).abs() < 1e-6;
        if near(p0, p1) || near(p1, p2) || radius == 0.0 {
            self.line_to(x1, y1);
            return;
        }
        let v1 = Point::from_xy(p0.x - p1.x, p0.y - p1.y);
        let v2 = Point::from_xy(p2.x - p1.x, p2.y - p1.y);
        let cross = v1.x * v2.y - v1.y * v2.x;
        if cross.abs() < 1e-6 {
            self.line_to(x1, y1);
            return;
        }
        let l1 = v1.length();
        let l2 = v2.length();
        let cos = ((v1.x * v2.x + v1.y * v2.y) / (l1 * l2)).clamp(-1.0, 1.0);
        let half = cos.acos() / 2.0;
        let distance = radius / half.tan();
        let t1 = Point::from_xy(p1.x + v1.x / l1 * distance, p1.y + v1.y / l1 * distance);
        let t2 = Point::from_xy(p1.x + v2.x / l2 * distance, p1.y + v2.y / l2 * distance);
        let bisector = Point::from_xy(v1.x / l1 + v2.x / l2, v1.y / l1 + v2.y / l2);
        let center_distance = radius / half.sin();
        let length = bisector.length();
        let center = Point::from_xy(
            p1.x + bisector.x / length * center_distance,
            p1.y + bisector.y / length * center_distance,
        );
        let start = (t1.y - center.y).atan2(t1.x - center.x);
        let end = (t2.y - center.y).atan2(t2.x - center.x);
        let ccw = cross > 0.0;
        self.ellipse(center.x, center.y, radius, radius, 0.0, start, end, ccw);
    }

    pub fn round_rect(&mut self, x: f32, y: f32, width: f32, height: f32, radii: [f32; 8]) {
        if !finite(&[x, y, width, height]) || !finite(&radii) {
            return;
        }
        let mut corners = [
            [radii[0], radii[1]],
            [radii[2], radii[3]],
            [radii[4], radii[5]],
            [radii[6], radii[7]],
        ];
        let (mut x, mut y, mut width, mut height) = (x, y, width, height);
        if width < 0.0 {
            x += width;
            width = -width;
            corners.swap(0, 1);
            corners.swap(2, 3);
        }
        if height < 0.0 {
            y += height;
            height = -height;
            corners.swap(0, 3);
            corners.swap(1, 2);
        }
        let top = corners[0][0] + corners[1][0];
        let right = corners[1][1] + corners[2][1];
        let bottom = corners[2][0] + corners[3][0];
        let left = corners[3][1] + corners[0][1];
        let scale = [width / top, height / right, width / bottom, height / left]
            .into_iter()
            .filter(|scale| scale.is_finite())
            .fold(1.0_f32, f32::min);
        if scale < 1.0 {
            for corner in &mut corners {
                corner[0] *= scale;
                corner[1] *= scale;
            }
        }
        let [ul, ur, lr, ll] = corners;
        self.move_to(x + ul[0], y);
        self.line_to(x + width - ur[0], y);
        self.corner(x + width - ur[0], y + ur[1], ur, -FRAC_PI_2);
        self.line_to(x + width, y + height - lr[1]);
        self.corner(x + width - lr[0], y + height - lr[1], lr, 0.0);
        self.line_to(x + ll[0], y + height);
        self.corner(x + ll[0], y + height - ll[1], ll, FRAC_PI_2);
        self.line_to(x, y + ul[1]);
        self.corner(x + ul[0], y + ul[1], ul, PI);
        self.close();
        self.move_to(x, y);
    }

    fn corner(&mut self, cx: f32, cy: f32, radius: [f32; 2], start: f32) {
        if radius[0] > 0.0 && radius[1] > 0.0 {
            self.ellipse(
                cx,
                cy,
                radius[0],
                radius[1],
                0.0,
                start,
                start + FRAC_PI_2,
                false,
            );
        }
    }

    pub fn path(&self) -> Option<Path> {
        self.builder.clone().finish()
    }
}

const FLATTEN_STEP: f32 = 0.1;
const EDGE: f32 = 1e-3;

fn steps(points: &[Point]) -> usize {
    let length: f32 = points
        .windows(2)
        .map(|pair| pair[0].distance(pair[1]))
        .sum();
    ((length / FLATTEN_STEP).ceil() as usize).clamp(16, 1024)
}

pub fn contains(path: &Path, x: f32, y: f32, even_odd: bool) -> bool {
    let bounds = path.bounds();
    if x < bounds.left() - EDGE
        || x > bounds.right() + EDGE
        || y < bounds.top() - EDGE
        || y > bounds.bottom() + EDGE
    {
        return false;
    }
    let mut winding = 0_i32;
    let mut on_edge = false;
    let mut start = Point::zero();
    let mut last = Point::zero();
    let mut edge = |a: Point, b: Point, winding: &mut i32| {
        let (dx, dy) = (b.x - a.x, b.y - a.y);
        let length = dx * dx + dy * dy;
        let t = if length > 0.0 {
            (((x - a.x) * dx + (y - a.y) * dy) / length).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let (nx, ny) = (a.x + t * dx - x, a.y + t * dy - y);
        on_edge |= length > 0.0 && nx * nx + ny * ny <= EDGE * EDGE;
        if a.y <= y {
            if b.y > y && dx * (y - a.y) - (x - a.x) * dy > 0.0 {
                *winding += 1;
            }
        } else if b.y <= y && dx * (y - a.y) - (x - a.x) * dy < 0.0 {
            *winding -= 1;
        }
    };
    for segment in path.segments() {
        match segment {
            PathSegment::MoveTo(point) => {
                edge(last, start, &mut winding);
                start = point;
                last = point;
            }
            PathSegment::LineTo(point) => {
                edge(last, point, &mut winding);
                last = point;
            }
            PathSegment::QuadTo(control, point) => {
                let count = steps(&[last, control, point]);
                let origin = last;
                for step in 1..=count {
                    let t = step as f32 / count as f32;
                    let u = 1.0 - t;
                    let next = Point::from_xy(
                        u * u * origin.x + 2.0 * u * t * control.x + t * t * point.x,
                        u * u * origin.y + 2.0 * u * t * control.y + t * t * point.y,
                    );
                    edge(last, next, &mut winding);
                    last = next;
                }
            }
            PathSegment::CubicTo(c1, c2, point) => {
                let count = steps(&[last, c1, c2, point]);
                let origin = last;
                for step in 1..=count {
                    let t = step as f32 / count as f32;
                    let u = 1.0 - t;
                    let next = Point::from_xy(
                        u * u * u * origin.x
                            + 3.0 * u * u * t * c1.x
                            + 3.0 * u * t * t * c2.x
                            + t * t * t * point.x,
                        u * u * u * origin.y
                            + 3.0 * u * u * t * c1.y
                            + 3.0 * u * t * t * c2.y
                            + t * t * t * point.y,
                    );
                    edge(last, next, &mut winding);
                    last = next;
                }
            }
            PathSegment::Close => {
                edge(last, start, &mut winding);
                last = start;
            }
        }
    }
    edge(last, start, &mut winding);
    on_edge
        || if even_odd {
            winding % 2 != 0
        } else {
            winding != 0
        }
}
