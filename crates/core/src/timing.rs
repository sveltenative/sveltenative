use std::collections::{HashMap, HashSet};

use serde_json::{Value, json};

use crate::paint::{self, Projective};
use crate::tree::NodeId;

const MOVEMENT_THRESHOLD: f32 = 3.0;
const LONG_TASK: f64 = 50.0;
const ATTRIBUTIONS: usize = 5;

pub type Rect = [f32; 4];

pub const UNCLIPPED: Rect = [-1.0e9, -1.0e9, 2.0e9, 2.0e9];

pub fn clip_axes(clip: Rect, inner: Rect, axes: [bool; 2]) -> Rect {
    let mut bounds = clip;
    for axis in 0..2 {
        if !axes[axis] {
            continue;
        }
        let start = clip[axis].max(inner[axis]);
        let end = (clip[axis] + clip[axis + 2]).min(inner[axis] + inner[axis + 2]);
        bounds[axis] = start;
        bounds[axis + 2] = (end - start).max(0.0);
    }
    bounds
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Box,
    Text,
}

#[derive(Debug, Clone)]
pub struct Placed {
    pub node: NodeId,
    pub kind: Kind,
    pub layout: Rect,
    pub overflow: Rect,
    pub map: Projective,
    pub clip: Rect,
    pub rtl: bool,
    pub owner: NodeId,
    pub space: Option<NodeId>,
    pub scroller: NodeId,
    pub tracked: bool,
    pub transparent: bool,
    pub aggregator: Option<NodeId>,
}

impl Placed {
    fn visual(&self, rect: Rect) -> Rect {
        let local = paint::shift(rect[0] - self.layout[0], rect[1] - self.layout[1]);
        paint::extent(&paint::project(&self.map, &local), rect[2], rect[3])
    }

    fn start(&self, rect: Rect) -> [f32; 2] {
        let x = if self.rtl { rect[0] + rect[2] } else { rect[0] };
        let (px, py) = paint::map(&self.map, x - self.layout[0], rect[1] - self.layout[1])
            .unwrap_or((x, rect[1]));
        [px, py]
    }

    fn shown(&self, rect: Rect) -> Rect {
        let rect = intersect(rect, self.clip);
        if is_empty(rect) {
            rect
        } else {
            self.visual(rect)
        }
    }

    fn size(&self) -> Value {
        let rect = self.visual(self.layout);
        json!([rect[2], rect[3]])
    }
}

#[derive(Debug, Clone, Copy)]
struct Previous {
    layout: Rect,
    overflow: Rect,
    clip: Rect,
    start: [f32; 2],
    space: Option<NodeId>,
    transparent: bool,
}

#[derive(Debug, Clone, Copy)]
struct Attribution {
    node: NodeId,
    old: Rect,
    new: Rect,
}

impl Attribution {
    fn area(&self) -> f32 {
        area(self.old) + area(self.new) - area(intersect(self.old, self.new))
    }

    fn encloses(&self, other: &Self) -> bool {
        contains(self.old, other.old) && contains(self.new, other.new)
    }
}

#[derive(Default)]
pub struct Timing {
    pub enabled: bool,
    pub lcp: bool,
    pub since: Option<NodeId>,
    previous: HashMap<NodeId, Previous>,
    painted: HashSet<NodeId>,
    images: HashMap<NodeId, (String, [f32; 2])>,
    backgrounds: HashMap<NodeId, Vec<(String, [f32; 2], f64)>>,
    painted_backgrounds: HashSet<(NodeId, String)>,
    window: Option<f64>,
    blocking: f64,
    stale: bool,
    settled: f64,
    stamped: f64,
    pub observed_at: Option<f64>,
    anchored: HashMap<NodeId, f32>,
    records: Vec<Value>,
}

fn area(rect: Rect) -> f32 {
    rect[2].max(0.0) * rect[3].max(0.0)
}

pub fn intersect(a: Rect, b: Rect) -> Rect {
    let x = a[0].max(b[0]);
    let y = a[1].max(b[1]);
    let right = (a[0] + a[2]).min(b[0] + b[2]);
    let bottom = (a[1] + a[3]).min(b[1] + b[3]);
    if right <= x || bottom <= y {
        [x, y, 0.0, 0.0]
    } else {
        [x, y, right - x, bottom - y]
    }
}

