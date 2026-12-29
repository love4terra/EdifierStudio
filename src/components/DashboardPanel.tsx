import React from "react";
import {
  ArrowLeftRight,
  Bell,
  Bluetooth,
  Clock,
  RefreshCw,
  RotateCcw,
  Speaker,
  Usb,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { DeviceSnapshot, DspConfig, FeatureToggles, NavTab } from "../types/edifier";
import { SectionTitle, WinInfoBar, WinSettingsCard, WinToggle } from "./WinUI";

interface DashboardPanelProps {
  snapshot: DeviceSnapshot | null;
  connecting: boolean;
  resettingUsb: boolean;
  toggles: FeatureToggles;
  dsp: DspConfig;
  hardwareEqIsFlat: boolean;
  onConnect: () => void;
  onSoftResetUsb: () => void;
  onRefresh: () => void;
  onSetVolume: (level: number) => void;
  onSetInput: (sourceId: number) => void;
  onSetChannel: (optionId: number) => void;
  onSetPromptTone: (enabled: boolean) => void;
  onSetTimedShutdown: (minutes: number) => void;
  onFlattenHardwareEq: () => void;
  onNavigate: (tab: NavTab) => void;
}

export const DashboardPanel: React.FC<DashboardPanelProps> = ({
  snapshot,
  connecting,
  resettingUsb,
  toggles,
  dsp,
  hardwareEqIsFlat,
  onConnect,
  onSoftResetUsb,
  onRefresh,
  onSetVolume,
  onSetInput,
  onSetChannel,
  onSetPromptTone,
  onSetTimedShutdown,
  onFlattenHardwareEq,
  onNavigate,
}) => {
  if (!snapshot || !snapshot.connected) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-12">
        <div className="w-12 h-12 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center mb-4">
          <Speaker className="w-6 h-6 text-white/75" />
        </div>
        <h2 className="text-[20px] font-semibold text-white mb-2">未连接到音箱</h2>
        <p className="text-[13px] text-white/60 leading-relaxed mb-6">
          请确认音箱已通过 USB 连接电脑。如果音频正常出声但无法连接，可以尝试重置音箱 USB 接口。
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            onClick={onConnect}
            disabled={connecting || resettingUsb}
            className="win-button-accent px-5 py-2 flex items-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${connecting ? "animate-spin" : ""}`} />
            {connecting ? "正在连接..." : "重新连接"}
          </button>
          <button
            onClick={onSoftResetUsb}
            disabled={connecting || resettingUsb}
            className="win-button px-4 py-2 flex items-center gap-2"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resettingUsb ? "animate-spin" : ""}`} />
            {resettingUsb ? "正在重置..." : "重置音箱 USB"}
          </button>
        </div>
      </div>
    );
  }

  const caps = snapshot.profile.capabilities;
  const volPercent = Math.round((snapshot.volume / Math.max(1, snapshot.volume_max)) * 100);

  // Build concise audio chain summary
  const dspParts: string[] = [];
  if (toggles.pc_dsp_enabled) {
    if (dsp.desktop_correction.enabled) dspParts.push("摆放补偿");
    if (dsp.virtual_bass) dspParts.push("低音增强");
    if (dsp.stereo_widener) dspParts.push("声场拓宽");
    if (dsp.vocal_clarity) dspParts.push("人声增强");
    if (dsp.late_night_mode) dspParts.push("夜间模式");
    if (dsp.peq_enabled) dspParts.push("PEQ");
  }
  const eqPresetName =
    caps.eq.presets.find((p) => p.id === snapshot.eq_mode)?.label ?? "自定义";
  const hwEqDesc =
    snapshot.eq_mode === 3
      ? hardwareEqIsFlat
        ? "平直"
        : "自定义均衡器"
      : `${eqPresetName}模式`;

  const hasDoubleStack = toggles.pc_dsp_enabled && !hardwareEqIsFlat;

  return (
    <div className="space-y-4">
      {/* Page Title */}
      <div className="flex items-center justify-between gap-4 pb-1">
        <div>
          <h2 className="text-[24px] font-semibold text-white tracking-tight">总览</h2>
          <p className="text-[12px] text-white/55 mt-0.5">
            {snapshot.device_name} · 固件 {snapshot.firmware_version} · {snapshot.mac_address}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onSoftResetUsb}
            disabled={resettingUsb}
            className="win-button px-3 py-1.5 flex items-center gap-1.5"
            title="仅重启此音箱的 USB 连接，不影响其他设备"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resettingUsb ? "animate-spin" : ""}`} />
            {resettingUsb ? "重置中..." : "重置 USB"}
          </button>
          <button
            onClick={onRefresh}
            className="win-button px-3 py-1.5 flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            刷新
          </button>
        </div>
      </div>

      {/* Audio Signal Chain Bar / Anti-Double-EQ Warning */}
      {hasDoubleStack ? (
        <WinInfoBar
          severity="warning"
          title="音效串联提醒："
          message={`电脑音效增强（${dspParts.join("、") || "已开启"}）与音箱均衡器（${hwEqDesc}）正在叠加生效。建议将音箱均衡器设为平直，避免重复调节。`}
          action={
            <button onClick={onFlattenHardwareEq} className="win-button px-3 py-1 text-[12px]">
              将音箱归零平直
            </button>
          }
        />
      ) : (
        <div className="win-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex items-center gap-2 text-white/75 flex-wrap">
            <span className="text-white/45">当前声音路径</span>
            <button
              onClick={() => onNavigate("dsp")}
              className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.1] text-white/90 transition"
            >
              电脑音效：{toggles.pc_dsp_enabled ? dspParts.join(" + ") || "已开启" : "直通"}
            </button>
            <span className="text-white/35">→</span>
            <button
              onClick={() => onNavigate("eq")}
              className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.1] text-white/90 transition"
            >
              音箱均衡器：{hwEqDesc}
            </button>
            <span className="text-white/35">→</span>
            <span className="text-white/90">{snapshot.device_name}</span>
          </div>
        </div>
      )}

      {/* Volume & Input Section */}
      <SectionTitle>声音与输入</SectionTitle>
      <div className="space-y-1.5">
        {caps.volume.supported && (
          <div className="win-card px-4 py-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <button
                  onClick={() =>
                    onSetVolume(snapshot.volume === 0 ? Math.round(snapshot.volume_max / 2) : 0)
                  }
                  className="p-1.5 rounded-[4px] hover:bg-white/[0.08] text-white/85 transition"
                  title={snapshot.volume === 0 ? "取消静音" : "静音"}
                >
                  {snapshot.volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-white/50" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#60cdff]" />
                  )}
                </button>
                <div>
                  <div className="text-[14px] text-white">音箱音量</div>
                  <div className="text-[12px] text-white/55">调节音箱硬件功放音量（独立于系统音量）</div>
                </div>
              </div>
              <div className="text-[14px] font-medium tabular-nums text-white">
                {snapshot.volume} <span className="text-white/45">/ {snapshot.volume_max}</span>
                <span className="text-[12px] text-white/45 ml-2">({volPercent}%)</span>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={snapshot.volume_max}
              value={snapshot.volume}
              onChange={(e) => onSetVolume(Number(e.target.value))}
              className="win-slider w-full"
            />
          </div>
        )}

        {caps.input_sources.supported && (
          <WinSettingsCard
            icon={
              snapshot.input_source === 1 ? (
                <Bluetooth className="w-4 h-4" />
              ) : (
                <Usb className="w-4 h-4" />
              )
            }
            title="音频输入源"
            description="在电脑 USB 音频与蓝牙之间切换"
            action={
              <div className="inline-flex rounded-[4px] bg-black/25 p-0.5 border border-white/[0.08]">
                {caps.input_sources.options.map((opt) => {
                  const active = snapshot.input_source === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => onSetInput(opt.id)}
                      className={`px-3.5 py-1 rounded-[3px] text-[13px] transition ${
                        active
                          ? "bg-[#60cdff] text-black font-semibold"
                          : "text-white/75 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            }
          />
        )}
      </div>

      {/* Hardware Preferences */}
      <SectionTitle>设备选项</SectionTitle>
      <div className="space-y-1.5">
        {caps.channel_swap.supported && (
          <WinSettingsCard
            icon={<ArrowLeftRight className="w-4 h-4" />}
            title="左右声道位置"
            description="根据主音箱放在桌面左侧还是右侧切换声道"
            action={
              <select
                value={snapshot.channel_mode}
                onChange={(e) => onSetChannel(Number(e.target.value))}
                className="win-input px-3 py-1.5 min-w-[170px]"
              >
                {caps.channel_swap.options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            }
          />
        )}

        {caps.prompt_tone.supported && (
          <WinSettingsCard
            icon={<Bell className="w-4 h-4" />}
            title={caps.prompt_tone.label}
            description="连接或切换蓝牙时播放提示音"
            action={
              <WinToggle
                checked={snapshot.prompt_tone_enabled}
                onChange={onSetPromptTone}
                ariaLabel={caps.prompt_tone.label}
              />
            }
          />
        )}

        {caps.timed_shutdown.supported && (
          <WinSettingsCard
            icon={<Clock className="w-4 h-4" />}
            title="定时关机"
            description="到达设定时间后音箱自动待机"
            action={
              <select
                value={[0, 15, 30, 60, 90, 120].includes(snapshot.timed_shutdown_raw) ? snapshot.timed_shutdown_raw : 0}
                onChange={(e) => onSetTimedShutdown(Number(e.target.value))}
                className="win-input px-3 py-1.5 min-w-[130px]"
              >
                <option value={0}>关闭</option>
                <option value={15}>15 分钟</option>
                <option value={30}>30 分钟</option>
                <option value={60}>60 分钟</option>
                <option value={90}>90 分钟</option>
                <option value={120}>120 分钟</option>
              </select>
            }
          />
        )}
      </div>
    </div>
  );
};
