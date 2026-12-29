use thiserror::Error;

#[derive(Debug, Error)]
pub enum ProtocolError {
    #[error("frame too short: {0} bytes")]
    TooShort(usize),
    #[error("invalid report id: expected 0x{expected:02X}, got 0x{got:02X}")]
    InvalidReportId { expected: u8, got: u8 },
    #[error("invalid header magic: expected {:02X} {:02X}, got {:02X} {:02X}", expected[0], expected[1], got[0], got[1])]
    InvalidMagic { expected: [u8; 2], got: [u8; 2] },
    #[error("declared payload length {declared} exceeds frame capacity {capacity}")]
    LengthOutOfBounds { declared: usize, capacity: usize },
    #[error("checksum mismatch: expected 0x{expected:02X}, got 0x{got:02X}")]
    ChecksumMismatch { expected: u8, got: u8 },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EdifierPacket {
    pub cmd: u8,
    pub payload: Vec<u8>,
}

/// Configurable binary frame codec supporting Edifier USB HID (`2E AA EC` / `2E AA ED`)
/// and future BLE GATT (`AA EC` raw frames).
#[derive(Debug, Clone)]
pub struct EdifierCodec {
    pub tx_report_id: Option<u8>,
    pub rx_report_id: Option<u8>,
    pub report_len: usize,
    pub tx_magic: [u8; 2],
    pub rx_magic: [u8; 2],
}

impl EdifierCodec {
    pub fn r20_default() -> Self {
        Self {
            tx_report_id: Some(0x2E),
            rx_report_id: Some(0x2F),
            report_len: 64,
            tx_magic: [0xAA, 0xEC],
            rx_magic: [0xBB, 0xEC],
        }
    }

    pub fn checksum(bytes: &[u8]) -> u8 {
        let mut sum: u32 = 0;
        for &b in bytes {
            sum = sum.wrapping_add(b as u32);
        }
        (sum & 0xFF) as u8
    }

    /// Encode raw protocol frame (without HID report ID or zero padding) — used by BLE and wrapped by USB HID.
    pub fn encode_raw(&self, cmd: u8, payload: &[u8]) -> Vec<u8> {
        let plen = payload.len();
        let mut frame = Vec::with_capacity(6 + plen);
        frame.push(self.tx_magic[0]);
        frame.push(self.tx_magic[1]);
        frame.push(cmd);
        frame.push(((plen >> 8) & 0xFF) as u8);
        frame.push((plen & 0xFF) as u8);
        frame.extend_from_slice(payload);
        let sum = Self::checksum(&frame);
        frame.push(sum);
        frame
    }

    /// Encode padded USB HID output report (including leading Report ID byte).
    pub fn encode_hid(&self, cmd: u8, payload: &[u8]) -> Vec<u8> {
        let raw = self.encode_raw(cmd, payload);
        let mut buf = vec![0u8; self.report_len.max(raw.len() + 1)];
        let offset = if let Some(rid) = self.tx_report_id {
            buf[0] = rid;
            1
        } else {
            0
        };
        let copy_len = raw.len().min(buf.len() - offset);
        buf[offset..offset + copy_len].copy_from_slice(&raw[..copy_len]);
        buf
    }

    /// Decode a received raw BLE/UART frame (without leading HID Report ID).
    pub fn decode_raw(&self, data: &[u8]) -> Result<EdifierPacket, ProtocolError> {
        if data.len() < 6 {
            return Err(ProtocolError::TooShort(data.len()));
        }
        // Accept either configured rx_magic (typically BB EC) or unsolicited push CC EC
        let valid_magic = (data[0] == self.rx_magic[0] && data[1] == self.rx_magic[1])
            || (data[0] == 0xCC && data[1] == self.rx_magic[1]);
        if !valid_magic {
            return Err(ProtocolError::InvalidMagic {
                expected: self.rx_magic,
                got: [data[0], data[1]],
            });
        }
        let cmd = data[2];
        let plen = ((data[3] as usize) << 8) | (data[4] as usize);
        let end = 5 + plen;
        if end >= data.len() {
            return Err(ProtocolError::LengthOutOfBounds {
                declared: plen,
                capacity: data.len().saturating_sub(6),
            });
        }
        let expected_sum = Self::checksum(&data[..end]);
        let got_sum = data[end];
        if expected_sum != got_sum {
            return Err(ProtocolError::ChecksumMismatch {
                expected: expected_sum,
                got: got_sum,
            });
        }
        Ok(EdifierPacket {
            cmd,
            payload: data[5..end].to_vec(),
        })
    }

