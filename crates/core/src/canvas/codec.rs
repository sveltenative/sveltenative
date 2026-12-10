use std::ffi::c_void;
use std::sync::OnceLock;

pub struct SnImageSink {
    width: u32,
    height: u32,
    data: Vec<u8>,
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SnImageCodec {
    pub context: *mut c_void,
    pub decode: Option<
        unsafe extern "C" fn(
            context: *mut c_void,
            data: *const u8,
            len: usize,
            sink: *mut SnImageSink,
        ) -> bool,
    >,
    pub encode: Option<
        unsafe extern "C" fn(
            context: *mut c_void,
            rgba: *const u8,
            width: u32,
            height: u32,
            kind: u8,
            quality: f32,
            sink: *mut SnImageSink,
        ) -> bool,
    >,
}

unsafe impl Send for SnImageCodec {}
unsafe impl Sync for SnImageCodec {}

static CODEC: OnceLock<SnImageCodec> = OnceLock::new();

pub fn install(codec: SnImageCodec) {
    let _ = CODEC.set(codec);
}

pub fn fill(sink: &mut SnImageSink, width: u32, height: u32, data: &[u8]) {
    sink.width = width;
    sink.height = height;
    sink.data = data.to_vec();
}

fn sink() -> SnImageSink {
    SnImageSink {
        width: 0,
        height: 0,
        data: Vec::new(),
    }
}

#[cfg_attr(feature = "codecs", allow(dead_code))]
pub fn decode(data: &[u8]) -> Option<(u32, u32, Vec<u8>)> {
    let codec = CODEC.get()?;
    let decode = codec.decode?;
    let mut out = sink();
    if !unsafe { decode(codec.context, data.as_ptr(), data.len(), &raw mut out) } {
        return None;
    }
    let expected = out.width as usize * out.height as usize * 4;
    (expected > 0 && out.data.len() == expected).then_some((out.width, out.height, out.data))
}

#[cfg_attr(feature = "codecs", allow(dead_code))]
pub fn encode(rgba: &[u8], width: u32, height: u32, kind: u8, quality: f32) -> Option<Vec<u8>> {
    let codec = CODEC.get()?;
    let encode = codec.encode?;
    let mut out = sink();
    if !unsafe {
        encode(
            codec.context,
            rgba.as_ptr(),
            width,
            height,
            kind,
            quality,
            &raw mut out,
        )
    } {
        return None;
    }
    (!out.data.is_empty()).then_some(out.data)
}
