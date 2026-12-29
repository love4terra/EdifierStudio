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
    pub status: String,
}

fn map_palette(palette: &str, bass: f32, mid: f32, high: f32) -> [u8; 3] {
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

fn emit_status(app: &AppHandle, msg: impl Into<String>) {
    let _ = app.emit(
        "rhythm-telemetry",
        RhythmTelemetry {
            rgb: [24, 28, 40],
            energy: 0.0,
            bands: [0.0; 16],
            status: msg.into(),
        },
    );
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
        emit_status(&app, "当前平台不支持 WASAPI 音频回环采集");
        let _ = (stop, device, config);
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
        let com_inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();

        // Outer recovery loop so switching Windows default audio device auto-recovers seamlessly.
        while !stop.load(Ordering::Relaxed) {
            let init_result =
                (|| -> windows::core::Result<(IAudioClient, IAudioCaptureClient, u16, u16, u32)> {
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
                        10_000_000,
                        0,
                        fmt_ptr,
                        None,
                    )?;
                    CoTaskMemFree(Some(fmt_ptr as *const c_void));

                    let capture_client: IAudioCaptureClient = audio_client.GetService()?;
                    audio_client.Start()?;
                    Ok((audio_client, capture_client, channels, bits, sample_rate))
                })();

            let (audio_client, capture_client, channels, bits, sample_rate) = match init_result {
                Ok(v) => v,
                Err(e) => {
                    emit_status(&app, format!("WASAPI 回环初始化失败: {e}（2秒后重试）"));
                    for _ in 0..20 {
                        if stop.load(Ordering::Relaxed) {
                            break;
                        }
                        thread::sleep(Duration::from_millis(100));
                    }
                    continue;
                }
            };

            const FFT_SIZE: usize = 1024;
            let mut planner = FftPlanner::<f32>::new();
            let fft = planner.plan_fft_forward(FFT_SIZE);
            let hann: Vec<f32> = (0..FFT_SIZE)
                .map(|i| {
                    0.5 * (1.0
                        - (2.0 * std::f32::consts::PI * i as f32 / (FFT_SIZE - 1) as f32).cos())
                })
                .collect();

            let mut ring = vec![0.0f32; FFT_SIZE];
            let mut ring_pos = 0usize;
            let mut smooth_rgb = [24.0f32, 28.0, 48.0];
            let mut agc_peak = 0.012f32;
            let mut last_push = Instant::now();
            let mut last_sent_rgb = [0u8; 3];
            let mut last_sent_bright = 0u8;
            let mut hid_err_streak = 0u32;
            let mut stream_broken = false;
            let mut last_audio_at = Instant::now() - Duration::from_secs(5);

            while !stop.load(Ordering::Relaxed) && !stream_broken {
                loop {
                    match capture_client.GetNextPacketSize() {
                        Ok(0) => break,
                        Ok(_) => {
                            let mut data_ptr: *mut u8 = std::ptr::null_mut();
                            let mut num_frames: u32 = 0;
                            let mut flags: u32 = 0;
                            if capture_client
                                .GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)
                                .is_err()
                            {
                                stream_broken = true;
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
                                let floats = std::slice::from_raw_parts(
                                    data_ptr as *const f32,
                                    num_frames as usize * ch,
                                );
                                let mut peak_frame = 0.0f32;
                                for frame in floats.chunks_exact(ch) {
                                    let mono = frame.iter().sum::<f32>() / ch as f32;
                                    peak_frame = peak_frame.max(mono.abs());
                                    ring[ring_pos] = mono;
                                    ring_pos = (ring_pos + 1) % FFT_SIZE;
                                }
                                if peak_frame > 0.0005 {
                                    last_audio_at = Instant::now();
                                }
                            } else if bits == 16 {
                                let ints = std::slice::from_raw_parts(
                                    data_ptr as *const i16,
                                    num_frames as usize * ch,
                                );
                                let mut peak_frame = 0.0f32;
                                for frame in ints.chunks_exact(ch) {
                                    let mono = frame.iter().map(|&s| s as f32 / 32768.0).sum::<f32>()
                                        / ch as f32;
                                    peak_frame = peak_frame.max(mono.abs());
                                    ring[ring_pos] = mono;
                                    ring_pos = (ring_pos + 1) % FFT_SIZE;
                                }
                                if peak_frame > 0.0005 {
                                    last_audio_at = Instant::now();
                                }
                            }

                            let _ = capture_client.ReleaseBuffer(num_frames);
                        }
                        Err(_) => {
                            stream_broken = true;
                            break;
                        }
                    }
                }

                let rhythm_cfg = { config.lock().unwrap().music_rhythm.clone() };
                // Cap HID RGB streaming at <= 22 FPS (>= 45 ms) so R20 MCU never saturates!
                let fps_capped = rhythm_cfg.fps.clamp(10, 22) as u64;
                let interval_ms = (1000 / fps_capped).max(45);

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

                    // Blend band peak + mean so bass kicks & crisp highs pop clearly even at low system volume!
                    let band_level = |lo_hz: f32, hi_hz: f32| -> f32 {
                        let b0 = ((lo_hz / bin_hz).floor() as usize).clamp(1, half - 1);
                        let b1 = ((hi_hz / bin_hz).ceil() as usize).clamp(b0 + 1, half);
                        let mut sum = 0.0f32;
                        let mut peak = 0.0f32;
                        for c in &spectrum[b0..b1] {
                            let mag = c.norm() / (FFT_SIZE as f32 * 0.25);
                            sum += mag;
                            if mag > peak {
                                peak = mag;
                            }
                        }
                        let avg = sum / (b1 - b0) as f32;
                        peak * 0.65 + avg * 0.35
                    };

                    let bass_e = band_level(40.0, 220.0);
                    let mid_e = band_level(220.0, 2200.0);
                    let high_e = band_level(2200.0, 12000.0);

                    let raw_energy = (bass_e * 1.4 + mid_e * 1.1 + high_e * 1.3) * rhythm_cfg.sensitivity;
                    agc_peak = (agc_peak * 0.965).max(raw_energy).max(0.004);

                    let norm_bass = ((bass_e * rhythm_cfg.sensitivity * 1.5) / agc_peak)
                        .clamp(0.0, 1.0)
                        .powf(0.7);
                    let norm_mid = ((mid_e * rhythm_cfg.sensitivity * 1.4) / agc_peak)
                        .clamp(0.0, 1.0)
                        .powf(0.75);
                    let norm_high = ((high_e * rhythm_cfg.sensitivity * 1.6) / agc_peak)
                        .clamp(0.0, 1.0)
                        .powf(0.75);
                    let overall_energy = (raw_energy / agc_peak).clamp(0.0, 1.0).powf(0.72);

                    let mut ui_bars = [0.0f32; 16];
                    for (bar_idx, bar_val) in ui_bars.iter_mut().enumerate() {
                        let f0 = 40.0 * (12000.0f32 / 40.0).powf(bar_idx as f32 / 16.0);
                        let f1 = 40.0 * (12000.0f32 / 40.0).powf((bar_idx + 1) as f32 / 16.0);
                        let lvl = band_level(f0, f1);
                        *bar_val = ((lvl * rhythm_cfg.sensitivity * 1.6) / agc_peak)
                            .clamp(0.0, 1.0)
                            .powf(0.65);
                    }

                    let has_recent_audio = last_audio_at.elapsed() < Duration::from_millis(600);
                    let target_rgb = if has_recent_audio && overall_energy > 0.02 {
                        map_palette(&rhythm_cfg.palette, norm_bass, norm_mid, norm_high)
                    } else {
                        [18, 24, 38]
                    };

                    for c in 0..3 {
                        smooth_rgb[c] = smooth_rgb[c] * 0.45 + target_rgb[c] as f32 * 0.55;
                    }
                    let out_rgb = [
                        smooth_rgb[0].round() as u8,
                        smooth_rgb[1].round() as u8,
                        smooth_rgb[2].round() as u8,
                    ];
                    let dynamic_bright = if has_recent_audio {
                        ((0.20 + 0.80 * overall_energy) * rhythm_cfg.brightness as f32)
                            .clamp(12.0, 100.0) as u8
                    } else {
                        10
                    };

                    let color_delta = (out_rgb[0] as i16 - last_sent_rgb[0] as i16).abs()
                        + (out_rgb[1] as i16 - last_sent_rgb[1] as i16).abs()
                        + (out_rgb[2] as i16 - last_sent_rgb[2] as i16).abs()
                        + (dynamic_bright as i16 - last_sent_bright as i16).abs();

                    let mut status_text = if has_recent_audio {
                        format!("正常律动 · WASAPI {sample_rate}Hz ({channels}ch)")
                    } else {
                        format!("等待音频播放 · WASAPI {sample_rate}Hz ({channels}ch)")
                    };

                    if color_delta >= 4 {
                        if let Ok(mut dev) = device.try_lock() {
                            if dev.is_connected() {
                                match dev.push_realtime_rgb(
                                    out_rgb[0],
                                    out_rgb[1],
                                    out_rgb[2],
                                    dynamic_bright,
                                ) {
                                    Ok(()) => {
                                        last_sent_rgb = out_rgb;
                                        last_sent_bright = dynamic_bright;
                                        hid_err_streak = 0;
                                    }
                                    Err(e) => {
                                        hid_err_streak += 1;
                                        status_text = format!("灯效下发失败: {e}");
                                        if hid_err_streak >= 5 {
                                            // Back off to avoid spamming a stalled USB endpoint.
                                            thread::sleep(Duration::from_millis(400));
                                        }
                                    }
                                }
                            } else {
                                status_text = "音箱未连接，仅显示桌面频谱".to_string();
                            }
                        }
                    }

                    let _ = app.emit(
                        "rhythm-telemetry",
                        RhythmTelemetry {
                            rgb: out_rgb,
                            energy: if has_recent_audio { overall_energy } else { 0.0 },
                            bands: if has_recent_audio { ui_bars } else { [0.0; 16] },
                            status: status_text,
                        },
                    );
                }

                thread::sleep(Duration::from_millis(8));
            }

            let _ = audio_client.Stop();
            if !stop.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(300));
            }
        }

        if com_inited {
            CoUninitialize();
        }
    }
}
