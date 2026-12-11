use crate::values::Rgba;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Glyph {
    Disclosure {
        is_open: bool,
        rtl: bool,
        top: f32,
        side: f32,
    },
}

pub fn markup(glyph: Glyph, size: [f32; 2], color: Rgba) -> String {
    let [width, height] = size;
    let fill = format!(
        "fill=\"rgb({},{},{})\" fill-opacity=\"{}\"",
        color.r * 255.0,
        color.g * 255.0,
        color.b * 255.0,
        color.a
    );
    let Glyph::Disclosure {
        is_open,
        rtl,
        top,
        side,
    } = glyph;
    let points: [(f32, f32); 3] = match (is_open, rtl) {
        (true, _) => [(0.0, 0.07), (0.5, 0.93), (1.0, 0.07)],
        (false, false) => [(0.0, 0.0), (0.86, 0.5), (0.0, 1.0)],
        (false, true) => [(1.0, 0.0), (0.14, 0.5), (1.0, 1.0)],
    };
    let [a, b, c] = points.map(|(x, y)| format!("{} {}", x * side, top + y * side));
    let body = format!("<path {fill} d=\"M{a}L{b}L{c}Z\"/>");
    format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{width}\" height=\"{height}\" viewBox=\"0 0 {width} {height}\">{body}</svg>"
    )
}
