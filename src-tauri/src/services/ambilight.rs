use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

use crate::config::AppConfig;
use crate::protocol::device::DeviceManager;

#[derive(Debug, Clone, Serialize)]
pub struct AmbilightTelemetry {
    pub rgb: [u8; 3],
}

fn boost_saturation(rgb: [f32; 3], factor: f32) -> [u8; 3] {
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

pub fn run_loop(
    stop: Arc<AtomicBool>,
    device: Arc<Mutex<DeviceManager>>,
    config: Arc<Mutex<AppConfig>>,
    app: AppHandle,
) {
    #[cfg(target_os = "windows")]
    {
        run_windows_gdi_loop(stop, device, config, app);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (stop, device, config, app);
    }
}

#[cfg(target_os = "windows")]
fn run_windows_gdi_loop(
    stop: Arc<AtomicBool>,
    device: Arc<Mutex<DeviceManager>>,
    config: Arc<Mutex<AppConfig>>,
    app: AppHandle,
) {
    use std::mem;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
        ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO, BITMAPINFOHEADER,
        BI_RGB, DIB_RGB_COLORS, HALFTONE, HGDIOBJ, SRCCOPY,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};

    const SAMPLE_W: i32 = 32;
    const SAMPLE_H: i32 = 18;

    let mut smooth = [30.0f32, 30.0, 40.0];
    let mut pixel_buf = vec![0u8; (SAMPLE_W * SAMPLE_H * 4) as usize];

    unsafe {
        let hdc_screen = GetDC(HWND::default());
        if hdc_screen.is_invalid() {
            return;
        }
        let hdc_mem = CreateCompatibleDC(hdc_screen);
        if hdc_mem.is_invalid() {
            let _ = ReleaseDC(HWND::default(), hdc_screen);
            return;
        }
        let hbm = CreateCompatibleBitmap(hdc_screen, SAMPLE_W, SAMPLE_H);
        if hbm.is_invalid() {
            let _ = DeleteDC(hdc_mem);
            let _ = ReleaseDC(HWND::default(), hdc_screen);
            return;
        }
        let old_obj = SelectObject(hdc_mem, HGDIOBJ(hbm.0));
        let _ = SetStretchBltMode(hdc_mem, HALFTONE);

        while !stop.load(Ordering::Relaxed) {
            let cfg = { config.lock().unwrap().ambilight.clone() };
            let screen_w = GetSystemMetrics(SM_CXSCREEN).max(1);
            let screen_h = GetSystemMetrics(SM_CYSCREEN).max(1);

            let _ = StretchBlt(
                hdc_mem,
                0,
                0,
                SAMPLE_W,
                SAMPLE_H,
                hdc_screen,
                0,
                0,
                screen_w,
                screen_h,
                SRCCOPY,
            );

            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: SAMPLE_W,
                    biHeight: -SAMPLE_H,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    biSizeImage: pixel_buf.len() as u32,
                    biXPelsPerMeter: 0,
                    biYPelsPerMeter: 0,
                    biClrUsed: 0,
                    biClrImportant: 0,
                },
                bmiColors: [Default::default(); 1],
            };

            let copied = GetDIBits(
                hdc_mem,
                hbm,
                0,
                SAMPLE_H as u32,
                Some(pixel_buf.as_mut_ptr().cast()),
                &mut bmi,
                DIB_RGB_COLORS,
            );

            if copied > 0 {
                let mut sum_r = 0.0f32;
                let mut sum_g = 0.0f32;
                let mut sum_b = 0.0f32;
                let mut weight_total = 0.0f32;

                for y in 0..SAMPLE_H {
                    for x in 0..SAMPLE_W {
                        let include = match cfg.region.as_str() {
                            "bottom" => y >= SAMPLE_H * 2 / 3,
                            "edges" => {
                                x < 4 || x >= SAMPLE_W - 4 || y < 3 || y >= SAMPLE_H - 3
                            }
                            _ => true,
                        };
                        if !include {
                            continue;
                        }
                        let idx = ((y * SAMPLE_W + x) * 4) as usize;
                        let b = pixel_buf[idx] as f32;
                        let g = pixel_buf[idx + 1] as f32;
                        let r = pixel_buf[idx + 2] as f32;

                        // Weight colorful pixels slightly higher so dark/gray UI bars don't wash out Ambilight.
                        let chroma = (r.max(g).max(b) - r.min(g).min(b)) / 255.0;
                        let w = 0.25 + chroma * 1.8;
                        sum_r += r * w;
                        sum_g += g * w;
                        sum_b += b * w;
                        weight_total += w;
                    }
                }

                if weight_total > 0.0 {
                    let avg = [sum_r / weight_total, sum_g / weight_total, sum_b / weight_total];
                    let vivid = boost_saturation(avg, cfg.saturation_boost.clamp(0.8, 2.2));
                    let alpha = (1.0 - cfg.smoothing.clamp(0.05, 0.92)).clamp(0.08, 0.95);
                    for i in 0..3 {
                        smooth[i] = smooth[i] * (1.0 - alpha) + vivid[i] as f32 * alpha;
                    }
                    let out = [
                        smooth[0].round() as u8,
                        smooth[1].round() as u8,
                        smooth[2].round() as u8,
                    ];

                    if let Ok(mut dev) = device.try_lock() {
                        if dev.is_connected() {
                            let _ = dev.push_realtime_rgb(out[0], out[1], out[2], cfg.brightness);
                        }
                    }

                    let _ = app.emit("ambilight-telemetry", AmbilightTelemetry { rgb: out });
                }
            }

            let delay_ms = (1000 / cfg.fps.clamp(5, 20) as u64).max(50);
            thread::sleep(Duration::from_millis(delay_ms));
        }

        let _ = SelectObject(hdc_mem, old_obj);
        let _ = DeleteObject(HGDIOBJ(hbm.0));
        let _ = DeleteDC(hdc_mem);
        let _ = ReleaseDC(HWND::default(), hdc_screen);
    }
}
