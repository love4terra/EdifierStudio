import React from "react";
import {
  Activity,
  Cpu,
  Disc3,
  Power,
  RefreshCw,
  Sliders,
  Sparkles,
  ToggleRight,
  Zap,
} from "lucide-react";
import type { DeviceSnapshot, NavTab, ServiceRuntimeStatus } from "../types/edifier";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  snapshot: DeviceSnapshot | null;
  connecting: boolean;
  onReconnect: () => void;
  runtime: ServiceRuntimeStatus;
  dspEnabled: boolean;
}

const NAV_ITEMS: { id: NavTab; label: string; sub: string; icon: React.ReactNode }[] = [
  { id: "dashboard", label: "总览控制台", sub: "音量 · 输入 · 硬件", icon: <Disc3 className="w-4 h-4" /> },
  { id: "eq", label: "硬件 EQ 调音", sub: "芯片直写 · 6段自定义频点", icon: <Sliders className="w-4 h-4" /> },
  { id: "lighting", label: "声光氛围", sub: "RGB · 音乐律动 · 屏色", icon: <Sparkles className="w-4 h-4" /> },
  { id: "dsp", label: "旗舰 PC DSP", sub: "桌面补偿 · PEQ · 虚拟低音", icon: <Activity className="w-4 h-4" /> },
  { id: "automation", label: "联动自动化", sub: "应用识别 · 全局快捷键", icon: <Zap className="w-4 h-4" /> },
  { id: "settings", label: "开关与扩展", sub: "模块控制 · 多设备档案", icon: <ToggleRight className="w-4 h-4" /> },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  snapshot,
  connecting,
  onReconnect,
  runtime,
  dspEnabled,
}) => {
  const activeBackgroundCount = [
    runtime.music_rhythm_running,
    runtime.ambilight_running,
    runtime.dynamic_loudness_running,
    runtime.auto_profile_running,
  ].filter(Boolean).length;

  return (
    <aside className="w-64 shrink-0 border-r border-white/[0.06] bg-[#0e1118] flex flex-col justify-between p-4 select-none">
      <div>
        {/* Brand Header */}
        <div className="flex items-center gap-3 px-2 py-2 mb-5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/20 to-cyan-500/20 border border-amber-400/30 flex items-center justify-center shadow-inner">
            <Cpu className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-wide text-zinc-100">EDIFIER STUDIO</h1>
            <p className="text-[11px] text-zinc-500">轻量旗舰声学控制台 v1.0.1</p>
          </div>
        </div>

        {/* Device Status Pill */}
        <div className="studio-card rounded-xl p-3 mb-5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <span
                className={`w-2 h-2 rounded-full ${
                  snapshot?.connected
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                    : "bg-zinc-600"
                }`}
              />
              {snapshot?.connected ? snapshot.device_name : "未连接音箱"}
            </span>
            <button
              onClick={onReconnect}
              disabled={connecting}
              title="扫描并连接设备"
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${connecting ? "animate-spin" : ""}`} />
            </button>
          </div>
          {snapshot?.connected ? (
            <div className="text-[11px] text-zinc-400 flex items-center justify-between font-mono">
              <span>{snapshot.transport_name}</span>
              <span className="text-amber-400/90">{snapshot.firmware_version}</span>
            </div>
          ) : (
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              请使用 USB 连接 EDIFIER R20 并点击右上角刷新秒连
            </p>
          )}
        </div>

        {/* Nav Links */}
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            const hideLight =
              item.id === "lighting" && snapshot && !snapshot.profile.capabilities.lighting.supported;
            if (hideLight) return null;

            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition ${
                  active
                    ? "bg-amber-500/15 text-amber-300 border border-amber-400/25 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                <span className={active ? "text-amber-400" : "text-zinc-500"}>{item.icon}</span>
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{item.label}</div>
                  <div className="text-[10px] text-zinc-500 truncate">{item.sub}</div>
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Resource & Active Modules Summary */}
      <div className="pt-4 border-t border-white/[0.06] space-y-2 text-[11px]">
        <div className="flex items-center justify-between px-2 text-zinc-400">
          <span className="flex items-center gap-1.5">
            <Power className="w-3.5 h-3.5 text-cyan-400" />
            PC 系统 DSP
          </span>
          <span className={dspEnabled ? "text-emerald-400 font-medium" : "text-zinc-500"}>
            {dspEnabled ? "已激活" : "未开启"}
          </span>
        </div>
        <div className="flex items-center justify-between px-2 text-zinc-400">
          <span>后台动态线程</span>
          <span className={activeBackgroundCount > 0 ? "text-amber-400 font-mono" : "text-zinc-500 font-mono"}>
            {activeBackgroundCount > 0 ? `${activeBackgroundCount} 个运行中` : "0 (零占用)"}
          </span>
        </div>
      </div>
    </aside>
  );
};
