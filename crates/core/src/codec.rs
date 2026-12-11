use flate2::{Compress, Compression, Crc, Decompress, FlushCompress, FlushDecompress, Status};

const GZIP_HEADER: [u8; 10] = [0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 19];
const ZLIB_HEADER: [u8; 2] = [0x78, 0x9c];
const TRUNCATED: &str = "Compressed input was truncated.";
const JUNK: &str = "Junk found after end of compressed data.";

#[derive(Debug)]
pub struct InvalidData(pub &'static str);

fn invalid(reason: &'static str) -> InvalidData {
    InvalidData(match reason {
        "incorrect header check" => "The compressed data was not valid: incorrect header check.",
        "unknown compression method" => {
            "The compressed data was not valid: unknown compression method."
        }
        "invalid window size" => "The compressed data was not valid: invalid window size.",
        "unknown header flags set" => {
            "The compressed data was not valid: unknown header flags set."
        }
        "incorrect data check" => "The compressed data was not valid: incorrect data check.",
        "incorrect length check" => "The compressed data was not valid: incorrect length check.",
        _ => "The compressed data was not valid: invalid block type.",
    })
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Gzip,
    Deflate,
    DeflateRaw,
}

#[derive(Clone, Copy)]
enum Stage {
    Header,
    Body,
    Trailer,
    Done,
}

enum Kind {
    Encode(Compress),
    Decode(Decompress),
}

struct Adler(u32, u32);

impl Adler {
    fn update(&mut self, bytes: &[u8]) {
        for chunk in bytes.chunks(5552) {
            for &byte in chunk {
                self.0 += u32::from(byte);
                self.1 += self.0;
            }
            self.0 %= 65521;
            self.1 %= 65521;
        }
    }

    fn sum(&self) -> u32 {
        (self.1 << 16) | self.0
    }
}

pub struct Codec {
    kind: Kind,
    format: Format,
    crc: Crc,
    adler: Adler,
    stage: Stage,
    pending: Vec<u8>,
    pub output: Vec<u8>,
}

impl Codec {
    pub fn new(format: Format, is_decoder: bool) -> Self {
        let kind = if is_decoder {
            Kind::Decode(Decompress::new(false))
        } else {
            Kind::Encode(Compress::new(Compression::default(), false))
        };
        Self {
            kind,
            format,
            crc: Crc::new(),
            adler: Adler(1, 0),
            stage: if format == Format::DeflateRaw {
                Stage::Body
            } else {
                Stage::Header
            },
            pending: Vec::new(),
            output: Vec::new(),
        }
    }

    pub fn push(&mut self, input: &[u8], is_final: bool) -> Result<(), InvalidData> {
        self.output.clear();
        if matches!(self.kind, Kind::Encode(_)) {
            self.encode(input, is_final);
            return Ok(());
        }
        self.decode(input)?;
        if is_final && !matches!(self.stage, Stage::Done) {
            return Err(InvalidData(TRUNCATED));
        }
        Ok(())
    }

    fn checksum(&mut self, bytes: &[u8]) {
        match self.format {
            Format::Gzip => self.crc.update(bytes),
            Format::Deflate => self.adler.update(bytes),
            Format::DeflateRaw => {}
        }
    }

    fn encode(&mut self, input: &[u8], is_final: bool) {
        if matches!(self.stage, Stage::Header) {
            self.output.extend_from_slice(match self.format {
                Format::Gzip => &GZIP_HEADER,
                _ => &ZLIB_HEADER,
            });
            self.stage = Stage::Body;
        }
        self.checksum(input);
        let Kind::Encode(compress) = &mut self.kind else {
            return;
        };
        deflate(compress, input, FlushCompress::None, &mut self.output);
        if !is_final {
            return;
        }
        deflate(compress, &[], FlushCompress::Finish, &mut self.output);
        match self.format {
            Format::Gzip => {
                self.output.extend_from_slice(&self.crc.sum().to_le_bytes());
                self.output
                    .extend_from_slice(&self.crc.amount().to_le_bytes());
            }
            Format::Deflate => self
                .output
                .extend_from_slice(&self.adler.sum().to_be_bytes()),
            Format::DeflateRaw => {}
        }
        self.stage = Stage::Done;
    }

    fn decode(&mut self, mut input: &[u8]) -> Result<(), InvalidData> {
        loop {
            match self.stage {
                Stage::Header => {
                    self.pending.extend_from_slice(input);
                    let parsed = match self.format {
                        Format::Gzip => gzip_header_length(&self.pending)?,
                        _ => zlib_header_length(&self.pending)?,
                    };
                    let Some(length) = parsed else {
                        return Ok(());
                    };
                    let rest = self.pending.split_off(length);
                    self.pending.clear();
                    self.stage = Stage::Body;
                    return self.decode(&rest);
                }
                Stage::Body => {
                    let Kind::Decode(decompress) = &mut self.kind else {
                        return Ok(());
                    };
                    let start = self.output.len();
                    let (is_ended, rest) = inflate(decompress, input, &mut self.output)?;
                    match self.format {
                        Format::Gzip => self.crc.update(&self.output[start..]),
                        Format::Deflate => self.adler.update(&self.output[start..]),
                        Format::DeflateRaw => {}
                    }
                    if !is_ended {
                        return Ok(());
                    }
                    self.stage = if self.format == Format::DeflateRaw {
                        Stage::Done
                    } else {
                        Stage::Trailer
                    };
                    input = rest;
                }
                Stage::Trailer => {
                    self.pending.extend_from_slice(input);
                    input = &[];
                    let size = if self.format == Format::Gzip { 8 } else { 4 };
                    if self.pending.len() < size {
                        return Ok(());
                    }
                    let word = |at: usize| {
                        [
                            self.pending[at],
                            self.pending[at + 1],
                            self.pending[at + 2],
                            self.pending[at + 3],
                        ]
                    };
                    if self.format == Format::Gzip {
                        if u32::from_le_bytes(word(0)) != self.crc.sum() {
                            return Err(invalid("incorrect data check"));
                        }
                        if u32::from_le_bytes(word(4)) != self.crc.amount() {
                            return Err(invalid("incorrect length check"));
                        }
                    } else if u32::from_be_bytes(word(0)) != self.adler.sum() {
                        return Err(invalid("incorrect data check"));
                    }
                    let has_junk = self.pending.len() > size;
                    self.pending.clear();
                    self.stage = Stage::Done;
                    if has_junk {
                        return Err(InvalidData(JUNK));
                    }
                }
                Stage::Done => {
                    return if input.is_empty() {
                        Ok(())
                    } else {
                        Err(InvalidData(JUNK))
                    };
                }
            }
        }
    }
}

fn zlib_header_length(bytes: &[u8]) -> Result<Option<usize>, InvalidData> {
    if bytes.len() < 2 {
        return Ok(None);
    }
    if (u16::from(bytes[0]) * 256 + u16::from(bytes[1])) % 31 != 0 {
        return Err(invalid("incorrect header check"));
    }
    if bytes[0] & 0x0f != 8 {
        return Err(invalid("unknown compression method"));
    }
    if bytes[0] >> 4 > 7 {
        return Err(invalid("invalid window size"));
    }
    if bytes[1] & 0x20 != 0 {
        return Err(invalid("need dictionary"));
    }
    Ok(Some(2))
}

fn gzip_header_length(bytes: &[u8]) -> Result<Option<usize>, InvalidData> {
    if bytes.len() >= 2 && (bytes[0] != 0x1f || bytes[1] != 0x8b) {
        return Err(invalid("incorrect header check"));
    }
    if bytes.len() >= 3 && bytes[2] != 8 {
        return Err(invalid("unknown compression method"));
    }
    if bytes.len() < 10 {
        return Ok(None);
    }
    let flags = bytes[3];
    if flags & 0xe0 != 0 {
        return Err(invalid("unknown header flags set"));
    }
    let mut at = 10;
    if flags & 4 != 0 {
        if bytes.len() < at + 2 {
            return Ok(None);
        }
        at += 2 + usize::from(u16::from_le_bytes([bytes[at], bytes[at + 1]]));
    }
    for flag in [8, 16] {
        if flags & flag != 0 {
            let Some(end) = bytes
                .get(at..)
                .and_then(|rest| rest.iter().position(|&byte| byte == 0))
            else {
                return Ok(None);
            };
            at += end + 1;
        }
    }
    if flags & 2 != 0 {
        at += 2;
    }
    Ok((bytes.len() >= at).then_some(at))
}

fn deflate(compress: &mut Compress, mut input: &[u8], flush: FlushCompress, out: &mut Vec<u8>) {
    loop {
        out.reserve(input.len() / 2 + 4096);
        let before = compress.total_in();
        let Ok(status) = compress.compress_vec(input, out, flush) else {
            return;
        };
        input = &input[(compress.total_in() - before) as usize..];
        let has_room = out.len() < out.capacity();
        match flush {
            FlushCompress::Finish if status == Status::StreamEnd => return,
            FlushCompress::Finish => {}
            _ if input.is_empty() && has_room => return,
            _ => {}
        }
    }
}

fn inflate<'a>(
    decompress: &mut Decompress,
    mut input: &'a [u8],
    out: &mut Vec<u8>,
) -> Result<(bool, &'a [u8]), InvalidData> {
    loop {
        out.reserve(input.len() * 2 + 4096);
        let before = decompress.total_in();
        let status = decompress
            .decompress_vec(input, out, FlushDecompress::None)
            .map_err(|_| invalid("invalid block type"))?;
        input = &input[(decompress.total_in() - before) as usize..];
        if status == Status::StreamEnd {
            return Ok((true, input));
        }
        if input.is_empty() && out.len() < out.capacity() {
            return Ok((false, input));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(codec: &mut Codec, chunks: &[&[u8]]) -> Result<Vec<Vec<u8>>, &'static str> {
        let mut all = Vec::new();
        for (index, chunk) in chunks.iter().enumerate() {
            codec
                .push(chunk, index == chunks.len() - 1)
                .map_err(|error| error.0)?;
            all.push(codec.output.clone());
        }
        Ok(all)
    }

    fn joined(codec: &mut Codec, chunks: &[&[u8]]) -> Result<Vec<u8>, &'static str> {
        Ok(run(codec, chunks)?.concat())
    }

    #[test]
    fn matches_chromium_bytes_and_chunks() {
        let gzip = run(&mut Codec::new(Format::Gzip, false), &[b"hello", &[]]).unwrap();
        assert_eq!(gzip[0], GZIP_HEADER);
        assert_eq!(
            gzip[1],
            [203, 72, 205, 201, 201, 7, 0, 134, 166, 16, 54, 5, 0, 0, 0]
        );
        let deflate = run(&mut Codec::new(Format::Deflate, false), &[b"hello", &[]]).unwrap();
        assert_eq!(deflate[0], ZLIB_HEADER);
        assert_eq!(deflate[1], [203, 72, 205, 201, 201, 7, 0, 6, 44, 2, 21]);
        let empty = joined(&mut Codec::new(Format::Gzip, false), &[&[]]).unwrap();
        assert_eq!(
            empty,
            [
                31, 139, 8, 0, 0, 0, 0, 0, 0, 19, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0
            ]
        );
    }

    #[test]
    fn round_trips_every_format_in_small_chunks() {
        let text = "Hello, compression streams! ".repeat(500);
        for format in [Format::Gzip, Format::Deflate, Format::DeflateRaw] {
            let packed = joined(&mut Codec::new(format, false), &[text.as_bytes(), &[]]).unwrap();
            let mut chunks: Vec<&[u8]> = packed.chunks(7).collect();
            chunks.push(&[]);
            let unpacked = joined(&mut Codec::new(format, true), &chunks).unwrap();
            assert_eq!(unpacked, text.as_bytes());
        }
    }

    #[test]
    fn reports_chromium_errors() {
        assert_eq!(
            joined(&mut Codec::new(Format::Gzip, true), &[&[1, 2, 3]]),
            Err("The compressed data was not valid: incorrect header check.")
        );
        assert_eq!(
            joined(
                &mut Codec::new(Format::Deflate, true),
                &[&[120, 156, 203, 72]]
            ),
            Err(TRUNCATED)
        );
        assert_eq!(
            joined(&mut Codec::new(Format::DeflateRaw, true), &[&[3, 0, 9]]),
            Err(JUNK)
        );
        for format in [Format::Gzip, Format::Deflate, Format::DeflateRaw] {
            let mut packed = joined(&mut Codec::new(format, false), &[b"payload"]).unwrap();
            packed.push(0);
            assert_eq!(joined(&mut Codec::new(format, true), &[&packed]), Err(JUNK));
        }
    }
}
