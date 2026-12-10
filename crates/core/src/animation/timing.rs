use super::easing::Easing;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Composite {
    #[default]
    Replace,
    Add,
    Accumulate,
}

impl Composite {
    pub fn parse(text: &str) -> Option<Self> {
        Some(match text {
            "replace" => Self::Replace,
            "add" => Self::Add,
            "accumulate" => Self::Accumulate,
            _ => return None,
        })
    }

    pub fn css(self) -> &'static str {
        match self {
            Self::Replace => "replace",
            Self::Add => "add",
            Self::Accumulate => "accumulate",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fill {
    None,
    Forwards,
    Backwards,
    Both,
    Auto,
}

impl Fill {
    pub fn parse(text: &str) -> Option<Self> {
        Some(match text {
            "none" => Self::None,
            "forwards" => Self::Forwards,
            "backwards" => Self::Backwards,
            "both" => Self::Both,
            "auto" => Self::Auto,
            _ => return None,
        })
    }

    pub fn css(self) -> &'static str {
        match self {
            Self::None => "none",
            Self::Forwards => "forwards",
            Self::Backwards => "backwards",
            Self::Both => "both",
            Self::Auto => "auto",
        }
    }

    fn backwards(self) -> bool {
        matches!(self, Self::Backwards | Self::Both)
    }

    fn forwards(self) -> bool {
        matches!(self, Self::Forwards | Self::Both)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    Normal,
    Reverse,
    Alternate,
    AlternateReverse,
}

impl Direction {
    pub fn parse(text: &str) -> Option<Self> {
        Some(match text {
            "normal" => Self::Normal,
            "reverse" => Self::Reverse,
            "alternate" => Self::Alternate,
            "alternate-reverse" => Self::AlternateReverse,
            _ => return None,
        })
    }

    pub fn css(self) -> &'static str {
        match self {
            Self::Normal => "normal",
            Self::Reverse => "reverse",
            Self::Alternate => "alternate",
            Self::AlternateReverse => "alternate-reverse",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    Before,
    Active,
    After,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Timing {
    pub delay: f64,
    pub end_delay: f64,
    pub fill: Fill,
    pub iteration_start: f64,
    pub iterations: f64,
    pub duration: f64,
    pub direction: Direction,
    pub easing: Easing,
}

impl Default for Timing {
    fn default() -> Self {
        Self {
            delay: 0.0,
            end_delay: 0.0,
            fill: Fill::Auto,
            iteration_start: 0.0,
            iterations: 1.0,
            duration: 0.0,
            direction: Direction::Normal,
            easing: Easing::Linear,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sample {
    pub phase: Phase,
    pub active_time: Option<f64>,
    pub progress: Option<f64>,
    pub iteration: Option<f64>,
    pub transformed: Option<f64>,
    pub before: bool,
}

impl Timing {
    pub fn active_duration(&self) -> f64 {
        if self.duration == 0.0 || self.iterations == 0.0 {
            0.0
        } else {
            self.duration * self.iterations
        }
    }

    pub fn end_time(&self) -> f64 {
        (self.delay + self.active_duration() + self.end_delay).max(0.0)
    }

    pub fn phase(&self, local: f64, backwards: bool) -> Phase {
        let end = self.end_time();
        let before_active = self.delay.min(end).max(0.0);
        let active_after = (self.delay + self.active_duration()).min(end).max(0.0);
        if local < before_active || (backwards && local == before_active) {
            Phase::Before
        } else if local > active_after || (!backwards && local == active_after) {
            Phase::After
        } else {
            Phase::Active
        }
    }

    pub fn sample(&self, local: Option<f64>, backwards: bool) -> Option<Sample> {
        let local = local?;
        let phase = self.phase(local, backwards);
        let fill = if self.fill == Fill::Auto {
            Fill::None
        } else {
            self.fill
        };
        let active_duration = self.active_duration();
        let active_time = match phase {
            Phase::Before => fill.backwards().then(|| (local - self.delay).max(0.0)),
            Phase::Active => Some(local - self.delay),
            Phase::After => fill
                .forwards()
                .then(|| (local - self.delay).min(active_duration).max(0.0)),
        };
        let Some(active) = active_time else {
            return Some(Sample {
                phase,
                active_time: None,
                progress: None,
                iteration: None,
                transformed: None,
                before: false,
            });
        };
        let overall = if self.duration == 0.0 {
            if phase == Phase::Before {
                0.0
            } else {
                self.iterations
            }
        } else {
            active / self.duration
        } + self.iteration_start;
        let mut simple = if overall.is_infinite() {
            self.iteration_start % 1.0
        } else {
            overall % 1.0
        };
        if simple == 0.0
            && matches!(phase, Phase::Active | Phase::After)
            && active == active_duration
            && self.iterations != 0.0
            && overall != 0.0
        {
            simple = 1.0;
        }
        let iteration = if phase == Phase::After && self.iterations.is_infinite() {
            f64::INFINITY
        } else if simple == 1.0 {
            overall.floor() - 1.0
        } else {
            overall.floor()
        };
        let forwards = match self.direction {
            Direction::Normal => true,
            Direction::Reverse => false,
            Direction::Alternate => iteration % 2.0 == 0.0 || iteration.is_infinite(),
            Direction::AlternateReverse => !(iteration % 2.0 == 0.0 || iteration.is_infinite()),
        };
        let directed = if forwards { simple } else { 1.0 - simple };
        let before = (forwards && phase == Phase::Before) || (!forwards && phase == Phase::After);
        Some(Sample {
            phase,
            active_time: Some(active),
            progress: Some(simple),
            iteration: Some(iteration),
            transformed: Some(self.easing.apply(directed, before)),
            before,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn timing(duration: f64) -> Timing {
        Timing {
            duration,
            ..Timing::default()
        }
    }

    #[test]
    fn phases_follow_the_boundaries() {
        let t = Timing {
            delay: 100.0,
            ..timing(1000.0)
        };
        assert_eq!(t.phase(50.0, false), Phase::Before);
        assert_eq!(t.phase(100.0, false), Phase::Active);
        assert_eq!(t.phase(100.0, true), Phase::Before);
        assert_eq!(t.phase(1100.0, false), Phase::After);
        assert_eq!(t.phase(1100.0, true), Phase::Active);
        let negative = Timing {
            delay: -500.0,
            ..timing(1000.0)
        };
        assert_eq!(negative.phase(0.0, false), Phase::Active);
        assert_eq!(negative.phase(500.0, false), Phase::After);
    }

    #[test]
    fn fill_modes_decide_the_active_time() {
        let base = Timing {
            delay: 100.0,
            ..timing(1000.0)
        };
        assert_eq!(base.sample(Some(0.0), false).unwrap().progress, None);
        let backwards = Timing {
            fill: Fill::Backwards,
            ..base.clone()
        };
        assert_eq!(
            backwards.sample(Some(0.0), false).unwrap().progress,
            Some(0.0)
        );
        let forwards = Timing {
            fill: Fill::Forwards,
            ..base
        };
        let after = forwards.sample(Some(5000.0), false).unwrap();
        assert_eq!((after.progress, after.iteration), (Some(1.0), Some(0.0)));
    }

    #[test]
    fn iterations_and_directions_shape_progress() {
        let t = Timing {
            iterations: 2.5,
            direction: Direction::Alternate,
            fill: Fill::Forwards,
            ..timing(100.0)
        };
        let s = t.sample(Some(125.0), false).unwrap();
        assert_eq!(s.iteration, Some(1.0));
        assert!((s.transformed.unwrap() - 0.75).abs() < 1e-9);
        let end = t.sample(Some(400.0), false).unwrap();
        assert_eq!(end.iteration, Some(2.0));
        assert!((end.transformed.unwrap() - 0.5).abs() < 1e-9);
        let infinite = Timing {
            iterations: f64::INFINITY,
            ..timing(100.0)
        };
        let s = infinite.sample(Some(1050.0), false).unwrap();
        assert_eq!(s.iteration, Some(10.0));
        let reverse = Timing {
            direction: Direction::AlternateReverse,
            iterations: 2.0,
            ..timing(100.0)
        };
        assert!(
            (reverse
                .sample(Some(25.0), false)
                .unwrap()
                .transformed
                .unwrap()
                - 0.75)
                .abs()
                < 1e-9
        );
        assert!(
            (reverse
                .sample(Some(125.0), false)
                .unwrap()
                .transformed
                .unwrap()
                - 0.25)
                .abs()
                < 1e-9
        );
    }

    #[test]
    fn zero_duration_effects_jump_to_the_end() {
        let t = Timing {
            fill: Fill::Both,
            iterations: 3.0,
            ..timing(0.0)
        };
        let s = t.sample(Some(0.0), false).unwrap();
        assert_eq!(s.phase, Phase::After);
        assert_eq!((s.progress, s.iteration), (Some(1.0), Some(2.0)));
    }

    #[test]
    fn steps_use_the_before_flag() {
        let t = Timing {
            delay: 100.0,
            fill: Fill::Both,
            easing: Easing::parse("steps(2, start)").unwrap(),
            ..timing(100.0)
        };
        assert_eq!(t.sample(Some(0.0), false).unwrap().transformed, Some(0.0));
        assert_eq!(t.sample(Some(100.0), false).unwrap().transformed, Some(0.5));
    }
}
