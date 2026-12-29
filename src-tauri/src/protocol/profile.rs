use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use crate::protocol::codec::EdifierCodec;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum TransportConfig {
    UsbHid {
        vid: u16,
        pid: u16,
        usage_page: u16,
        usage: u16,
        report_len: usize,
        tx_report_id: u8,
        rx_report_id: u8,
        tx_magic: [u8; 2],
        rx_magic: [u8; 2],
    },
    BleGatt {
        ble_service_uuid: String,
        ble_tx_char_uuid: String,
        ble_rx_char_uuid: String,
        ble_name_prefix: String,
        tx_magic: [u8; 2],
        rx_magic: [u8; 2],
    },
}

impl TransportConfig {
    pub fn build_codec(&self) -> EdifierCodec {
        match self {
            TransportConfig::UsbHid {
                report_len,
                tx_report_id,
                rx_report_id,
                tx_magic,
                rx_magic,
                ..
            } => EdifierCodec {
                tx_report_id: Some(*tx_report_id),
                rx_report_id: Some(*rx_report_id),
                report_len: *report_len,
                tx_magic: *tx_magic,
                rx_magic: *rx_magic,
            },
            TransportConfig::BleGatt {
                tx_magic, rx_magic, ..
            } => EdifierCodec {
                tx_report_id: None,
                rx_report_id: None,
                report_len: 64,
                tx_magic: *tx_magic,
                rx_magic: *rx_magic,
            },
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VolumeCapability {
    pub supported: bool,
    pub max: u8,
    pub query_cmd: u8,
    pub set_cmd: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InputOption {
    pub id: u8,
    pub key: String,
    pub label: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InputSourcesCapability {
    pub supported: bool,
    pub query_cmd: u8,
    pub set_cmd: u8,
    pub table_id: u8,
    pub options: Vec<InputOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EqPresetOption {
    pub id: u8,
    pub key: String,
    pub label: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EqCapability {
    pub supported: bool,
    pub mode_query_cmd: u8,
    pub mode_set_cmd: u8,
    pub detail_query_cmd: u8,
    pub band_set_cmd: u8,
    pub presets: Vec<EqPresetOption>,
    pub band_count: u8,
    pub custom_frequency: bool,
    pub min_freq_hz: u16,
    pub max_freq_hz: u16,
    pub min_gain_db: i8,
    pub max_gain_db: i8,
    pub gain_offset: u8,
    pub default_freqs_hz: Vec<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LightModeOption {
    pub id: u8,
    pub key: String,
    pub label: String,
    pub supports_color: bool,
    pub supports_brightness: bool,
    pub supports_speed: bool,
    pub default_rgb: [u8; 3],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LightingCapability {
    pub supported: bool,
    pub query_cmd: u8,
    pub set_cmd: u8,
    pub profile_id: u8,
    pub realtime_rgb_mode: u8,
    pub max_brightness: u8,
    pub min_speed: u8,
    pub max_speed: u8,
    pub modes: Vec<LightModeOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelOption {
    pub id: u8,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelSwapCapability {
    pub supported: bool,
    pub query_cmd: u8,
    pub set_cmd: u8,
    pub table_id: u8,
    pub options: Vec<ChannelOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PromptToneCapability {
    pub supported: bool,
    pub query_cmd: u8,
    pub set_cmd: u8,
    pub table_id: u8,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TimedShutdownCapability {
    pub supported: bool,
    pub query_cmd: u8,
    pub set_cmd: u8,
    pub cancel_cmd: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutoPowerOffCapability {
    pub supported: bool,
    pub query_cmd: u8,
    pub set_cmd: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceCapabilities {
    pub volume: VolumeCapability,
    pub input_sources: InputSourcesCapability,
    pub eq: EqCapability,
    pub lighting: LightingCapability,
    pub channel_swap: ChannelSwapCapability,
    pub prompt_tone: PromptToneCapability,
    pub timed_shutdown: TimedShutdownCapability,
    pub auto_power_off: AutoPowerOffCapability,
    pub sub_out: bool,
    pub pixel_screen: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AcousticProfile {
    pub driver_size_inch: f32,
    pub rated_power_rms_w: f32,
    pub low_freq_limit_hz: u16,
    pub recommended_highpass_hz: u16,
    pub desk_bounce_freq_hz: u16,
    pub wall_boundary_freq_hz: u16,
    pub vocal_clarity_freq_hz: u16,
    pub air_shelf_freq_hz: u16,
    pub windows_endpoint_hint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceProfile {
    pub id: String,
    pub name: String,
    pub series: String,
    pub verified: bool,
    pub transport: TransportConfig,
    pub capabilities: DeviceCapabilities,
    pub acoustic_profile: AcousticProfile,
}

/// Registry holding built-in profiles plus user-dropped external JSON profiles in `%APPDATA%/EdifierStudio/profiles/`.
#[derive(Debug, Clone)]
pub struct ProfileRegistry {
    profiles: Vec<DeviceProfile>,
    custom_dir: PathBuf,
}

impl ProfileRegistry {
    pub fn load(custom_dir: PathBuf) -> Self {
        let mut profiles: Vec<DeviceProfile> = Vec::new();

        let builtins = [
            include_str!("../../profiles/edifier_r20.json"),
            include_str!("../../profiles/edifier_halo_pixelbar.json"),
            include_str!("../../profiles/edifier_m60_ble.json"),
        ];

        for raw in builtins {
            if let Ok(p) = serde_json::from_str::<DeviceProfile>(raw) {
                profiles.push(p);
            }
        }

        // Load user-provided external device profiles so new Edifier models can be added without recompiling.
        if let Ok(entries) = fs::read_dir(&custom_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) == Some("json") {
                    if let Ok(text) = fs::read_to_string(&path) {
                        if let Ok(ext_profile) = serde_json::from_str::<DeviceProfile>(&text) {
                            if let Some(existing) =
                                profiles.iter_mut().find(|p| p.id == ext_profile.id)
                            {
                                *existing = ext_profile;
                            } else {
                                profiles.push(ext_profile);
                            }
                        }
                    }
                }
            }
        }

        Self {
            profiles,
            custom_dir,
        }
    }

    pub fn all(&self) -> &[DeviceProfile] {
        &self.profiles
    }

    pub fn custom_dir(&self) -> &PathBuf {
        &self.custom_dir
    }

    pub fn get(&self, id: &str) -> Option<&DeviceProfile> {
        self.profiles.iter().find(|p| p.id == id)
    }

    pub fn match_usb_hid(&self, vid: u16, pid: u16, usage_page: u16, usage: u16) -> Option<&DeviceProfile> {
        self.profiles.iter().find(|p| match &p.transport {
            TransportConfig::UsbHid {
                vid: p_vid,
                pid: p_pid,
                usage_page: p_up,
                usage: p_u,
                ..
            } => *p_vid == vid && *p_pid == pid && *p_up == usage_page && *p_u == usage,
            _ => false,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loads_builtin_profiles_including_r20() {
        let reg = ProfileRegistry::load(PathBuf::from("nonexistent_dir"));
        assert!(reg.all().len() >= 3);
        let r20 = reg.get("edifier_r20").expect("edifier_r20 profile exists");
        assert!(r20.verified);
        assert_eq!(r20.capabilities.eq.band_count, 6);
        assert!(r20.capabilities.eq.custom_frequency);
        assert_eq!(r20.capabilities.lighting.profile_id, 0x16);
        assert!(reg.match_usb_hid(0x2D99, 0xA121, 0xFF14, 0x0001).is_some());
    }
}
