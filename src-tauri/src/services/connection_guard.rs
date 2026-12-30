use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

use crate::config::AppConfig;
use crate::protocol::device::DeviceManager;

/// Lightweight R20-scoped auto-reconnect & anti-USB-suspend keep-alive guard.
/// - Only touches Edifier VID/PID HID handles; never modifies global Windows power settings.
/// - Completely stops its thread (0% CPU) when both `auto_reconnect` and `keep_alive_heartbeat` are OFF.
pub fn run_loop(
    stop: Arc<AtomicBool>,
    device: Arc<Mutex<DeviceManager>>,
    config: Arc<Mutex<AppConfig>>,
    app: AppHandle,
) {
    let mut last_heartbeat = Instant::now();
    let mut last_reconnect_try = Instant::now() - Duration::from_secs(10);
    let mut consecutive_ping_fails: u32 = 0;
    let mut backoff_secs: u64 = 2;

    while !stop.load(Ordering::Relaxed) {
        let (auto_reconnect, keep_alive, rgb_streaming) = {
            let g = config.lock().unwrap();
            (
                g.toggles.auto_reconnect,
                g.toggles.keep_alive_heartbeat,
                g.toggles.music_rhythm || g.toggles.ambilight || g.toggles.media_color,
            )
        };

        let is_connected = {
            match device.try_lock() {
                Ok(dev) => dev.is_connected(),
                Err(_) => {
                    thread::sleep(Duration::from_millis(250));
                    continue;
                }
            }
        };

        if !is_connected {
            consecutive_ping_fails = 0;
            if auto_reconnect && last_reconnect_try.elapsed() >= Duration::from_secs(backoff_secs) {
                last_reconnect_try = Instant::now();
                if let Ok(mut dev) = device.try_lock() {
                    if !dev.scan_devices().is_empty() {
                        match dev.connect(None) {
                            Ok(snap) => {
                                backoff_secs = 2;
                                last_heartbeat = Instant::now();
                                let _ = app.emit("device-state-changed", Some(snap));
                            }
                            Err(_) => {
                                // Gentle exponential backoff (2s -> 4s -> 6s max) if MCU is stalled.
                                backoff_secs = (backoff_secs + 2).min(6);
                            }
                        }
                    } else {
                        backoff_secs = 2;
                    }
                }
            }
        } else if keep_alive && !rgb_streaming && last_heartbeat.elapsed() >= Duration::from_secs(20) {
            last_heartbeat = Instant::now();
            if let Ok(mut dev) = device.try_lock() {
                if dev.is_connected() {
                    match dev.ping() {
                        Ok(_) => {
                            consecutive_ping_fails = 0;
                        }
                        Err(_) => {
                            consecutive_ping_fails += 1;
                            if consecutive_ping_fails >= 2 {
                                // Connection dropped (unplug, sleep, or MCU stall) -> notify UI & trigger auto-reconnect!
                                dev.disconnect();
                                consecutive_ping_fails = 0;
                                backoff_secs = 2;
                                let _ = app.emit(
                                    "device-state-changed",
                                    Option::<crate::protocol::device::DeviceSnapshot>::None,
                                );
                            }
                        }
                    }
                }
            }
        }

        thread::sleep(Duration::from_millis(400));
    }
}
