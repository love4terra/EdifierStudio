import React from "react";
import {
  ArrowLeftRight,
  Bell,
  Bluetooth,
  Clock,
  RefreshCw,
  Usb,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { DeviceSnapshot, FeatureToggles, NavTab, ServiceRuntimeStatus } from "../types/edifier";

interface DashboardPanelProps {
  snapshot: DeviceSnapshot | null;
  connecting: boolean;
  resettingUsb: boolean;
  toggles: FeatureToggles;
  runtime: ServiceRuntimeStatus;
  onConnect: () => void;
  onSoftResetUsb: () => void;
  onRefresh: () => void;
  onSetVolume: (level: number) => void;
  onSetInput: (sourceId: number) => void;
  onSetChannel: (optionId: number) => void;
  onSetPromptTone: (enabled: boolean) => void;
  onSetTimedShutdown: (minutes: number) => void;
  onNavigate: (tab: NavTab) => void;
}

export const DashboardPanel: React.FC<DashboardPanelProps> = ({
  snapshot,
  connecting,
  resettingUsb,
  toggles,
  runtime,
  onConnect,
  onSoftResetUsb,
  onRefresh,
  onSetVolume,
  onSetInput,
  onSetChannel,
  onSetPromptTone,
  onSetTimedShutdown,
  onNavigate,
}) => {
  if (!snapshot || !snapshot.connected) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-400/20 flex items-center justify-center mb-5">
          <Usb className="w-8 h-8 text-amber-400" />
        </div>
        <h2 className="text-xl font-semibold text-zinc-100 mb-2">未检测到已连接的漫步者音箱</h2>
        <p className="text-sm text-zinc-400 leading-relaxed mb-6">
          请确认 EDIFIER R20 已通过 USB-C 线直连电脑（免驱 HID 接口 <code className="text-amber-300">0xFF14</code>）。
          {toggles.auto_reconnect
            ? "后台自动重连已开启，接入后会自动握手；若音箱固件假死无响应，可直接点击下方「一键软复位 R20 USB」免拔线恢复。"
            : "点击下方按钮立即握手连接。"}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onConnect}
            disabled={connecting || resettingUsb}
            className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm transition flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${connecting ? "animate-spin" : ""}`} />
            {connecting ? "正在扫描连接..." : "扫描并秒连设备"}
          </button>
          <button
            onClick={onSoftResetUsb}
            disabled={connecting || resettingUsb}
            className="px-5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-200 font-medium text-sm transition flex items-center gap-2 disabled:opacity-50"
          >
            <Usb className={`w-4 h-4 text-cyan-400 ${resettingUsb ? "animate-pulse" : ""}`} />
            {resettingUsb ? "正在复位 R20 USB..." : "一键软复位 R20 USB（免拔线）"}
          </button>
        </div>
      </div>
    );
  }

  const caps = snapshot.profile.capabilities;
  const volPercent = Math.round((snapshot.volume / Math.max(1, snapshot.volume_max)) * 100);

  return (
    <div className="space-y-6">
      {/* Top Hero Header */}
      <div className="studio-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <h2 className="text-xl font-semibold tracking-tight text-zinc-100">
              {snapshot.device_name}
            </h2>
            <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              {snapshot.transport_name} 已连接
            </span>
            {snapshot.profile.verified && (
              <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30">
                原生深度适配
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400 font-mono">
            {snapshot.profile.series} · 固件 {snapshot.firmware_version} · MAC {snapshot.mac_address}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onSoftResetUsb}
            disabled={resettingUsb}
            title="仅重启 EDIFIER R20 单个 USB 接口（等效拔插线，不影响其他设备）"
            className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-zinc-300 flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <Usb className="w-3.5 h-3.5 text-cyan-400" />
            {resettingUsb ? "复位中..." : "软复位 USB"}
          </button>
          <button
            onClick={onRefresh}
            className="px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200 flex items-center gap-2 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            同步硬件状态
          </button>
        </div>
      </div>

      {/* Main Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Hardware Volume Card */}
        {caps.volume.supported && (
          <div className="studio-card rounded-2xl p-5 lg:col-span-7 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-medium text-zinc-200">音箱硬件音量</h3>
                <p className="text-[11px] text-zinc-500">直接控制芯片功放级输出（独立于系统音量）</p>
              </div>
              <div className="text-right">
                <span className="text-2xl font-bold font-mono text-amber-400">{snapshot.volume}</span>
                <span className="text-xs text-zinc-500 font-mono"> / {snapshot.volume_max}</span>
              </div>
            </div>

            {/* Stepped Audiophile Meter */}
            <div
              className="grid gap-1.5 mb-4"
              style={{
                gridTemplateColumns: `repeat(${Math.min(Math.max(snapshot.volume_max, 1), 25)}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: snapshot.volume_max }).map((_, i) => {
                const step = i + 1;
                const filled = step <= snapshot.volume;
                return (
                  <button
                    key={step}
                    onClick={() => onSetVolume(step)}
                    title={`设为 ${step}/${snapshot.volume_max}`}
                    className={`h-8 rounded-md transition-all ${
                      filled
                        ? step > snapshot.volume_max * 0.8
                          ? "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.35)]"
                          : "bg-cyan-400/90"
                        : "bg-white/[0.06] hover:bg-white/[0.12]"
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => onSetVolume(snapshot.volume === 0 ? Math.round(snapshot.volume_max / 2) : 0)}
                className="p-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 transition"
                title="静音/恢复"
              >
                {snapshot.volume === 0 ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={snapshot.volume_max}
                value={snapshot.volume}
                onChange={(e) => onSetVolume(Number(e.target.value))}
                className="w-full cursor-pointer"
              />
              <span className="text-xs font-mono text-zinc-400 w-10 text-right">{volPercent}%</span>
            </div>
          </div>
        )}

        {/* Input Source Switcher */}
        {caps.input_sources.supported && (
          <div className="studio-card rounded-2xl p-5 lg:col-span-5">
            <h3 className="text-sm font-medium text-zinc-200 mb-1">输入源切换</h3>
            <p className="text-[11px] text-zinc-500 mb-4">硬件直切通道，关闭软件后记忆保留</p>
            <div className="grid grid-cols-1 gap-2.5">
              {caps.input_sources.options.map((opt) => {
                const active = snapshot.input_source === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => onSetInput(opt.id)}
                    className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition ${
                      active
                        ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-200"
                        : "bg-white/[0.03] border-white/[0.06] text-zinc-300 hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {opt.key === "bluetooth" ? (
                        <Bluetooth className={`w-4 h-4 ${active ? "text-cyan-400" : "text-zinc-500"}`} />
                      ) : (
                        <Usb className={`w-4 h-4 ${active ? "text-cyan-400" : "text-zinc-500"}`} />
                      )}
                      <div>
                        <div className="text-xs font-medium">{opt.label}</div>
                        <div className="text-[10px] text-zinc-500">{opt.description}</div>
                      </div>
                    </div>
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        active ? "bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" : "bg-zinc-700"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Hardware Utilities Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Channel Swap */}
        {caps.channel_swap.supported && (
          <div className="studio-card rounded-2xl p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-200 mb-3">
              <ArrowLeftRight className="w-4 h-4 text-amber-400" />
              左右声道互换（硬件直切）
            </div>
            <div className="space-y-2">
              {caps.channel_swap.options.map((opt) => {
                const active = snapshot.channel_mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => onSetChannel(opt.id)}
                    className={`w-full px-3 py-2 rounded-lg text-xs text-left border transition ${
                      active
                        ? "bg-amber-500/15 border-amber-400/40 text-amber-200"
                        : "bg-white/[0.03] border-white/[0.06] text-zinc-400 hover:bg-white/[0.06]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Prompt Tone */}
        {caps.prompt_tone.supported && (
          <div className="studio-card rounded-2xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-200 mb-1">
                <Bell className="w-4 h-4 text-cyan-400" />
                {caps.prompt_tone.label}
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                控制蓝牙连接或切换状态时的硬件提示音效。
              </p>
            </div>
            <button
              onClick={() => onSetPromptTone(!snapshot.prompt_tone_enabled)}
              className={`mt-4 w-full py-2 rounded-lg text-xs font-medium border transition ${
                snapshot.prompt_tone_enabled
                  ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                  : "bg-white/[0.04] border-white/[0.08] text-zinc-400"
              }`}
            >
              当前：{snapshot.prompt_tone_enabled ? "已开启" : "已静音"}（点击切换）
            </button>
          </div>
        )}

        {/* Timed Shutdown */}
        {caps.timed_shutdown.supported && (
          <div className="studio-card rounded-2xl p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-200 mb-2">
              <Clock className="w-4 h-4 text-violet-400" />
              硬件定时关机
            </div>
            <p className="text-[11px] text-zinc-500 mb-3">写入音箱芯片，睡前听歌自动待机。</p>
            <div className="grid grid-cols-3 gap-1.5">
              {[0, 15, 30, 60, 90, 120].map((min) => (
                <button
                  key={min}
                  onClick={() => onSetTimedShutdown(min)}
                  className={`py-1.5 rounded-lg text-[11px] font-mono border transition ${
                    snapshot.timed_shutdown_raw === min
                      ? "bg-violet-500/20 border-violet-400/40 text-violet-200"
                      : "bg-white/[0.03] border-white/[0.06] text-zinc-400 hover:bg-white/[0.07]"
                  }`}
                >
                  {min === 0 ? "关闭" : `${min}m`}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Quick Module Status Overview */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-medium text-zinc-200">可选增强模块状态</h3>
            <p className="text-[11px] text-zinc-500">所有附加功能均默认关闭，独立按需启停，关闭即销毁线程零占用</p>
          </div>
          <button
            onClick={() => onNavigate("settings")}
            className="text-xs text-amber-400 hover:text-amber-300 transition"
          >
            前往开关中心 →
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {[
            { label: "PC 系统级 DSP", on: toggles.pc_dsp_enabled, tab: "dsp" as NavTab },
            { label: "动态等响度", on: runtime.dynamic_loudness_running, tab: "dsp" as NavTab },
            { label: "全系统音乐律动", on: runtime.music_rhythm_running, tab: "lighting" as NavTab },
            { label: "屏幕拾色同步", on: runtime.ambilight_running, tab: "lighting" as NavTab },
            { label: "应用联动切情景", on: runtime.auto_profile_running, tab: "automation" as NavTab },
            { label: "托盘常驻", on: toggles.minimize_to_tray, tab: "settings" as NavTab },
            { label: "全局快捷键", on: toggles.global_shortcuts, tab: "automation" as NavTab },
            { label: "开机自启", on: toggles.autostart, tab: "settings" as NavTab },
          ].map((item) => (
            <button
              key={item.label}
              onClick={() => onNavigate(item.tab)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] transition"
            >
              <span className="text-zinc-300 truncate">{item.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                  item.on
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-zinc-800 text-zinc-500"
                }`}
              >
                {item.on ? "开" : "关"}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
