use serde_json::{Map, Value as Json, json};

use super::easing::Easing;
use super::timing::{Composite, Direction, Fill, Timing};
use super::{Animation, Engine, Event, Frame, Kind, PlayState};
use crate::timeline::{self, Axis, Edge, Scroller, Source};
use crate::tree::{HTML, NodeId, Tree};

fn number(value: f64) -> Json {
    if value.is_finite() {
        json!(value)
    } else if value > 0.0 {
        json!("Infinity")
    } else {
        json!("-Infinity")
    }
}

fn optional(value: Option<f64>) -> Json {
    value.map_or(Json::Null, number)
}

fn read_number(value: &Json) -> Option<f64> {
    match value {
        Json::Number(n) => n.as_f64(),
        Json::String(text) if text == "Infinity" => Some(f64::INFINITY),
        Json::String(text) if text == "-Infinity" => Some(f64::NEG_INFINITY),
        _ => None,
    }
}

pub fn parse_timing(json: &Json, mut timing: Timing) -> Result<Timing, &'static str> {
    let Some(map) = json.as_object() else {
        return Ok(timing);
    };
    for (key, value) in map {
        match key.as_str() {
            "delay" => {
                timing.delay = read_number(value)
                    .filter(|v| v.is_finite())
                    .ok_or("TypeError")?
            }
            "endDelay" => {
                timing.end_delay = read_number(value)
                    .filter(|v| v.is_finite())
                    .ok_or("TypeError")?
            }
            "iterationStart" => {
                timing.iteration_start = read_number(value)
                    .filter(|v| v.is_finite() && *v >= 0.0)
                    .ok_or("TypeError")?;
            }
            "iterations" => {
                timing.iterations = read_number(value)
                    .filter(|v| !v.is_nan() && *v >= 0.0)
                    .ok_or("TypeError")?;
            }
            "duration" => {
                timing.duration = match value.as_str() {
                    Some("auto") => 0.0,
                    _ => read_number(value)
                        .filter(|v| !v.is_nan() && *v >= 0.0)
                        .ok_or("TypeError")?,
                };
            }
            "fill" => timing.fill = value.as_str().and_then(Fill::parse).ok_or("TypeError")?,
            "direction" => {
                timing.direction = value
                    .as_str()
                    .and_then(Direction::parse)
                    .ok_or("TypeError")?;
            }
            "easing" => {
                timing.easing = value.as_str().and_then(Easing::parse).ok_or("TypeError")?
            }
            _ => {}
        }
    }
    Ok(timing)
}

pub fn parse_frames(json: &Json) -> Result<Vec<Frame>, &'static str> {
    let Some(list) = json.as_array() else {
        return Ok(Vec::new());
    };
    let mut frames = Vec::with_capacity(list.len());
    let mut previous = 0.0;
    for item in list {
        let offset = match item.get("offset") {
            None | Some(Json::Null) => None,
            Some(value) => {
                let offset = read_number(value).ok_or("TypeError")?;
                if !(0.0..=1.0).contains(&offset) || offset < previous {
                    return Err("TypeError");
                }
                previous = offset;
                Some(offset)
            }
        };
        let easing_text = item
            .get("easing")
            .and_then(Json::as_str)
            .unwrap_or("linear");
        let easing = Easing::parse(easing_text).ok_or("TypeError")?;
        let values = item
            .get("values")
            .and_then(Json::as_object)
            .map(|values| {
                values
                    .iter()
                    .filter_map(|(name, value)| Some((name.clone(), value.as_str()?.to_owned())))
                    .collect()
            })
            .unwrap_or_default();
        frames.push(Frame {
            offset,
            easing_css: easing.css(),
            easing,
            composite: item
                .get("composite")
                .and_then(Json::as_str)
                .unwrap_or("auto")
                .to_owned(),
            values,
        });
    }
    Ok(frames)
}