fn contains(outer: Rect, inner: Rect) -> bool {
    outer[0] <= inner[0]
        && outer[1] <= inner[1]
        && outer[0] + outer[2] >= inner[0] + inner[2]
        && outer[1] + outer[3] >= inner[1] + inner[3]
}

fn rounded(rect: Rect) -> Rect {
    let x = rect[0].round();
    let y = rect[1].round();
    [
        x,
        y,
        (rect[0] + rect[2]).round() - x,
        (rect[1] + rect[3]).round() - y,
    ]
}

pub fn is_empty(rect: Rect) -> bool {
    rect[2] <= 0.0 || rect[3] <= 0.0
}

fn union_area(rects: &[Rect]) -> f64 {
    let mut xs: Vec<f32> = rects.iter().flat_map(|r| [r[0], r[0] + r[2]]).collect();
    xs.sort_by(f32::total_cmp);
    xs.dedup();
    let mut total = 0.0;
    for pair in xs.windows(2) {
        let (left, right) = (pair[0], pair[1]);
        let mut spans: Vec<(f32, f32)> = rects
            .iter()
            .filter(|r| r[0] <= left && r[0] + r[2] >= right)
            .map(|r| (r[1], r[1] + r[3]))
            .collect();
        spans.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut covered = 0.0;
        let mut current: Option<(f32, f32)> = None;
        for (top, bottom) in spans {
            match current {
                Some((start, end)) if top <= end => current = Some((start, end.max(bottom))),
                Some((start, end)) => {
                    covered += f64::from(end - start);
                    current = Some((top, bottom));
                }
                None => current = Some((top, bottom)),
            }
        }
        if let Some((start, end)) = current {
            covered += f64::from(end - start);
        }
        total += covered * f64::from(right - left);
    }
    total
}

fn json_rect(rect: Rect) -> Value {
    json!([rect[0], rect[1], rect[2], rect[3]])
}

impl Timing {
    pub fn pending(&self) -> bool {
        self.records
            .iter()
            .any(|record| !record.get("time").is_some_and(Value::is_null))
    }

    pub fn waiting(&self) -> bool {
        self.records
            .iter()
            .any(|record| record.get("time").is_some_and(Value::is_null))
    }

    pub fn take(&mut self) -> Vec<Value> {
        let (unstamped, stamped) = std::mem::take(&mut self.records)
            .into_iter()
            .partition(|record| record.get("time").is_some_and(Value::is_null));
        self.records = unstamped;
        stamped
    }

    pub fn stamp(&mut self, time: f64) {
        if time <= self.stamped {
            return;
        }
        self.stamped = time;
        let painted = time.max(self.settled);
        for record in &mut self.records {
            if !record.get("time").is_some_and(Value::is_null) {
                continue;
            }
            match record.get("paint").map(Value::as_f64) {
                Some(None) => record["paint"] = json!(painted),
                Some(Some(paint)) => {
                    record["time"] = json!(time.max(((paint * 10.0).floor() + 1.0) / 10.0));
                }
                None => record["time"] = json!(time),
            }
        }
    }

    pub fn settle(&mut self, time: f64) {
        self.settled = self.settled.max(time);
    }

    pub fn stamp_shifts(&mut self, time: f64) {
        for record in &mut self.records {
            if record["type"] == "shift" && record.get("time").is_some_and(Value::is_null) {
                record["time"] = json!(time);
            }
        }
    }

    pub fn stamp_paint(&mut self, time: f64) {
        let time = time.max(self.settled);
        for record in &mut self.records {
            if record.get("paint").is_some_and(Value::is_null) {
                record["paint"] = json!(time);
            }
        }
    }

    pub fn watch_image(&mut self, node: NodeId, url: String, natural: [f32; 2]) {
        self.painted.remove(&node);
        self.images.insert(node, (url, natural));
        self.stale = true;
    }

    pub fn watch_background(&mut self, node: NodeId, url: String, natural: [f32; 2], time: f64) {
        if !self.enabled {
            return;
        }
        let layers = self.backgrounds.entry(node).or_default();
        if layers.iter().any(|(known, ..)| *known == url) {
            return;
        }
        layers.push((url, natural, time));
        self.stale = true;
    }

    pub fn anchored(&mut self, scroller: NodeId, delta: f32) {
        if self.enabled {
            *self.anchored.entry(scroller).or_default() += delta;
        }
    }

    pub fn invalidate(&mut self) {
        self.stale = self.enabled;
    }

