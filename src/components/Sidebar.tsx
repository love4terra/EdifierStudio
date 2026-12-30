import React from "react";
import {
  Home,
  RefreshCw,
  Settings,
  Sliders,
  Sparkles,
  Volume2,
  Zap,
} from "lucide-react";
import type { DeviceSnapshot, NavTab } from "../types/edifier";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  snapshot: DeviceSnapshot | null;
  connecting: boolean;
  onReconnect: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ReactNode }[] = [
  { id: "dashboard", label: "总览", icon: <Home className="w-4 h-4" /> },
  { id: "eq", label: "音箱均衡器", icon: <Sliders className="w-4 h-4" /> },
  { id: "lighting", label: "氛围灯", icon: <Sparkles className="w-4 h-4" /> },
  { id: "dsp", label: "电脑音效增强", icon: <Volume2 className="w-4 h-4" /> },
  { id: "automation", label: "场景联动", icon: <Zap className="w-4 h-4" /> },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  snapshot,
  connecting,
  onReconnect,
}) => {
  const renderNavItem = (item: { id: NavTab; label: string; icon: React.ReactNode }) => {
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        onClick={() => onSelectTab(item.id)}
        className={`relative w-full h-9 px-3 rounded-[4px] flex items-center gap-3 text-[14px] transition-colors ${
          active
            ? "bg-white/[0.06] text-white font-medium"
            : "text-white/80 hover:bg-white/[0.045] hover:text-white"
        }`}
      >
        {active && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-full bg-[#60cdff]" />
        )}
        <span className={active ? "text-[#60cdff]" : "text-white/70"}>{item.icon}</span>
        <span className="truncate">{item.label}</span>
      </button>
    );
  };

  return (
    <aside className="w-[228px] shrink-0 bg-[#202020] flex flex-col justify-between px-2.5 py-3">
      <div>
        {/* Device Identity Header */}
        <div className="px-2.5 pt-1 pb-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-white truncate">
              {snapshot?.connected ? snapshot.device_name : "Edifier Studio"}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-[12px] text-white/55">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  snapshot?.connected ? "bg-[#6ccb5f]" : "bg-white/30"
                }`}
              />
              <span className="truncate">
                {snapshot?.connected ? `已连接 · ${snapshot.firmware_version}` : "未连接设备"}
              </span>
            </div>
          </div>
          <button
            onClick={onReconnect}
            disabled={connecting}
            title="重新检测设备"
            className="p-1.5 rounded-[4px] text-white/70 hover:bg-white/[0.06] hover:text-white transition disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${connecting ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* NavigationView Items */}
        <nav className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const hideLight =
              item.id === "lighting" && snapshot && !snapshot.profile.capabilities.lighting.supported;
            if (hideLight) return null;
            return renderNavItem(item);
          })}
        </nav>
      </div>

      {/* Footer Settings Item (Standard WinUI 3 NavigationView Footer) */}
      <div className="pt-2 border-t border-white/[0.06] space-y-1">
        {renderNavItem({ id: "settings", label: "设置", icon: <Settings className="w-4 h-4" /> })}
        <div className="px-3 pt-1 text-[11px] text-white/35">版本 1.2.3</div>
      </div>
    </aside>
  );
};
