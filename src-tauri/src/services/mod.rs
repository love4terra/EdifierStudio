use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use tauri::{AppHandle, Emitter};

use crate::config::AppConfig;
use crate::protocol::device::DeviceManager;

pub mod ambilight;
pub mod auto_profile;
pub mod connection_guard;
pub mod loudness;
pub mod music_rhythm;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServiceRuntimeStatus {
    pub connection_guard_running: bool,
    pub music_rhythm_running: bool,
    pub ambilight_running: bool,
    pub dynamic_loudness_running: bool,
    pub auto_profile_running: bool,
}

struct RunningWorker {
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl RunningWorker {
    fn stop_and_join(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }
}

pub struct ServiceManager {
    connection_guard: Option<RunningWorker>,
    music_rhythm: Option<RunningWorker>,
    ambilight: Option<RunningWorker>,
    dynamic_loudness: Option<RunningWorker>,
    auto_profile: Option<RunningWorker>,
}

impl ServiceManager {
    pub fn new() -> Self {
        Self {
            connection_guard: None,
            music_rhythm: None,
            ambilight: None,
            dynamic_loudness: None,
            auto_profile: None,
        }
    }

    pub fn status(&self) -> ServiceRuntimeStatus {
        ServiceRuntimeStatus {
            connection_guard_running: self.connection_guard.is_some(),
            music_rhythm_running: self.music_rhythm.is_some(),
            ambilight_running: self.ambilight.is_some(),
            dynamic_loudness_running: self.dynamic_loudness.is_some(),
            auto_profile_running: self.auto_profile.is_some(),
        }
    }

    pub fn stop_connection_guard(&mut self) {
        if let Some(mut w) = self.connection_guard.take() {
            w.stop_and_join();
        }
    }

    pub fn stop_music_rhythm(&mut self) {
        if let Some(mut w) = self.music_rhythm.take() {
            w.stop_and_join();
        }
    }

    pub fn stop_ambilight(&mut self) {
        if let Some(mut w) = self.ambilight.take() {
            w.stop_and_join();
        }
    }

    pub fn stop_dynamic_loudness(&mut self) {
        if let Some(mut w) = self.dynamic_loudness.take() {
            w.stop_and_join();
        }
    }

    pub fn stop_auto_profile(&mut self) {
        if let Some(mut w) = self.auto_profile.take() {
            w.stop_and_join();
        }
    }

    pub fn stop_all(&mut self) {
        self.stop_connection_guard();
        self.stop_music_rhythm();
        self.stop_ambilight();
        self.stop_dynamic_loudness();
        self.stop_auto_profile();
    }

    pub fn sync_with_config(
        &mut self,
        app: &AppHandle,
        device: Arc<Mutex<DeviceManager>>,
        config: Arc<Mutex<AppConfig>>,
    ) {
        let toggles = {
            let guard = config.lock().unwrap();
            guard.toggles.clone()
        };

        // R20 Auto-Reconnect & Anti-Suspend Keep-Alive Guard
        if toggles.auto_reconnect || toggles.keep_alive_heartbeat {
            if self.connection_guard.is_none() {
                let stop = Arc::new(AtomicBool::new(false));
                let stop_clone = Arc::clone(&stop);
                let dev_clone = Arc::clone(&device);
                let cfg_clone = Arc::clone(&config);
                let app_clone = app.clone();
                let handle = thread::spawn(move || {
                    connection_guard::run_loop(stop_clone, dev_clone, cfg_clone, app_clone);
                });
                self.connection_guard = Some(RunningWorker {
                    stop,
                    handle: Some(handle),
                });
            }
        } else {
            self.stop_connection_guard();
        }

        // Music Rhythm vs Ambilight are mutually exclusive RGB streamers.
        if toggles.music_rhythm {
            self.stop_ambilight();
            if self.music_rhythm.is_none() {
                let stop = Arc::new(AtomicBool::new(false));
                let stop_clone = Arc::clone(&stop);
                let dev_clone = Arc::clone(&device);
                let cfg_clone = Arc::clone(&config);
                let app_clone = app.clone();
                let handle = thread::spawn(move || {
                    music_rhythm::run_loop(stop_clone, dev_clone, cfg_clone, app_clone);
                });
                self.music_rhythm = Some(RunningWorker {
                    stop,
                    handle: Some(handle),
                });
            }
        } else {
            self.stop_music_rhythm();
        }

        if toggles.ambilight && !toggles.music_rhythm {
            if self.ambilight.is_none() {
                let stop = Arc::new(AtomicBool::new(false));
                let stop_clone = Arc::clone(&stop);
                let dev_clone = Arc::clone(&device);
                let cfg_clone = Arc::clone(&config);
                let app_clone = app.clone();
                let handle = thread::spawn(move || {
                    ambilight::run_loop(stop_clone, dev_clone, cfg_clone, app_clone);
                });
                self.ambilight = Some(RunningWorker {
                    stop,
                    handle: Some(handle),
                });
            }
        } else {
            self.stop_ambilight();
        }

        if toggles.dynamic_loudness && toggles.pc_dsp_enabled {
            if self.dynamic_loudness.is_none() {
                let stop = Arc::new(AtomicBool::new(false));
                let stop_clone = Arc::clone(&stop);
                let dev_clone = Arc::clone(&device);
                let cfg_clone = Arc::clone(&config);
                let app_clone = app.clone();
                let handle = thread::spawn(move || {
                    loudness::run_loop(stop_clone, dev_clone, cfg_clone, app_clone);
                });
                self.dynamic_loudness = Some(RunningWorker {
                    stop,
                    handle: Some(handle),
                });
            }
        } else {
            self.stop_dynamic_loudness();
        }

        if toggles.auto_profile {
            if self.auto_profile.is_none() {
                let stop = Arc::new(AtomicBool::new(false));
                let stop_clone = Arc::clone(&stop);
                let dev_clone = Arc::clone(&device);
                let cfg_clone = Arc::clone(&config);
                let app_clone = app.clone();
                let handle = thread::spawn(move || {
                    auto_profile::run_loop(stop_clone, dev_clone, cfg_clone, app_clone);
                });
                self.auto_profile = Some(RunningWorker {
                    stop,
                    handle: Some(handle),
                });
            }
        } else {
            self.stop_auto_profile();
        }

        let _ = app.emit("service-status", self.status());
    }
}

impl Drop for ServiceManager {
    fn drop(&mut self) {
        self.stop_all();
    }
}
