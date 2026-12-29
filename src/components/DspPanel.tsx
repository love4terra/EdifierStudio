import React, { useState } from "react";
import {
  Activity,
  CheckCircle2,
  Code2,
  Download,
  Link2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type {
  ApoStatus,
  DspConfig,
  FeatureToggles,
  LoudnessConfig,
  LoudnessTelemetry,
  PeqFilter,
  ServiceRuntimeStatus,
} from "../types/edifier";

interface DspPanelProps {
  toggles: FeatureToggles;
  runtime: ServiceRuntimeStatus;
  apoStatus: ApoStatus | null;
  dsp: DspConfig;
  loudness: LoudnessConfig;
  loudnessTelemetry: LoudnessTelemetry | null;
  renderedPreview: string;
  onToggleFeature: (patch: Partial<FeatureToggles>) => void;
  onRefreshApo: () => void;
  onHookApo: () => void;
  onDownloadApo: () => void;
  onUpdateDsp: (next: DspConfig) => void;
  onUpdateLoudness: (next: LoudnessConfig) => void;
}

export const DspPanel: React.FC<DspPanelProps> = ({
  toggles,
  runtime,
  apoStatus,
  dsp,
  loudness,
  loudnessTelemetry,
  renderedPreview,
  onToggleFeature,
  onRefreshApo,
  onHookApo,
  onDownloadApo,
  onUpdateDsp,
  onUpdateLoudness,
}) => {
  const [showPreview, setShowPreview] = useState(false);

  const addPeqBand = () => {
    const next: PeqFilter = {
      id: `peq_${Date.now()}`,
      enabled: true,
      filter_type: "PK",
      freq_hz: 1000,
      gain_db: 0,
      q: 1.41,
    };
    onUpdateDsp({ ...dsp, peq_bands: [...dsp.peq_bands, next] });
  };

  const updatePeqBand = (id: string, patch: Partial<PeqFilter>) => {
    onUpdateDsp({
      ...dsp,
      peq_bands: dsp.peq_bands.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    });
  };

  const removePeqBand = (id: string) => {
    onUpdateDsp({
      ...dsp,
      peq_bands: dsp.peq_bands.filter((b) => b.id !== id),
    });
  };

  return (
    <div className="space-y-5">
      {/* Master DSP Switch & Equalizer APO Bridge Card */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Activity className="w-4 h-4 text-cyan-400" />
              <h2 className="text-lg font-semibold text-zinc-100">旗舰 PC 系统级声学 DSP</h2>
              <span className="px-2 py-0.5 text-[10px] rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                写入 Windows 音频服务 · 关闭本软件依然生效
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              对标 KEF Connect / Genelec GLM / Creative Acoustic Engine。可随时一键关闭（直通 Bypass）。
            </p>
          </div>

          <button
            onClick={() => onToggleFeature({ pc_dsp_enabled: !toggles.pc_dsp_enabled })}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition ${
              toggles.pc_dsp_enabled
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                : "bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            总开关：{toggles.pc_dsp_enabled ? "已开启" : "已关闭 (直通)"}
          </button>
        </div>

        {/* Equalizer APO Health & One-Click Bridge */}
        <div className="rounded-xl bg-[#090b10] border border-white/[0.06] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            {apoStatus?.installed && apoStatus.hooked && apoStatus.writable ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="text-xs font-medium text-zinc-200">
                Equalizer APO 底层引擎状态：
                <span
                  className={
                    apoStatus?.installed && apoStatus.hooked && apoStatus.writable
                      ? "text-emerald-400 ml-1"
                      : "text-amber-300 ml-1"
                  }
                >
                  {apoStatus?.installed
                    ? apoStatus.hooked && apoStatus.writable
                      ? `已挂载就绪 (${apoStatus.active_filter_count} 个滤波器生效中)`
                      : "已安装 · 等待一键挂载授权"
                    : "未安装（可选下载，仅约 3 MB）"}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {apoStatus?.message ?? "正在检查 Equalizer APO 状态..."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!apoStatus?.installed && (
              <button
                onClick={onDownloadApo}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                下载官方 Equalizer APO
              </button>
            )}
            {apoStatus?.installed && (!apoStatus.hooked || !apoStatus.writable) && (
              <button
                onClick={onHookApo}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Link2 className="w-3.5 h-3.5" />
                一键挂载并授权目录
              </button>
            )}
            <button
              onClick={onRefreshApo}
              className="p-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-200 transition"
              title="刷新状态"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 1. R20 Desktop & Wall Boundary Acoustic Wizard */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              桌面与贴墙声学补偿向导（对标 KEF Connect / Genelec GLM）
            </h3>
            <p className="text-[11px] text-zinc-400">
              针对 2.75 英寸近场桌面音箱消除 115Hz 贴墙低频堆积、185Hz 桌面反射轰鸣（SBIR），并保护小单元振膜防拍边失真。
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={dsp.desktop_correction.enabled}
              onChange={(e) =>
                onUpdateDsp({
                  ...dsp,
                  desktop_correction: { ...dsp.desktop_correction, enabled: e.target.checked },
                })
              }
              className="accent-amber-500 w-4 h-4"
            />
            启用声学补偿
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-2">音箱距后墙距离</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: "close", label: "紧贴 <15cm" },
                { id: "medium", label: "适中 15-40" },
                { id: "far", label: "远离 >40cm" },
              ].map((o) => (
                <button
                  key={o.id}
                  onClick={() =>
                    onUpdateDsp({
                      ...dsp,
                      desktop_correction: {
                        ...dsp.desktop_correction,
                        wall_distance: o.id as DspConfig["desktop_correction"]["wall_distance"],
                      },
                    })
                  }
                  className={`py-2 px-2 rounded-lg text-[11px] border transition ${
                    dsp.desktop_correction.wall_distance === o.id
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                      : "bg-white/[0.03] border-white/[0.06] text-zinc-400"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-2">桌面摆放姿态</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: "flat_desk", label: "直放桌面" },
                { id: "angled_stand", label: "仰角增高垫" },
                { id: "isolated_tall", label: "高支架悬空" },
              ].map((o) => (
                <button
                  key={o.id}
                  onClick={() =>
                    onUpdateDsp({
                      ...dsp,
                      desktop_correction: {
                        ...dsp.desktop_correction,
                        desk_placement: o.id as DspConfig["desktop_correction"]["desk_placement"],
                      },
                    })
                  }
                  className={`py-2 px-2 rounded-lg text-[11px] border transition ${
                    dsp.desktop_correction.desk_placement === o.id
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                      : "bg-white/[0.03] border-white/[0.06] text-zinc-400"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-2">桌面反射材质</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: "wood", label: "木质桌面" },
                { id: "glass_metal", label: "玻璃/金属" },
                { id: "desk_mat", label: "大号桌垫" },
              ].map((o) => (
                <button
                  key={o.id}
                  onClick={() =>
                    onUpdateDsp({
                      ...dsp,
                      desktop_correction: {
                        ...dsp.desktop_correction,
                        desk_material: o.id as DspConfig["desktop_correction"]["desk_material"],
                      },
                    })
                  }
                  className={`py-2 px-2 rounded-lg text-[11px] border transition ${
                    dsp.desktop_correction.desk_material === o.id
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                      : "bg-white/[0.03] border-white/[0.06] text-zinc-400"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* High-Pass Protection Slider */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/[0.06]">
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={dsp.desktop_correction.highpass_protection}
              onChange={(e) =>
                onUpdateDsp({
                  ...dsp,
                  desktop_correction: {
                    ...dsp.desktop_correction,
                    highpass_protection: e.target.checked,
                  },
                })
              }
              className="accent-cyan-400 w-4 h-4"
            />
            2.75" 小单元防拍边低切保护（过滤低于物理下潜的无效超低频，大音量人声更干净）
          </label>
          <div className="flex items-center gap-3 w-56">
            <input
              type="range"
              min={50}
              max={100}
              step={1}
              value={dsp.desktop_correction.highpass_hz}
              onChange={(e) =>
                onUpdateDsp({
                  ...dsp,
                  desktop_correction: {
                    ...dsp.desktop_correction,
                    highpass_hz: Number(e.target.value),
                  },
                })
              }
              className="w-full"
            />
            <span className="text-xs font-mono text-cyan-300 w-14 text-right">
              {dsp.desktop_correction.highpass_hz} Hz
            </span>
          </div>
        </div>
      </div>

      {/* 2. Flagship Enhancements & Dynamic Loudness */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Acoustic Enhancement Suite */}
        <div className="studio-card rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-zinc-100">旗舰声学增强引擎</h3>

          {/* Virtual Bass */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-zinc-200">心理声学虚拟低音（谐波低频增厚）</div>
                <div className="text-[11px] text-zinc-500">强化 96Hz/165Hz 谐波厚度，不拍边却更有低音氛围</div>
              </div>
              <input
                type="checkbox"
                checked={dsp.virtual_bass}
                onChange={(e) => onUpdateDsp({ ...dsp, virtual_bass: e.target.checked })}
                className="accent-amber-500 w-4 h-4"
              />
            </div>
            {dsp.virtual_bass && (
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={dsp.virtual_bass_amount}
                  onChange={(e) =>
                    onUpdateDsp({ ...dsp, virtual_bass_amount: Number(e.target.value) })
                  }
                  className="w-full"
                />
                <span className="text-xs font-mono text-amber-300 w-12 text-right">
                  {Math.round(dsp.virtual_bass_amount * 100)}%
                </span>
              </div>
            )}
          </div>

          {/* Stereo Widener */}
          <div className="space-y-2 pt-3 border-t border-white/[0.06]">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-zinc-200">近场立体声声场展宽（M/S 矩阵）</div>
                <div className="text-[11px] text-zinc-500">拓宽紧凑小桌面的声像宽度与空间包裹感</div>
              </div>
              <input
                type="checkbox"
                checked={dsp.stereo_widener}
                onChange={(e) => onUpdateDsp({ ...dsp, stereo_widener: e.target.checked })}
                className="accent-amber-500 w-4 h-4"
              />
            </div>
            {dsp.stereo_widener && (
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={dsp.stereo_width}
                  onChange={(e) => onUpdateDsp({ ...dsp, stereo_width: Number(e.target.value) })}
                  className="w-full"
                />
                <span className="text-xs font-mono text-cyan-300 w-12 text-right">
                  {Math.round(dsp.stereo_width * 100)}%
                </span>
              </div>
            )}
          </div>

          {/* Vocal Clarity & Late-Night Mode */}
          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/[0.06]">
            <button
              onClick={() => onUpdateDsp({ ...dsp, vocal_clarity: !dsp.vocal_clarity })}
              className={`p-3 rounded-xl border text-left transition ${
                dsp.vocal_clarity
                  ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-200"
                  : "bg-white/[0.03] border-white/[0.06] text-zinc-400"
              }`}
            >
              <div className="text-xs font-medium">人声清晰 (Dialog+)</div>
              <div className="text-[10px] text-zinc-500 mt-0.5">网课/会议/播客对白提亮</div>
            </button>
            <button
              onClick={() => onUpdateDsp({ ...dsp, late_night_mode: !dsp.late_night_mode })}
              className={`p-3 rounded-xl border text-left transition ${
                dsp.late_night_mode
                  ? "bg-violet-500/15 border-violet-400/40 text-violet-200"
                  : "bg-white/[0.03] border-white/[0.06] text-zinc-400"
              }`}
            >
              <div className="text-xs font-medium">深夜柔和观影</div>
              <div className="text-[10px] text-zinc-500 mt-0.5">防扰民低切 + 柔和齿音</div>
            </button>
          </div>
        </div>

        {/* Dynamic Loudness (Independent Core Audio Volume Watcher) */}
        <div className="studio-card rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <h3 className="text-sm font-semibold text-zinc-100">动态等响度补偿（Core Audio 监听）</h3>
              <button
                onClick={() =>
                  onToggleFeature({
                    dynamic_loudness: !toggles.dynamic_loudness,
                    pc_dsp_enabled: !toggles.dynamic_loudness ? true : toggles.pc_dsp_enabled,
                  })
                }
                className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                  toggles.dynamic_loudness
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                    : "bg-zinc-800 border-zinc-700 text-zinc-400"
                }`}
              >
                {toggles.dynamic_loudness ? "监听中 · 点击关闭" : "已关闭（0% 占用）"}
              </button>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed mb-4">
              仅在主动开启时监听 Windows 系统主音量：小音量下自动依据 ISO-226 曲线补足低频与空气感，调大音量自动回归平直。关闭即停止监听线程。
            </p>

            <div className="rounded-xl bg-[#090b10] border border-white/[0.06] p-3.5 mb-4 grid grid-cols-3 gap-2 text-center font-mono">
              <div>
                <div className="text-[10px] text-zinc-500">系统音量</div>
                <div className="text-sm text-zinc-100 mt-0.5">
                  {runtime.dynamic_loudness_running && loudnessTelemetry
                    ? `${loudnessTelemetry.volume_percent}%`
                    : "--"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500">动态低频补偿</div>
                <div className="text-sm text-amber-300 mt-0.5">
                  {runtime.dynamic_loudness_running && loudnessTelemetry
                    ? `+${loudnessTelemetry.bass_boost_db.toFixed(1)} dB`
                    : "0.0 dB"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500">动态高频补偿</div>
                <div className="text-sm text-cyan-300 mt-0.5">
                  {runtime.dynamic_loudness_running && loudnessTelemetry
                    ? `+${loudnessTelemetry.treble_boost_db.toFixed(1)} dB`
                    : "0.0 dB"}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                  <span>补偿强度</span>
                  <span className="font-mono">{Math.round(loudness.strength * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={loudness.strength}
                  onChange={(e) => onUpdateLoudness({ ...loudness, strength: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                  <span>平直基准音量（高于此音量不补偿）</span>
                  <span className="font-mono">{Math.round(loudness.reference_volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={1.0}
                  step={0.05}
                  value={loudness.reference_volume}
                  onChange={(e) =>
                    onUpdateLoudness({ ...loudness, reference_volume: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Unlimited Parametric EQ (PEQ) Editor */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">无限段发烧参数均衡器（PEQ）</h3>
            <p className="text-[11px] text-zinc-500">
              自由添加任意数量滤波器（Peaking / Low Shelf / High Shelf / High-Pass / Low-Pass），支持自动防削波前级衰减。
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={dsp.peq_enabled}
                onChange={(e) => onUpdateDsp({ ...dsp, peq_enabled: e.target.checked })}
                className="accent-amber-500 w-4 h-4"
              />
              启用 PEQ
            </label>
            <button
              onClick={addPeqBand}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-xs text-amber-200 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              添加频段
            </button>
            <button
              onClick={() => setShowPreview(!showPreview)}
              className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-300 flex items-center gap-1"
            >
              <Code2 className="w-3.5 h-3.5" />
              {showPreview ? "隐藏配置" : "预览生成配置"}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {dsp.peq_bands.map((b) => (
            <div
              key={b.id}
              className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-white/[0.025] border border-white/[0.06] text-xs"
            >
              <div className="col-span-1 flex justify-center">
                <input
                  type="checkbox"
                  checked={b.enabled}
                  onChange={(e) => updatePeqBand(b.id, { enabled: e.target.checked })}
                  className="accent-amber-500"
                />
              </div>
              <div className="col-span-2">
                <select
                  value={b.filter_type}
                  onChange={(e) =>
                    updatePeqBand(b.id, { filter_type: e.target.value as PeqFilter["filter_type"] })
                  }
                  className="w-full px-2 py-1 rounded-lg bg-[#0b0d12] border border-white/10 text-zinc-200 font-mono"
                >
                  <option value="PK">PK 峰值</option>
                  <option value="LSC">LSC 低架</option>
                  <option value="HSC">HSC 高架</option>
                  <option value="HPQ">HPQ 高通</option>
                  <option value="LPQ">LPQ 低通</option>
                </select>
              </div>
              <div className="col-span-3 flex items-center gap-1.5">
                <span className="text-zinc-500 text-[11px]">Hz</span>
                <input
                  type="number"
                  min={20}
                  max={20000}
                  value={b.freq_hz}
                  onChange={(e) => updatePeqBand(b.id, { freq_hz: Number(e.target.value) })}
                  className="w-full px-2 py-1 rounded-lg bg-[#0b0d12] border border-white/10 font-mono text-cyan-300"
                />
              </div>
              <div className="col-span-3 flex items-center gap-1.5">
                <span className="text-zinc-500 text-[11px]">dB</span>
                <input
                  type="number"
                  min={-15}
                  max={15}
                  step={0.5}
                  disabled={b.filter_type === "HPQ" || b.filter_type === "LPQ"}
                  value={b.gain_db}
                  onChange={(e) => updatePeqBand(b.id, { gain_db: Number(e.target.value) })}
                  className="w-full px-2 py-1 rounded-lg bg-[#0b0d12] border border-white/10 font-mono text-amber-300 disabled:opacity-40"
                />
              </div>
              <div className="col-span-2 flex items-center gap-1.5">
                <span className="text-zinc-500 text-[11px]">Q</span>
                <input
                  type="number"
                  min={0.2}
                  max={12}
                  step={0.1}
                  value={b.q}
                  onChange={(e) => updatePeqBand(b.id, { q: Number(e.target.value) })}
                  className="w-full px-2 py-1 rounded-lg bg-[#0b0d12] border border-white/10 font-mono text-zinc-200"
                />
              </div>
              <div className="col-span-1 flex justify-end">
                <button
                  onClick={() => removePeqBand(b.id)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {showPreview && (
          <pre className="mt-4 p-4 rounded-xl bg-[#07090d] border border-white/[0.08] text-[11px] font-mono text-emerald-300/90 overflow-x-auto max-h-60">
            {renderedPreview}
          </pre>
        )}
      </div>
    </div>
  );
};