    pub fn is_stale(&self) -> bool {
        self.enabled && self.stale
    }

    pub fn task(&mut self, start: f64, end: f64, has_render: bool) {
        if !self.enabled {
            return;
        }
        self.settled = self.settled.max(end);
        self.stamp_paint(end);
        let window = *self.window.get_or_insert(start);
        let duration = end - start;
        if duration > LONG_TASK {
            self.blocking += duration - LONG_TASK;
            self.records
                .push(json!({"type": "longtask", "start": start, "duration": duration}));
        }
        if has_render {
            return;
        }
        if end - window > LONG_TASK {
            self.records.push(json!({
                "type": "frame",
                "start": window,
                "end": end,
                "renderStart": 0,
                "blocking": self.blocking,
            }));
        }
        self.window = None;
        self.blocking = 0.0;
    }

    pub fn frame(&mut self, render_start: f64, end: f64) {
        if !self.enabled {
            return;
        }
        let start = self.window.take().unwrap_or(render_start).min(render_start);
        let blocking = std::mem::take(&mut self.blocking);
        let duration = end - render_start;
        let blocking = if duration > LONG_TASK {
            blocking + duration - LONG_TASK
        } else {
            blocking
        };
        if end - start > LONG_TASK {
            self.records.push(json!({
                "type": "frame",
                "start": start,
                "end": end,
                "renderStart": render_start,
                "blocking": blocking,
            }));
        }
    }

    pub fn observe(
        &mut self,
        placed: &[Placed],
        viewport: [f32; 2],
        is_timed: &dyn Fn(NodeId) -> bool,
    ) {
        if !self.enabled {
            return;
        }
        self.stale = false;
        self.shift(placed, viewport);
        self.paint(placed, viewport, is_timed);
    }

    fn shift(&mut self, placed: &[Placed], viewport: [f32; 2]) {
        let clip = [0.0, 0.0, viewport[0], viewport[1]];
        let mut region: Vec<Rect> = Vec::new();
        let mut distance: f32 = 0.0;
        let mut attributions: Vec<Attribution> = Vec::new();
        let mut current: HashMap<NodeId, Previous> = HashMap::with_capacity(placed.len());
        for item in placed {
            if !item.tracked || is_empty(item.layout) || current.contains_key(&item.node) {
                continue;
            }
            let start = item.start(item.layout);
            current.insert(
                item.node,
                Previous {
                    layout: item.layout,
                    overflow: item.overflow,
                    clip: item.clip,
                    start,
                    space: item.space,
                    transparent: item.transparent,
                },
            );
            let Some(&old) = self.previous.get(&item.node) else {
                continue;
            };
            if item.transparent || old.transparent || old.space != item.space {
                continue;
            }
            let edge = |rect: Rect| if item.rtl { rect[0] + rect[2] } else { rect[0] };
            let moved = |a: [f32; 2], b: [f32; 2]| {
                (a[0] - b[0]).abs() > MOVEMENT_THRESHOLD || (a[1] - b[1]).abs() > MOVEMENT_THRESHOLD
            };
            let anchored = self.anchored.get(&item.scroller).copied().unwrap_or(0.0);
            if !moved(
                [edge(item.layout), item.layout[1]],
                [edge(old.layout), old.layout[1] + anchored],
            ) || !moved(start, old.start)
            {
                continue;
            }
            let [old_x, old_y] = item.start(old.layout);
            let dx = start[0] - old_x;
            let dy = start[1] - old_y;
            if dx.abs() <= MOVEMENT_THRESHOLD && dy.abs() <= MOVEMENT_THRESHOLD {
                continue;
            }
            let old_visual = intersect(old.overflow, old.clip);
            let old_visual = if is_empty(old_visual) {
                old_visual
            } else {
                item.visual(old_visual)
            };
            let old_clipped = intersect(old_visual, clip);
            let new_clipped = intersect(item.shown(item.overflow), clip);
            let old_rounded = rounded(old_clipped);
            let new_rounded = rounded(new_clipped);
            if is_empty(old_rounded) && is_empty(new_rounded) {
                continue;
            }
            if (is_empty(old_rounded) || is_empty(new_rounded)) && dy.abs() <= MOVEMENT_THRESHOLD {
                continue;
            }
            distance = distance.max(dx.abs().max(dy.abs()));
            for rect in [old_rounded, new_rounded] {
                if !is_empty(rect) {
                    region.push(rect);
                }
            }
            record_attribution(
                &mut attributions,
                Attribution {
                    node: item.node,
                    old: if is_empty(old_clipped) {
                        [0.0; 4]
                    } else {
                        old_clipped
                    },
                    new: if is_empty(new_clipped) {
                        [0.0; 4]
                    } else {
                        new_clipped
                    },
                },
            );
        }
        self.anchored.clear();
        self.painted.retain(|node| current.contains_key(node));
        self.painted_backgrounds
            .retain(|(node, _)| current.contains_key(node));
        self.previous = current;
        let viewport_area = f64::from(viewport[0]) * f64::from(viewport[1]);
        if region.is_empty() || viewport_area <= 0.0 || distance <= 0.0 {
            return;
        }
        let impact = union_area(&region) / viewport_area;
        let max_dimension = viewport[0].max(viewport[1]);
        let factor = if distance < max_dimension {
            f64::from(distance) / f64::from(max_dimension)
        } else {
            1.0
        };
        attributions.sort_by(|a, b| b.area().total_cmp(&a.area()));
        let sources: Vec<Value> = attributions
            .iter()
            .map(|a| json!({"node": a.node, "previous": json_rect(a.old), "current": json_rect(a.new)}))
            .collect();
        self.records.push(json!({
            "type": "shift",
            "time": Value::Null,
            "score": impact * factor,
            "sources": sources,
        }));
    }

