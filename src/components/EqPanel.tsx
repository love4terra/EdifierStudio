import React, { useMemo, useState } from "react";
import { Download, RotateCcw, Save, Trash2, Upload } from "lucide-react";
import type { DeviceSnapshot, EqBand, SavedEqPreset } from "../types/edifier";
import { SectionTitle, WinInfoBar } from "./WinUI";

interface EqPanelProps {
  snapshot: DeviceSnapshot | null;
  presets: SavedEqPreset[];
  pcDspEnabled: boolean;
  hardwareEqIsFlat: boolean;
  onSetEqMode: (modeId: number) => void;
  onSetEqBand: (index: number, freqHz: number, gainDb: number) => void;
  onApplyPreset: (bands: EqBand[]) => void;
  onSavePresets: (presets: SavedEqPreset[]) => void;
  onFlattenHardwareEq: () => void;
}

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz % 1000 === 0 ? 0 : 1)}k` : `${hz}`;
}

export const EqPanel: React.FC<EqPanelProps> = ({
  snapshot,
  presets,
  pcDspEnabled,
  hardwareEqIsFlat,
  onSetEqMode,
  onSetEqBand,
  onApplyPreset,
  onSavePresets,
  onFlattenHardwareEq,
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

  const curvePath = useMemo(() => {
    const W = 720;
    const H = 160;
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
        totalDb += b.gain_db * Math.exp(-(octaves * octaves) / 0.55);
      }
      const clamped = Math.max(minGain - 2, Math.min(maxGain + 2, totalDb));
      const x = t * W;
      const y = H / 2 - (clamped / (maxGain + 2)) * (H * 0.4);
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
        description: bands
          .map((b) => `${formatFreq(b.freq_hz)}Hz ${b.gain_db >= 0 ? "+" : ""}${b.gain_db}dB`)
          .join(" · "),
        builtin: false,
        bands: bands.map((b) => ({ ...b })),
      },
    ];
    onSavePresets(next);
    setNewName("");
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(presets, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "edifier_eq_presets.json";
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
        if (!Array.isArray(parsed)) throw new Error("文件格式不正确");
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
        setImportError(`导入失败：${err instanceof Error ? err.message : String(err)}`);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-1">
        <div>
          <h2 className="text-[24px] font-semibold text-white tracking-tight">音箱均衡器</h2>
          <p className="text-[12px] text-white/55 mt-0.5">
            直接保存在音箱内部，关闭软件或切换蓝牙后依然生效。
          </p>
        </div>

        {/* Mode Segmented Control */}
        <div className="inline-flex rounded-[4px] bg-black/25 p-0.5 border border-white/[0.08]">
          {(
            eqCap?.presets ?? [
              { id: 0, key: "music", label: "音乐", description: "" },
              { id: 1, key: "game", label: "游戏", description: "" },
              { id: 2, key: "movie", label: "电影", description: "" },
              { id: 3, key: "diy", label: "自定义", description: "" },
            ]
          ).map((m) => {
            const active = snapshot?.eq_mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => onSetEqMode(m.id)}
                className={`px-3.5 py-1 rounded-[3px] text-[13px] transition ${
                  active
                    ? "bg-[#60cdff] text-black font-semibold"
                    : "text-white/75 hover:text-white"
                }`}
              >
                {m.label === "DIY 自定义" ? "自定义" : m.label}
              </button>
            );
          })}
        </div>
      </div>

      {pcDspEnabled && !hardwareEqIsFlat && (
        <WinInfoBar
          severity="warning"
          title="与电脑音效增强叠加中"
          message="如果已开启「电脑音效增强」，建议将音箱均衡器归零平直，只保留一套调节。"
          action={
            <button onClick={onFlattenHardwareEq} className="win-button px-3 py-1 text-[12px]">
              一键归零
            </button>
          }
        />
      )}

      {/* Frequency Response Curve + 6 Bands */}
      <div className="win-card p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[13px] text-white/80">6 段频率曲线</span>
          <button
            onClick={onFlattenHardwareEq}
            className="win-button px-2.5 py-1 text-[12px] flex items-center gap-1.5"
          >
            <RotateCcw className="w-3 h-3" />
            恢复平直
          </button>
        </div>

        <div className="w-full rounded-[6px] bg-[#1c1c1c] border border-white/[0.06] px-3 py-2 mb-4">
          <svg viewBox="0 0 720 160" className="w-full h-36 overflow-visible">
            {[-6, -3, 0, 3, 6].map((db) => {
              const y = 80 - (db / (maxGain + 2)) * (160 * 0.4);
              return (
                <g key={db}>
                  <line
                    x1={0}
                    y1={y}
                    x2={720}
                    y2={y}
                    stroke={db === 0 ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.06)"}
                    strokeDasharray={db === 0 ? "" : "3 4"}
                  />
                  <text x={2} y={y - 3} fill="rgba(255,255,255,0.4)" fontSize="9">
                    {db > 0 ? `+${db}` : db} dB
                  </text>
                </g>
              );
            })}

            {[60, 125, 250, 500, 1000, 2000, 4000, 8000, 16000].map((hz) => {
              const x =
                ((Math.log10(hz) - Math.log10(20)) / (Math.log10(20000) - Math.log10(20))) * 720;
              return (
                <g key={hz}>
                  <line x1={x} y1={0} x2={x} y2={160} stroke="rgba(255,255,255,0.045)" />
                  <text x={x + 2} y={156} fill="rgba(255,255,255,0.35)" fontSize="9">
                    {formatFreq(hz)}
                  </text>
                </g>
              );
            })}

            <path d={curvePath} fill="none" stroke="#60cdff" strokeWidth="2" strokeLinecap="round" />

            {bands.map((b) => {
              const x =
                ((Math.log10(Math.max(20, b.freq_hz)) - Math.log10(20)) /
                  (Math.log10(20000) - Math.log10(20))) *
                720;
              const y = 80 - (b.gain_db / (maxGain + 2)) * (160 * 0.4);
              return (
                <circle
                  key={b.index}
                  cx={x}
                  cy={y}
                  r={4.5}
                  fill="#202020"
                  stroke="#60cdff"
                  strokeWidth={2}
                />
              );
            })}
          </svg>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {bands.map((band) => (
            <div
              key={band.index}
              className="rounded-[6px] bg-white/[0.03] border border-white/[0.06] p-3 flex flex-col items-center gap-2"
            >
              <div className="text-[13px] font-semibold tabular-nums text-white">
                {band.gain_db > 0 ? `+${band.gain_db}` : band.gain_db} dB
              </div>
              <input
                type="range"
                min={minGain}
                max={maxGain}
                step={1}
                value={band.gain_db}
                onChange={(e) => onSetEqBand(band.index, band.freq_hz, Number(e.target.value))}
                className="win-slider w-full"
              />
              {customFreq ? (
                <div className="w-full flex items-center gap-1 mt-1">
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
                    className="win-input w-full px-1.5 py-0.5 text-center text-[12px] tabular-nums"
                  />
                  <span className="text-[11px] text-white/45 shrink-0">Hz</span>
                </div>
              ) : (
                <span className="text-[12px] text-white/55">{formatFreq(band.freq_hz)} Hz</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Presets */}
      <div className="flex items-center justify-between pt-2">
        <SectionTitle>预设方案</SectionTitle>
        <div className="flex items-center gap-2">
          <button onClick={handleExportJson} className="win-button px-2.5 py-1 text-[12px] flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" />
            导出
          </button>
          <label className="win-button px-2.5 py-1 text-[12px] flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            导入
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
        </div>
      </div>

      {importError && <WinInfoBar severity="error" message={importError} />}

      <div className="flex gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="将当前曲线保存为新预设..."
          className="win-input flex-1 px-3 py-1.5"
        />
        <button onClick={handleSaveCurrent} className="win-button px-3.5 py-1.5 flex items-center gap-1.5">
          <Save className="w-3.5 h-3.5" />
          保存
        </button>
      </div>

      <div className="space-y-1.5">
        {presets.map((p) => (
          <div
            key={p.id}
            className="win-card px-4 py-3 flex items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="text-[14px] text-white">{p.name}</div>
              <div className="text-[12px] text-white/55 truncate mt-0.5">{p.description}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => onApplyPreset(p.bands)}
                className="win-button px-3 py-1 text-[12px]"
              >
                应用
              </button>
              {!p.builtin && (
                <button
                  onClick={() => onSavePresets(presets.filter((x) => x.id !== p.id))}
                  className="p-1.5 rounded-[4px] text-white/50 hover:text-white hover:bg-white/[0.08] transition"
                  title="删除"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
