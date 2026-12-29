import React, { useState } from "react";
import { Keyboard, Plus, ShieldCheck, Trash2, Zap } from "lucide-react";
import type {
  AutoProfileEvent,
  AutoProfileRule,
  FeatureToggles,
  SavedEqPreset,
  ServiceRuntimeStatus,
} from "../types/edifier";

interface AutomationPanelProps {
  toggles: FeatureToggles;
  runtime: ServiceRuntimeStatus;
  rules: AutoProfileRule[];
  presets: SavedEqPreset[];
  lastEvent: AutoProfileEvent | null;
  onToggleFeature: (patch: Partial<FeatureToggles>) => void;
  onSaveRules: (rules: AutoProfileRule[]) => void;
}

export const AutomationPanel: React.FC<AutomationPanelProps> = ({
  toggles,
  runtime,
  rules,
  presets,
  lastEvent,
  onToggleFeature,
  onSaveRules,
}) => {
  const [label, setLabel] = useState("");
  const [proc, setProc] = useState("");
  const [presetId, setPresetId] = useState(presets[0]?.id ?? "");

  const handleAdd = () => {
    if (!proc.trim()) return;
    const next: AutoProfileRule = {
      id: `rule_${Date.now()}`,
      label: label.trim() || proc.trim(),
      process_name: proc.trim(),
      enabled: true,
      eq_preset_id: presetId || null,
      eq_mode_id: null,
      light_mode: 4,
      light_rgb: [0, 229, 255],
    };
    onSaveRules([...rules, next]);
    setLabel("");
    setProc("");
  };

  return (
    <div className="space-y-5">
      {/* App Auto-Profile Card */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Zap className="w-4 h-4 text-amber-400" />
              <h2 className="text-lg font-semibold text-zinc-100">应用联动自动切换情景（Auto-Profile）</h2>
            </div>
            <p className="text-xs text-zinc-400">
              按需开启：检测到前台运行指定游戏、播放器或会议软件时，自动向 R20 写入专属硬件 EQ 与氛围灯效。
            </p>
          </div>
          <button
            onClick={() => onToggleFeature({ auto_profile: !toggles.auto_profile })}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition ${
              toggles.auto_profile
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                : "bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            总开关：{toggles.auto_profile ? "监测中 · 点击关闭" : "已关闭（不扫描进程）"}
          </button>
        </div>

        <div className="rounded-xl bg-[#090b10] border border-white/[0.06] px-4 py-3 mb-4 flex items-center justify-between text-xs">
          <span className="flex items-center gap-2 text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            {runtime.auto_profile_running
              ? `后台进程匹配运行中 · 最近前台进程：${lastEvent?.process_name ?? "检测中..."}`
              : "隐私保护：当前开关处于关闭状态，后台进程监测线程未启动（0% 占用、零窗口扫描）。"}
          </span>
          {lastEvent?.matched_rule_label && runtime.auto_profile_running && (
            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[11px]">
              已命中：{lastEvent.matched_rule_label}
            </span>
          )}
        </div>

        {/* Add New Rule */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 mb-4">
          <input
            type="text"
            placeholder="情景名称（如：瓦罗兰特电竞）"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/[0.08] text-xs text-zinc-100 placeholder:text-zinc-600"
          />
          <input
            type="text"
            placeholder="进程文件名（如 VALORANT-Win64-Shipping.exe）"
            value={proc}
            onChange={(e) => setProc(e.target.value)}
            className="sm:col-span-4 px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/[0.08] text-xs font-mono text-cyan-300 placeholder:text-zinc-600"
          />
          <select
            value={presetId}
            onChange={(e) => setPresetId(e.target.value)}
            className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/[0.08] text-xs text-zinc-200"
          >
            <option value="">不更改 EQ</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                EQ: {p.name}
              </option>
            ))}
          </select>
          <button
            onClick={handleAdd}
            className="sm:col-span-2 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            添加规则
          </button>
        </div>

        {/* Rule List */}
        <div className="space-y-2">
          {rules.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-white/[0.025] border border-white/[0.06] text-xs"
            >
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={r.enabled}
                  onChange={(e) =>
                    onSaveRules(
                      rules.map((x) => (x.id === r.id ? { ...x, enabled: e.target.checked } : x))
                    )
                  }
                  className="accent-amber-500 w-4 h-4"
                />
                <div>
                  <div className="font-medium text-zinc-200">{r.label}</div>
                  <div className="text-[11px] font-mono text-zinc-500">
                    进程：{r.process_name} · 预设：
                    {presets.find((p) => p.id === r.eq_preset_id)?.name ?? "保持当前"}
                  </div>
                </div>
              </div>
              <button
                onClick={() => onSaveRules(rules.filter((x) => x.id !== r.id))}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Global Shortcuts Independent Card */}
      <div className="studio-card rounded-2xl p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-cyan-400" />
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">系统全局快捷键</h3>
              <p className="text-[11px] text-zinc-500">默认关闭，开启后在游戏或任意窗口下均可盲操 R20 硬件</p>
            </div>
          </div>
          <button
            onClick={() => onToggleFeature({ global_shortcuts: !toggles.global_shortcuts })}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold border transition ${
              toggles.global_shortcuts
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                : "bg-zinc-800 border-zinc-700 text-zinc-400"
            }`}
          >
            {toggles.global_shortcuts ? "已注册生效" : "已关闭"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {[
            { key: "Ctrl + Alt + ↑", desc: "硬件音量 +1 格" },
            { key: "Ctrl + Alt + ↓", desc: "硬件音量 -1 格" },
            { key: "Ctrl + Alt + I", desc: "一键切换 USB 声卡 / 蓝牙" },
          ].map((k) => (
            <div
              key={k.key}
              className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between"
            >
              <span className="text-zinc-400">{k.desc}</span>
              <kbd className="px-2 py-1 rounded bg-black/50 border border-white/10 font-mono text-[11px] text-amber-300">
                {k.key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
