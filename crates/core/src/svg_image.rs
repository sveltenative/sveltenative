use svgtypes::{Align, AspectRatio, LengthUnit};
use tiny_skia::{Pixmap, Transform};
use usvg::roxmltree;

const SVG_NAMESPACE: &str = "http://www.w3.org/2000/svg";
const DEFAULT_SIZE: [f32; 2] = [300.0, 150.0];
const FONT_SIZE: f32 = 16.0;

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Intrinsic {
    pub width: Option<f32>,
    pub height: Option<f32>,
    pub ratio: Option<f32>,
}

impl Intrinsic {
    pub fn sized(width: f32, height: f32) -> Self {
        Self {
            width: Some(width),
            height: Some(height),
            ratio: (width > 0.0 && height > 0.0).then(|| width / height),
        }
    }

    pub fn concrete(&self, specified: [Option<f32>; 2], default: [f32; 2]) -> [f32; 2] {
        match specified {
            [Some(width), Some(height)] => [width, height],
            [Some(width), None] => [
                width,
                self.ratio
                    .map_or(self.height.unwrap_or(default[1]), |ratio| width / ratio),
            ],
            [None, Some(height)] => [
                self.ratio
                    .map_or(self.width.unwrap_or(default[0]), |ratio| height * ratio),
                height,
            ],
            [None, None] => match (self.width, self.height, self.ratio) {
                (Some(width), Some(height), _) => [width, height],
                (Some(width), None, Some(ratio)) => [width, width / ratio],
                (None, Some(height), Some(ratio)) => [height * ratio, height],
                (Some(width), None, None) => [width, default[1]],
                (None, Some(height), None) => [default[0], height],
                (None, None, Some(_)) => self.fit(default, false),
                (None, None, None) => default,
            },
        }
    }

    pub fn fit(&self, area: [f32; 2], cover: bool) -> [f32; 2] {
        let Some(ratio) = self.ratio else {
            return area;
        };
        let by_width = [area[0], area[0] / ratio];
        if (by_width[1] > area[1]) == cover {
            by_width
        } else {
            [area[1] * ratio, area[1]]
        }
    }

    pub fn natural(&self) -> [f32; 2] {
        self.concrete([None, None], DEFAULT_SIZE).map(f32::round)
    }

    pub fn is_ratio_only(&self) -> bool {
        self.width.is_none() && self.height.is_none() && self.ratio.is_some()
    }
}

struct Root {
    intrinsic: Intrinsic,
    view_box: Option<[f32; 4]>,
    aspect: AspectRatio,
}

fn text(data: &[u8]) -> Option<&str> {
    std::str::from_utf8(data.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(data)).ok()
}

fn length(value: &str) -> Option<f32> {
    let length = value.trim().parse::<svgtypes::Length>().ok()?;
    let scale = match length.unit {
        LengthUnit::None | LengthUnit::Px => 1.0,
        LengthUnit::Em => FONT_SIZE,
        LengthUnit::Ex => FONT_SIZE / 2.0,
        LengthUnit::In => 96.0,
        LengthUnit::Cm => 96.0 / 2.54,
        LengthUnit::Mm => 96.0 / 25.4,
        LengthUnit::Pt => 4.0 / 3.0,
        LengthUnit::Pc => 16.0,
        LengthUnit::Percent => return None,
    };
    let px = length.number as f32 * scale;
    (px.is_finite() && px >= 0.0).then_some(px)
}

fn root(data: &[u8]) -> Option<Root> {
    let options = roxmltree::ParsingOptions {
        allow_dtd: true,
        ..Default::default()
    };
    let document = roxmltree::Document::parse_with_options(text(data)?, options).ok()?;
    let element = document.root_element();
    let name = element.tag_name();
    if name.name() != "svg" || name.namespace() != Some(SVG_NAMESPACE) {
        return None;
    }
    let width = element.attribute("width").and_then(length);
    let height = element.attribute("height").and_then(length);
    let view_box = element.attribute("viewBox").and_then(crate::svg::view_box);
    let ratio = match (width, height) {
        (Some(width), Some(height)) => (width > 0.0 && height > 0.0).then(|| width / height),
        _ => view_box.map(|[_, _, width, height]| width / height),
    };
    Some(Root {
        intrinsic: Intrinsic {
            width,
            height,
            ratio,
        },
        view_box,
        aspect: element
            .attribute("preserveAspectRatio")
            .and_then(|value| value.parse().ok())
            .unwrap_or_default(),
    })
}

pub fn intrinsic(data: &[u8]) -> Option<Intrinsic> {
    root(data).map(|root| root.intrinsic)
}

fn view_box_transform(view_box: [f32; 4], aspect: AspectRatio, size: [f32; 2]) -> Transform {
    let [x, y, width, height] = view_box;
    let (mut sx, mut sy) = (size[0] / width, size[1] / height);
    if aspect.align != Align::None {
        let scale = if aspect.slice { sx.max(sy) } else { sx.min(sy) };
        (sx, sy) = (scale, scale);
    }
    let (ax, ay) = match aspect.align {
        Align::None | Align::XMinYMin => (0.0, 0.0),
        Align::XMidYMin => (0.5, 0.0),
        Align::XMaxYMin => (1.0, 0.0),
        Align::XMinYMid => (0.0, 0.5),
        Align::XMidYMid => (0.5, 0.5),
        Align::XMaxYMid => (1.0, 0.5),
        Align::XMinYMax => (0.0, 1.0),
        Align::XMidYMax => (0.5, 1.0),
        Align::XMaxYMax => (1.0, 1.0),
    };
    Transform::from_row(
        sx,
        0.0,
        0.0,
        sy,
        (size[0] - width * sx) * ax - x * sx,
        (size[1] - height * sy) * ay - y * sy,
    )
}

impl Root {
    fn transform(&self, viewport: [f32; 2]) -> Transform {
        if let Some(view_box) = self.view_box {
            return view_box_transform(view_box, self.aspect, viewport);
        }
        let scale = |natural: Option<f32>, size: f32| {
            natural
                .filter(|natural| *natural > 0.0)
                .map_or(1.0, |natural| size / natural)
        };
        Transform::from_scale(
            scale(self.intrinsic.width, viewport[0]),
            scale(self.intrinsic.height, viewport[1]),
        )
    }
}

pub fn render(data: &[u8], viewport: [f32; 2], pixels: [u32; 2]) -> Option<Pixmap> {
    let root = root(data)?;
    let mut pixmap = Pixmap::new(pixels[0], pixels[1])?;
    if !(viewport[0] > 0.0 && viewport[1] > 0.0) {
        return Some(pixmap);
    }
    let options = usvg::Options {
        font_size: FONT_SIZE,
        ..Default::default()
    };
    let Ok(tree) = usvg::Tree::from_data_nested(
        data,
        &options,
        &crate::vector::resolvers(&crate::vector::Sources::default()),
    ) else {
        return Some(pixmap);
    };
    let size = tree.size();
    let baked = root.view_box.map_or(Transform::identity(), |view_box| {
        view_box_transform(view_box, root.aspect, [size.width(), size.height()])
    });
    let Some(unbaked) = baked.invert() else {
        return Some(pixmap);
    };
    let transform = Transform::from_scale(
        pixels[0] as f32 / viewport[0],
        pixels[1] as f32 / viewport[1],
    )
    .pre_concat(root.transform(viewport))
    .pre_concat(unbaked);
    resvg::render(&tree, transform, &mut pixmap.as_mut());
    Some(pixmap)
}