fn timing_json(timing: &Timing) -> Json {
    json!({
        "delay": number(timing.delay),
        "endDelay": number(timing.end_delay),
        "fill": timing.fill.css(),
        "iterationStart": number(timing.iteration_start),
        "iterations": number(timing.iterations),
        "duration": number(timing.duration),
        "direction": timing.direction.css(),
        "easing": timing.easing.css(),
    })
}

fn specified_json(a: &Animation) -> Json {
    match a
        .scroll
        .as_ref()
        .and_then(|scroll| scroll.specified.as_ref())
    {
        Some((timing, is_auto)) => {
            let mut out = timing_json(timing);
            if *is_auto {
                out["duration"] = json!("auto");
            }
            out
        }
        None => timing_json(&a.timing),
    }
}

fn parse_axis(json: &Json) -> Result<Axis, &'static str> {
    match json.as_str() {
        None => Ok(Axis::Block),
        Some(word) => Axis::parse(word).ok_or("TypeError"),
    }
}

fn parse_timeline(json: &Json, tree: &Tree) -> Result<Option<Source>, &'static str> {
    let Some(map) = json.as_object() else {
        return Ok(None);
    };
    let node = |key: &str| {
        map.get(key)
            .and_then(Json::as_u64)
            .and_then(|id| u32::try_from(id).ok())
            .filter(|&id| tree.element(id).is_some())
    };
    let axis = parse_axis(&map["axis"])?;
    match map.get("type").and_then(Json::as_str) {
        Some("scroll") => {
            Ok(Some(node("source").map_or(Source::None, |id| {
                Source::Scroll(Scroller::Node(id), axis)
            })))
        }
        Some("view") => {
            let inset = match map.get("inset").and_then(Json::as_str) {
                None => [None, None],
                Some(text) => timeline::read_inset(text).ok_or("TypeError")?,
            };
            Ok(Some(node("subject").map_or(Source::None, |id| {
                Source::ViewOf(id, axis, inset)
            })))
        }
        _ => Ok(None),
    }
}

fn parse_range(json: &Json) -> Result<Edge, &'static str> {
    match json.as_str() {
        None => Ok(Edge {
            range: None,
            offset: None,
        }),
        Some(text) => timeline::parse_edge(text).ok_or("TypeError"),
    }
}

fn kind_name(a: &Animation) -> &'static str {
    match a.kind {
        Kind::Script => "script",
        Kind::Css { .. } => "css-animation",
        Kind::Transition(_) => "css-transition",
    }
}

impl Engine {
    pub fn state(&self, a: &Animation) -> Json {
        let now = self.time();
        let sample = a.sample(now);
        let in_effect = sample.and_then(|s| s.transformed).is_some();
        json!({
            "id": a.id,
            "kind": kind_name(a),
            "name": a.name(),
            "target": a.target,
            "playState": a.play_state(now).css(),
            "pending": a.pending != super::Pending::None,
            "currentTime": optional(a.current_time(now)),
            "startTime": optional(a.start_time),
            "playbackRate": number(a.rate),
            "replaceState": if a.removed { "removed" } else if a.persisted { "persisted" } else { "active" },
            "timing": specified_json(a),
            "composite": a.composite.css(),
            "timeline": if a.scroll.is_some() { "scroll" } else { "document" },
            "range": a.scroll.as_ref().and_then(|scroll| scroll.progress).map_or(Json::Null, |progress| json!([progress.start, progress.span])),
            "computed": {
                "duration": number(a.timing.duration),
                "activeDuration": number(a.timing.active_duration()),
                "endTime": number(a.end()),
                "localTime": optional(a.current_time(now)),
                "progress": optional(sample.and_then(|s| s.progress)),
                "currentIteration": optional(if in_effect { sample.and_then(|s| s.iteration) } else { None }),
            },
        })
    }

