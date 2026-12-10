use crate::values::Rgba;

const CALENDAR: &str = "M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z";
const CLOCK: &str = "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zM12.5 7H11v6l5.25 3.15.75-1.23-4.5-2.67z";

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Glyph {
    Calendar,
    Clock,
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
    let body = match glyph {
        Glyph::Calendar | Glyph::Clock => {
            let (path, image) = if glyph == Glyph::Calendar {
                (CALENDAR, [16.0, 15.0])
            } else {
                (CLOCK, [14.0, 14.0])
            };
            let fit = (width / image[0]).min(height / image[1]);
            let shown = [image[0] * fit, image[1] * fit];
            let scale = shown[0].min(shown[1]) / 24.0;
            let x = (shown[0] - 24.0 * scale) / 2.0;
            let y = (shown[1] - 24.0 * scale) / 2.0;
            format!("<path {fill} transform=\"translate({x} {y}) scale({scale})\" d=\"{path}\"/>")
        }
        Glyph::Disclosure {
            is_open,
            rtl,
            top,
            side,
        } => {
            let points: [(f32, f32); 3] = match (is_open, rtl) {
                (true, _) => [(0.0, 0.07), (0.5, 0.93), (1.0, 0.07)],
                (false, false) => [(0.0, 0.0), (0.86, 0.5), (0.0, 1.0)],
                (false, true) => [(1.0, 0.0), (0.14, 0.5), (1.0, 1.0)],
            };
            let [a, b, c] = points.map(|(x, y)| format!("{} {}", x * side, top + y * side));
            format!("<path {fill} d=\"M{a}L{b}L{c}Z\"/>")
        }
    };
    format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{width}\" height=\"{height}\" viewBox=\"0 0 {width} {height}\">{body}</svg>"
    )
}
