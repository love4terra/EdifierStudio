import React from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  showLabel?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}

/** Standard Windows 11 WinUI 3 ToggleSwitch */
export const WinToggle: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  showLabel = true,
  disabled = false,
  ariaLabel,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="inline-flex items-center gap-2.5 shrink-0 disabled:opacity-40 cursor-pointer"
  >
    {showLabel && (
      <span className="text-[13px] text-white/80 min-w-[16px] text-right">
        {checked ? "开" : "关"}
      </span>
    )}
    <span
      className={`relative inline-flex items-center w-10 h-5 rounded-full transition-colors duration-150 ${
        checked
          ? "bg-[#60cdff] border border-[#60cdff]"
          : "bg-transparent border border-white/55 hover:bg-white/[0.06]"
      }`}
    >
      <span
        className={`w-3 h-3 rounded-full transition-all duration-150 ${
          checked
            ? "translate-x-[22px] bg-[#1a1a1a]"
            : "translate-x-[3px] bg-white/75"
        }`}
      />
    </span>
  </button>
);

interface SettingsRowProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  badge?: string;
  action: React.ReactNode;
}

/** Standard Windows 11 SettingsCard row */
export const WinSettingsCard: React.FC<SettingsRowProps> = ({
  icon,
  title,
  description,
  badge,
  action,
}) => (
  <div className="win-card px-4 py-3.5 flex items-center justify-between gap-4">
    <div className="flex items-center gap-3.5 min-w-0">
      {icon && <div className="text-white/80 shrink-0">{icon}</div>}
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[14px] text-white font-normal">{title}</span>
          {badge && (
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-white/[0.08] text-white/70">
              {badge}
            </span>
          )}
        </div>
        {description && (
          <p className="text-[12px] text-white/55 mt-0.5 leading-snug">{description}</p>
        )}
      </div>
    </div>
    <div className="shrink-0">{action}</div>
  </div>
);

interface InfoBarProps {
  severity: "info" | "success" | "warning" | "error";
  title?: string;
  message: string;
  action?: React.ReactNode;
}

/** Standard Windows 11 WinUI 3 InfoBar */
export const WinInfoBar: React.FC<InfoBarProps> = ({ severity, title, message, action }) => {
  const styles = {
    info: {
      bg: "bg-[#2b2b2b] border-white/[0.08]",
      icon: <Info className="w-4 h-4 text-[#60cdff] shrink-0 mt-0.5" />,
    },
    success: {
      bg: "bg-[#393d1b] border-[#6ccb5f]/25",
      icon: <CheckCircle2 className="w-4 h-4 text-[#6ccb5f] shrink-0 mt-0.5" />,
    },
    warning: {
      bg: "bg-[#433519] border-[#fce100]/25",
      icon: <AlertTriangle className="w-4 h-4 text-[#fce100] shrink-0 mt-0.5" />,
    },
    error: {
      bg: "bg-[#442726] border-[#ff99a4]/25",
      icon: <XCircle className="w-4 h-4 text-[#ff99a4] shrink-0 mt-0.5" />,
    },
  }[severity];

  return (
    <div className={`rounded-md border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 ${styles.bg}`}>
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {styles.icon}
        <div className="text-[13px] leading-snug text-white/90">
          {title && <span className="font-semibold mr-1.5">{title}</span>}
          <span className="text-white/80">{message}</span>
        </div>
      </div>
      {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
    </div>
  );
};

export const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className="text-[14px] font-semibold text-white/90 mb-2 mt-5 first:mt-0">{children}</h3>
);
