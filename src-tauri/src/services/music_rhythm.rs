use rustfft::{num_complex::Complex, FftPlanner};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

use crate::config::AppConfig;
use crate::protocol::device::DeviceManager;

#[derive(Debug, Clone, Serialize)]
pub struct RhythmTelemetry {
    pub rgb: [u8; 3],
    pub energy: f32,
    pub bands: [f32; 16],
}

fn map_palette(palette: &str, bass: f32, mid: f32, high: f32) -> [u8; 3] {
    let b = bass.clamp(0.0, 1.0);
    let m = mid.clamp(0.0, 1.0);
    let h = high.clamp(0.0, 1.0);

    let (r, g, bl) = match palette {
        "vinyl" => (
            0.35 + 0.65 * b + 0.25 * m,
            0.16 + 0.48 * m + 0.22 * b,
            0.05 + 0.35 * h,
        ),
        "aurora" => (
            0.08 + 0.55 * h + 0.20 * m,
            0.25 + 0.65 * m + 0.15 * b,
            0.40 + 0.60 * b + 0.25 * h,
        ),
        "ember" => (
            0.40 + 0.60 * b,
            0.08 + 0.58 * m,
            0.04 + 0.30 * h,
        ),
        _ => (
            // "cyber": vibrant bass magenta/amber + mid cyan + high electric blue
            0.18 + 0.82 * b,
            0.12 + 0.72 * m + 0.20 * h,
            0.28 + 0.72 * h + 0.25 * m,
        ),
    };

    [
        (r.clamp(0.0, 1.0) * 255.0) as u8,
        (g.clamp(0.0, 1.0) * 255.0) as u8,
        (bl.clamp(0.0, 1.0) * 255.0) as u8,
    ]
}

pub fn run_loop(
    stop: Arc<AtomicBool>,
    device: Arc<Mutex<DeviceManager>>,
    config: Arc<Mutex<AppConfig>>,
    app: AppHandle,
) {
    #[cfg(target_os = "windows")]
    {
        run_windows_wasapi_loop(stop, device, config, app);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (stop, device, config, app);
    }
}

