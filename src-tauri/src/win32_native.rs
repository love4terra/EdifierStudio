//! Pure Win32 native helpers (zero PowerShell / zero cmd.exe).
//! - Enumerates present USB device Instance IDs via `cfgmgr32.dll`.
//! - Elevates native executables (`pnputil.exe`, or our own CLI helper) via `ShellExecuteExW("runas")`.

#[cfg(target_os = "windows")]
mod imp {
    use std::ffi::OsStr;
    use std::mem::size_of;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{CloseHandle, WAIT_OBJECT_0};
    use windows::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject};
    use windows::Win32::UI::Shell::{
        ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SEE_MASK_NO_CONSOLE,
        SHELLEXECUTEINFOW,
    };
    use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;

    const CR_SUCCESS: u32 = 0;
    const CM_GETIDLIST_FILTER_ENUMERATOR: u32 = 0x0000_0001;
    const CM_GETIDLIST_FILTER_PRESENT: u32 = 0x0000_0100;
    const HRESULT_ERROR_CANCELLED: u32 = 0x8007_04C7; // HRESULT_FROM_WIN32(ERROR_CANCELLED = 1223)

    #[link(name = "cfgmgr32")]
    extern "system" {
        fn CM_Get_Device_ID_List_SizeW(
            pul_len: *mut u32,
            psz_filter: *const u16,
            ul_flags: u32,
        ) -> u32;
        fn CM_Get_Device_ID_ListW(
            psz_filter: *const u16,
            buffer: *mut u16,
            buffer_len: u32,
            ul_flags: u32,
        ) -> u32;
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    /// Lists all currently present `USB\*` PnP device instance IDs using pure Win32 `cfgmgr32`.
    pub fn list_present_usb_instance_ids() -> Result<Vec<String>, String> {
        let filter = to_wide_null("USB");
        let flags = CM_GETIDLIST_FILTER_ENUMERATOR | CM_GETIDLIST_FILTER_PRESENT;
        let mut required_chars: u32 = 0;
        let rc = unsafe {
            CM_Get_Device_ID_List_SizeW(&mut required_chars, filter.as_ptr(), flags)
        };
        if rc != CR_SUCCESS || required_chars == 0 {
            return Err(format!("枚举 USB 设备列表失败 (CR={rc})"));
        }

        let mut buf = vec![0u16; required_chars as usize + 2];
        let rc2 = unsafe {
            CM_Get_Device_ID_ListW(filter.as_ptr(), buf.as_mut_ptr(), buf.len() as u32, flags)
        };
        if rc2 != CR_SUCCESS {
            return Err(format!("读取 USB 设备实例 ID 失败 (CR={rc2})"));
        }

        let mut ids = Vec::new();
        let mut start = 0usize;
        for i in 0..buf.len() {
            if buf[i] == 0 {
                if i == start {
                    break; // Double-null terminator
                }
                ids.push(String::from_utf16_lossy(&buf[start..i]));
                start = i + 1;
            }
        }
        Ok(ids)
    }

    /// Finds the single best PnP Instance ID for a target USB VID/PID:
    /// 1. Parent USB Composite Device (`USB\VID_XXXX&PID_YYYY\...`, no `&MI_`)
    /// 2. Vendor HID control interface (`&MI_04`)
    /// 3. Any matching `VID_XXXX&PID_YYYY` USB node
    pub fn find_usb_device_instance_id(vid: u16, pid: u16) -> Result<String, String> {
        let ids = list_present_usb_instance_ids()?;
        let needle = format!("VID_{vid:04X}&PID_{pid:04X}");

        let matching: Vec<String> = ids
            .into_iter()
            .filter(|id| id.to_ascii_uppercase().contains(&needle))
            .collect();

        if matching.is_empty() {
            return Err("未在系统中检测到该音箱的 USB 设备，请检查 USB 线连接或音箱电源。".to_string());
        }

        // Prefer the parent composite USB device (one clean restart resets all child interfaces).
        if let Some(parent) = matching
            .iter()
            .find(|id| !id.to_ascii_uppercase().contains("&MI_"))
        {
            return Ok(parent.clone());
        }
        if let Some(hid_if) = matching
            .iter()
            .find(|id| id.to_ascii_uppercase().contains("&MI_04"))
        {
            return Ok(hid_if.clone());
        }
        Ok(matching[0].clone())
    }

    /// Runs an executable elevated via native Win32 `ShellExecuteExW("runas")` and waits for exit code.
    /// Completely avoids PowerShell and cmd.exe quoting/execution-policy pitfalls.
    pub fn shell_execute_elevated_wait(
        exe: &str,
        params: &str,
        timeout_ms: u32,
    ) -> Result<u32, String> {
        let verb_w = to_wide_null("runas");
        let file_w = to_wide_null(exe);
        let params_w = to_wide_null(params);

        let mut sei = SHELLEXECUTEINFOW {
            cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC | SEE_MASK_NO_CONSOLE,
            lpVerb: PCWSTR(verb_w.as_ptr()),
            lpFile: PCWSTR(file_w.as_ptr()),
            lpParameters: PCWSTR(params_w.as_ptr()),
            nShow: SW_HIDE.0,
            ..Default::default()
        };

        unsafe {
            if let Err(err) = ShellExecuteExW(&mut sei) {
                if err.code().0 as u32 == HRESULT_ERROR_CANCELLED {
                    return Err("已取消管理员授权。".to_string());
                }
                return Err(format!("启动管理员操作失败: {err}"));
            }

            if sei.hProcess.is_invalid() {
                return Ok(0);
            }

            let wait_res = WaitForSingleObject(sei.hProcess, timeout_ms);
            let mut exit_code: u32 = 0;
            let got_code = GetExitCodeProcess(sei.hProcess, &mut exit_code).is_ok();
            let _ = CloseHandle(sei.hProcess);

            if wait_res != WAIT_OBJECT_0 {
                return Err("管理员操作执行超时。".to_string());
            }
            if !got_code {
                return Err("无法读取管理员操作退出状态。".to_string());
            }
            Ok(exit_code)
        }
    }

    /// Restarts ONLY the target Edifier USB device via native `pnputil.exe /restart-device`.
    pub fn restart_usb_device(vid: u16, pid: u16) -> Result<String, String> {
        let instance_id = find_usb_device_instance_id(vid, pid)?;
        let params = format!("/restart-device \"{instance_id}\"");
        let exit_code = shell_execute_elevated_wait("pnputil.exe", &params, 20_000)?;
        if exit_code == 0 || exit_code == 3010 {
            Ok(instance_id)
        } else {
            Err(format!("重置 USB 设备失败（pnputil 退出码 {exit_code}）。"))
        }
    }

    /// Re-launches our own binary elevated with `--elevated-hook-apo <dir>` to write/grant ACL without PowerShell.
    pub fn hook_apo_elevated(dir: &Path) -> Result<(), String> {
        let exe = std::env::current_exe()
            .map_err(|e| format!("无法获取当前程序路径: {e}"))?;
        let exe_str = exe.to_string_lossy().to_string();
        let dir_str = dir.to_string_lossy().to_string();
        let params = format!("--elevated-hook-apo \"{dir_str}\"");
        let exit_code = shell_execute_elevated_wait(&exe_str, &params, 20_000)?;
        if exit_code == 0 {
            Ok(())
        } else {
            Err(format!("授权 Equalizer APO 配置目录失败（退出码 {exit_code}）。"))
        }
    }
}

#[cfg(target_os = "windows")]
pub use imp::{hook_apo_elevated, restart_usb_device};
