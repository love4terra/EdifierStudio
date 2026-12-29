import React from "react";
import { Cpu, FolderOpen, Layers, Shield, ToggleRight } from "lucide-react";
import type {
  DeviceProfile,
  FeatureToggles,
  ServiceRuntimeStatus,
} from "../types/edifier";

interface SettingsPanelProps {
  toggles: FeatureToggles;
  runtime: ServiceRuntimeStatus;
  profiles: DeviceProfile[];
  customProfilesDir: string;
  onToggleFeature: (patch: Partial<FeatureToggles>) => void;
  onConnectProfile: (profileId: string) => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  toggles,
  runtime,
  profiles,
  customProfilesDir,
  onToggleFeature,
  onConnectProfile,
}) => {
  const switchRows: {
    key: keyof FeatureToggles;
    title: string;
    desc: string;
    persistence: string;
    liveRunning?: boolean;
  }[] = [
    {
      key: "auto_reconnect",
      title: "后台定时轮询自动重连（可选，默认关闭）",
      desc: "关闭时仍支持「更改设置时自动按需重连唤醒（0 后台占用）」；仅在需要拔插 USB 后页面自动秒变已连接时开启。",
      persistence: "默认关闭 · 按需开启",
      liveRunning: runtime.connection_guard_running,
    },
    {
      key: "keep_alive_heartbeat",
      title: "R20 专属防休眠心跳保活（可选，默认关闭）",
      desc: "仅当遇到 Windows 息屏后 R20 频繁睡死时再开启：空闲每 20 秒发 1 包 2ms 只读心跳，不改任何系统全局电源设置。",
      persistence: "默认关闭 · 仅保活 R20",
      liveRunning: runtime.connection_guard_running,
    },
    {
      key: "pc_dsp_enabled",
      title: "PC 系统级旗舰 DSP（Equalizer APO）",
      desc: "桌面声学补偿、70Hz 防拍边低切、无限段 PEQ、虚拟低音、声场展宽与深夜模式。",
      persistence: "关闭本软件依然持续生效",
    },
    {
      key: "dynamic_loudness",
      title: "动态等响度补偿（Core Audio 音量监听）",
      desc: "实时监听 Windows 系统音量，小音量自动补足低频与高频细节。",
      persistence: "需应用在线 · 关闭即停线程",
      liveRunning: runtime.dynamic_loudness_running,
    },
    {
      key: "music_rhythm",
      title: "全系统音乐律动（WASAPI Loopback FFT）",
      desc: "实时捕获系统音频频谱驱动 R20 底座 RGB 随音乐跳动，免绑 QQ 音乐。",
      persistence: "需应用在线 · 关闭即停线程",
      liveRunning: runtime.music_rhythm_running,
    },
    {
      key: "ambilight",
      title: "屏幕拾色同步（Ambilight 氛围光）",
      desc: "超低占用采样屏幕主色调同步至 R20 RGB 灯效，观影游戏沉浸感增强。",
      persistence: "需应用在线 · 关闭即停线程",
      liveRunning: runtime.ambilight_running,
    },
    {
      key: "auto_profile",
      title: "应用联动自动切换情景（前台进程监测）",
      desc: "根据当前打开的游戏/播放器/会议软件自动切换硬件 EQ 与灯效。",
      persistence: "需应用在线 · 关闭绝不扫描进程",
      liveRunning: runtime.auto_profile_running,
    },
    {
      key: "minimize_to_tray",
      title: "关闭窗口时最小化到系统托盘",
      desc: "关闭此开关时，点击右上角 × 会立即彻底结束进程，绝不残留后台。",
      persistence: "行为控制",
    },
    {
      key: "global_shortcuts",
      title: "系统全局快捷键（Ctrl+Alt+↑/↓/I）",
      desc: "在全屏游戏或任意桌面窗口中直接调节 R20 硬件音量与输入源。",
      persistence: "需应用在线",
    },
    {
      key: "autostart",
      title: "随 Windows 开机自动启动",
      desc: "开机自动握手连接音箱并按需恢复你的动态模块。",
      persistence: "系统级设置",
    },
  ];

  return (
    <div className="space-y-5">
      {/* Master Feature Switch Center */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-1">
          <ToggleRight className="w-5 h-5 text-amber-400" />
          <h2 className="text-lg font-semibold text-zinc-100">功能模块独立开关中心</h2>
        </div>
        <p className="text-xs text-zinc-400 mb-4">
          把控制权完全还给用户：所有额外模块均默认关闭；关闭任意开关即刻销毁对应 Rust 工作线程并释放系统钩子（0% CPU 占用）。
        </p>

        <div className="divide-y divide-white/[0.06]">
          {switchRows.map((row) => {
            const on = toggles[row.key];
            return (
              <div key={row.key} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-xl">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-zinc-100">{row.title}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.05] text-zinc-400">
                      {row.persistence}
                    </span>
                    {row.liveRunning !== undefined && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                          row.liveRunning
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-zinc-800 text-zinc-500"
                        }`}
                      >
                        {row.liveRunning ? "线程运行中" : "线程已停止"}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-0.5">{row.desc}</p>
                </div>

                <button
                  onClick={() => onToggleFeature({ [row.key]: !on })}
                  className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                    on ? "bg-amber-500" : "bg-zinc-700"
                  }`}
                  aria-label={row.title}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      on ? "translate-x-6" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Multi-Device Extensible Profile Registry */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-zinc-100">多漫步者设备扩展架构（Declarative Profiles）</h3>
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              UI 与底层协议均由声明式 JSON 能力档案驱动。未来支持其他漫步者 USB HID / BLE 音箱时，可直接将新机型 JSON 放入外部目录热加载，无需重新编译。
            </p>
          </div>
          <span className="text-[11px] font-mono text-zinc-400 flex items-center gap-1.5 bg-[#090b10] px-2.5 py-1.5 rounded-lg border border-white/[0.06]">
            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
            {customProfilesDir || "%APPDATA%\\EdifierStudio\\profiles"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
          {profiles.map((p) => (
            <div
              key={p.id}
              className="rounded-xl p-4 bg-white/[0.025] border border-white/[0.06] flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-amber-400" />
                    {p.name}
                  </span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded ${
                      p.verified
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {p.verified ? "已实测" : "扩展模板"}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 mb-2">{p.series}</p>
                <div className="text-[10px] font-mono text-zinc-400 space-y-0.5">
                  <div>
                    通道：
                    {p.transport.kind === "usb_hid"
                      ? `USB HID (VID 0x${(p.transport.vid ?? 0).toString(16).toUpperCase()} / PID 0x${(
                          p.transport.pid ?? 0
                        )
                          .toString(16)
                          .toUpperCase()})`
                      : "BLE GATT (预留接口)"}
                  </div>
                  <div>
                    能力：
                    {[
                      p.capabilities.eq.supported ? `${p.capabilities.eq.band_count}段EQ` : null,
                      p.capabilities.lighting.supported ? "RGB灯效" : null,
                      p.capabilities.channel_swap.supported ? "声道互换" : null,
                      p.capabilities.pixel_screen ? "像素屏" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
              </div>

              <button
                onClick={() => onConnectProfile(p.id)}
                className="w-full py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200 transition"
              >
                尝试连接此机型
              </button>
            </div>
          ))}
        </div>

        <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center gap-2 text-[11px] text-zinc-500">
          <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          安全承诺：本软件不含任何云端埋点、账号强制登录或高风险 OTA 固件刷写指令，所有硬件操作均为无损参数调节。
        </div>
      </div>
    </div>
  );
};
