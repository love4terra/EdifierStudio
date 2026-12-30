//! Screen Ambilight color sampler (low-overhead GDI downscale to 32x18).
//! Used by the unified dynamic lighting engine so Screen Ambilight can run solo OR combined with Music Rhythm!

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct AmbilightTelemetry {
    pub rgb: [u8; 3],
    pub active: bool,
}

pub fn boost_saturation(rgb: [f32; 3], factor: f32) -> [u8; 3] {
    let r = rgb[0] / 255.0;
    let g = rgb[1] / 255.0;
    let b = rgb[2] / 255.0;
    let max_c = r.max(g).max(b);
    let min_c = r.min(g).min(b);
    let delta = max_c - min_c;
    if delta < 0.001 {
        return [
            rgb[0].clamp(0.0, 255.0) as u8,
            rgb[1].clamp(0.0, 255.0) as u8,
            rgb[2].clamp(0.0, 255.0) as u8,
        ];
    }
    let l = (max_c + min_c) * 0.5;
    let s = (delta / max_c) * factor;
    let s_clamped = s.clamp(0.0, 1.0);
    let avg = l;
    let scale = if delta > 0.0 {
        (s_clamped * max_c) / delta
    } else {
        1.0
    };
    let nr = (avg + (r - avg) * scale).clamp(0.0, 1.0);
    let ng = (avg + (g - avg) * scale).clamp(0.0, 1.0);
    let nb = (avg + (b - avg) * scale).clamp(0.0, 1.0);
    [(nr * 255.0) as u8, (ng * 255.0) as u8, (nb * 255.0) as u8]
}

#[cfg(target_os = "windows")]
pub struct ScreenSampler {
    hdc_screen: windows::Win32::Graphics::Gdi::HDC,
    hdc_mem: windows::Win32::Graphics::Gdi::HDC,
    hbm: windows::Win32::Graphics::Gdi::HBITMAP,
    old_obj: windows::Win32::Graphics::Gdi::HGDIOBJ,
    pixel_buf: Vec<u8>,
}

#[cfg(target_os = "windows")]
impl ScreenSampler {
    const SAMPLE_W: i32 = 32;
    const SAMPLE_H: i32 = 18;

    pub fn new() -> Option<Self> {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::Graphics::Gdi::{
            CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, GetDC, ReleaseDC, SelectObject,
            SetStretchBltMode, HALFTONE, HGDIOBJ,
        };

        unsafe {
            let hdc_screen = GetDC(HWND::default());
            if hdc_screen.is_invalid() {
                return None;
            }
            let hdc_mem = CreateCompatibleDC(hdc_screen);
            if hdc_mem.is_invalid() {
                let _ = ReleaseDC(HWND::default(), hdc_screen);
                return None;
            }
            let hbm = CreateCompatibleBitmap(hdc_screen, Self::SAMPLE_W, Self::SAMPLE_H);
            if hbm.is_invalid() {
                let _ = DeleteDC(hdc_mem);
                let _ = ReleaseDC(HWND::default(), hdc_screen);
                return None;
            }
            let old_obj = SelectObject(hdc_mem, HGDIOBJ(hbm.0));
            let _ = SetStretchBltMode(hdc_mem, HALFTONE);
            Some(Self {
                hdc_screen,
                hdc_mem,
                hbm,
                old_obj,
                pixel_buf: vec![0u8; (Self::SAMPLE_W * Self::SAMPLE_H * 4) as usize],
            })
        }
    }

    /// Samples current screen color. Returns `None` if screen capture fails or frame is pitch-black (e.g. locked screen).
    pub fn sample(&mut self, region: &str, saturation_boost: f32) -> Option<[u8; 3]> {
        use std::mem;
        use windows::Win32::Graphics::Gdi::{
            GetDIBits, StretchBlt, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, SRCCOPY,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN,
        };

        unsafe {
            let screen_w = GetSystemMetrics(SM_CXSCREEN).max(1);
            let screen_h = GetSystemMetrics(SM_CYSCREEN).max(1);

            let ok = StretchBlt(
                self.hdc_mem,
                0,
                0,
                Self::SAMPLE_W,
                Self::SAMPLE_H,
                self.hdc_screen,
                0,
                0,
                screen_w,
                screen_h,
                SRCCOPY,
            );
            if !ok.as_bool() {
                return None;
            }

            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: Self::SAMPLE_W,
                    biHeight: -Self::SAMPLE_H,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    biSizeImage: self.pixel_buf.len() as u32,
                    biXPelsPerMeter: 0,
                    biYPelsPerMeter: 0,
                    biClrUsed: 0,
                    biClrImportant: 0,
                },
                bmiColors: [Default::default(); 1],
            };

            let copied = GetDIBits(
                self.hdc_mem,
                self.hbm,
                0,
                Self::SAMPLE_H as u32,
                Some(self.pixel_buf.as_mut_ptr().cast()),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            if copied <= 0 {
                return None;
            }

            let mut sum_r = 0.0f32;
            let mut sum_g = 0.0f32;
            let mut sum_b = 0.0f32;
            let mut weight_total = 0.0f32;
            let mut max_luma: u8 = 0;

            for y in 0..Self::SAMPLE_H {
                for x in 0..Self::SAMPLE_W {
                    let include = match region {
                        "bottom" => y >= Self::SAMPLE_H * 2 / 3,
                        "edges" => {
                            x < 4 || x >= Self::SAMPLE_W - 4 || y < 3 || y >= Self::SAMPLE_H - 3
                        }
                        _ => true,
                    };
                    if !include {
                        continue;
                    }
                    let idx = ((y * Self::SAMPLE_W + x) * 4) as usize;
                    let b = self.pixel_buf[idx];
                    let g = self.pixel_buf[idx + 1];
                    let r = self.pixel_buf[idx + 2];
                    max_luma = max_luma.max(r).max(g).max(b);

                    let rf = r as f32;
                    let gf = g as f32;
                    let bf = b as f32;
                    let chroma = (rf.max(gf).max(bf) - rf.min(gf).min(bf)) / 255.0;
                    let w = 0.25 + chroma * 1.8;
                    sum_r += rf * w;
                    sum_g += gf * w;
                    sum_b += bf * w;
                    weight_total += w;
                }
            }

            // Treat pitch-black / locked desktop as "no color picked" so Music Rhythm can fall back cleanly.
            if weight_total <= 0.0 || max_luma < 8 {
                return None;
            }

            let avg = [sum_r / weight_total, sum_g / weight_total, sum_b / weight_total];
            Some(boost_saturation(avg, saturation_boost.clamp(0.8, 2.2)))
        }
    }
}

#[cfg(target_os = "windows")]
impl Drop for ScreenSampler {
    fn drop(&mut self) {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::Graphics::Gdi::{
            DeleteDC, DeleteObject, ReleaseDC, SelectObject, HGDIOBJ,
        };
        unsafe {
            let _ = SelectObject(self.hdc_mem, self.old_obj);
            let _ = DeleteObject(HGDIOBJ(self.hbm.0));
            let _ = DeleteDC(self.hdc_mem);
            let _ = ReleaseDC(HWND::default(), self.hdc_screen);
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub struct ScreenSampler;

#[cfg(not(target_os = "windows"))]
impl ScreenSampler {
    pub fn new() -> Option<Self> {
        None
    }
    pub fn sample(&mut self, _region: &str, _saturation_boost: f32) -> Option<[u8; 3]> {
        None
    }
}