    fn paint(&mut self, placed: &[Placed], viewport: [f32; 2], is_timed: &dyn Fn(NodeId) -> bool) {
        let clip = [0.0, 0.0, viewport[0], viewport[1]];
        let visible = |item: &Placed| intersect(item.shown(item.layout), clip);
        let fresh: HashSet<NodeId> = placed
            .iter()
            .filter(|item| {
                item.tracked
                    && !item.transparent
                    && !is_empty(visible(item))
                    && !self.painted.contains(&item.node)
                    && (item.kind == Kind::Text || self.images.contains_key(&item.node))
            })
            .map(|item| item.node)
            .collect();
        for item in placed {
            if !item.tracked || item.transparent || item.kind == Kind::Text {
                continue;
            }
            let Some(layers) = self.backgrounds.get(&item.node) else {
                continue;
            };
            let rect = visible(item);
            if is_empty(rect) {
                continue;
            }
            for (url, natural, load) in layers {
                if !self.painted_backgrounds.insert((item.node, url.clone()))
                    || !self.wants(item.owner, item.owner, is_timed)
                {
                    continue;
                }
                self.records.push(json!({
                    "type": "paint",
                    "kind": "image",
                    "time": Value::Null,
                    "paint": Value::Null,
                    "node": item.owner,
                    "fresh": item.owner,
                    "url": url,
                    "natural": [natural[0], natural[1]],
                    "rect": json_rect(rect),
                    "size": item.size(),
                    "load": load,
                }));
            }
        }
        let mut texts: HashMap<NodeId, (Rect, NodeId)> = HashMap::new();
        let mut order: Vec<NodeId> = Vec::new();
        for item in placed.iter().filter(|item| fresh.contains(&item.node)) {
            let rect = visible(item);
            if item.kind == Kind::Box {
                if let Some((url, natural)) = self.images.get(&item.node)
                    && !self.painted.contains(&item.node)
                    && self.wants(item.node, item.node, is_timed)
                {
                    self.painted.insert(item.node);
                    self.records.push(json!({
                        "type": "paint",
                        "kind": "image",
                        "time": Value::Null,
                        "paint": Value::Null,
                        "node": item.node,
                        "fresh": item.node,
                        "url": url,
                        "natural": [natural[0], natural[1]],
                        "rect": json_rect(rect),
                        "size": item.size(),
                    }));
                }
                continue;
            }
            let Some(aggregator) = item.aggregator else {
                continue;
            };
            let entry = texts.entry(aggregator).or_insert_with(|| {
                order.push(aggregator);
                (rect, item.node)
            });
            entry.0 = bounds(entry.0, rect);
            entry.1 = entry.1.max(item.node);
        }
        self.painted.extend(fresh);
        for aggregator in order {
            let (rect, newest) = texts[&aggregator];
            if !self.wants(aggregator, newest, is_timed) {
                continue;
            }
            self.records.push(json!({
                "type": "paint",
                "kind": "text",
                "time": Value::Null,
                "paint": Value::Null,
                "node": aggregator,
                "fresh": newest,
                "rect": json_rect(rect),
            }));
        }
    }

