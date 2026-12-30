use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

use crate::config::AppConfig;
use crate::dsp::equalizer_apo::apply_apo_config;
use crate::protocol::device::DeviceManager;
use crate::protocol::profile::AcousticProfile;

#[derive(Debug, Clone, Serialize)]
pub struct LoudnessTelemetry {
    pub volume_percent: u8,
    pub bass_boost_db: f32,
    pub treble_boost_db: f32,
}

pub fn run_loop(
    stop: Arc<AtomicBool>,
    device: Arc<Mutex<DeviceManager>>,
    config: Arc<Mutex<AppConfig>>,
    app: AppHandle,
) {
    #[cfg(target_os = "windows")]
    {
        run_windows_loudness_loop(stop, device, config, app);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (stop, device, config, app);
    }
}

#[cfg(target_os = "windows")]
fn run_windows_loudness_loop(
    stop: Arc<AtomicBool>,
    device: Arc<Mutex<DeviceManager>>,
    config: Arc<Mutex<AppConfig>>,
    app: AppHandle,
) {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    unsafe {
        use std::ffi::c_void;
        use windows::Win32::System::Com::CoTaskMemFree;

        let com_inited = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let mut last_vol: f32 = -1.0;
        let mut last_ep_id = String::new();

        while !stop.load(Ordering::Relaxed) {
            let vol_opt = (|| -> windows::core::Result<(String, f32)> {
                let enumerator: IMMDeviceEnumerator =
                    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
                let mm_dev = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
                let ep_id = match mm_dev.GetId() {
                    Ok(pw) => {
                        let s = pw.to_string().unwrap_or_default();
                        CoTaskMemFree(Some(pw.0 as *const c_void));
                        s
                    }
                    Err(_) => String::new(),
                };
                let ep_vol: IAudioEndpointVolume = mm_dev.Activate(CLSCTX_ALL, None)?;
                let v = ep_vol.GetMasterVolumeLevelScalar()?;
                Ok((ep_id, v))
            })()
            .ok();

            if let Some((ep_id, vol)) = vol_opt {
                if ep_id != last_ep_id || (vol - last_vol).abs() >= 0.015 {
                    last_ep_id = ep_id;
                    last_vol = vol;
                    let (dsp_cfg, dsp_on, l_cfg) = {
                        let g = config.lock().unwrap();
                        (g.dsp.clone(), g.toggles.pc_dsp_enabled, g.loudness.clone())
                    };
                    let acoustic = {
                        let dev = device.lock().unwrap();
                        dev.active_profile()
                            .map(|p| p.acoustic_profile.clone())
                            .unwrap_or_else(fallback_r20_acoustic)
                    };

                    let _ = apply_apo_config(
                        &dsp_cfg,
                        &acoustic,
                        dsp_on,
                        Some((vol, l_cfg.reference_volume, l_cfg.strength)),
                    );

                    let deficit = (l_cfg.reference_volume.clamp(0.2, 1.0) - vol).max(0.0);
                    let factor = (deficit / l_cfg.reference_volume.max(0.2)) * l_cfg.strength.clamp(0.0, 1.0);
                    let _ = app.emit(
                        "loudness-telemetry",
                        LoudnessTelemetry {
                            volume_percent: (vol * 100.0).round() as u8,
                            bass_boost_db: (6.5 * factor).min(6.5),
                            treble_boost_db: (3.2 * factor).min(3.5),
                        },
                    );
                }
            }

            thread::sleep(Duration::from_millis(280));
        }

        if com_inited {
            CoUninitialize();
        }
    }
}

fn fallback_r20_acoustic() -> AcousticProfile {
    AcousticProfile {
        driver_size_inch: 2.75,
        rated_power_rms_w: 5.0,
        low_freq_limit_hz: 73,
        recommended_highpass_hz: 70,
        desk_bounce_freq_hz: 185,
        wall_boundary_freq_hz: 115,
        vocal_clarity_freq_hz: 2800,
        air_shelf_freq_hz: 10500,
        windows_endpoint_hint: "EDIFIER R20".to_string(),
    }
}