    fn frames_json(&self, a: &Animation) -> Json {
        if let Kind::Transition(transition) = &a.kind {
            return json!([
                {"offset": 0.0, "computedOffset": 0.0, "easing": transition.easing.css(), "composite": "auto", "values": {}},
                {"offset": 1.0, "computedOffset": 1.0, "easing": "linear", "composite": "auto", "values": {}},
            ]);
        }
        let offsets = super::spaced(&a.frames);
        Json::Array(
            a.frames
                .iter()
                .zip(offsets)
                .map(|(frame, computed)| {
                    let values: Map<String, Json> = frame
                        .values
                        .iter()
                        .map(|(name, value)| (name.clone(), json!(value)))
                        .collect();
                    json!({
                        "offset": frame.offset,
                        "computedOffset": computed,
                        "easing": frame.easing_css,
                        "composite": frame.composite,
                        "values": values,
                    })
                })
                .collect(),
        )
    }

    fn relevant(&self, a: &Animation) -> bool {
        let now = self.time();
        if a.removed || a.target.is_none() {
            return false;
        }
        match a.play_state(now) {
            PlayState::Idle => false,
            PlayState::Finished => a.sample(now).and_then(|s| s.transformed).is_some(),
            _ => true,
        }
    }

    fn list(&self, tree: &Tree, scope: Option<NodeId>, subtree: bool) -> Json {
        let mut order: Vec<NodeId> = Vec::new();
        let mut stack = vec![HTML];
        while let Some(id) = stack.pop() {
            if tree.get(id).is_none() {
                continue;
            }
            order.push(id);
            let children: Vec<NodeId> = tree.element_children(id).collect();
            stack.extend(children.into_iter().rev());
        }
        let position = |id: NodeId| order.iter().position(|&n| n == id).unwrap_or(usize::MAX);
        let within = |target: NodeId| match scope {
            None => true,
            Some(scope) if !subtree => target == scope,
            Some(scope) => std::iter::successors(Some(target), |&id| {
                tree.get(id).and_then(|node| node.parent)
            })
            .any(|id| id == scope),
        };
        let mut found: Vec<(u8, usize, u64, &Animation)> = self
            .animations
            .iter()
            .filter(|a| self.relevant(a) && a.target.is_some_and(within))
            .map(|a| {
                let at = a.target.map_or(usize::MAX, position);
                match a.kind {
                    Kind::Transition(_) => (0, at, a.sequence, a),
                    Kind::Css { index, .. } => (1, at, index as u64, a),
                    Kind::Script => (2, 0, a.sequence, a),
                }
            })
            .collect();
        found.sort_by_key(|(class, at, key, _)| (*class, *at, *key));
        Json::Array(
            found
                .into_iter()
                .map(|(_, _, _, a)| self.state(a))
                .collect(),
        )
    }

    fn event_json(event: &Event) -> Json {
        json!({
            "id": event.id,
            "type": event.kind,
            "target": event.target,
            "name": event.name,
            "elapsedTime": event.elapsed,
            "currentTime": optional(event.current_time),
            "timelineTime": event.timeline_time,
        })
    }

