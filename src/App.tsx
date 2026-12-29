import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api/tauri";
import { Sidebar } from "./components/Sidebar";
import { DashboardPanel } from "./components/DashboardPanel";
import { EqPanel } from "./components/EqPanel";
import { LightingPanel } from "./components/LightingPanel";
import { DspPanel } from "./components/DspPanel";
import { AutomationPanel } from "./components/AutomationPanel";
import { SettingsPanel } from "./components/SettingsPanel";
import type {
  AmbilightConfig,
  AmbilightTelemetry,
  ApoStatus,
  AppConfig,
  AutoProfileEvent,
  AutoProfileRule,
  DeviceProfile,
  DeviceSnapshot,
  DspConfig,
  EqBand,
  FeatureToggles,
  LoudnessConfig,
  LoudnessTelemetry,
  MusicRhythmConfig,
  NavTab,
  RhythmTelemetry,
  SavedEqPreset,
  ServiceRuntimeStatus,
} from "./types/edifier";

const EMPTY_RUNTIME: ServiceRuntimeStatus = {
  connection_guard_running: false,
  music_rhythm_running: false,
  ambilight_running: false,
  dynamic_loudness_running: false,
  auto_profile_running: false,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [snapshot, setSnapshot] = useState<DeviceSnapshot | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [resettingUsb, setResettingUsb] = useState(false);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [runtime, setRuntime] = useState<ServiceRuntimeStatus>(EMPTY_RUNTIME);
  const [profiles, setProfiles] = useState<DeviceProfile[]>([]);
  const [customProfilesDir, setCustomProfilesDir] = useState("");
  const [apoStatus, setApoStatus] = useState<ApoStatus | null>(null);
  const [dspPreview, setDspPreview] = useState("");
  const [toast, setToast] = useState<{ text: string; kind: "ok" | "err" } | null>(null);

  const [rhythmTelemetry, setRhythmTelemetry] = useState<RhythmTelemetry | null>(null);
  const [ambilightTelemetry, setAmbilightTelemetry] = useState<AmbilightTelemetry | null>(null);
  const [loudnessTelemetry, setLoudnessTelemetry] = useState<LoudnessTelemetry | null>(null);
  const [autoEvent, setAutoEvent] = useState<AutoProfileEvent | null>(null);

  // Coalesced trailing-edge timers so rapid slider drags never flood the R20 HID endpoint.
  const volTimerRef = useRef<number | null>(null);
  const eqTimersRef = useRef<Record<number, number>>({});
  const lightTimerRef = useRef<number | null>(null);

  const notify = useCallback((text: string, kind: "ok" | "err" = "ok") => {
    setToast({ text, kind });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  const connect = useCallback(
    async (profileId?: string) => {
      setConnecting(true);
      try {
        const snap = await api.connectDevice(profileId);
        setSnapshot(snap);
        notify(`已连接 ${snap.device_name} (${snap.firmware_version})`);
      } catch (err) {
        notify(String(err), "err");
      } finally {
        setConnecting(false);
      }
    },
    [notify]
  );

  const refreshApo = useCallback(async () => {
    try {
      const st = await api.getApoStatus();
      setApoStatus(st);
    } catch {
      // ignore outside Tauri
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const unlisteners: (() => void)[] = [];

    (async () => {
      try {
        const [cfg, rt, profs, dir, apo] = await Promise.all([
          api.getAppConfig(),
          api.getServiceStatus(),
          api.listProfiles(),
          api.getCustomProfilesDir(),
          api.getApoStatus(),
        ]);
        if (!mounted) return;
        setConfig(cfg);
        setRuntime(rt);
        setProfiles(profs);
        setCustomProfilesDir(dir);
        setApoStatus(apo);
        const preview = await api.previewDspConfig(cfg.dsp);
        if (mounted) setDspPreview(preview);

        // Reuse startup handshake snapshot first to avoid duplicate HID bursts on launch.
        const cached = await api.getDeviceSnapshot();
        if (mounted && cached && cached.connected) {
          setSnapshot(cached);
        } else {
          try {
            const snap = await api.connectDevice();
            if (mounted) setSnapshot(snap);
          } catch (err) {
            if (mounted) notify(String(err), "err");
          }
        }

        unlisteners.push(await api.onServiceStatus((s) => mounted && setRuntime(s)));
        unlisteners.push(
          await api.onDeviceStateChanged((snap) => {
            if (!mounted) return;
            setSnapshot(snap);
            if (snap?.connected) {
              notify(`已自动重新连接 ${snap.device_name} (${snap.firmware_version})`);
            } else {
              notify("检测到音箱连接已断开，正在自动重连...", "err");
            }
          })
        );
        unlisteners.push(await api.onRhythmTelemetry((t) => mounted && setRhythmTelemetry(t)));
        unlisteners.push(await api.onAmbilightTelemetry((t) => mounted && setAmbilightTelemetry(t)));
        unlisteners.push(await api.onLoudnessTelemetry((t) => mounted && setLoudnessTelemetry(t)));
        unlisteners.push(await api.onAutoProfileSwitched((e) => mounted && setAutoEvent(e)));
      } catch (err) {
        console.error("Bootstrap error:", err);
      }
    })();

    return () => {
      mounted = false;
      for (const u of unlisteners) u();
    };
  }, []);

  const handleToggleFeature = async (patch: Partial<FeatureToggles>) => {
    if (!config) return;
    const nextToggles: FeatureToggles = { ...config.toggles, ...patch };
    try {
      const [saved, rt] = await api.updateFeatureToggles(nextToggles);
      setConfig({ ...config, toggles: saved });
      setRuntime(rt);
      const preview = await api.previewDspConfig(config.dsp);
      setDspPreview(preview);
      await refreshApo();
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleSetVolume = (level: number) => {
    if (!snapshot) return;
    setSnapshot({ ...snapshot, volume: level });
    if (volTimerRef.current !== null) {
      window.clearTimeout(volTimerRef.current);
    }
    volTimerRef.current = window.setTimeout(async () => {
      volTimerRef.current = null;
      try {
        const actual = await api.setVolume(level);
        setSnapshot((prev) => (prev ? { ...prev, volume: actual } : prev));
      } catch (err) {
        notify(String(err), "err");
      }
    }, 70);
  };

  const handleSetInput = async (sourceId: number) => {
    if (!snapshot) return;
    try {
      await api.setInputSource(sourceId);
      setSnapshot({ ...snapshot, input_source: sourceId });
      notify("输入源已切换");
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleSetChannel = async (optionId: number) => {
    if (!snapshot) return;
    try {
      await api.setChannelSwap(optionId);
      setSnapshot({ ...snapshot, channel_mode: optionId });
      notify("左右声道配置已写入硬件");
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleSetPromptTone = async (enabled: boolean) => {
    if (!snapshot) return;
    try {
      await api.setPromptTone(enabled);
      setSnapshot({ ...snapshot, prompt_tone_enabled: enabled });
      notify(enabled ? "已开启提示音" : "已关闭提示音");
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleSetTimedShutdown = async (minutes: number) => {
    if (!snapshot) return;
    try {
      await api.setTimedShutdown(minutes);
      setSnapshot({ ...snapshot, timed_shutdown_raw: minutes });
      notify(minutes === 0 ? "已取消定时关机" : `已设定 ${minutes} 分钟后自动关机`);
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleSetEqMode = async (modeId: number) => {
    if (!snapshot) return;
    try {
      await api.setEqMode(modeId);
      setSnapshot({ ...snapshot, eq_mode: modeId });
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleSetEqBand = (index: number, freqHz: number, gainDb: number) => {
    if (!snapshot) return;
    const needSwitchToDiy = snapshot.eq_mode !== 3;
    const nextBands = snapshot.eq_bands.map((b) =>
      b.index === index ? { ...b, freq_hz: freqHz, gain_db: gainDb } : b
    );
    setSnapshot({ ...snapshot, eq_mode: 3, eq_bands: nextBands });
    const existing = eqTimersRef.current[index];
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }
    eqTimersRef.current[index] = window.setTimeout(async () => {
      delete eqTimersRef.current[index];
      try {
        if (needSwitchToDiy) {
          await api.setEqMode(3);
        }
        await api.setEqBand(index, freqHz, gainDb);
      } catch (err) {
        notify(String(err), "err");
      }
    }, 110);
  };

  const handleApplyEqPreset = async (bands: EqBand[]) => {
    if (!snapshot) return;
    setSnapshot({ ...snapshot, eq_mode: 3, eq_bands: bands });
    try {
      await api.applyEqBands(bands);
      notify("6 段硬件 EQ 已写入音箱芯片");
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleSavePresets = async (presets: SavedEqPreset[]) => {
    if (!config) return;
    try {
      const saved = await api.saveEqPresets(presets);
      setConfig({ ...config, eq_presets: saved });
      notify("预设库已保存");
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleSetLighting = (
    mode: number,
    r: number,
    g: number,
    b: number,
    brightness: number,
    speed: number
  ) => {
    if (config && (config.toggles.music_rhythm || config.toggles.ambilight)) {
      setConfig({
        ...config,
        toggles: { ...config.toggles, music_rhythm: false, ambilight: false },
      });
    }
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            lighting: {
              active_mode: mode,
              modes: prev.lighting.modes.map((m) =>
                m.mode_id === mode ? { ...m, rgb: [r, g, b], brightness, speed } : m
              ),
            },
          }
        : prev
    );
    if (lightTimerRef.current !== null) {
      window.clearTimeout(lightTimerRef.current);
    }
    lightTimerRef.current = window.setTimeout(async () => {
      lightTimerRef.current = null;
      try {
        await api.setLighting(mode, r, g, b, brightness, speed);
      } catch (err) {
        notify(String(err), "err");
      }
    }, 80);
  };

  const handleUpdateDsp = async (next: DspConfig) => {
    if (!config) return;
    setConfig({ ...config, dsp: next });
    try {
      const rendered = await api.updateDspConfig(next);
      setDspPreview(rendered);
      await refreshApo();
    } catch (err) {
      const preview = await api.previewDspConfig(next);
      setDspPreview(preview);
      notify(String(err), "err");
    }
  };

  const handleHookApo = async () => {
    try {
      const st = await api.hookApo();
      setApoStatus(st);
      if (config) {
        const rendered = await api.updateDspConfig(config.dsp);
        setDspPreview(rendered);
      }
      notify("Equalizer APO 挂载成功！");
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleUpdateRhythm = async (next: MusicRhythmConfig) => {
    if (!config) return;
    setConfig({ ...config, music_rhythm: next });
    await api.updateMusicRhythmConfig(next);
  };

  const handleUpdateAmbilight = async (next: AmbilightConfig) => {
    if (!config) return;
    setConfig({ ...config, ambilight: next });
    await api.updateAmbilightConfig(next);
  };

  const handleUpdateLoudness = async (next: LoudnessConfig) => {
    if (!config) return;
    setConfig({ ...config, loudness: next });
    await api.updateLoudnessConfig(next);
  };

  const handleSaveRules = async (rules: AutoProfileRule[]) => {
    if (!config) return;
    try {
      const saved = await api.saveAutoRules(rules);
      setConfig({ ...config, auto_rules: saved });
      notify("联动规则已保存");
    } catch (err) {
      notify(String(err), "err");
    }
  };

  const handleSoftResetUsb = async () => {
    setResettingUsb(true);
    try {
      const snap = await api.softResetUsbDevice();
      setSnapshot(snap);
      notify(`R20 USB 软复位成功，已重新连接 ${snap.device_name}`);
    } catch (err) {
      notify(String(err), "err");
    } finally {
      setResettingUsb(false);
    }
  };

  const toggles: FeatureToggles = config?.toggles ?? {
    auto_reconnect: false,
    keep_alive_heartbeat: false,
    pc_dsp_enabled: false,
    dynamic_loudness: false,
    music_rhythm: false,
    ambilight: false,
    auto_profile: false,
    minimize_to_tray: false,
    autostart: false,
    global_shortcuts: false,
  };

  return (
    <div className="h-screen w-screen flex bg-[#0b0d12] text-zinc-100 overflow-hidden">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        snapshot={snapshot}
        connecting={connecting}
        onReconnect={() => connect()}
        runtime={runtime}
        dspEnabled={toggles.pc_dsp_enabled}
      />

      <main className="flex-1 overflow-y-auto p-6 relative">
        <div className="max-w-5xl mx-auto pb-8">
          {activeTab === "dashboard" && (
            <DashboardPanel
              snapshot={snapshot}
              connecting={connecting}
              resettingUsb={resettingUsb}
              toggles={toggles}
              runtime={runtime}
              onConnect={() => connect()}
              onSoftResetUsb={handleSoftResetUsb}
              onRefresh={async () => {
                try {
                  const snap = await api.refreshDevice();
                  setSnapshot(snap);
                  notify("硬件状态已同步");
                } catch (err) {
                  notify(String(err), "err");
                }
              }}
              onSetVolume={handleSetVolume}
              onSetInput={handleSetInput}
              onSetChannel={handleSetChannel}
              onSetPromptTone={handleSetPromptTone}
              onSetTimedShutdown={handleSetTimedShutdown}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === "eq" && (
            <EqPanel
              snapshot={snapshot}
              presets={config?.eq_presets ?? []}
              onSetEqMode={handleSetEqMode}
              onSetEqBand={handleSetEqBand}
              onApplyPreset={handleApplyEqPreset}
              onSavePresets={handleSavePresets}
            />
          )}

          {activeTab === "lighting" && config && (
            <LightingPanel
              snapshot={snapshot}
              toggles={toggles}
              runtime={runtime}
              rhythmConfig={config.music_rhythm}
              ambilightConfig={config.ambilight}
              swatches={config.custom_swatches}
              rhythmTelemetry={rhythmTelemetry}
              ambilightTelemetry={ambilightTelemetry}
              onSetLighting={handleSetLighting}
              onToggleFeature={handleToggleFeature}
              onUpdateRhythmConfig={handleUpdateRhythm}
              onUpdateAmbilightConfig={handleUpdateAmbilight}
            />
          )}

          {activeTab === "dsp" && config && (
            <DspPanel
              toggles={toggles}
              runtime={runtime}
              apoStatus={apoStatus}
              dsp={config.dsp}
              loudness={config.loudness}
              loudnessTelemetry={loudnessTelemetry}
              renderedPreview={dspPreview}
              onToggleFeature={handleToggleFeature}
              onRefreshApo={refreshApo}
              onHookApo={handleHookApo}
              onDownloadApo={() => api.openApoDownload().catch((e) => notify(String(e), "err"))}
              onUpdateDsp={handleUpdateDsp}
              onUpdateLoudness={handleUpdateLoudness}
            />
          )}

          {activeTab === "automation" && config && (
            <AutomationPanel
              toggles={toggles}
              runtime={runtime}
              rules={config.auto_rules}
              presets={config.eq_presets}
              lastEvent={autoEvent}
              onToggleFeature={handleToggleFeature}
              onSaveRules={handleSaveRules}
            />
          )}

          {activeTab === "settings" && (
            <SettingsPanel
              toggles={toggles}
              runtime={runtime}
              profiles={profiles}
              customProfilesDir={customProfilesDir}
              onToggleFeature={handleToggleFeature}
              onConnectProfile={(id) => connect(id)}
            />
          )}
        </div>

        {/* Subtle Floating Toast */}
        {toast && (
          <div
            className={`fixed bottom-5 right-6 px-4 py-2.5 rounded-xl text-xs font-medium border shadow-2xl backdrop-blur-md transition ${
              toast.kind === "err"
                ? "bg-rose-950/90 border-rose-500/40 text-rose-200"
                : "bg-zinc-900/95 border-amber-400/35 text-amber-200"
            }`}
          >
            {toast.text}
          </div>
        )}
      </main>
    </div>
  );
}
