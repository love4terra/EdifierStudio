import React, { useMemo, useState } from "react";
import { Monitor, Music, Sparkles } from "lucide-react";
import type {
  AmbilightConfig,
  AmbilightTelemetry,
  DeviceSnapshot,
  FeatureToggles,
  MusicRhythmConfig,
  RhythmTelemetry,
  ServiceRuntimeStatus,
} from "../types/edifier";

interface LightingPanelProps {
  snapshot: DeviceSnapshot | null;
  toggles: FeatureToggles;
  runtime: ServiceRuntimeStatus;
  rhythmConfig: MusicRhythmConfig;
  ambilightConfig: AmbilightConfig;
  swatches: [number, number, number][];
  rhythmTelemetry: RhythmTelemetry | null;
  ambilightTelemetry: AmbilightTelemetry | null;
  onSetLighting: (
    mode: number,
    r: number,
    g: number,
    b: number,
    brightness: number,
    speed: number
  ) => void;
  onToggleFeature: (patch: Partial<FeatureToggles>) => void;
  onUpdateRhythmConfig: (cfg: MusicRhythmConfig) => void;
  onUpdateAmbilightConfig: (cfg: AmbilightConfig) => void;
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [255, 157, 28];
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const LightingPanel: React.FC<LightingPanelProps> = ({
  snapshot,
  toggles,
  runtime,
  rhythmConfig,
  ambilightConfig,
  swatches,
  rhythmTelemetry,
  ambilightTelemetry,
  onSetLighting,
  onToggleFeature,
  onUpdateRhythmConfig,
  onUpdateAmbilightConfig,
}) => {
  const cap = snapshot?.profile.capabilities.lighting;
  const activeModeId = snapshot?.lighting.active_mode ?? 1;

  const activeModeState = useMemo(() => {
    return (
      snapshot?.lighting.modes.find((m) => m.mode_id === activeModeId) ?? {
        mode_id: activeModeId,
        rgb: [255, 157, 28] as [number, number, number],
        brightness: 100,
        speed: 8,
      }
    );
  }, [snapshot, activeModeId]);

  const activeModeMeta = useMemo(() => {
    return cap?.modes.find((m) => m.id === activeModeId);
  }, [cap, activeModeId]);

  const [selectedRgb, setSelectedRgb] = useState<[number, number, number]>(
    activeModeState.rgb[0] + activeModeState.rgb[1] + activeModeState.rgb[2] > 3
      ? activeModeState.rgb
      : [255, 157, 28]
  );
  const [brightness, setBrightness] = useState<number>(
    activeModeState.brightness <= 100 ? activeModeState.brightness : 100
  );
  const [speed, setSpeed] = useState<number>(
    activeModeState.speed >= 1 && activeModeState.speed <= 10 ? activeModeState.speed : 8
  );

  const applyMode = (modeId: number, overrideRgb?: [number, number, number], overrideBright?: number, overrideSpeed?: number) => {
    const meta = cap?.modes.find((m) => m.id === modeId);
    const saved = snapshot?.lighting.modes.find((m) => m.mode_id === modeId);
    const rgb = overrideRgb ?? (meta?.supports_color ? selectedRgb : meta?.default_rgb ?? saved?.rgb ?? [1, 0, 0]);
    const bright = overrideBright ?? (meta?.supports_brightness ? brightness : 0xff);
    const spd = overrideSpeed ?? (meta?.supports_speed ? speed : 0xff);
    onSetLighting(modeId, rgb[0], rgb[1], rgb[2], bright, spd);
  };

  const liveOrbRgb: [number, number, number] = runtime.music_rhythm_running && rhythmTelemetry
    ? rhythmTelemetry.rgb
    : runtime.ambilight_running && ambilightTelemetry
    ? ambilightTelemetry.rgb
    : selectedRgb;

  const liveHex = rgbToHex(liveOrbRgb);

  return (
    <div className="space-y-5">
      {/* Hardware Built-in Lighting Modes */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <h2 className="text-lg font-semibold text-zinc-100">音箱硬件 RGB 氛围灯</h2>
              <span className="px-2 py-0.5 text-[10px] rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                2.2 ms 低延迟直控 · 关软件持续保持
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              点击任意硬件灯效会立即写入 R20 芯片，并自动停止动态推色线程。
            </p>
          </div>
          <div
            className="w-10 h-10 rounded-full border border-white/20 transition-colors duration-75"
            style={{
              backgroundColor: liveHex,
              boxShadow: `0 0 22px ${liveHex}88`,
            }}
            title={`当前色彩 ${liveHex}`}
          />
        </div>

        {/* Mode Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 mb-5">
          {(cap?.modes ?? []).map((m) => {
            const isSelected = !runtime.music_rhythm_running && !runtime.ambilight_running && activeModeId === m.id;
            return (
              <button
                key={m.id}
                onClick={() => {
                  const saved = snapshot?.lighting.modes.find((s) => s.mode_id === m.id);
                  if (m.supports_color && saved) setSelectedRgb(saved.rgb);
                  if (m.supports_brightness && saved && saved.brightness <= 100) setBrightness(saved.brightness);
                  if (m.supports_speed && saved && saved.speed <= 10) setSpeed(saved.speed);
                  applyMode(m.id);
                }}
                className={`p-3 rounded-xl border text-left transition ${
                  isSelected
                    ? "bg-amber-500/15 border-amber-400/50 text-amber-200"
                    : "bg-white/[0.03] border-white/[0.06] text-zinc-400 hover:bg-white/[0.07]"
                }`}
              >
                <div className="text-xs font-medium mb-1">{m.label}</div>
                <div className="text-[10px] text-zinc-500">
                  {m.supports_color ? "支持自定义色" : m.id === 7 ? "熄灭" : "多色预设"}
                </div>
              </button>
            );
          })}
        </div>

        {/* Color Picker + Swatches + Brightness/Speed */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-white/[0.06]">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-300">24-bit 自定义纯色（Mode 04 实测支持）</span>
              <span className="text-xs font-mono text-amber-300">{rgbToHex(selectedRgb)}</span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={rgbToHex(selectedRgb)}
                onChange={(e) => {
                  const rgb = hexToRgb(e.target.value);
                  setSelectedRgb(rgb);
                  const targetMode = activeModeMeta?.supports_color
                    ? activeModeId
                    : cap?.realtime_rgb_mode ?? 4;
                  applyMode(targetMode, rgb);
                }}
                className="w-12 h-9 rounded-lg bg-transparent border border-white/10 cursor-pointer"
              />
              <div className="flex flex-wrap gap-2">
                {swatches.map((sw, idx) => {
                  const hx = rgbToHex(sw);
                  return (
                    <button
                      key={idx}
                      onClick={() => {
                        setSelectedRgb(sw);
                        const targetMode = activeModeMeta?.supports_color
                          ? activeModeId
                          : cap?.realtime_rgb_mode ?? 4;
                        applyMode(targetMode, sw);
                      }}
                      className="w-7 h-7 rounded-lg border border-white/20 hover:scale-110 transition"
                      style={{ backgroundColor: hx }}
                      title={hx}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-zinc-400">亮度等级</span>
                <span className="font-mono text-zinc-200">{brightness}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                value={brightness}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setBrightness(v);
                  applyMode(activeModeId, undefined, v, undefined);
                }}
                className="w-full cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-zinc-400">动态灯效速率</span>
                <span className="font-mono text-zinc-200">{speed} / 10</span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={speed}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setSpeed(v);
                  applyMode(activeModeId, undefined, undefined, v);
                }}
                className="w-full cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Real-time PC Audio & Screen Sync Modules (Independent Switches, Default OFF) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Music Rhythm (WASAPI Loopback FFT) */}
        <div className="studio-card rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-2">
                <Music className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-zinc-100">全系统音乐律动（WASAPI FFT）</h3>
              </div>
              <button
                onClick={() => onToggleFeature({ music_rhythm: !toggles.music_rhythm })}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                  toggles.music_rhythm
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                    : "bg-zinc-800 border-zinc-700 text-zinc-400"
                }`}
              >
                {toggles.music_rhythm ? "运行中 · 点击关闭" : "已关闭（0% 占用）"}
              </button>
            </div>
            <p className="text-[11px] text-zinc-400 mb-4 leading-relaxed">
              无需绑定 QQ 音乐，实时采集电脑全局播放音频做 512 点 FFT 频谱分析，将低/中/高频能量实时映射至 R20 底座 RGB。关闭即彻底销毁音频捕获线程。
            </p>

            {/* 16-bar Live Spectrum Visualizer */}
            <div className="h-20 rounded-xl bg-[#090b10] border border-white/[0.06] px-3 py-2 flex items-end gap-1 mb-2">
              {(rhythmTelemetry?.bands ?? Array(16).fill(0.06)).map((val, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t-sm transition-all duration-75"
                  style={{
                    height: `${Math.max(6, Math.round(val * 100))}%`,
                    backgroundColor: runtime.music_rhythm_running ? liveHex : "#27272a",
                  }}
                />
              ))}
            </div>
            <div className="text-[11px] font-mono text-zinc-400 mb-3 truncate">
              {runtime.music_rhythm_running
                ? rhythmTelemetry?.status ?? "正在初始化 WASAPI 音频回环..."
                : "状态：未开启（点击右上角开关启动）"}
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { id: "cyber", label: "霓虹赛博" },
                  { id: "vinyl", label: "暖金黑胶" },
                  { id: "aurora", label: "极光冰蓝" },
                  { id: "ember", label: "火焰律动" },
                ].map((pal) => (
                  <button
                    key={pal.id}
                    onClick={() =>
                      onUpdateRhythmConfig({
                        ...rhythmConfig,
                        palette: pal.id as MusicRhythmConfig["palette"],
                      })
                    }
                    className={`py-1.5 rounded-lg text-[11px] border transition ${
                      rhythmConfig.palette === pal.id
                        ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                        : "bg-white/[0.03] border-white/[0.06] text-zinc-400"
                    }`}
                  >
                    {pal.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>灵敏度</span>
                    <span className="font-mono">{rhythmConfig.sensitivity.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={3.0}
                    step={0.1}
                    value={rhythmConfig.sensitivity}
                    onChange={(e) =>
                      onUpdateRhythmConfig({ ...rhythmConfig, sensitivity: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>刷新帧率</span>
                    <span className="font-mono">{rhythmConfig.fps} FPS</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={22}
                    step={1}
                    value={Math.min(22, rhythmConfig.fps)}
                    onChange={(e) =>
                      onUpdateRhythmConfig({ ...rhythmConfig, fps: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Ambilight Screen Color Sync */}
        <div className="studio-card rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-zinc-100">屏幕拾色同步（Ambilight）</h3>
              </div>
              <button
                onClick={() => onToggleFeature({ ambilight: !toggles.ambilight })}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                  toggles.ambilight
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                    : "bg-zinc-800 border-zinc-700 text-zinc-400"
                }`}
              >
                {toggles.ambilight ? "运行中 · 点击关闭" : "已关闭（0% 占用）"}
              </button>
            </div>
            <p className="text-[11px] text-zinc-400 mb-4 leading-relaxed">
              低分辨率硬件下采样（32×18）实时提取屏幕主色并做饱和度增强与平滑插值，让 R20 底座光效跟随电影与游戏画面律动。与音乐律动互斥。
            </p>

            <div className="h-20 rounded-xl bg-[#090b10] border border-white/[0.06] px-4 flex items-center justify-between mb-4">
              <div className="text-xs text-zinc-400">
                <div>实时拾取色值</div>
                <div className="font-mono text-sm text-zinc-200 mt-0.5">
                  {runtime.ambilight_running && ambilightTelemetry
                    ? rgbToHex(ambilightTelemetry.rgb)
                    : "等待开启"}
                </div>
              </div>
              <div
                className="w-12 h-12 rounded-xl border border-white/15 transition-colors duration-100"
                style={{
                  backgroundColor:
                    runtime.ambilight_running && ambilightTelemetry
                      ? rgbToHex(ambilightTelemetry.rgb)
                      : "#18181b",
                }}
              />
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: "edges", label: "屏幕边缘" },
                  { id: "bottom", label: "底部区域" },
                  { id: "full", label: "全屏主色" },
                ].map((reg) => (
                  <button
                    key={reg.id}
                    onClick={() =>
                      onUpdateAmbilightConfig({
                        ...ambilightConfig,
                        region: reg.id as AmbilightConfig["region"],
                      })
                    }
                    className={`py-1.5 rounded-lg text-[11px] border transition ${
                      ambilightConfig.region === reg.id
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                        : "bg-white/[0.03] border-white/[0.06] text-zinc-400"
                    }`}
                  >
                    {reg.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>色彩饱和增强</span>
                    <span className="font-mono">{ambilightConfig.saturation_boost.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.9}
                    max={2.0}
                    step={0.05}
                    value={ambilightConfig.saturation_boost}
                    onChange={(e) =>
                      onUpdateAmbilightConfig({
                        ...ambilightConfig,
                        saturation_boost: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                    <span>过渡平滑度</span>
                    <span className="font-mono">{Math.round(ambilightConfig.smoothing * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={0.85}
                    step={0.05}
                    value={ambilightConfig.smoothing}
                    onChange={(e) =>
                      onUpdateAmbilightConfig({
                        ...ambilightConfig,
                        smoothing: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
