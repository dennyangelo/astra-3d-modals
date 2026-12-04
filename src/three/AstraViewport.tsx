import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  AnimatedPartRig,
  AstraStationRig,
  buildAstraStation,
} from './buildAstraStation';
import {
  createSingleDoorState,
  DEFAULT_BG_COLOR,
  DEFAULT_CAR_COLOR,
  DEFAULT_FLOOR_COLOR,
  DEFAULT_GLOW_COLOR,
  DOOR_PRESETS,
  DoorPartId,
  DoorStateMap,
  ExportProgressState,
  SceneBackdropId,
  VIDEO_RESOLUTIONS,
  VideoExportConfig,
} from './carTypes';

export type CameraPresetId = 'hero' | 'icon-high' | 'low-showroom' | 'rear-34';

export interface AstraViewportHandle {
  setCameraPreset: (preset: CameraPresetId) => void;
  exportCurrentLoopVideo: (
    config: VideoExportConfig,
    fileSlug: string
  ) => Promise<void>;
  exportAllSixVideos: (config: VideoExportConfig) => Promise<void>;
  exportPngSnapshot: (
    config: VideoExportConfig,
    fileSlug: string
  ) => Promise<void>;
  cancelExport: () => void;
}

interface AstraViewportProps {
  doorStates: DoorStateMap;
  glowColorHex: string;
  carColorHex: string;
  floorColorHex: string;
  backgroundColorHex: string;
  plateText: string;
  backdrop: SceneBackdropId;
  autoSpin: boolean;
  loopDurationSec: number;
  onExportProgress: (state: ExportProgressState) => void;
  onExportError: (msg: string | null) => void;
}

function deriveGlowSecondaryHex(primaryHex: string): string {
  const c = new THREE.Color(primaryHex);
  c.lerp(new THREE.Color(0xffffff), 0.56);
  return `#${c.getHexString()}`;
}

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { pos: [4.75, 2.35, 4.95], target: [0, 0.72, 0] },
  'icon-high': { pos: [4.35, 3.25, 4.55], target: [0, 0.65, 0] },
  'low-showroom': { pos: [5.15, 1.38, 4.85], target: [0, 0.72, 0] },
  'rear-34': { pos: [4.65, 2.35, -4.95], target: [0, 0.72, 0] },
};

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Creates a high-contrast automotive photography cyclorama studio scene for PMREM
 * reflections: bright long overhead ceiling softbox strips + cool-white horizon ribbons
 * against a deep obsidian dome so glossy black car paint & chrome accents gleam realistically.
 */
function createAutomotiveStudioScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0e14);

  const addPanel = (
    w: number,
    h: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
    hex: number,
    intensity = 1
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
  };

  // Main long overhead automotive softbox strip (creates sleek liquid roof & hood reflections)
  addPanel(14, 3.2, [0, 7.5, 0], [0, 0, 0], 0xffffff, 2.8);
  // Twin angled shoulder softboxes (define curved beltline & metallic flanks cleanly)
  addPanel(12, 1.8, [7.2, 4.2, 0.5], [0, 0.8, 0], 0xe8f1ff, 2.1);
  addPanel(12, 1.8, [-7.2, 4.2, -0.5], [0, 0.8, 0], 0xfff4e6, 1.9);
  // Front & rear key rim strips for crisp nose chrome & ruby taillight highlights
  addPanel(8, 2.2, [0, 3.6, 8.5], [0, 0.7, 0], 0xf8fafc, 1.8);
  addPanel(8, 2.2, [0, 3.6, -8.5], [0, 0.7, 0], 0xdce8fa, 1.7);
  // Subtle lower bounce strip so metallic silver alloy wheels & lower doors read cleanly
  addPanel(16, 1.4, [8.5, 1.1, 0], [0, 0.6, 0], 0x94a3b8, 0.95);
  addPanel(16, 1.4, [-8.5, 1.1, 0], [0, 0.6, 0], 0x94a3b8, 0.95);

  return envScene;
}

function pickBestVideoMimeType(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
    { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
  ];
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'webm' };
  }
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Module-scope pre-allocated vectors (zero GC in render loop)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();

