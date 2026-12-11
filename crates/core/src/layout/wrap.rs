pub(super) const MAX_BALANCED_LINES: usize = 6;
pub(super) const MAX_PRETTY_LINES: usize = 4;

const OVERFULL: f32 = 1e12;
const LAST_LINE_PENALTY: f32 = 4.0;
const ORPHANS_PENALTY: f32 = 10000.0;
const MIN_CANDIDATES: usize = 3;

pub(super) struct Params {
    pub available: f32,
    pub font_size: f32,
    pub justified: bool,
    pub balanced: bool,
}

#[derive(Clone, Copy)]
struct Score {
    score: f32,
    previous: usize,
    line: usize,
}

pub(super) fn optimal(
    count: usize,
    lines: usize,
    params: &Params,
    mut width: impl FnMut(usize, usize) -> f32,
) -> Option<Vec<usize>> {
    if count < MIN_CANDIDATES + 2 {
        return None;
    }
    let zoom = crate::device::scale();
    let available = params.available * zoom;
    let line_penalty = if params.justified {
        0.0
    } else {
        available.max(0.0) * params.font_size * 4.0
    };
    let mut penalties = vec![0.0f32; count];
    if count >= 4 {
        penalties[count - 2] += ORPHANS_PENALTY * zoom;
    }
    let fit = available + 1.0 / 64.0;
    let mut scores = vec![Score {
        score: 0.0,
        previous: 0,
        line: 0,
    }];
    let mut active = 0;
    for end in 1..count {
        let is_last = end == count - 1;
        let mut best = f32::MAX;
        let mut best_previous = 0;
        let mut best_hope = 0.0;
        let first = active;
        for start in first..end {
            let start_score = scores[start].score;
            if start_score + best_hope >= best {
                continue;
            }
            let delta = fit - width(start, end) * zoom;
            let mut width_score = 0.0;
            let mut additional = 0.0;
            if (is_last || !params.justified) && delta < 0.0 {
                width_score = OVERFULL;
            } else if is_last && !params.balanced {
                additional = LAST_LINE_PENALTY * penalties[start];
            } else if delta < 0.0 {
                width_score = OVERFULL;
            } else {
                width_score = delta * delta / zoom;
            }
            if delta < 0.0 {
                active = start + 1;
            } else {
                best_hope = width_score;
            }
            let score = start_score + width_score + additional;
            if score <= best {
                best = score;
                best_previous = start;
            }
        }
        scores.push(Score {
            score: best + penalties[end] + line_penalty,
            previous: best_previous,
            line: scores[best_previous].line + 1,
        });
    }
    let mut breaks = Vec::new();
    let mut index = count - 1;
    while index > 0 {
        breaks.push(index);
        index = scores[index].previous;
    }
    breaks.reverse();
    (breaks.len() == lines).then_some(breaks)
}
