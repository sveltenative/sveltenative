use crate::paint::Matrix;

type Point = [f64; 3];
type Flat = Vec<[f64; 2]>;

const SPLIT: f64 = 0.05;
const REACH: f64 = 100_000.0;
const OVERLAP: f64 = 0.35;

#[derive(Clone)]
struct Polygon {
    points: Vec<Point>,
    layer: usize,
    sides: Vec<(Point, f64)>,
}

impl Polygon {
    fn plane(&self) -> (Point, f64) {
        let mut normal = [0.0; 3];
        for (at, a) in self.points.iter().enumerate() {
            let b = self.points[(at + 1) % self.points.len()];
            normal[0] += (a[1] - b[1]) * (a[2] + b[2]);
            normal[1] += (a[2] - b[2]) * (a[0] + b[0]);
            normal[2] += (a[0] - b[0]) * (a[1] + b[1]);
        }
        let length = dot(normal, normal).sqrt().max(1e-12);
        let normal = normal.map(|value| value / length);
        (normal, -dot(normal, self.points[0]))
    }
}

fn dot(a: Point, b: Point) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

enum Side {
    Front,
    Back,
    Coplanar,
    Split(Polygon, Polygon),
}

fn classify(polygon: &Polygon, (normal, offset): (Point, f64)) -> Side {
    let distances: Vec<f64> = polygon
        .points
        .iter()
        .map(|&point| dot(normal, point) + offset)
        .collect();
    let front = distances.iter().any(|&distance| distance > SPLIT);
    let back = distances.iter().any(|&distance| distance < -SPLIT);
    match (front, back) {
        (false, false) => Side::Coplanar,
        (true, false) => Side::Front,
        (false, true) => Side::Back,
        (true, true) => {
            let mut ahead = Vec::new();
            let mut behind = Vec::new();
            let count = polygon.points.len();
            for at in 0..count {
                let (a, b) = (polygon.points[at], polygon.points[(at + 1) % count]);
                let (da, db) = (distances[at], distances[(at + 1) % count]);
                if da >= -SPLIT {
                    ahead.push(a);
                }
                if da <= SPLIT {
                    behind.push(a);
                }
                if (da > SPLIT && db < -SPLIT) || (da < -SPLIT && db > SPLIT) {
                    let t = da / (da - db);
                    let cut = [0, 1, 2].map(|axis| a[axis] + (b[axis] - a[axis]) * t);
                    ahead.push(cut);
                    behind.push(cut);
                }
            }
            let piece = |points, side| {
                let mut sides = polygon.sides.clone();
                sides.push(side);
                Polygon {
                    points,
                    layer: polygon.layer,
                    sides,
                }
            };
            Side::Split(
                piece(ahead, (normal, offset)),
                piece(behind, (normal.map(|value| -value), -offset)),
            )
        }
    }
}

struct Node {
    plane: (Point, f64),
    polygons: Vec<Polygon>,
    front: Option<Box<Node>>,
    back: Option<Box<Node>>,
}

fn build(mut list: Vec<Polygon>) -> Option<Box<Node>> {
    if list.is_empty() {
        return None;
    }
    let first = list.remove(0);
    let plane = first.plane();
    let mut polygons = vec![first];
    let mut front = Vec::new();
    let mut back = Vec::new();
    for polygon in list {
        match classify(&polygon, plane) {
            Side::Front => front.push(polygon),
            Side::Back => back.push(polygon),
            Side::Coplanar => polygons.push(polygon),
            Side::Split(ahead, behind) => {
                front.push(ahead);
                back.push(behind);
            }
        }
    }
    Some(Box::new(Node {
        plane,
        polygons,
        front: build(front),
        back: build(back),
    }))
}

fn walk(node: Option<&Node>, out: &mut Vec<Polygon>) {
    let Some(node) = node else {
        return;
    };
    let (near, far) = if node.plane.0[2] < 0.0 {
        (node.back.as_deref(), node.front.as_deref())
    } else {
        (node.front.as_deref(), node.back.as_deref())
    };
    walk(far, out);
    out.extend(node.polygons.iter().cloned());
    walk(near, out);
}

fn keep(polygon: &[[f64; 2]], side: impl Fn([f64; 2]) -> f64) -> Flat {
    let mut out = Vec::new();
    for (at, &p) in polygon.iter().enumerate() {
        let q = polygon[(at + 1) % polygon.len()];
        let (sp, sq) = (side(p), side(q));
        if sp >= 0.0 {
            out.push(p);
        }
        if (sp >= 0.0) != (sq >= 0.0) {
            let t = sp / (sp - sq);
            out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        }
    }
    out
}

pub struct Plane {
    pub matrix: Matrix,
    pub size: [f32; 2],
    pub opaque: bool,
}

impl Plane {
    fn polygon(&self, layer: usize) -> Option<Polygon> {
        let [width, height] = self.size.map(f64::from);
        let m = &self.matrix;
        let mut points = Vec::with_capacity(4);
        for [x, y] in [[0.0, 0.0], [width, 0.0], [width, height], [0.0, height]] {
            let w = m[3] * x + m[7] * y + m[15];
            if w <= 1e-6 {
                return None;
            }
            points.push([0, 1, 2].map(|row| (m[row] * x + m[4 + row] * y + m[12 + row]) / w));
        }
        Some(Polygon {
            points,
            layer,
            sides: Vec::new(),
        })
    }

    fn clip(&self, sides: &[(Point, f64)]) -> Flat {
        let m = &self.matrix;
        let mut out = vec![
            [-REACH, -REACH],
            [REACH, -REACH],
            [REACH, REACH],
            [-REACH, REACH],
        ];
        out = keep(&out, |[x, y]| m[3] * x + m[7] * y + m[15] - 1e-3);
        for &(normal, offset) in sides {
            let [a, b, c] = [0, 4, 12].map(|column| {
                normal[0] * m[column]
                    + normal[1] * m[column + 1]
                    + normal[2] * m[column + 2]
                    + offset * m[column + 3]
            });
            let reach = if self.opaque {
                OVERLAP * a.hypot(b)
            } else {
                0.0
            };
            out = keep(&out, |[x, y]| a * x + b * y + c + reach);
        }
        out
    }
}

pub struct Sorted {
    pub first: Vec<usize>,
    pub pieces: Vec<Vec<f32>>,
}

pub fn sort(planes: &[Plane], context: u32) -> Option<Sorted> {
    let list = planes
        .iter()
        .enumerate()
        .map(|(layer, plane)| plane.polygon(layer))
        .collect::<Option<Vec<_>>>()?;
    let mut fragments = Vec::new();
    walk(build(list).as_deref(), &mut fragments);
    let mut first = vec![usize::MAX; planes.len()];
    for (at, fragment) in fragments.iter().enumerate() {
        first[fragment.layer] = first[fragment.layer].min(at);
    }
    let mut pieces = vec![Vec::new(); planes.len()];
    if fragments.iter().any(|fragment| !fragment.sides.is_empty()) {
        for list in &mut pieces {
            list.push(f32::from_bits(context));
        }
        for (at, fragment) in fragments.iter().enumerate() {
            let out = &mut pieces[fragment.layer];
            out.push(at as f32);
            if fragment.sides.is_empty() {
                out.push(0.0);
                continue;
            }
            let polygon = planes[fragment.layer].clip(&fragment.sides);
            out.push(polygon.len() as f32);
            for [x, y] in polygon {
                out.extend([x as f32, y as f32]);
            }
        }
    }
    Some(Sorted { first, pieces })
}