#[cfg(target_os = "windows")]
fn run_windows_wasapi_loop(
    stop: Arc<AtomicBool>,
    device: Arc<Mutex<DeviceManager>>,
    config: Arc<Mutex<AppConfig>>,
    app: AppHandle,
) {
    use std::ffi::c_void;
    use windows::Win32::Media::Audio::{
        eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED,
    };

    unsafe {
        let com_hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let com_inited = com_hr.is_ok();

        let init_result = (|| -> windows::core::Result<(IAudioClient, IAudioCaptureClient, u16, u16, u32)> {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let mm_device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
            let audio_client: IAudioClient = mm_device.Activate(CLSCTX_ALL, None)?;
            let fmt_ptr = audio_client.GetMixFormat()?;
            let fmt = *fmt_ptr;
            let channels = { fmt.nChannels }.max(1);
            let bits = { fmt.wBitsPerSample };
            let sample_rate = { fmt.nSamplesPerSec }.max(8000);

            audio_client.Initialize(
                AUDCLNT_SHAREMODE_SHARED,
                AUDCLNT_STREAMFLAGS_LOOPBACK,
                10_000_000, // 1s shared buffer
                0,
                fmt_ptr,
                None,
            )?;
            CoTaskMemFree(Some(fmt_ptr as *const c_void));

            let capture_client: IAudioCaptureClient = audio_client.GetService()?;
            audio_client.Start()?;
            Ok((audio_client, capture_client, channels, bits, sample_rate))
        })();

        let Ok((audio_client, capture_client, channels, bits, sample_rate)) = init_result else {
            if com_inited {
                CoUninitialize();
            }
            return;
        };

        const FFT_SIZE: usize = 512;
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        let hann: Vec<f32> = (0..FFT_SIZE)
            .map(|i| {
                0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / (FFT_SIZE - 1) as f32).cos())
            })
            .collect();

        let mut ring = vec![0.0f32; FFT_SIZE];
        let mut ring_pos = 0usize;
        let mut smooth_rgb = [24.0f32, 28.0, 48.0];
        let mut agc_peak = 0.08f32;
        let mut last_push = Instant::now();

        while !stop.load(Ordering::Relaxed) {
            let mut got_audio = false;

            while let Ok(packet_frames) = capture_client.GetNextPacketSize() {
                if packet_frames == 0 {
                    break;
                }
                let mut data_ptr: *mut u8 = std::ptr::null_mut();
                let mut num_frames: u32 = 0;
                let mut flags: u32 = 0;
                if capture_client
                    .GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)
                    .is_err()
                {
                    break;
                }

                let is_silent = (flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32)) != 0
                    || data_ptr.is_null();
                let ch = channels as usize;

                if is_silent {
                    for _ in 0..num_frames {
                        ring[ring_pos] = 0.0;
                        ring_pos = (ring_pos + 1) % FFT_SIZE;
                    }
                } else if bits == 32 {
                    let floats =
                        std::slice::from_raw_parts(data_ptr as *const f32, num_frames as usize * ch);
                    for frame in floats.chunks_exact(ch) {
                        let mono = frame.iter().sum::<f32>() / ch as f32;
                        ring[ring_pos] = mono;
                        ring_pos = (ring_pos + 1) % FFT_SIZE;
                    }
                    got_audio = true;
                } else if bits == 16 {
                    let ints =
                        std::slice::from_raw_parts(data_ptr as *const i16, num_frames as usize * ch);
                    for frame in ints.chunks_exact(ch) {
                        let mono = frame.iter().map(|&s| s as f32 / 32768.0).sum::<f32>() / ch as f32;
                        ring[ring_pos] = mono;
                        ring_pos = (ring_pos + 1) % FFT_SIZE;
                    }
                    got_audio = true;
                }

                let _ = capture_client.ReleaseBuffer(num_frames);
            }

            let rhythm_cfg = { config.lock().unwrap().music_rhythm.clone() };
            let interval_ms = (1000 / rhythm_cfg.fps.clamp(10, 45) as u64).max(20);

            if last_push.elapsed() >= Duration::from_millis(interval_ms) {
                last_push = Instant::now();

                let mut spectrum = Vec::with_capacity(FFT_SIZE);
                for i in 0..FFT_SIZE {
                    let sample = ring[(ring_pos + i) % FFT_SIZE] * hann[i];
                    spectrum.push(Complex::new(sample, 0.0));
                }
                fft.process(&mut spectrum);

                let bin_hz = sample_rate as f32 / FFT_SIZE as f32;
                let half = FFT_SIZE / 2;

                let mut bass_e = 0.0f32;
                let mut mid_e = 0.0f32;
                let mut high_e = 0.0f32;
                let mut bass_n = 0.0f32;
                let mut mid_n = 0.0f32;
                let mut high_n = 0.0f32;

                for (i, c) in spectrum.iter().enumerate().take(half).skip(1) {
                    let hz = i as f32 * bin_hz;
                    let mag = c.norm() / (FFT_SIZE as f32 * 0.5);
                    if hz < 180.0 {
                        bass_e += mag;
                        bass_n += 1.0;
                    } else if hz < 2000.0 {
                        mid_e += mag;
                        mid_n += 1.0;
                    } else if hz < 12000.0 {
                        high_e += mag;
                        high_n += 1.0;
                    }
                }

                if bass_n > 0.0 {
                    bass_e /= bass_n;
                }
                if mid_n > 0.0 {
                    mid_e /= mid_n;
                }
                if high_n > 0.0 {
                    high_e /= high_n;
                }

                let raw_energy = (bass_e * 1.4 + mid_e + high_e * 1.2) * rhythm_cfg.sensitivity;
                agc_peak = (agc_peak * 0.96).max(raw_energy).max(0.03);
                let norm_bass = ((bass_e * rhythm_cfg.sensitivity * 1.6) / agc_peak).clamp(0.0, 1.0);
                let norm_mid = ((mid_e * rhythm_cfg.sensitivity * 1.3) / agc_peak).clamp(0.0, 1.0);
                let norm_high = ((high_e * rhythm_cfg.sensitivity * 1.5) / agc_peak).clamp(0.0, 1.0);
                let overall_energy = (raw_energy / agc_peak).clamp(0.0, 1.0);

                // Compute 16 log-spaced spectrum bars for UI visualization
                let mut ui_bars = [0.0f32; 16];
                for (bar_idx, bar_val) in ui_bars.iter_mut().enumerate() {
                    let f0 = 40.0 * (12000.0f32 / 40.0).powf(bar_idx as f32 / 16.0);
                    let f1 = 40.0 * (12000.0f32 / 40.0).powf((bar_idx + 1) as f32 / 16.0);
                    let b0 = ((f0 / bin_hz).floor() as usize).clamp(1, half - 1);
                    let b1 = ((f1 / bin_hz).ceil() as usize).clamp(b0 + 1, half);
                    let avg = spectrum[b0..b1]
                        .iter()
                        .map(|c| c.norm() / (FFT_SIZE as f32 * 0.5))
                        .sum::<f32>()
                        / (b1 - b0) as f32;
                    *bar_val = ((avg * rhythm_cfg.sensitivity * 1.8) / agc_peak).clamp(0.0, 1.0);
                }

                let target_rgb = if got_audio || overall_energy > 0.04 {
                    map_palette(&rhythm_cfg.palette, norm_bass, norm_mid, norm_high)
                } else {
                    [18, 22, 34] // gentle idle glow when silent
                };

                for c in 0..3 {
                    smooth_rgb[c] = smooth_rgb[c] * 0.55 + target_rgb[c] as f32 * 0.45;
                }
                let out_rgb = [
                    smooth_rgb[0].round() as u8,
                    smooth_rgb[1].round() as u8,
                    smooth_rgb[2].round() as u8,
                ];
                let dynamic_bright = ((0.22 + 0.78 * overall_energy) * rhythm_cfg.brightness as f32)
                    .clamp(8.0, 100.0) as u8;

                if let Ok(mut dev) = device.lock() {
                    if dev.is_connected() {
                        let _ = dev.push_realtime_rgb(out_rgb[0], out_rgb[1], out_rgb[2], dynamic_bright);
                    }
                }

                let _ = app.emit(
                    "rhythm-telemetry",
                    RhythmTelemetry {
                        rgb: out_rgb,
                        energy: overall_energy,
                        bands: ui_bars,
                    },
                );
            }

            thread::sleep(Duration::from_millis(8));
        }

        let _ = audio_client.Stop();
        if com_inited {
            CoUninitialize();
        }
    }
}
