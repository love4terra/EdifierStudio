//! Zero-polling Windows Core Audio event callbacks (`IMMNotificationClient` & `IAudioEndpointVolumeCallback`).
//! Callbacks only flip atomic flags (zero locks, zero COM re-entrancy) and unregister cleanly on Drop.

#[cfg(target_os = "windows")]
mod imp {
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
    use std::sync::Arc;
    use windows::core::{implement, Result, PCWSTR};
    use windows::Win32::Media::Audio::Endpoints::{
        IAudioEndpointVolume, IAudioEndpointVolumeCallback, IAudioEndpointVolumeCallback_Impl,
    };
    use windows::Win32::Media::Audio::{
        eConsole, eMultimedia, eRender, EDataFlow, ERole, IMMDeviceEnumerator,
        IMMNotificationClient, IMMNotificationClient_Impl, MMDeviceEnumerator,
        AUDIO_VOLUME_NOTIFICATION_DATA, DEVICE_STATE,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
    use windows::Win32::UI::Shell::PropertiesSystem::PROPERTYKEY;

    #[implement(windows::Win32::Media::Audio::IMMNotificationClient)]
    struct EndpointNotificationClient {
        default_changed: Arc<AtomicBool>,
        topology_changed: Arc<AtomicBool>,
    }

    #[allow(non_snake_case)]
    impl IMMNotificationClient_Impl for EndpointNotificationClient_Impl {
        fn OnDeviceStateChanged(
            &self,
            _pwstrdeviceid: &PCWSTR,
            _dwnewstate: DEVICE_STATE,
        ) -> Result<()> {
            self.topology_changed.store(true, Ordering::Release);
            Ok(())
        }

        fn OnDeviceAdded(&self, _pwstrdeviceid: &PCWSTR) -> Result<()> {
            self.topology_changed.store(true, Ordering::Release);
            Ok(())
        }

        fn OnDeviceRemoved(&self, _pwstrdeviceid: &PCWSTR) -> Result<()> {
            self.topology_changed.store(true, Ordering::Release);
            Ok(())
        }

        fn OnDefaultDeviceChanged(
            &self,
            flow: EDataFlow,
            role: ERole,
            _pwstrdefaultdeviceid: &PCWSTR,
        ) -> Result<()> {
            if flow == eRender && (role == eConsole || role == eMultimedia) {
                self.default_changed.store(true, Ordering::Release);
            }
            Ok(())
        }

        fn OnPropertyValueChanged(
            &self,
            _pwstrdeviceid: &PCWSTR,
            _key: &PROPERTYKEY,
        ) -> Result<()> {
            Ok(())
        }
    }

    /// RAII watcher for Windows default audio output & endpoint state changes (0 polling).
    pub struct EndpointChangeWatcher {
        enumerator: IMMDeviceEnumerator,
        client: IMMNotificationClient,
        default_changed: Arc<AtomicBool>,
        topology_changed: Arc<AtomicBool>,
    }

    impl EndpointChangeWatcher {
        pub fn new() -> Option<Self> {
            unsafe {
                let enumerator: IMMDeviceEnumerator =
                    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
                let default_changed = Arc::new(AtomicBool::new(false));
                let topology_changed = Arc::new(AtomicBool::new(false));
                let client: IMMNotificationClient = EndpointNotificationClient {
                    default_changed: Arc::clone(&default_changed),
                    topology_changed: Arc::clone(&topology_changed),
                }
                .into();
                enumerator.RegisterEndpointNotificationCallback(&client).ok()?;
                Some(Self {
                    enumerator,
                    client,
                    default_changed,
                    topology_changed,
                })
            }
        }

        /// Returns `(default_changed, topology_changed)` and resets both flags atomically.
        pub fn take_events(&self) -> (bool, bool) {
            let def = self.default_changed.swap(false, Ordering::AcqRel);
            let topo = self.topology_changed.swap(false, Ordering::AcqRel);
            (def, topo)
        }
    }

    impl Drop for EndpointChangeWatcher {
        fn drop(&mut self) {
            unsafe {
                let _ = self
                    .enumerator
                    .UnregisterEndpointNotificationCallback(&self.client);
            }
        }
    }

    #[implement(windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolumeCallback)]
    struct VolumeCallback {
        changed: Arc<AtomicBool>,
        latest_scaled: Arc<AtomicU32>,
    }

    #[allow(non_snake_case)]
    impl IAudioEndpointVolumeCallback_Impl for VolumeCallback_Impl {
        fn OnNotify(&self, pnotify: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> Result<()> {
            if !pnotify.is_null() {
                let vol = unsafe { (*pnotify).fMasterVolume }.clamp(0.0, 1.0);
                self.latest_scaled
                    .store((vol * 10000.0).round() as u32, Ordering::Relaxed);
                self.changed.store(true, Ordering::Release);
            }
            Ok(())
        }
    }

    /// RAII watcher for Windows master volume changes on the current default output device (0 polling).
    pub struct VolumeChangeWatcher {
        ep_vol: IAudioEndpointVolume,
        callback: IAudioEndpointVolumeCallback,
        changed: Arc<AtomicBool>,
        latest_scaled: Arc<AtomicU32>,
    }

    impl VolumeChangeWatcher {
        pub fn open_default() -> Option<(Self, f32)> {
            unsafe {
                let enumerator: IMMDeviceEnumerator =
                    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
                let mm_dev = enumerator.GetDefaultAudioEndpoint(eRender, eConsole).ok()?;
                let ep_vol: IAudioEndpointVolume = mm_dev.Activate(CLSCTX_ALL, None).ok()?;
                let initial_vol = ep_vol.GetMasterVolumeLevelScalar().ok()?.clamp(0.0, 1.0);

                let changed = Arc::new(AtomicBool::new(false));
                let latest_scaled = Arc::new(AtomicU32::new((initial_vol * 10000.0).round() as u32));
                let callback: IAudioEndpointVolumeCallback = VolumeCallback {
                    changed: Arc::clone(&changed),
                    latest_scaled: Arc::clone(&latest_scaled),
                }
                .into();
                ep_vol.RegisterControlChangeNotify(&callback).ok()?;

                Some((
                    Self {
                        ep_vol,
                        callback,
                        changed,
                        latest_scaled,
                    },
                    initial_vol,
                ))
            }
        }

        pub fn take_volume(&self) -> Option<f32> {
            if self.changed.swap(false, Ordering::AcqRel) {
                let raw = self.latest_scaled.load(Ordering::Relaxed);
                Some((raw as f32 / 10000.0).clamp(0.0, 1.0))
            } else {
                None
            }
        }
    }

    impl Drop for VolumeChangeWatcher {
        fn drop(&mut self) {
            unsafe {
                let _ = self.ep_vol.UnregisterControlChangeNotify(&self.callback);
            }
        }
    }
}

#[cfg(target_os = "windows")]
pub use imp::{EndpointChangeWatcher, VolumeChangeWatcher};
