import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Layers,
  Pause,
  Play,
  RotateCw,
  Sliders,
  X,
} from 'lucide-react';
import {
  AstraViewport,
  AstraViewportHandle,
  CameraPresetId,
} from './three/AstraViewport';
import {
  createSingleDoorState,
  DOOR_PRESETS,
  DoorPartId,
  DoorStateMap,
  ExportProgressState,
  GLOW_COLORS,
  GlowColorId,
  LOOP_DURATIONS,
  LoopDurationSec,
  SCENE_BACKDROPS,
  SceneBackdropId,
  VIDEO_RESOLUTIONS,
  VideoExportConfig,
  VideoResolutionId,
} from './three/carTypes';

type DockTab = 'deuren' | 'export' | 'camera';

const CAMERA_LABELS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'hero', label: 'Hero 3/4' },
  { id: 'icon-high', label: 'Hoog 3D-icoon' },
  { id: 'low-showroom', label: 'Laag showroom' },
  { id: 'rear-34', label: 'Achterkant 3/4' },
];

export default function App() {
  const viewportRef = useRef<AstraViewportHandle | null>(null);

  // Start with Linksvoor door open so the pulsing running glow & 360° spin are immediately visible!
  const [doorStates, setDoorStates] = useState<DoorStateMap>(() =>
    createSingleDoorState('linksvoor')
  );
  const [multiDoorMode, setMultiDoorMode] = useState<boolean>(false);
  const [glowColorId, setGlowColorId] = useState<GlowColorId>('red');
  const [plateText, setPlateText] = useState<string>('MAXIMUS');
  const [backdrop, setBackdrop] = useState<SceneBackdropId>('studio-dark');
  const [autoSpin, setAutoSpin] = useState<boolean>(true);
  const [loopDurationSec, setLoopDurationSec] = useState<LoopDurationSec>(16);
  const [resolution, setResolution] = useState<VideoResolutionId>('4k');
  const [fps, setFps] = useState<30 | 60>(60);

  const [activeTab, setActiveTab] = useState<DockTab>('deuren');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<ExportProgressState>({
    active: false,
    progress: 0,
    label: '',
  });
  const [exportError, setExportError] = useState<string | null>(null);

  // Keyboard shortcut 'H' to toggle Cinema / Zen HUD collapse
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleDoorClick = useCallback(
    (partId: DoorPartId) => {
      setDoorStates((prev) => {
        if (multiDoorMode) {
          return { ...prev, [partId]: !prev[partId] };
        }
        // Single-part mode: clicking an already open door closes it; otherwise opens only that part
        return createSingleDoorState(prev[partId] ? null : partId);
      });
    },
    [multiDoorMode]
  );

  const handleCloseAll = useCallback(() => {
    setDoorStates(createSingleDoorState(null));
  }, []);

  const openPartIds = (Object.keys(doorStates) as DoorPartId[]).filter(
    (k) => doorStates[k]
  );

  const activeFileSlug =
    openPartIds.length === 0
      ? 'gesloten'
      : openPartIds.length === 1
        ? (DOOR_PRESETS.find((p) => p.id === openPartIds[0])?.fileSlug ??
          openPartIds[0])
        : `combinatie-${openPartIds.length}-open`;

  const activeStatusSummary =
    openPartIds.length === 0
      ? 'Alle deuren gesloten'
      : openPartIds
          .map(
            (id) => DOOR_PRESETS.find((p) => p.id === id)?.shortLabel ?? id
          )
          .join(' + ') + ' open';

  const currentExportConfig: VideoExportConfig = {
    resolution,
    durationSec: loopDurationSec,
    fps,
    backdrop,
  };

  const handleExportCurrentVideo = useCallback(() => {
    viewportRef.current?.exportCurrentLoopVideo(
      currentExportConfig,
      activeFileSlug
    );
  }, [currentExportConfig, activeFileSlug]);

  const handleExportAllSix = useCallback(() => {
    viewportRef.current?.exportAllSixVideos(currentExportConfig);
  }, [currentExportConfig]);

  const handleExportPng = useCallback(() => {
    viewportRef.current?.exportPngSnapshot(currentExportConfig, activeFileSlug);
  }, [currentExportConfig, activeFileSlug]);

  const resMeta =
    VIDEO_RESOLUTIONS.find((r) => r.id === resolution) ?? VIDEO_RESOLUTIONS[0];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0B0E14] text-slate-100 select-none">
      {/* Full-Viewport 100% Unobstructed 3D Stationwagen Canvas */}
      <AstraViewport
        ref={viewportRef}
        doorStates={doorStates}
        glowColorId={glowColorId}
        plateText={plateText}
        backdrop={backdrop}
        autoSpin={autoSpin}
        loopDurationSec={loopDurationSec}
        onExportProgress={setExportProgress}
        onExportError={setExportError}
      />

      {/* Minimal Top-Left Title Spec (No side cards, no backdrop-filter over WebGL) */}
      <header className="pointer-events-none fixed top-5 left-6 right-6 z-20 flex items-start justify-between gap-4">
        <div className="pointer-events-auto bg-[#0D1119]/92 border border-slate-800/90 rounded-xl px-4 py-2.5">
          <div className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap">
            Opel Astra J Sports Tourer
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
            <span>NL {plateText.trim().toUpperCase() || 'MAXIMUS'}</span>
            <span aria-hidden="true">·</span>
            <span>{activeStatusSummary}</span>
          </div>
        </div>

        {/* Minimal Top-Right Quick Spin Indicator / Pause */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoSpin((s) => !s)}
            disabled={exportProgress.active}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#0D1119]/92 hover:bg-slate-800 border border-slate-800/90 rounded-xl transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {autoSpin ? (
              <Pause className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
            )}
            <span className="font-mono tabular-nums">
              360° Loop ({loopDurationSec}s)
            </span>
          </button>
        </div>
      </header>

      {/* Error Banner (if recording fails or unsupported codec) */}
      {exportError && (
        <div
          role="alert"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-30 max-w-lg w-[92vw] bg-[#240D12] border border-red-800/90 text-red-100 rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3"
        >
          <span>{exportError}</span>
          <button
            type="button"
            onClick={() => setExportError(null)}
            className="p-1 text-red-200 hover:text-white cursor-pointer"
            aria-label="Melding sluiten"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Viewport Center Occlusion) */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-20 w-[min(940px,94vw)] transition-transform duration-300 ease-out ${
          dockCollapsed
            ? 'bottom-0 translate-y-[calc(100%-36px)]'
            : 'bottom-5 translate-y-0'
        }`}
      >
        {/* Collapse / Zen Toggle Handle */}
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1 text-[11px] font-medium text-slate-300 bg-[#0D1119]/95 hover:text-white border border-slate-800 rounded-t-lg rounded-b-md transition-colors cursor-pointer whitespace-nowrap"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Toon bediening (H)</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Verberg bediening (H)</span>
              </>
            )}
          </button>
        </div>

        {/* Main Dock Panel (Solid dark surface — no backdrop-filter over WebGL) */}
        <div className="bg-[#0D1119]/96 border border-slate-800/95 rounded-2xl shadow-2xl overflow-hidden">
          {/* Active Recording Progress Bar */}
          {exportProgress.active ? (
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {exportProgress.batchTotal
                      ? `Video ${exportProgress.batchIndex} van ${exportProgress.batchTotal} opnemen...`
                      : '360° loop-video opnemen...'}
                  </div>
                  <div className="mt-0.5 text-xs font-mono text-slate-400 tabular-nums truncate">
                    {exportProgress.label} · Blijf op dit tabblad voor vloeiende
                    frames
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-sm font-semibold text-red-400 tabular-nums">
                    {Math.round(exportProgress.progress * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => viewportRef.current?.cancelExport()}
                    className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Annuleren
                  </button>
                </div>
              </div>

              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-red-500 transition-[width] duration-75"
                  style={{ width: `${Math.round(exportProgress.progress * 100)}%` }}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Dock Top Navigation + Always-Reachable Primary Video Export CTA */}
              <div className="px-4 py-2.5 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Studio panelen"
                  className="inline-flex items-center gap-1 p-0.5 bg-[#080B10] rounded-lg border border-slate-800/80"
                >
                  {(
                    [
                      { id: 'deuren', label: 'Deuren & Glow', icon: Layers },
                      { id: 'export', label: '4K / 1080p Video', icon: Film },
                      {
                        id: 'camera',
                        label: 'Camera & Kenteken',
                        icon: Sliders,
                      },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Primary Export CTA right inside the dock header */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportCurrentVideo}
                    className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 active:bg-red-700 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Exporteer {resolution === '4k' ? '4K' : '1080p'} 360° video
                    </span>
                  </button>
                </div>
              </div>

              {/* Dock Tab Content */}
              <div className="p-4">
                {activeTab === 'deuren' && (
                  <div className="space-y-3.5">
                    {/* 6 Openable Parts Grid */}
                    <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                      {DOOR_PRESETS.map((preset) => {
                        const isOpen = doorStates[preset.id];
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleDoorClick(preset.id)}
                            aria-pressed={isOpen}
                            className={`px-2.5 py-2.5 rounded-xl border text-center transition-colors duration-150 cursor-pointer whitespace-nowrap truncate ${
                              isOpen
                                ? 'bg-red-500/18 border-red-500 text-white font-semibold'
                                : 'bg-[#121722] border-slate-800/90 text-slate-300 hover:border-slate-700 hover:text-white font-medium'
                            }`}
                          >
                            <span className="text-xs">{preset.shortLabel}</span>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={handleCloseAll}
                        className="px-2.5 py-2.5 rounded-xl border bg-[#121722] border-slate-800/90 text-slate-400 hover:text-white hover:border-slate-700 text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap"
                      >
                        Alles dicht
                      </button>
                    </div>

                    {/* Running Glow Color + Multi-Door Mode + Quick Backdrop */}
                    <div className="flex flex-wrap items-center justify-between gap-4 pt-1 border-t border-slate-800/70">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs text-slate-400 whitespace-nowrap">
                          Lopende glow:
                        </span>
                        <div className="flex items-center gap-1.5">
                          {GLOW_COLORS.map((c) => {
                            const active = glowColorId === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setGlowColorId(c.id)}
                                title={c.label}
                                aria-label={`Glow kleur ${c.label}`}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap ${
                                  active
                                    ? 'bg-slate-800 border-slate-500 text-white font-medium'
                                    : 'bg-transparent border-slate-800 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: c.swatch }}
                                  aria-hidden="true"
                                />
                                <span className="hidden sm:inline">
                                  {c.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setMultiDoorMode((m) => !m)}
                          aria-pressed={multiDoorMode}
                          className={`px-3 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            multiDoorMode
                              ? 'bg-slate-800 border-slate-600 text-white'
                              : 'bg-transparent border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {multiDoorMode
                            ? 'Combineren: aan'
                            : '1 deur tegelijk'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setActiveTab('export')}
                          className="px-3 py-1 rounded-lg border border-slate-800 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Alle 6 als video...
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'export' && (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {/* Resolution */}
                      <div className="space-y-1.5">
                        <span className="block text-xs text-slate-400">
                          Resolutie
                        </span>
                        <div className="grid grid-cols-3 gap-1 p-1 bg-[#080B10] rounded-lg border border-slate-800/80">
                          {(
                            [
                              { id: '4k', label: '4K UHD' },
                              { id: '1080p', label: '1080p' },
                              { id: 'square1080', label: '1:1 HD' },
                            ] as const
                          ).map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => setResolution(r.id)}
                              className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                                resolution === r.id
                                  ? 'bg-slate-800 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {r.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 360° Loop Duration & FPS */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>360° Loop-duur</span>
                          <span className="font-mono tabular-nums">
                            {fps} fps
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="flex-1 grid grid-cols-4 gap-1 p-1 bg-[#080B10] rounded-lg border border-slate-800/80">
                            {LOOP_DURATIONS.map((sec) => (
                              <button
                                key={sec}
                                type="button"
                                onClick={() => setLoopDurationSec(sec)}
                                className={`py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors cursor-pointer ${
                                  loopDurationSec === sec
                                    ? 'bg-slate-800 text-white font-medium'
                                    : 'text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                {sec}s
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setFps((f) => (f === 60 ? 30 : 60))}
                            className="px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg bg-[#080B10] border border-slate-800/80 text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                          >
                            {fps}p
                          </button>
                        </div>
                      </div>

                      {/* Export Backdrop */}
                      <div className="space-y-1.5">
                        <span className="block text-xs text-slate-400">
                          Video-achtergrond
                        </span>
                        <div className="grid grid-cols-2 gap-1 p-1 bg-[#080B10] rounded-lg border border-slate-800/80">
                          {SCENE_BACKDROPS.map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => setBackdrop(b.id)}
                              className={`py-1.5 px-2 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                                backdrop === b.id
                                  ? 'bg-slate-800 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {b.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Export Action Row */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/70">
                      <span className="text-xs font-mono text-slate-400 tabular-nums">
                        {resMeta.width}×{resMeta.height} · {loopDurationSec}s
                        naadloze 360° loop ·{' '}
                        {
                          SCENE_BACKDROPS.find((b) => b.id === backdrop)
                            ?.hint
                        }
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleExportPng}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#121722] hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>PNG snapshot</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleExportAllSix}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Download
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                          <span>Exporteer alle 6 video&apos;s</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleExportCurrentVideo}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <RotateCw
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                          <span>Exporteer huidige ({activeFileSlug})</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'camera' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                    {/* Camera Presets */}
                    <div className="sm:col-span-6 space-y-1.5">
                      <span className="block text-xs text-slate-400">
                        Camerastandpunt (of sleep vrij met muis / scroll om te
                        zoomen)
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {CAMERA_LABELS.map((cam) => (
                          <button
                            key={cam.id}
                            type="button"
                            onClick={() =>
                              viewportRef.current?.setCameraPreset(cam.id)
                            }
                            className="px-2.5 py-2 text-xs font-medium text-slate-200 bg-[#121722] hover:bg-slate-800 border border-slate-800/90 rounded-lg transition-colors cursor-pointer whitespace-nowrap truncate"
                          >
                            {cam.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Dutch NL License Plate Editor (defaults to MAXIMUS) */}
                    <div className="sm:col-span-3 space-y-1.5">
                      <label
                        htmlFor="plate-input"
                        className="block text-xs text-slate-400"
                      >
                        NL Kenteken (voor &amp; achter)
                      </label>
                      <div className="flex items-center rounded-lg overflow-hidden border border-slate-700 bg-[#F3BE08]">
                        <span className="px-2 py-1.5 text-[11px] font-bold bg-[#0B3B99] text-white">
                          NL
                        </span>
                        <input
                          id="plate-input"
                          type="text"
                          value={plateText}
                          maxLength={10}
                          onChange={(e) =>
                            setPlateText(e.target.value.toUpperCase())
                          }
                          className="w-full px-2.5 py-1.5 bg-transparent text-xs font-display font-bold tracking-wider text-slate-950 uppercase focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Backdrop Quick Selector */}
                    <div className="sm:col-span-3 space-y-1.5">
                      <span className="block text-xs text-slate-400">
                        Achtergrond
                      </span>
                      <select
                        value={backdrop}
                        onChange={(e) =>
                          setBackdrop(e.target.value as SceneBackdropId)
                        }
                        aria-label="Achtergrond kiezen"
                        className="w-full px-3 py-2 text-xs font-medium text-slate-100 bg-[#121722] border border-slate-800 rounded-lg focus:outline-none focus:border-red-500 cursor-pointer"
                      >
                        {SCENE_BACKDROPS.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