    fn wants(&self, node: NodeId, newest: NodeId, is_timed: &dyn Fn(NodeId) -> bool) -> bool {
        self.lcp || self.since.is_some_and(|since| newest >= since) || is_timed(node)
    }
}

pub fn bounds(a: Rect, b: Rect) -> Rect {
    let x = a[0].min(b[0]);
    let y = a[1].min(b[1]);
    let right = (a[0] + a[2]).max(b[0] + b[2]);
    let bottom = (a[1] + a[3]).max(b[1] + b[3]);
    [x, y, right - x, bottom - y]
}

fn record_attribution(slots: &mut Vec<Attribution>, attribution: Attribution) {
    for slot in slots.iter_mut() {
        if attribution.encloses(slot) {
            *slot = attribution;
            return;
        }
        if slot.encloses(&attribution) {
            return;
        }
    }
    if slots.len() < ATTRIBUTIONS {
        slots.push(attribution);
        return;
    }
    let Some(smallest) = slots
        .iter_mut()
        .min_by(|a, b| a.area().total_cmp(&b.area()))
    else {
        return;
    };
    if attribution.area() > smallest.area() {
        *smallest = attribution;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn boxed(node: NodeId, y: f32) -> Placed {
        Placed {
            node,
            kind: Kind::Box,
            layout: [0.0, y, 100.0, 50.0],
            overflow: [0.0, y, 100.0, 50.0],
            map: paint::shift(0.0, y),
            rtl: false,
            owner: 0,
            space: None,
            scroller: 0,
            tracked: true,
            transparent: false,
            clip: UNCLIPPED,
            aggregator: None,
        }
    }

    #[test]
    fn scores_a_shift_by_impact_and_distance() {
        let mut timing = Timing {
            enabled: true,
            lcp: true,
            ..Timing::default()
        };
        timing.observe(&[boxed(7, 0.0)], [200.0, 400.0], &|_| false);
        timing.stamp(10.0);
        assert!(timing.take().is_empty());
        timing.observe(&[boxed(7, 100.0)], [200.0, 400.0], &|_| false);
        timing.stamp(20.0);
        let records = timing.take();
        assert_eq!(records.len(), 1);
        let score = records[0]["score"].as_f64().unwrap_or_default();
        assert!((score - (100.0 * 100.0) / (200.0 * 400.0) * (100.0 / 400.0)).abs() < 1e-9);
        assert_eq!(records[0]["sources"][0]["node"], 7);
        timing.observe(&[boxed(7, 102.0)], [200.0, 400.0], &|_| false);
        timing.stamp(30.0);
        assert!(timing.take().is_empty());
    }

    #[test]
    fn reports_text_once_per_block() {
        let mut timing = Timing {
            enabled: true,
            lcp: true,
            ..Timing::default()
        };
        let text = Placed {
            node: 9,
            kind: Kind::Text,
            layout: [0.0, 0.0, 40.0, 10.0],
            overflow: [0.0, 0.0, 40.0, 10.0],
            map: paint::IDENTITY_PROJECTIVE,
            rtl: false,
            owner: 0,
            space: None,
            scroller: 0,
            tracked: true,
            transparent: false,
            clip: UNCLIPPED,
            aggregator: Some(3),
        };
        timing.observe(std::slice::from_ref(&text), [200.0, 400.0], &|_| false);
        timing.stamp(5.0);
        assert!(timing.take().is_empty());
        timing.stamp(6.0);
        let records = timing.take();
        assert_eq!(records.len(), 1);
        assert_eq!(records[0]["node"], 3);
        assert_eq!(records[0]["paint"], 5.0);
        timing.observe(&[text], [200.0, 400.0], &|_| false);
        timing.stamp(7.0);
        assert!(timing.take().is_empty());
    }

    #[test]
    fn reports_a_long_task_and_a_long_frame() {
        let mut timing = Timing {
            enabled: true,
            ..Timing::default()
        };
        timing.task(0.0, 70.0, true);
        timing.frame(75.0, 80.0);
        let records = timing.take();
        assert_eq!(records[0]["type"], "longtask");
        assert_eq!(records[1]["type"], "frame");
        assert_eq!(records[1]["blocking"], 20.0);
    }
}
