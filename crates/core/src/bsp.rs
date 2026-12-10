use crate::paint::Matrix;

type Point = [f64; 3];
type Flat = Vec<[f64; 2]>;

const SPLIT: f64 = 0.05;
const AREA: f64 = 0.01;
const EDGE: f64 = 1.0;

#[derive(Clone)]
struct Polygon {
    points: Vec<Point>,
    layer: usize,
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
            let piece = |points| Polygon {
                points,
                layer: polygon.layer,
            };
            Side::Split(piece(ahead), piece(behind))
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

fn area(polygon: &[[f64; 2]]) -> f64 {
    let mut total = 0.0;
    for (at, a) in polygon.iter().enumerate() {
        let b = polygon[(at + 1) % polygon.len()];
        total += a[0] * b[1] - b[0] * a[1];
    }
    total / 2.0
}

fn counterclockwise(mut polygon: Flat) -> Flat {
    if area(&polygon) < 0.0 {
        polygon.reverse();
    }
    polygon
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

fn intersect(subject: &[[f64; 2]], clip: &[[f64; 2]]) -> Flat {
    let mut out = subject.to_vec();
    for (at, &a) in clip.iter().enumerate() {
        let b = clip[(at + 1) % clip.len()];
        if out.len() < 3 {
            break;
        }
        out = keep(&out, |p| {
            (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        });
    }
    out
}

fn outward(value: f64, size: f64) -> f64 {
    if value.abs() < EDGE {
        -EDGE
    } else if (value - size).abs() < EDGE {
        size + EDGE
    } else {
        value
    }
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
        Some(Polygon { points, layer })
    }
}

pub fn order(planes: &[Plane]) -> Option<Vec<usize>> {
    let list = planes
        .iter()
        .enumerate()
        .map(|(layer, plane)| plane.polygon(layer))
        .collect::<Option<Vec<_>>>()?;
    let mut fragments = Vec::new();
    walk(build(list).as_deref(), &mut fragments);
    let mut last = vec![0; planes.len()];
    for (at, fragment) in fragments.iter().enumerate() {
        last[fragment.layer] = at;
    }
    Some(last)
}

pub fn holes(planes: &[Plane], drawn: &[usize]) -> Vec<Vec<f32>> {
    let surfaces: Vec<Option<(Flat, [f64; 3])>> = planes
        .iter()
        .enumerate()
        .map(|(layer, plane)| {
            let polygon = plane.polygon(layer)?;
            let (normal, offset) = polygon.plane();
            if normal[2].abs() < 1e-9 {
                return None;
            }
            let flat = polygon
                .points
                .iter()
                .map(|point| [point[0], point[1]])
                .collect();
            Some((
                counterclockwise(flat),
                [
                    -normal[0] / normal[2],
                    -normal[1] / normal[2],
                    -offset / normal[2],
                ],
            ))
        })
        .collect();
    let mut out = vec![Vec::new(); planes.len()];
    for (layer, surface) in surfaces.iter().enumerate() {
        let Some((quad, depth)) = surface else {
            continue;
        };
        let m = &planes[layer].matrix;
        let flat =
            [m[0], m[1], m[3], m[4], m[5], m[7], m[12], m[13], m[15]].map(|value| value as f32);
        let Some(inverse) = crate::paint::invert_exact(&flat) else {
            continue;
        };
        let [width, height] = planes[layer].size.map(f64::from);
        for (other, cover) in surfaces.iter().enumerate() {
            let Some((front, nearer)) = cover
                .as_ref()
                .filter(|_| other != layer && planes[other].opaque && drawn[other] < drawn[layer])
            else {
                continue;
            };
            let shared = keep(&intersect(quad, front), |[x, y]| {
                (nearer[0] - depth[0]) * x + (nearer[1] - depth[1]) * y + nearer[2] - depth[2]
            });
            if shared.len() < 3 || area(&shared) <= AREA {
                continue;
            }
            let local: Flat = shared
                .iter()
                .map(|&[x, y]| {
                    let [u, v, w] = [0, 1, 2]
                        .map(|row| inverse[row] * x + inverse[3 + row] * y + inverse[6 + row]);
                    [outward(u / w, width), outward(v / w, height)]
                })
                .collect();
            out[layer].push(local.len() as f32);
            for [x, y] in counterclockwise(local) {
                out[layer].extend([x as f32, y as f32]);
            }
        }
    }
    out
}