    /// Decode a received USB HID input report (stripping leading Report ID byte if configured).
    pub fn decode_hid(&self, data: &[u8]) -> Result<EdifierPacket, ProtocolError> {
        if let Some(expected_rid) = self.rx_report_id {
            if data.is_empty() {
                return Err(ProtocolError::TooShort(0));
            }
            if data[0] != expected_rid {
                return Err(ProtocolError::InvalidReportId {
                    expected: expected_rid,
                    got: data[0],
                });
            }
            self.decode_raw(&data[1..])
        } else {
            self.decode_raw(data)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_verified_r20_volume_query() {
        let codec = EdifierCodec::r20_default();
        let frame = codec.encode_hid(0x66, &[]);
        assert_eq!(frame.len(), 64);
        assert_eq!(&frame[..7], &[0x2E, 0xAA, 0xEC, 0x66, 0x00, 0x00, 0xFC]);
    }

    #[test]
    fn decodes_verified_r20_volume_response() {
        let codec = EdifierCodec::r20_default();
        let mut raw = vec![0u8; 64];
        let sample = [0x2F, 0xBB, 0xEC, 0x66, 0x00, 0x02, 0x10, 0x10, 0x2F];
        raw[..sample.len()].copy_from_slice(&sample);
        let pkt = codec.decode_hid(&raw).expect("valid volume frame");
        assert_eq!(pkt.cmd, 0x66);
        assert_eq!(pkt.payload, vec![0x10, 0x10]);
    }

    #[test]
    fn decodes_verified_r20_input_source_response() {
        let codec = EdifierCodec::r20_default();
        let mut raw = vec![0u8; 64];
        let sample = [0x2F, 0xBB, 0xEC, 0x61, 0x00, 0x02, 0x04, 0x02, 0x10];
        raw[..sample.len()].copy_from_slice(&sample);
        let pkt = codec.decode_hid(&raw).expect("valid input source frame");
        assert_eq!(pkt.cmd, 0x61);
        assert_eq!(pkt.payload, vec![0x04, 0x02]);
    }

    #[test]
    fn encodes_verified_r20_rgb_static_red() {
        let codec = EdifierCodec::r20_default();
        let frame = codec.encode_hid(0x6B, &[0x16, 0x04, 0xFF, 0x00, 0x00, 0x64, 0xFF]);
        assert_eq!(frame[0], 0x2E);
        assert_eq!(frame[1], 0xAA);
        assert_eq!(frame[2], 0xEC);
        assert_eq!(frame[3], 0x6B);
        assert_eq!(frame[4], 0x00);
        assert_eq!(frame[5], 0x07);
        let expected_sum = EdifierCodec::checksum(&frame[1..13]);
        assert_eq!(frame[13], expected_sum);
    }

    #[test]
    fn rejects_corrupted_checksum() {
        let codec = EdifierCodec::r20_default();
        let mut raw = vec![0u8; 64];
        let sample = [0x2F, 0xBB, 0xEC, 0x66, 0x00, 0x02, 0x10, 0x10, 0x2E];
        raw[..sample.len()].copy_from_slice(&sample);
        assert!(matches!(
            codec.decode_hid(&raw),
            Err(ProtocolError::ChecksumMismatch { .. })
        ));
    }
}
