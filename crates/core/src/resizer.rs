use taffy::style::Overflow;

use crate::paint::{Projective, unproject};
use crate::style::{ComputedStyle, Display};
use crate::tree::NodeId;

pub const CORNER: f32 = 15.0;
pub const HORIZONTAL: u8 = 1;
pub const VERTICAL: u8 = 2;
pub const LEFT: u8 = 4;

pub fn flags(style: &ComputedStyle, is_frame: bool) -> u8 {
    let scrolls = [style.overflow_x, style.overflow_y]
        .iter()
        .any(|overflow| matches!(overflow, Overflow::Hidden | Overflow::Scroll));
    if !(scrolls || is_frame)
        || matches!(
            style.display,
            Display::Inline | Display::None | Display::Contents
        )
    {
        return 0;
    }
    let axes = match style.paint.resize {
        1 => HORIZONTAL | VERTICAL,
        2 | 5 => HORIZONTAL,
        3 | 4 => VERTICAL,
        _ => return 0,
    };
    axes | if style.rtl { LEFT } else { 0 }
}

pub fn corner(flags: u8, size: [f32; 2], borders: [f32; 4]) -> [f32; 2] {
    let x = if flags & LEFT == 0 {
        size[0] - borders[1] - CORNER
    } else {
        borders[3]
    };
    [x, size[1] - borders[2] - CORNER]
}

pub fn touches(flags: u8, size: [f32; 2], borders: [f32; 4], point: [f32; 2]) -> bool {
    let [x, y] = corner(flags, size, borders);
    (x - CORNER..x + CORNER).contains(&point[0]) && (y - CORNER..y + CORNER).contains(&point[1])
}

#[derive(Clone)]
pub struct Drag {
    pub id: NodeId,
    flags: u8,
    placement: Projective,
    start: [f32; 2],
    size: [f32; 2],
}

impl Drag {
    pub fn new(id: NodeId, flags: u8, placement: Projective, at: [f32; 2], size: [f32; 2]) -> Self {
        let mut drag = Self {
            id,
            flags,
            placement,
            start: [0.0; 2],
            size,
        };
        drag.start = drag.local(at).unwrap_or_default().map(f32::round);
        drag
    }

    fn local(&self, [x, y]: [f32; 2]) -> Option<[f32; 2]> {
        let (lx, ly) = unproject(&self.placement, x.round(), y.round())?;
        Some(flip(self.flags, self.size, [lx, ly]))
    }

    pub fn sizes(&self, at: [f32; 2], current: [f32; 2], extra: [f32; 2]) -> [Option<f32>; 2] {
        let Some(point) = self.local(at) else {
            return [None; 2];
        };
        std::array::from_fn(|axis| {
            if self.flags & (1 << axis) == 0 {
                return None;
            }
            let next = (self.size[axis] + point[axis] - self.start[axis])
                .round()
                .max(CORNER);
            (next != current[axis]).then(|| (next - extra[axis]).round())
        })
    }
}

fn flip(flags: u8, size: [f32; 2], point: [f32; 2]) -> [f32; 2] {
    if flags & LEFT == 0 {
        point
    } else {
        [size[0] - point[0], point[1]]
    }
}
