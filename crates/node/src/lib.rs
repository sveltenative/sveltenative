use napi::bindgen_prelude::Uint32Array;
use napi_derive::napi;
use sveltenative_core::style::Env;
use sveltenative_core::text::Ahem;

#[napi(object)]
pub struct RenderNode {
    pub id: u32,
    pub parent: Option<u32>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub text: Option<String>,
}

#[napi(object)]
pub struct Viewport {
    pub width: f64,
    pub height: f64,
    pub font_scale: Option<f64>,
    pub dark: Option<bool>,
}

#[napi]
pub struct Core {
    inner: sveltenative_core::Core,
}

#[napi]
impl Core {
    #[napi(constructor)]
    pub fn new() -> Self {
        Self {
            inner: sveltenative_core::Core::new(Box::new(Ahem)),
        }
    }

    #[napi]
    pub fn apply(&mut self, words: Uint32Array, strings: Vec<String>) -> napi::Result<()> {
        self.inner
            .apply(&words, &strings)
            .map_err(|error| napi::Error::from_reason(format!("{error:?}")))
    }

    #[napi]
    pub fn set_viewport(&mut self, viewport: Viewport) {
        self.inner.set_env(Env {
            width: viewport.width as f32,
            height: viewport.height as f32,
            font_scale: viewport.font_scale.unwrap_or(1.0) as f32,
            dark: viewport.dark.unwrap_or(false),
            ..self.inner.env()
        });
    }

    #[napi]
    pub fn render(&mut self) -> Vec<RenderNode> {
        self.inner
            .render_nodes()
            .iter()
            .map(|node| RenderNode {
                id: node.id,
                parent: node.parent,
                x: f64::from(node.frame.x),
                y: f64::from(node.frame.y),
                width: f64::from(node.frame.width),
                height: f64::from(node.frame.height),
                text: node.text.clone(),
            })
            .collect()
    }

    #[napi]
    pub fn computed(&mut self, id: u32, property: String) -> Option<String> {
        self.inner.computed(id)?.css_value(&property)
    }

    #[napi]
    pub fn rect(&mut self, id: u32) -> Option<Vec<f64>> {
        let frame = self.inner.absolute_frame(id)?;
        Some(
            [frame.x, frame.y, frame.width, frame.height]
                .map(f64::from)
                .to_vec(),
        )
    }
}

impl Default for Core {
    fn default() -> Self {
        Self::new()
    }
}
