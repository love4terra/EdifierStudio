//! Music Rhythm palette mapper & telemetry struct.
//! The unified audio + color-picking loop lives in `services::lighting_engine`.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct RhythmTelemetry {
    pub rgb: [u8; 3],
    pub energy: f32,
    pub bands: [f32; 16],
    pub status: String,
    pub color_source: String, // "media" | "screen" | "palette"
}

pub fn map_palette(palette: &str, bass: f32, mid: f32, high: f32) -> [u8; 3] {
    let b = bass.clamp(0.0, 1.0);
    let m = mid.clamp(0.0, 1.0);
    let h = high.clamp(0.0, 1.0);

    let (r, g, bl) = match palette {
        "vinyl" => (
            0.30 + 0.70 * b + 0.20 * m,
            0.12 + 0.52 * m + 0.18 * b,
            0.04 + 0.42 * h,
        ),
        "aurora" => (
            0.06 + 0.58 * h + 0.18 * m,
            0.22 + 0.68 * m + 0.14 * b,
            0.34 + 0.66 * b + 0.22 * h,
        ),
        "ember" => (
            0.35 + 0.65 * b,
            0.06 + 0.62 * m,
            0.03 + 0.35 * h,
        ),
        _ => (
            // "cyber": punchy bass crimson/amber + mid cyan + high electric violet
            0.12 + 0.88 * b,
            0.08 + 0.76 * m + 0.18 * h,
            0.22 + 0.78 * h + 0.24 * m,
        ),
    };

    [
        (r.clamp(0.0, 1.0) * 255.0) as u8,
        (g.clamp(0.0, 1.0) * 255.0) as u8,
        (bl.clamp(0.0, 1.0) * 255.0) as u8,
    ]
}

/// Blends two RGB colors linearly by `t` (0.0 = a, 1.0 = b).
pub fn blend_rgb(a: [u8; 3], b: [u8; 3], t: f32) -> [u8; 3] {
    let t = t.clamp(0.0, 1.0);
    let inv = 1.0 - t;
    [
        (a[0] as f32 * inv + b[0] as f32 * t).round().clamp(0.0, 255.0) as u8,
        (a[1] as f32 * inv + b[1] as f32 * t).round().clamp(0.0, 255.0) as u8,
        (a[2] as f32 * inv + b[2] as f32 * t).round().clamp(0.0, 255.0) as u8,
    ]
}