    pub fn request(&mut self, request: &Json, tree: &Tree) -> Json {
        let op = request.get("op").and_then(Json::as_str).unwrap_or("");
        let target = request
            .get("target")
            .and_then(Json::as_u64)
            .and_then(|id| u32::try_from(id).ok())
            .filter(|&id| tree.element(id).is_some());
        match op {
            "animate" => {
                let timing = match parse_timing(&request["timing"], Timing::default()) {
                    Ok(timing) => timing,
                    Err(error) => return json!({"error": error}),
                };
                let frames = match parse_frames(&request["frames"]) {
                    Ok(frames) => frames,
                    Err(error) => return json!({"error": error}),
                };
                let composite = match request.get("composite").and_then(Json::as_str) {
                    None => Composite::Replace,
                    Some(text) => match Composite::parse(text) {
                        Some(composite) => composite,
                        None => return json!({"error": "TypeError"}),
                    },
                };
                let source = match parse_timeline(&request["timeline"], tree) {
                    Ok(source) => source,
                    Err(error) => return json!({"error": error}),
                };
                let (start, end) = match (
                    parse_range(&request["rangeStart"]),
                    parse_range(&request["rangeEnd"]),
                ) {
                    (Ok(start), Ok(end)) => (start, end),
                    _ => return json!({"error": "TypeError"}),
                };
                let play = request.get("play").and_then(Json::as_bool).unwrap_or(true);
                let id = self.animate(target, timing.clone(), frames, false);
                let i = self.index(id).expect("created");
                self.set_composite(i, composite);
                if let Some(source) = source {
                    let is_auto = request["timing"]
                        .get("duration")
                        .is_none_or(|duration| duration.as_str() == Some("auto"));
                    self.attach_timeline(i, source, start, end, timing, is_auto);
                }
                if play {
                    let _ = self.play(i, true);
                }
                self.state(&self.animations[i])
            }
            "list" => self.list(
                tree,
                target,
                request
                    .get("subtree")
                    .and_then(Json::as_bool)
                    .unwrap_or(false),
            ),
            "events" => Json::Array(self.take_events().iter().map(Self::event_json).collect()),
            "clock" => {
                self.freeze(
                    request.get("time").and_then(read_number),
                    request.get("offset").and_then(read_number).unwrap_or(0.0),
                );
                json!({"now": self.time()})
            }
            "time" => json!({"now": self.time()}),
            _ => {
                let Some(i) = request
                    .get("id")
                    .and_then(Json::as_u64)
                    .and_then(|id| self.index(u32::try_from(id).ok()?))
                else {
                    return Json::Null;
                };
                let value = request.get("value").unwrap_or(&Json::Null);
                let result = match op {
                    "play" => self.play(i, true),
                    "pause" => self.pause(i),
                    "reverse" => self.reverse(i),
                    "finish" => self.finish(i),
                    "cancel" => {
                        self.cancel(i);
                        Ok(())
                    }
                    "persist" => {
                        self.animations[i].persisted = true;
                        self.animations[i].removed = false;
                        Ok(())
                    }
                    "currentTime" => self.seek(i, read_number(value)),
                    "startTime" => {
                        self.set_start_time(i, read_number(value));
                        Ok(())
                    }
                    "playbackRate" => {
                        self.set_rate(i, read_number(value).unwrap_or(1.0));
                        Ok(())
                    }
                    "updatePlaybackRate" => {
                        self.update_rate(i, read_number(value).unwrap_or(1.0));
                        Ok(())
                    }
                    "timing" => {
                        let scroll = self.animations[i].scroll.as_mut();
                        let specified = scroll.and_then(|scroll| scroll.specified.as_mut());
                        let base = match specified {
                            Some((timing, is_auto)) => {
                                if let Some(duration) = value.get("duration") {
                                    *is_auto = duration.as_str() == Some("auto");
                                }
                                timing.clone()
                            }
                            None => self.animations[i].timing.clone(),
                        };
                        parse_timing(value, base).map(|timing| self.set_timing(i, timing))
                    }
                    "frames" => parse_frames(value).map(|frames| self.set_frames(i, frames)),
                    "composite" => value
                        .as_str()
                        .and_then(Composite::parse)
                        .ok_or("TypeError")
                        .map(|composite| self.set_composite(i, composite)),
                    "keyframes" => return self.frames_json(&self.animations[i]),
                    "detach" => {
                        self.detach_effect(i);
                        Ok(())
                    }
                    "release" => {
                        if self.animations[i].play_state(self.time()) == PlayState::Idle {
                            self.remove_animation(i);
                        }
                        return Json::Null;
                    }
                    _ => Ok(()),
                };
                match result {
                    Ok(()) => self.state(&self.animations[i]),
                    Err(error) => json!({"error": error}),
                }
            }
        }
    }
}
