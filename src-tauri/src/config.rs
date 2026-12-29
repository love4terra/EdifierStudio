use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use crate::dsp::equalizer_apo::DspConfig;
use crate::protocol::device::EqBand;

fn default_true() -> bool {
    true
}

/// Independent feature kill switches.
/// Heavy/background modules default to OFF; R20-only reconnect & anti-suspend heartbeat can also be toggled freely.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct FeatureToggles {
    #[serde(default = "default_true")]
    pub auto_reconnect: bool,
    #[serde(default = "default_true")]
    pub keep_alive_heartbeat: bool,
    pub pc_dsp_enabled: bool,
    pub dynamic_loudness: bool,
    pub music_rhythm: bool,
    pub ambilight: bool,
    pub auto_profile: bool,
    pub minimize_to_tray: bool,
    pub autostart: bool,
    pub global_shortcuts: bool,
}

impl Default for FeatureToggles {
    fn default() -> Self {
        Self {
            auto_reconnect: true,
            keep_alive_heartbeat: true,
            pc_dsp_enabled: false,
            dynamic_loudness: false,
            music_rhythm: false,
            ambilight: false,
            auto_profile: false,
            minimize_to_tray: false,
            autostart: false,
            global_shortcuts: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedEqPreset {
    pub id: String,
    pub name: String,
    pub description: String,
    pub builtin: bool,
    pub bands: Vec<EqBand>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct MusicRhythmConfig {
    pub palette: String, // "cyber", "vinyl", "aurora", "ember"
    pub sensitivity: f32,
    pub brightness: u8,
    pub fps: u8,
}

impl Default for MusicRhythmConfig {
    fn default() -> Self {
        Self {
            palette: "cyber".to_string(),
            sensitivity: 1.5,
            brightness: 90,
            fps: 18,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AmbilightConfig {
    pub region: String, // "edges", "full", "bottom"
    pub smoothing: f32,
    pub saturation_boost: f32,
    pub brightness: u8,
    pub fps: u8,
}

impl Default for AmbilightConfig {
    fn default() -> Self {
        Self {
            region: "edges".to_string(),
            smoothing: 0.25,
            saturation_boost: 1.35,
            brightness: 90,
            fps: 20,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct LoudnessConfig {
    pub strength: f32,        // 0.0 .. 1.0
    pub reference_volume: f32, // 0.3 .. 1.0 (e.g. 0.70 = 70%)
}

impl Default for LoudnessConfig {
    fn default() -> Self {
        Self {
            strength: 0.65,
            reference_volume: 0.70,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutoProfileRule {
    pub id: String,
    pub label: String,
    pub process_name: String, // e.g., "VALORANT-Win64-Shipping.exe" or "cloudmusic.exe"
    pub enabled: bool,
    pub eq_preset_id: Option<String>,
    pub eq_mode_id: Option<u8>,
    pub light_mode: Option<u8>,
    pub light_rgb: Option<[u8; 3]>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    pub toggles: FeatureToggles,
    pub eq_presets: Vec<SavedEqPreset>,
    pub dsp: DspConfig,
    pub music_rhythm: MusicRhythmConfig,
    pub ambilight: AmbilightConfig,
    pub loudness: LoudnessConfig,
    pub auto_rules: Vec<AutoProfileRule>,
    pub custom_swatches: Vec<[u8; 3]>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            toggles: FeatureToggles::default(),
            eq_presets: default_r20_hardware_presets(),
            dsp: DspConfig::default(),
            music_rhythm: MusicRhythmConfig::default(),
            ambilight: AmbilightConfig::default(),
            loudness: LoudnessConfig::default(),
            auto_rules: vec![
                AutoProfileRule {
                    id: "rule_fps_demo".to_string(),
                    label: "竞技游戏听声辨位（示例）".to_string(),
                    process_name: "cs2.exe".to_string(),
                    enabled: false,
                    eq_preset_id: Some("r20_fps_clarity".to_string()),
                    eq_mode_id: None,
                    light_mode: Some(4),
                    light_rgb: Some([0, 229, 255]),
                },
                AutoProfileRule {
                    id: "rule_music_demo".to_string(),
                    label: "音乐欣赏（示例）".to_string(),
                    process_name: "cloudmusic.exe".to_string(),
                    enabled: false,
                    eq_preset_id: Some("r20_desk_clean".to_string()),
                    eq_mode_id: None,
                    light_mode: Some(4),
                    light_rgb: Some([255, 162, 48]),
                },
            ],
            custom_swatches: vec![
                [255, 157, 28],
                [0, 229, 255],
                [168, 85, 247],
                [16, 185, 129],
                [244, 63, 94],
                [255, 244, 214],
            ],
        }
    }
}

/// Built-in R20 hardware semi-parametric EQ presets leveraging R20's verified custom-frequency capability!
/// Written directly into R20's onboard chip (persists even after closing the app or switching to Bluetooth).
pub fn default_r20_hardware_presets() -> Vec<SavedEqPreset> {
    vec![
        SavedEqPreset {
            id: "r20_flat".to_string(),
            name: "原厂平直参考".to_string(),
            description: "R20 出厂 6 段默认频点归零（62 / 250 / 1k / 4k / 8k / 16kHz）".to_string(),
            builtin: true,
            bands: vec![
                EqBand { index: 0, freq_hz: 62, gain_db: 0 },
                EqBand { index: 1, freq_hz: 250, gain_db: 0 },
                EqBand { index: 2, freq_hz: 1000, gain_db: 0 },
                EqBand { index: 3, freq_hz: 4000, gain_db: 0 },
                EqBand { index: 4, freq_hz: 8000, gain_db: 0 },
                EqBand { index: 5, freq_hz: 16000, gain_db: 0 },
            ],
        },
        SavedEqPreset {
            id: "r20_desk_clean".to_string(),
            name: "R20 桌面防嗡声补偿（硬件级）".to_string(),
            description: "利用 R20 自定义频点，精准削减 180Hz 桌面反射轰鸣并轻提 3kHz 人声与 12kHz 空气感".to_string(),
            builtin: true,
            bands: vec![
                EqBand { index: 0, freq_hz: 85, gain_db: 1 },
                EqBand { index: 1, freq_hz: 185, gain_db: -3 },
                EqBand { index: 2, freq_hz: 900, gain_db: 0 },
                EqBand { index: 3, freq_hz: 3000, gain_db: 2 },
                EqBand { index: 4, freq_hz: 8000, gain_db: 1 },
                EqBand { index: 5, freq_hz: 13500, gain_db: 2 },
            ],
        },
        SavedEqPreset {
            id: "r20_vocal_podcast".to_string(),
            name: "网课 / 播客清晰人声".to_string(),
            description: "收紧 160Hz 以下底噪浑浊，显著提亮 2.5k–4kHz 语音清晰度".to_string(),
            builtin: true,
            bands: vec![
                EqBand { index: 0, freq_hz: 70, gain_db: -3 },
                EqBand { index: 1, freq_hz: 180, gain_db: -2 },
                EqBand { index: 2, freq_hz: 1200, gain_db: 1 },
                EqBand { index: 3, freq_hz: 2800, gain_db: 3 },
                EqBand { index: 4, freq_hz: 6000, gain_db: 2 },
                EqBand { index: 5, freq_hz: 12000, gain_db: 0 },
            ],
        },
        SavedEqPreset {
            id: "r20_warm_night".to_string(),
            name: "深夜小音量等响度氛围".to_string(),
            description: "低音量下适度补强 95Hz 温暖低频与 11kHz 细节，降低 2.5kHz 刺耳感".to_string(),
            builtin: true,
            bands: vec![
                EqBand { index: 0, freq_hz: 95, gain_db: 3 },
                EqBand { index: 1, freq_hz: 220, gain_db: -1 },
                EqBand { index: 2, freq_hz: 1000, gain_db: 0 },
                EqBand { index: 3, freq_hz: 2600, gain_db: -1 },
                EqBand { index: 4, freq_hz: 7500, gain_db: 1 },
                EqBand { index: 5, freq_hz: 11500, gain_db: 2 },
            ],
        },
        SavedEqPreset {
            id: "r20_fps_clarity".to_string(),
            name: "电竞听声辨位".to_string(),
            description: "压低爆炸轰鸣，强化 2k–6kHz 脚步与换弹细节".to_string(),
            builtin: true,
            bands: vec![
                EqBand { index: 0, freq_hz: 75, gain_db: -3 },
                EqBand { index: 1, freq_hz: 200, gain_db: -2 },
                EqBand { index: 2, freq_hz: 1200, gain_db: 1 },
                EqBand { index: 3, freq_hz: 3200, gain_db: 4 },
                EqBand { index: 4, freq_hz: 6500, gain_db: 3 },
                EqBand { index: 5, freq_hz: 14000, gain_db: 1 },
            ],
        },
    ]
}

pub fn app_data_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("EdifierStudio");
    let _ = fs::create_dir_all(&dir);
    let _ = fs::create_dir_all(dir.join("profiles"));
    dir
}

pub fn config_file_path() -> PathBuf {
    app_data_dir().join("config.json")
}

pub fn load_config() -> AppConfig {
    let path = config_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<AppConfig>(&raw) {
            return cfg;
        }
    }
    let default_cfg = AppConfig::default();
    let _ = save_config(&default_cfg);
    default_cfg
}

pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    let path = config_file_path();
    let json = serde_json::to_string_pretty(cfg).map_err(|e| format!("序列化配置失败: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("写入配置文件失败: {e}"))
}
