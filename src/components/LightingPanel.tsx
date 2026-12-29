import React, { useMemo, useState } from "react";
import { Monitor, Music } from "lucide-react";
import type {
  AmbilightConfig,
  AmbilightTelemetry,
  DeviceSnapshot,
  FeatureToggles,
  MusicRhythmConfig,
  RhythmTelemetry,
  ServiceRuntimeStatus,
} from "../types/edifier";
import { SectionTitle, WinToggle } from "./WinUI";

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

const SHORT_MODE_LABELS: Record<number, string> = {
  1: "流光",
  2: "内置律动",
  3: "潮汐",
  4: "纯色",
  5: "呼吸",
  6: "波浪",
  7: "关闭",
};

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

  const activeModeMeta = useMemo(
    () => cap?.modes.find((m) => m.id === activeModeId),
    [cap, activeModeId]
  );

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

  const applyMode = (
    modeId: number,
    overrideRgb?: [number, number, number],
    overrideBright?: number,
    overrideSpeed?: number
  ) => {
    const meta = cap?.modes.find((m) => m.id === modeId);
    const saved = snapshot?.lighting.modes.find((m) => m.mode_id === modeId);
    const rgb =
      overrideRgb ??
      (meta?.supports_color ? selectedRgb : meta?.default_rgb ?? saved?.rgb ?? [1, 0, 0]);
    const bright = overrideBright ?? (meta?.supports_brightness ? brightness : 0xff);
    const spd = overrideSpeed ?? (meta?.supports_speed ? speed : 0xff);
    onSetLighting(modeId, rgb[0], rgb[1], rgb[2], bright, spd);
  };

  const liveRgb: [number, number, number] =
    runtime.music_rhythm_running && rhythmTelemetry
      ? rhythmTelemetry.rgb
      : runtime.ambilight_running && ambilightTelemetry
      ? ambilightTelemetry.rgb
      : selectedRgb;
  const liveHex = rgbToHex(liveRgb);

  return (
    <div className="space-y-4">
      <div className="pb-1">
        <h2 className="text-[24px] font-semibold text-white tracking-tight">氛围灯</h2>
        <p className="text-[12px] text-white/55 mt-0.5">
          切换音箱内置灯光效果，或按需开启电脑音乐律动与屏幕光同步。
        </p>
      </div>

      {/* Built-in Hardware Modes */}
      <SectionTitle>灯光模式</SectionTitle>
      <div className="win-card p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {(cap?.modes ?? []).map((m) => {
            const selected =
              !runtime.music_rhythm_running &&
              !runtime.ambilight_running &&
              activeModeId === m.id;
            return (
              <button
                key={m.id}
                onClick={() => {
                  const saved = snapshot?.lighting.modes.find((s) => s.mode_id === m.id);
                  if (m.supports_color && saved) setSelectedRgb(saved.rgb);
                  if (m.supports_brightness && saved && saved.brightness <= 100)
                    setBrightness(saved.brightness);
                  if (m.supports_speed && saved && saved.speed <= 10) setSpeed(saved.speed);
                  applyMode(m.id);
                }}
                className={`px-3.5 py-1.5 rounded-[4px] text-[13px] border transition ${
                  selected
                    ? "bg-[#60cdff] text-black font-semibold border-[#60cdff]"
                    : "bg-white/[0.04] text-white/80 border-white/[0.08] hover:bg-white/[0.08]"
                }`}
              >
                {SHORT_MODE_LABELS[m.id] ?? m.label}
              </button>
            );
          })}
        </div>

        {/* Color & Brightness/Speed */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-white/[0.07]">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-white/80">灯光颜色</span>
              <span className="text-[12px] font-mono text-white/55">{rgbToHex(selectedRgb)}</span>
            </div>
            <div className="flex items-center gap-2.5">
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
                className="w-10 h-8 rounded-[4px] bg-transparent border border-white/15 cursor-pointer"
              />
              <div className="flex flex-wrap gap-1.5">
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
                      className="w-7 h-7 rounded-[4px] border border-white/20 hover:scale-105 transition"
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
              <div className="flex justify-between text-[13px] mb-1">
                <span className="text-white/80">亮度</span>
                <span className="text-white/55 tabular-nums">{brightness}%</span>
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
                className="win-slider w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-[13px] mb-1">
                <span className="text-white/80">变化速度</span>
                <span className="text-white/55 tabular-nums">{speed} / 10</span>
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
                className="win-slider w-full"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic PC Sync Modes (SettingsExpander style) */}
      <SectionTitle>电脑动态灯光（需保持软件运行）</SectionTitle>
      <div className="space-y-1.5">
        {/* Music Rhythm */}
        <div className="win-card overflow-hidden">
          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <Music className="w-4 h-4 text-white/80" />
              <div>
                <div className="text-[14px] text-white">音乐律动</div>
                <div className="text-[12px] text-white/55">
                  灯光随电脑播放的音乐和声音节奏实时变化
                </div>
              </div>
            </div>
            <WinToggle
              checked={toggles.music_rhythm}
              onChange={(v) => onToggleFeature({ music_rhythm: v })}
              ariaLabel="音乐律动"
            />
          </div>

          {toggles.music_rhythm && (
            <div className="px-4 pb-4 pt-3 border-t border-white/[0.06] bg-black/15 space-y-3">
              <div className="h-16 rounded-[6px] bg-[#1c1c1c] border border-white/[0.06] px-3 py-2 flex items-end gap-1">
                {(rhythmTelemetry?.bands ?? Array(16).fill(0.05)).map((val, i) => (
                  <div
                    key={i}
                    className="flex-1 rounded-t-[2px] transition-all duration-75"
                    style={{
                      height: `${Math.max(5, Math.round(val * 100))}%`,
                      backgroundColor: runtime.music_rhythm_running ? liveHex : "rgba(255,255,255,0.15)",
                    }}
                  />
                ))}
              </div>
              <div className="text-[12px] text-white/50 truncate">
                {rhythmTelemetry?.status ?? "正在连接系统音频..."}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-white/70 shrink-0">配色</span>
                  <select
                    value={rhythmConfig.palette}
                    onChange={(e) =>
                      onUpdateRhythmConfig({
                        ...rhythmConfig,
                        palette: e.target.value as MusicRhythmConfig["palette"],
                      })
                    }
                    className="win-input flex-1 px-2.5 py-1"
                  >
                    <option value="cyber">霓虹</option>
                    <option value="vinyl">暖金</option>
                    <option value="aurora">极光</option>
                    <option value="ember">火焰</option>
                  </select>
                </div>
                <div>
                  <div className="flex justify-between text-[12px] text-white/70 mb-1">
                    <span>灵敏度</span>
                    <span className="tabular-nums">{rhythmConfig.sensitivity.toFixed(1)}x</span>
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
                    className="win-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[12px] text-white/70 mb-1">
                    <span>刷新率</span>
                    <span className="tabular-nums">{Math.min(22, rhythmConfig.fps)} FPS</span>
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
                    className="win-slider w-full"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Screen Ambilight */}
        <div className="win-card overflow-hidden">
          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <Monitor className="w-4 h-4 text-white/80" />
              <div>
                <div className="text-[14px] text-white">屏幕光同步</div>
                <div className="text-[12px] text-white/55">
                  灯光跟随屏幕画面主色调同步变化，适合观影与游戏
                </div>
              </div>
            </div>
            <WinToggle
              checked={toggles.ambilight}
              onChange={(v) => onToggleFeature({ ambilight: v })}
              ariaLabel="屏幕光同步"
            />
          </div>

          {toggles.ambilight && (
            <div className="px-4 pb-4 pt-3 border-t border-white/[0.06] bg-black/15 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] text-white/60">
                  当前拾取颜色：{ambilightTelemetry ? rgbToHex(ambilightTelemetry.rgb) : "--"}
                </span>
                <span
                  className="w-6 h-6 rounded-[4px] border border-white/20"
                  style={{
                    backgroundColor: ambilightTelemetry ? rgbToHex(ambilightTelemetry.rgb) : "#333",
                  }}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-white/70 shrink-0">区域</span>
                  <select
                    value={ambilightConfig.region}
                    onChange={(e) =>
                      onUpdateAmbilightConfig({
                        ...ambilightConfig,
                        region: e.target.value as AmbilightConfig["region"],
                      })
                    }
                    className="win-input flex-1 px-2.5 py-1"
                  >
                    <option value="edges">屏幕边缘</option>
                    <option value="bottom">底部区域</option>
                    <option value="full">全屏</option>
                  </select>
                </div>
                <div>
                  <div className="flex justify-between text-[12px] text-white/70 mb-1">
                    <span>色彩饱和度</span>
                    <span className="tabular-nums">{ambilightConfig.saturation_boost.toFixed(2)}x</span>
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
                    className="win-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[12px] text-white/70 mb-1">
                    <span>过渡平滑</span>
                    <span className="tabular-nums">{Math.round(ambilightConfig.smoothing * 100)}%</span>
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
                    className="win-slider w-full"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
