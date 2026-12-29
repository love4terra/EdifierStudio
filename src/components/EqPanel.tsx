import React, { useMemo, useState } from "react";
import { Download, Plus, RotateCcw, Save, Trash2, Upload } from "lucide-react";
import type { DeviceSnapshot, EqBand, SavedEqPreset } from "../types/edifier";

interface EqPanelProps {
  snapshot: DeviceSnapshot | null;
  presets: SavedEqPreset[];
  onSetEqMode: (modeId: number) => void;
  onSetEqBand: (index: number, freqHz: number, gainDb: number) => void;
  onApplyPreset: (bands: EqBand[]) => void;
  onSavePresets: (presets: SavedEqPreset[]) => void;
}

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz % 1000 === 0 ? 0 : 1)}k` : `${hz}`;
}

export const EqPanel: React.FC<EqPanelProps> = ({
  snapshot,
  presets,
  onSetEqMode,
  onSetEqBand,
  onApplyPreset,
  onSavePresets,
}) => {
  const [newName, setNewName] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  const bands: EqBand[] = snapshot?.eq_bands ?? [
    { index: 0, freq_hz: 62, gain_db: 0 },
    { index: 1, freq_hz: 250, gain_db: 0 },
    { index: 2, freq_hz: 1000, gain_db: 0 },
    { index: 3, freq_hz: 4000, gain_db: 0 },
    { index: 4, freq_hz: 8000, gain_db: 0 },
    { index: 5, freq_hz: 16000, gain_db: 0 },
  ];

  const eqCap = snapshot?.profile.capabilities.eq;
  const minGain = eqCap?.min_gain_db ?? -6;
  const maxGain = eqCap?.max_gain_db ?? 6;
  const minFreq = eqCap?.min_freq_hz ?? 40;
  const maxFreq = eqCap?.max_freq_hz ?? 18000;
  const customFreq = eqCap?.custom_frequency ?? true;

  // Build smooth SVG frequency response curve (20Hz -> 20kHz log scale)
  const curvePath = useMemo(() => {
    const W = 720;
    const H = 180;
    const samples = 120;
    const logMin = Math.log10(20);
    const logMax = Math.log10(20000);

    const pts: string[] = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const freq = Math.pow(10, logMin + t * (logMax - logMin));
      let totalDb = 0;
      for (const b of bands) {
        const octaves = Math.log2(freq / Math.max(20, b.freq_hz));
        // Approximate bell response with Q ~ 1.4
        totalDb += b.gain_db * Math.exp(-(octaves * octaves) / 0.55);
      }
      const clamped = Math.max(minGain - 2, Math.min(maxGain + 2, totalDb));
      const x = t * W;
      const y = H / 2 - (clamped / (maxGain + 2)) * (H * 0.42);
      pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts.join(" ");
  }, [bands, minGain, maxGain]);

  const handleSaveCurrent = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const next: SavedEqPreset[] = [
      ...presets,
      {
        id: `custom_${Date.now()}`,
        name: trimmed,
        description: `自定义硬件 EQ (${bands.map((b) => `${formatFreq(b.freq_hz)}:${b.gain_db >= 0 ? "+" : ""}${b.gain_db}`).join(" / ")})`,
        builtin: false,
        bands: bands.map((b) => ({ ...b })),
      },
    ];
    onSavePresets(next);
    setNewName("");
  };

  const handleDeletePreset = (id: string) => {
    onSavePresets(presets.filter((p) => p.id !== id));
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(presets, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "edifier_studio_eq_presets.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) throw new Error("JSON 顶层必须是预设数组");
        const merged = [...presets];
        for (const item of parsed) {
          if (item && item.name && Array.isArray(item.bands)) {
            merged.push({
              id: `import_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: String(item.name),
              description: String(item.description ?? "导入预设"),
              builtin: false,
              bands: item.bands,
            });
          }
        }
        onSavePresets(merged);
        setImportError(null);
      } catch (err) {
        setImportError(`导入失败: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5">
      {/* Header & Mode Selector */}
      <div className="studio-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-lg font-semibold text-zinc-100">音箱硬件 6 段均衡器</h2>
            <span className="px-2 py-0.5 text-[10px] rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              直写芯片 · 关软件/连手机蓝牙均持续生效
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            {customFreq
              ? "已解锁 R20 隐藏半参数能力：不仅可调 ±6 dB 增益，每个频段均可自定义中心频率 (40Hz–18kHz)！"
              : "调整音箱内置 DSP 均衡曲线。"}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(eqCap?.presets ?? [
            { id: 0, key: "music", label: "音乐", description: "" },
            { id: 1, key: "game", label: "游戏", description: "" },
            { id: 2, key: "movie", label: "电影", description: "" },
            { id: 3, key: "diy", label: "DIY 自定义", description: "" },
          ]).map((m) => {
            const active = snapshot?.eq_mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => onSetEqMode(m.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition ${
                  active
                    ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                    : "bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:bg-white/[0.07]"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Frequency Response SVG + 6-Band Custom-Freq Sliders */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-medium text-zinc-300">实时硬件频响预览（20 Hz – 20 kHz）</span>
          <button
            onClick={() =>
              onApplyPreset(
                (eqCap?.default_freqs_hz ?? [62, 250, 1000, 4000, 8000, 16000]).map((f, idx) => ({
                  index: idx,
                  freq_hz: f,
                  gain_db: 0,
                }))
              )
            }
            className="text-xs text-zinc-400 hover:text-amber-300 flex items-center gap-1 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            一键归零平直
          </button>
        </div>

        {/* SVG Graph */}
        <div className="w-full rounded-xl bg-[#090b10] border border-white/[0.06] p-3 mb-5">
          <svg viewBox="0 0 720 180" className="w-full h-44 overflow-visible">
            {/* Horizontal dB Grid */}
            {[-6, -3, 0, 3, 6].map((db) => {
              const y = 90 - (db / (maxGain + 2)) * (180 * 0.42);
              return (
                <g key={db}>
                  <line
                    x1={0}
                    y1={y}
                    x2={720}
                    y2={y}
                    stroke={db === 0 ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.06)"}
                    strokeDasharray={db === 0 ? "" : "3 4"}
                  />
                  <text x={4} y={y - 3} fill="#71717a" fontSize="9" fontFamily="monospace">
                    {db > 0 ? `+${db}` : db} dB
                  </text>
                </g>
              );
            })}

            {/* Vertical Freq Markers */}
            {[50, 100, 250, 500, 1000, 2000, 4000, 8000, 16000].map((hz) => {
              const x = ((Math.log10(hz) - Math.log10(20)) / (Math.log10(20000) - Math.log10(20))) * 720;
              return (
                <g key={hz}>
                  <line x1={x} y1={0} x2={x} y2={180} stroke="rgba(255,255,255,0.05)" />
                  <text x={x + 2} y={175} fill="#52525b" fontSize="9" fontFamily="monospace">
                    {formatFreq(hz)}
                  </text>
                </g>
              );
            })}

            {/* Curve Fill & Stroke */}
            <defs>
              <linearGradient id="eqGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="50%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#fb7185" />
              </linearGradient>
            </defs>
            <path d={curvePath} fill="none" stroke="url(#eqGrad)" strokeWidth="2.5" strokeLinecap="round" />

            {/* Band Nodes */}
            {bands.map((b) => {
              const x =
                ((Math.log10(Math.max(20, b.freq_hz)) - Math.log10(20)) /
                  (Math.log10(20000) - Math.log10(20))) *
                720;
              const y = 90 - (b.gain_db / (maxGain + 2)) * (180 * 0.42);
              return (
                <g key={b.index}>
                  <circle cx={x} cy={y} r={5.5} fill="#0b0d12" stroke="#f59e0b" strokeWidth={2.2} />
                  <text
                    x={x}
                    y={y - 10}
                    textAnchor="middle"
                    fill="#fcd34d"
                    fontSize="9"
                    fontFamily="monospace"
                  >
                    {formatFreq(b.freq_hz)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* 6 Band Control Columns */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {bands.map((band) => (
            <div
              key={band.index}
              className="rounded-xl bg-white/[0.025] border border-white/[0.06] p-3 flex flex-col items-center gap-2.5"
            >
              <span className="text-[10px] text-zinc-500 font-mono">BAND {band.index + 1}</span>
              <div className="text-sm font-bold font-mono text-amber-300">
                {band.gain_db > 0 ? `+${band.gain_db}` : band.gain_db} dB
              </div>

              <input
                type="range"
                min={minGain}
                max={maxGain}
                step={1}
                value={band.gain_db}
                onChange={(e) => onSetEqBand(band.index, band.freq_hz, Number(e.target.value))}
                className="w-full cursor-pointer"
              />

              {customFreq ? (
                <div className="w-full">
                  <label className="block text-[10px] text-zinc-500 mb-1 text-center">中心频点 (Hz)</label>
                  <input
                    type="number"
                    min={minFreq}
                    max={maxFreq}
                    value={band.freq_hz}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val >= minFreq && val <= maxFreq) {
                        onSetEqBand(band.index, val, band.gain_db);
                      }
                    }}
                    className="w-full px-2 py-1 rounded-lg bg-[#0b0d12] border border-white/[0.1] text-center text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              ) : (
                <span className="text-xs font-mono text-zinc-400">{formatFreq(band.freq_hz)} Hz</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Built-in R20 Acoustic Presets & Unlimited Local Library */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-medium text-zinc-200">硬件声学预设库（无数量限制 · 无需登录）</h3>
            <p className="text-[11px] text-zinc-500">内置多套针对 R20 物理特性的硬件补偿预设，支持一键写入与 JSON 分享</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportJson}
              className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-300 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              导出 JSON
            </button>
            <label className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-300 flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              导入 JSON
              <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
            </label>
          </div>
        </div>

        {importError && <p className="text-xs text-rose-400 mb-3">{importError}</p>}

        {/* Save Current Curve */}
        <div className="flex gap-2 mb-4">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="输入名称保存当前 6 段硬件曲线..."
            className="flex-1 px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/[0.08] text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-400/60"
          />
          <button
            onClick={handleSaveCurrent}
            className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-xs font-medium text-amber-200 flex items-center gap-1.5 transition"
          >
            <Save className="w-3.5 h-3.5" />
            保存预设
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {presets.map((p) => (
            <div
              key={p.id}
              className="rounded-xl p-3.5 bg-white/[0.025] border border-white/[0.06] flex items-start justify-between gap-3 hover:border-amber-400/30 transition"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-medium text-zinc-100 truncate">{p.name}</span>
                  {p.builtin && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                      内置推荐
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-500 leading-relaxed mb-2">{p.description}</p>
                <div className="flex flex-wrap gap-1.5 font-mono text-[10px] text-zinc-400">
                  {p.bands.map((b) => (
                    <span key={b.index} className="px-1.5 py-0.5 rounded bg-black/40">
                      {formatFreq(b.freq_hz)}:{b.gain_db > 0 ? `+${b.gain_db}` : b.gain_db}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5 shrink-0">
                <button
                  onClick={() => onApplyPreset(p.bands)}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold flex items-center gap-1 transition"
                >
                  <Plus className="w-3 h-3" />
                  写入
                </button>
                {!p.builtin && (
                  <button
                    onClick={() => handleDeletePreset(p.id)}
                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 text-zinc-500 hover:text-rose-300 flex items-center justify-center transition"
                    title="删除预设"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
