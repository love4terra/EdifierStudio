use hidapi::{HidApi, HidDevice};
use serde::{Deserialize, Serialize};
use std::ffi::CString;

use crate::protocol::codec::{EdifierCodec, EdifierPacket};
use crate::protocol::profile::{DeviceProfile, ProfileRegistry, TransportConfig};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredDevice {
    pub profile_id: String,
    pub name: String,
    pub series: String,
    pub transport_kind: String,
    pub path: String,
    pub vid: Option<u16>,
    pub pid: Option<u16>,
    pub verified: bool,
}

/// Extensible transport abstraction: USB HID is implemented today, BLE GATT is reserved
/// for future wireless Edifier models (M60 / M90 / MR3 / S880DB MKII).
pub trait Transport: Send {
    fn send_and_recv(
        &mut self,
        cmd: u8,
        payload: &[u8],
        timeout_ms: i32,
    ) -> Result<EdifierPacket, String>;

    fn send_only(&mut self, cmd: u8, payload: &[u8]) -> Result<(), String>;

    fn transport_name(&self) -> &'static str;
}

pub struct UsbHidTransport {
    device: HidDevice,
    codec: EdifierCodec,
}

impl UsbHidTransport {
    pub fn open(path: &str, profile: &DeviceProfile) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HID 初始化失败: {e}"))?;
        let cpath = CString::new(path).map_err(|e| format!("无效 HID 路径: {e}"))?;
        let device = api
            .open_path(cpath.as_c_str())
            .map_err(|e| format!("无法打开 HID 设备 ({path}): {e}"))?;
        let codec = profile.transport.build_codec();
        Ok(Self { device, codec })
    }

    pub fn scan(registry: &ProfileRegistry) -> Vec<DiscoveredDevice> {
        let Ok(api) = HidApi::new() else {
            return Vec::new();
        };
        let mut found = Vec::new();
        for info in api.device_list() {
            if let Some(profile) = registry.match_usb_hid(
                info.vendor_id(),
                info.product_id(),
                info.usage_page(),
                info.usage(),
            ) {
                let path = info.path().to_string_lossy().to_string();
                found.push(DiscoveredDevice {
                    profile_id: profile.id.clone(),
                    name: info
                        .product_string()
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty())
                        .unwrap_or_else(|| profile.name.clone()),
                    series: profile.series.clone(),
                    transport_kind: "usb_hid".to_string(),
                    path,
                    vid: Some(info.vendor_id()),
                    pid: Some(info.product_id()),
                    verified: profile.verified,
                });
            }
        }
        found
    }
}

impl Transport for UsbHidTransport {
    fn send_and_recv(
        &mut self,
        cmd: u8,
        payload: &[u8],
        timeout_ms: i32,
    ) -> Result<EdifierPacket, String> {
        // Drain any stale unsolicited notifications briefly before sending.
        let mut drain = vec![0u8; self.codec.report_len];
        let _ = self.device.read_timeout(&mut drain, 0);

        let frame = self.codec.encode_hid(cmd, payload);
        self.device
            .write(&frame)
            .map_err(|e| format!("HID 写入失败 (0x{cmd:02X}): {e}"))?;

        let mut buf = vec![0u8; self.codec.report_len];
        // Allow up to 3 reads to skip unrelated push packets (e.g. CC EC notifications).
        for _ in 0..3 {
            let n = self
                .device
                .read_timeout(&mut buf, timeout_ms)
                .map_err(|e| format!("HID 读取失败 (0x{cmd:02X}): {e}"))?;
            if n == 0 {
                return Err(format!("设备响应超时 (0x{cmd:02X})"));
            }
            match self.codec.decode_hid(&buf[..n]) {
                Ok(pkt) => return Ok(pkt),
                Err(_) => continue,
            }
        }
        Err(format!("未收到有效响应帧 (0x{cmd:02X})"))
    }

    fn send_only(&mut self, cmd: u8, payload: &[u8]) -> Result<(), String> {
        let frame = self.codec.encode_hid(cmd, payload);
        self.device
            .write(&frame)
            .map_err(|e| format!("HID 写入失败 (0x{cmd:02X}): {e}"))?;
        // Read ACK briefly so the HID input FIFO never overflows during 30–60fps RGB streaming.
        let mut buf = vec![0u8; self.codec.report_len];
        let _ = self.device.read_timeout(&mut buf, 12);
        Ok(())
    }

    fn transport_name(&self) -> &'static str {
        "USB HID"
    }
}

/// Reserved BLE GATT transport stub for future wireless Edifier speakers (M60 / M90 / MR3).
/// Plugging in `btleplug` implements this same `Transport` trait with zero changes to UI or device logic.
pub struct BleGattTransportStub {
    _service_uuid: String,
}

impl BleGattTransportStub {
    pub fn open(profile: &DeviceProfile) -> Result<Self, String> {
        match &profile.transport {
            TransportConfig::BleGatt {
                ble_service_uuid, ..
            } => Err(format!(
                "BLE 传输后端预留接口已就绪（Service UUID: {ble_service_uuid}），当前版本优先启用 USB HID；后续接入 btleplug 后即可直连该设备。"
            )),
            _ => Err("该设备配置不是 BLE 类型".to_string()),
        }
    }
}

impl Transport for BleGattTransportStub {
    fn send_and_recv(
        &mut self,
        _cmd: u8,
        _payload: &[u8],
        _timeout_ms: i32,
    ) -> Result<EdifierPacket, String> {
        Err("BLE 传输尚未激活".to_string())
    }

    fn send_only(&mut self, _cmd: u8, _payload: &[u8]) -> Result<(), String> {
        Err("BLE 传输尚未激活".to_string())
    }

    fn transport_name(&self) -> &'static str {
        "BLE GATT"
    }
}