export const AstraViewport = forwardRef<AstraViewportHandle, AstraViewportProps>(
  function AstraViewport(
    {
      doorStates,
      glowColorHex,
      carColorHex,
      floorColorHex,
      backgroundColorHex,
      plateText,
      backdrop,
      autoSpin,
      loopDurationSec,
      onExportProgress,
      onExportError,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [webglUnavailable, setWebglUnavailable] = useState(false);

    // Mutable refs so React state changes never tear down the WebGL context
    const doorStatesRef = useRef<DoorStateMap>(doorStates);
    const autoSpinRef = useRef<boolean>(autoSpin);
    const loopDurationRef = useRef<number>(loopDurationSec);
    const backdropRef = useRef<SceneBackdropId>(backdrop);
    const plateTextRef = useRef<string>(plateText);
    const carColorRef = useRef<string>(carColorHex || DEFAULT_CAR_COLOR);
    const glowColorRef = useRef<string>(glowColorHex || DEFAULT_GLOW_COLOR);
    const floorColorRef = useRef<string>(floorColorHex || DEFAULT_FLOOR_COLOR);
    const bgColorRef = useRef<string>(backgroundColorHex || DEFAULT_BG_COLOR);
    const lastAppliedCarColorRef = useRef<string>(carColorHex || DEFAULT_CAR_COLOR);
    const isRecordingRef = useRef<boolean>(false);
    const cancelRecordRef = useRef<boolean>(false);

    // Three.js scene handles
    const rigRef = useRef<AstraStationRig | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const studioFloorRef = useRef<THREE.Mesh | null>(null);
    const isSoftwareGlRef = useRef<boolean>(false);
    const cameraTransitionRef = useRef<{
      active: boolean;
      pos: THREE.Vector3;
      target: THREE.Vector3;
    }>({
      active: false,
      pos: new THREE.Vector3(),
      target: new THREE.Vector3(),
    });

    // Keep refs synced with props
    useEffect(() => {
      doorStatesRef.current = doorStates;
    }, [doorStates]);

    useEffect(() => {
      autoSpinRef.current = autoSpin;
    }, [autoSpin]);

    useEffect(() => {
      loopDurationRef.current = loopDurationSec;
    }, [loopDurationSec]);

    useEffect(() => {
      plateTextRef.current = plateText;
      rigRef.current?.updatePlateText(plateText);
    }, [plateText]);

    useEffect(() => {
      const hex = glowColorHex || DEFAULT_GLOW_COLOR;
      glowColorRef.current = hex;
      rigRef.current?.updateGlowColors(hex, deriveGlowSecondaryHex(hex));
    }, [glowColorHex]);

    useEffect(() => {
      const hex = carColorHex || DEFAULT_CAR_COLOR;
      carColorRef.current = hex;
      if (rigRef.current && lastAppliedCarColorRef.current !== hex) {
        lastAppliedCarColorRef.current = hex;
        rigRef.current.updateCarColor(hex);
      }
    }, [carColorHex]);

    useEffect(() => {
      const hex = floorColorHex || DEFAULT_FLOOR_COLOR;
      floorColorRef.current = hex;
      const floor = studioFloorRef.current;
      if (floor) {
        (floor.material as THREE.MeshStandardMaterial).color.set(hex);
      }
    }, [floorColorHex]);

    const applyBackdropToScene = (
      mode: SceneBackdropId,
      renderer: THREE.WebGLRenderer,
      scene: THREE.Scene,
      rig: AstraStationRig,
      studioFloor: THREE.Mesh
    ) => {
      const customBg = new THREE.Color(bgColorRef.current || DEFAULT_BG_COLOR);
      if (mode === 'transparent') {
        scene.background = null;
        scene.fog = null;
        renderer.setClearColor(0x000000, 0);
        rig.contactShadow.visible = false;
        studioFloor.visible = false;
      } else if (mode === 'chroma-green') {
        scene.background = new THREE.Color(0x00ff00);
        scene.fog = null;
        renderer.setClearColor(0x00ff00, 1);
        rig.contactShadow.visible = false;
        studioFloor.visible = false;
      } else if (mode === 'pure-black') {
        scene.background = new THREE.Color(0x000000);
        scene.fog = null;
        renderer.setClearColor(0x000000, 1);
        rig.contactShadow.visible = false;
        studioFloor.visible = false;
      } else if (mode === 'custom-color') {
        scene.background = customBg;
        scene.fog = null;
        renderer.setClearColor(customBg, 1);
        rig.contactShadow.visible = false;
        studioFloor.visible = false;
      } else {
        scene.background = customBg;
        scene.fog = new THREE.FogExp2(customBg.getHex(), 0.042);
        renderer.setClearColor(customBg, 1);
        rig.contactShadow.visible = true;
        studioFloor.visible = true;
      }
    };

    useEffect(() => {
      backdropRef.current = backdrop;
      bgColorRef.current = backgroundColorHex || DEFAULT_BG_COLOR;
      if (
        rendererRef.current &&
        sceneRef.current &&
        rigRef.current &&
        studioFloorRef.current &&
        !isRecordingRef.current
      ) {
        applyBackdropToScene(
          backdrop,
          rendererRef.current,
          sceneRef.current,
          rigRef.current,
          studioFloorRef.current
        );
      }
    }, [backdrop, backgroundColorHex]);

    // Helper: snap all doors immediately to a given state (used for clean batch video export)
    const snapDoorsToState = (rig: AstraStationRig, states: DoorStateMap) => {
      (Object.keys(rig.parts) as DoorPartId[]).forEach((id) => {
        const part: AnimatedPartRig = rig.parts[id];
        const openVal = states[id] ? 1 : 0;
        part.currentProgress = openVal;
        const angle = THREE.MathUtils.lerp(
          part.closedAngle,
          part.openAngle,
          openVal
        );
        if (part.axis === 'x') part.pivot.rotation.x = angle;
        else part.pivot.rotation.y = angle;
        part.glow.setIntensity(openVal);
        part.interiorLight.intensity = openVal * part.baseLightIntensity;
      });
    };

    // Single seamless 360° loop video recording routine
    const recordSingle360Loop = async (
      config: VideoExportConfig,
      fileSlug: string,
      overrideDoors?: DoorStateMap,
      batchMeta?: { index: number; total: number }
    ): Promise<void> => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      const rig = rigRef.current;
      const studioFloor = studioFloorRef.current;
      const mount = mountRef.current;

      if (
        !renderer ||
        !scene ||
        !camera ||
        !controls ||
        !rig ||
        !studioFloor ||
        !mount
      ) {
        throw new Error('3D-viewport is nog niet gereed.');
      }

      if (typeof MediaRecorder === 'undefined') {
        throw new Error(
          'Video-opname (MediaRecorder) wordt niet ondersteund door deze browser.'
        );
      }

      const resOption =
        VIDEO_RESOLUTIONS.find((r) => r.id === config.resolution) ??
        VIDEO_RESOLUTIONS[0];
      const { mimeType, ext } = pickBestVideoMimeType();

      // Save interactive viewport state
      const prevWidth = mount.clientWidth || window.innerWidth;
      const prevHeight = mount.clientHeight || window.innerHeight;
      const prevPixelRatio = renderer.getPixelRatio();
      const prevBackdrop = backdropRef.current;
      const prevTurnY = rig.turntable.rotation.y;
      const prevDoorsSnapshot: DoorStateMap = { ...doorStatesRef.current };

      isRecordingRef.current = true;
      controls.enabled = false;

      try {
        // Apply exact export resolution internally while keeping CSS viewport layout intact
        renderer.setPixelRatio(1);
        renderer.setSize(resOption.width, resOption.height, false);
        camera.aspect = resOption.width / resOption.height;
        camera.updateProjectionMatrix();

        // Apply export backdrop
        applyBackdropToScene(
          config.backdrop,
          renderer,
          scene,
          rig,
          studioFloor
        );

        // Snap doors if overriding for batch export, or ensure currently open doors are settled
        snapDoorsToState(rig, overrideDoors ?? doorStatesRef.current);

        // Pre-render exact start frame before opening recorder stream
        const startAngle = prevTurnY;
        rig.turntable.rotation.y = startAngle;
        (Object.values(rig.parts) as AnimatedPartRig[]).forEach((p) => {
          p.glow.setPhase(0);
        });
        renderer.render(scene, camera);

        const stream = renderer.domElement.captureStream(config.fps);
        const recorderOptions: MediaRecorderOptions = {
          videoBitsPerSecond: resOption.bitrate,
        };
        if (mimeType) {
          recorderOptions.mimeType = mimeType;
        }

        const recorder = new MediaRecorder(stream, recorderOptions);
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunks.push(ev.data);
          }
        };

        const stoppedPromise = new Promise<Blob>((resolve, reject) => {
          recorder.onstop = () => {
            const blob = new Blob(chunks, {
              type: mimeType || 'video/webm',
            });
            resolve(blob);
          };
          recorder.onerror = () => {
            reject(new Error('Fout tijdens het opnemen van de video.'));
          };
        });

        recorder.start(250);

        const durationMs = config.durationSec * 1000;
        const startTime = performance.now();
        // Calm, unhurried integer glow loops per 360° spin so loop point stays 100% seamless
        const glowCyclesPer360 = Math.max(2, Math.round(config.durationSec / 4));

        await new Promise<void>((resolve) => {
          const stepRecord = () => {
            if (cancelRecordRef.current) {
              resolve();
              return;
            }
            const elapsed = performance.now() - startTime;
            const t = Math.min(1, elapsed / durationMs);

            rig.turntable.rotation.y = startAngle + t * Math.PI * 2;
            const phase = t * glowCyclesPer360;
            (Object.values(rig.parts) as AnimatedPartRig[]).forEach((part) => {
              part.glow.setPhase(phase);
            });

            renderer.render(scene, camera);

            onExportProgress({
              active: true,
              progress: t,
              label: `${fileSlug} · ${resOption.id.toUpperCase()} (${Math.round(
                t * 360
              )}°)`,
              batchIndex: batchMeta?.index,
              batchTotal: batchMeta?.total,
            });

            if (t >= 1) {
              resolve();
            } else {
              requestAnimationFrame(stepRecord);
            }
          };
          requestAnimationFrame(stepRecord);
        });

        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        stream.getTracks().forEach((tr) => tr.stop());

        const videoBlob = await stoppedPromise;

        if (!cancelRecordRef.current && videoBlob.size > 0) {
          const cleanPlate = (plateTextRef.current.trim() || 'MAXIMUS')
            .toUpperCase()
            .replace(/[^A-Z0-9-]/g, '');
          const resTag =
            config.resolution === '4k'
              ? '4K'
              : config.resolution === '1080p'
                ? '1080p'
                : '1080x1080';
          const filename = `astra-j-station-${cleanPlate}-${fileSlug}-${resTag}-360loop.${ext}`;
          downloadBlob(videoBlob, filename);
        }
      } finally {
        // Restore interactive viewport cleanly
        renderer.setPixelRatio(prevPixelRatio);
        renderer.setSize(prevWidth, prevHeight, false);
        camera.aspect = prevWidth / prevHeight;
        camera.updateProjectionMatrix();
        applyBackdropToScene(prevBackdrop, renderer, scene, rig, studioFloor);
        snapDoorsToState(rig, prevDoorsSnapshot);
        controls.enabled = true;
        isRecordingRef.current = false;
      }
    };

    useImperativeHandle(ref, () => ({
      setCameraPreset(preset: CameraPresetId) {
        const cfg = CAMERA_PRESETS[preset];
        cameraTransitionRef.current = {
          active: true,
          pos: new THREE.Vector3(...cfg.pos),
          target: new THREE.Vector3(...cfg.target),
        };
      },

      cancelExport() {
        cancelRecordRef.current = true;
      },

      async exportCurrentLoopVideo(config: VideoExportConfig, fileSlug: string) {
        if (isRecordingRef.current) return;
        cancelRecordRef.current = false;
        onExportError(null);
        try {
          await recordSingle360Loop(config, fileSlug);
        } catch (err) {
          onExportError(
            err instanceof Error
              ? err.message
              : 'Video-export mislukt. Probeer 1080p of Chrome/Edge.'
          );
        } finally {
          onExportProgress({ active: false, progress: 0, label: '' });
        }
      },

      async exportAllSixVideos(config: VideoExportConfig) {
        if (isRecordingRef.current) return;
        cancelRecordRef.current = false;
        onExportError(null);
        try {
          for (let i = 0; i < DOOR_PRESETS.length; i++) {
            if (cancelRecordRef.current) break;
            const preset = DOOR_PRESETS[i];
            await recordSingle360Loop(
              config,
              preset.fileSlug,
              createSingleDoorState(preset.id),
              { index: i + 1, total: DOOR_PRESETS.length }
            );
            // Brief breathing room between browser downloads
            await new Promise((r) => window.setTimeout(r, 350));
          }
        } catch (err) {
          onExportError(
            err instanceof Error
              ? err.message
              : 'Batch video-export onderbroken.'
          );
        } finally {
          onExportProgress({ active: false, progress: 0, label: '' });
        }
      },

      async exportPngSnapshot(config: VideoExportConfig, fileSlug: string) {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        const rig = rigRef.current;
        const studioFloor = studioFloorRef.current;
        const mount = mountRef.current;

        if (!renderer || !scene || !camera || !rig || !studioFloor || !mount) {
          return;
        }
        onExportError(null);

        const resOption =
          VIDEO_RESOLUTIONS.find((r) => r.id === config.resolution) ??
          VIDEO_RESOLUTIONS[0];
        const prevWidth = mount.clientWidth || window.innerWidth;
        const prevHeight = mount.clientHeight || window.innerHeight;
        const prevPixelRatio = renderer.getPixelRatio();
        const prevBackdrop = backdropRef.current;

        try {
          renderer.setPixelRatio(1);
          renderer.setSize(resOption.width, resOption.height, false);
          camera.aspect = resOption.width / resOption.height;
          camera.updateProjectionMatrix();
          applyBackdropToScene(
            config.backdrop,
            renderer,
            scene,
            rig,
            studioFloor
          );
          renderer.render(scene, camera);

          await new Promise<void>((resolve, reject) => {
            renderer.domElement.toBlob((blob) => {
              if (!blob) {
                reject(new Error('PNG-snapshot mislukt'));
                return;
              }
              const cleanPlate = (plateTextRef.current.trim() || 'MAXIMUS')
                .toUpperCase()
                .replace(/[^A-Z0-9-]/g, '');
              downloadBlob(
                blob,
                `astra-j-station-${cleanPlate}-${fileSlug}-${resOption.width}x${resOption.height}.png`
              );
              resolve();
            }, 'image/png');
          });
        } catch (err) {
          onExportError(
            err instanceof Error ? err.message : 'PNG-snapshot mislukt.'
          );
        } finally {
          renderer.setPixelRatio(prevPixelRatio);
          renderer.setSize(prevWidth, prevHeight, false);
          camera.aspect = prevWidth / prevHeight;
          camera.updateProjectionMatrix();
          applyBackdropToScene(prevBackdrop, renderer, scene, rig, studioFloor);
        }
      },
    }));

    // Mount Three.js scene ONCE
    useEffect(() => {
      const mount = mountRef.current;
      if (!mount) return;

      const isSoftwareGl = detectSoftwareWebGL();
      isSoftwareGlRef.current = isSoftwareGl;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          alpha: true,
          premultipliedAlpha: false,
          preserveDrawingBuffer: false,
          powerPreference: 'high-performance',
        });
      } catch {
        setWebglUnavailable(true);
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
      );
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';

      const initW = mount.clientWidth || window.innerWidth;
      const initH = mount.clientHeight || window.innerHeight;
      renderer.setSize(initW, initH, false);
      mount.innerHTML = '';
      mount.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const scene = new THREE.Scene();
      sceneRef.current = scene;

      // Custom Automotive Softbox Cyclorama Studio Environment for liquid-black & chrome reflections
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const studioEnvScene = createAutomotiveStudioScene();
      const envRT = pmremGenerator.fromScene(studioEnvScene, 0.03);
      scene.environment = envRT.texture;
      studioEnvScene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
          ((obj as THREE.Mesh).material as THREE.Material).dispose();
        }
      });
      pmremGenerator.dispose();

      // Camera
      const camera = new THREE.PerspectiveCamera(34, initW / initH, 0.1, 60);
      camera.position.set(...CAMERA_PRESETS.hero.pos);
      cameraRef.current = camera;

      // OrbitControls
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(...CAMERA_PRESETS.hero.target);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.enablePan = false;
      controls.minDistance = 3.6;
      controls.maxDistance = 12.5;
      controls.minPolarAngle = 0.2;
      controls.maxPolarAngle = Math.PI / 2 - 0.03;
      controls.update();
      controlsRef.current = controls;

      // Cancel scripted camera transition immediately if user starts orbiting
      const onControlStart = () => {
        cameraTransitionRef.current.active = false;
      };
      controls.addEventListener('start', onControlStart);

      // Balanced 3-Point Automotive Studio Lighting Rig
      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e2430, 0.72);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.35);
      keyLight.position.set(5.5, 7.5, 5.2);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 22;
      keyLight.shadow.camera.left = -4.2;
      keyLight.shadow.camera.right = 4.2;
      keyLight.shadow.camera.top = 4.2;
      keyLight.shadow.camera.bottom = -4.2;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      // Cool rim light separating jet-black stationwagen edges from dark/transparent backgrounds
      const rimLight = new THREE.DirectionalLight(0xc7e0ff, 1.85);
      rimLight.position.set(-5.8, 4.2, -5.5);
      scene.add(rimLight);

      const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.85);
      fillLight.position.set(-4.5, 2.5, 4.0);
      scene.add(fillLight);

      // Studio Softbox Area Lights for sleek showroom paint streaks (GPU only)
      if (!isSoftwareGl) {
        RectAreaLightUniformsLib.init();
        const topSoftbox = new THREE.RectAreaLight(0xffffff, 2.6, 5.2, 2.4);
        topSoftbox.position.set(0, 4.4, 0.2);
        topSoftbox.lookAt(0, 0.8, 0);
        scene.add(topSoftbox);

        const sideSoftbox = new THREE.RectAreaLight(0xdbeafe, 1.9, 4.4, 1.1);
        sideSoftbox.position.set(4.2, 1.8, 0.5);
        sideSoftbox.lookAt(0, 0.75, 0);
        scene.add(sideSoftbox);
      }

      // Customizable showroom floor (shown in 'studio-dark' backdrop mode)
      const floorGeo = new THREE.CircleGeometry(14, 64);
      const floorMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(floorColorRef.current),
        roughness: 0.42,
        metalness: 0.25,
      });
      const studioFloor = new THREE.Mesh(floorGeo, floorMat);
      studioFloor.rotation.x = -Math.PI / 2;
      studioFloor.position.y = -0.002;
      studioFloor.receiveShadow = true;
      scene.add(studioFloor);
      studioFloorRef.current = studioFloor;

      // Build the Opel Astra J Sports Tourer Stationwagen with custom plate & paint!
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      lastAppliedCarColorRef.current = carColorRef.current;
      const rig = buildAstraStation(
        maxAniso,
        plateTextRef.current,
        carColorRef.current
      );
      scene.add(rig.root);
      rigRef.current = rig;

      // Apply initial backdrop & glow color
      rig.updateGlowColors(
        glowColorRef.current,
        deriveGlowSecondaryHex(glowColorRef.current)
      );
      applyBackdropToScene(
        backdropRef.current,
        renderer,
        scene,
        rig,
        studioFloor
      );

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // WebGL context lost / restored resilience
      const onContextLost = (e: Event) => {
        e.preventDefault();
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);

      // ResizeObserver for crisp viewport sizing
      const resizeObserver = new ResizeObserver(() => {
        if (isRecordingRef.current || !mount) return;
        const w = mount.clientWidth;
        const h = mount.clientHeight;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
        }
      });
      resizeObserver.observe(mount);

      // Render Loop (with software-WebGL afterDraw pacing per Three.js skill spec)
      let frameId = 0;
      let disposed = false;
      let lastTime = performance.now();
      let glowPhase = 0;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state =
            sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const tick = () => {
        if (disposed) return;

        const now = performance.now();
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        if (!isRecordingRef.current) {
          // 1. Smooth 360° turntable rotation
          const dur = Math.max(2, loopDurationRef.current);
          if (autoSpinRef.current) {
            rig.turntable.rotation.y =
              (rig.turntable.rotation.y + (Math.PI * 2 * dt) / dur) %
              (Math.PI * 2);
          }

          // 2. Calm, unhurried running glow phase synchronized cleanly to full 360° loop
          const glowCyclesPerLoop = Math.max(2, Math.round(dur / 4));
          glowPhase += (glowCyclesPerLoop * dt) / dur;

          // 3. Smooth, weighty damped door / hood / tailgate kinematics
          const targetStates = doorStatesRef.current;
          (Object.keys(rig.parts) as DoorPartId[]).forEach((id) => {
            const part = rig.parts[id];
            const goal = targetStates[id] ? 1 : 0;
            part.currentProgress = THREE.MathUtils.damp(
              part.currentProgress,
              goal,
              3.8,
              dt
            );
            const p = part.currentProgress;
            const angle = THREE.MathUtils.lerp(
              part.closedAngle,
              part.openAngle,
              p
            );
            if (part.axis === 'x') part.pivot.rotation.x = angle;
            else part.pivot.rotation.y = angle;

            // Running glow intensity scales smoothly as the door swings open
            const glowStrength = THREE.MathUtils.smoothstep(p, 0.04, 0.55);
            part.glow.setIntensity(glowStrength);
            part.glow.setPhase(glowPhase);

            // Calm breathing interior doorway light
            const pulse = 0.8 + 0.2 * Math.sin(glowPhase * Math.PI * 2);
            part.interiorLight.intensity =
              glowStrength * part.baseLightIntensity * pulse;
          });

          // 4. Calm camera preset transitions (canceled if user drags)
          if (cameraTransitionRef.current.active) {
            _camGoalPos.copy(cameraTransitionRef.current.pos);
            _camGoalTarget.copy(cameraTransitionRef.current.target);
            camera.position.lerp(_camGoalPos, 1 - Math.exp(-3.8 * dt));
            controls.target.lerp(_camGoalTarget, 1 - Math.exp(-3.8 * dt));
            if (
              camera.position.distanceTo(_camGoalPos) < 0.02 &&
              controls.target.distanceTo(_camGoalTarget) < 0.02
            ) {
              cameraTransitionRef.current.active = false;
            }
          }

          controls.update();
          renderer.render(scene, camera);
        }

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      frameId = requestAnimationFrame(tick);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        controls.removeEventListener('start', onControlStart);
        controls.dispose();
        renderer.domElement.removeEventListener(
          'webglcontextlost',
          onContextLost
        );
        rig.dispose();
        floorGeo.dispose();
        floorMat.dispose();
        envRT.dispose();
        renderer.dispose();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (webglUnavailable) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-[#0B0E14] text-slate-300 p-8 text-center">
          <div className="max-w-md space-y-2">
            <h2 className="font-display text-xl font-semibold text-white">
              WebGL 3D-weergave niet beschikbaar
            </h2>
            <p className="text-sm text-slate-400">
              Schakel hardwareversnelling in je browser in om de 3D Opel Astra J
              Sports Tourer en 4K video-export te gebruiken.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`relative w-full h-full overflow-hidden ${
          backdrop === 'transparent' ? 'bg-checker-dark' : ''
        }`}
      >
        {/* Dedicated isolated WebGL canvas mount — never shares children with React overlays */}
        <div ref={mountRef} className="w-full h-full" />
      </div>
    );
  }
);
