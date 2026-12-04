import * as THREE from 'three';

export interface RunningGlowMaterialPair {
  coreMaterial: THREE.ShaderMaterial;
  haloMaterial: THREE.ShaderMaterial;
  panelAuraMaterial: THREE.ShaderMaterial;
  setIntensity: (intensity: number) => void;
  setPhase: (phaseCycles: number) => void;
  setColors: (primaryHex: string, secondaryHex: string) => void;
  dispose: () => void;
}

const VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vUv = uv;
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

/**
 * Custom GLSL fragment shader producing an intense pulsing + continuously running
 * red contour glow around the open door, hood, or station tailgate.
 * Preserves pure WebGL alpha transparency for VP9 transparent WebM exports.
 */
const TUBE_FRAGMENT_SHADER = `
  uniform float uPhase;
  uniform float uIntensity;
  uniform float uIsHalo;
  uniform vec3 uColorPrimary;
  uniform vec3 uColorHot;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  float cometWave(float u, float headPos, float tailLen) {
    float d = fract(headPos - u);
    float head = smoothstep(0.045, 0.0, d);
    float tail = exp(-d / tailLen) * smoothstep(0.0, 0.018, d);
    return clamp(head + tail, 0.0, 1.0);
  }

  void main() {
    if (uIntensity <= 0.002) discard;

    // Two opposing running comets tracing smoothly around the open panel edge
    float runnerA = cometWave(vUv.x, fract(uPhase), 0.22);
    float runnerB = cometWave(vUv.x, fract(uPhase + 0.5), 0.22);
    float runner = max(runnerA, runnerB);

    // Calm, smooth breathing heartbeat pulse synchronized to integer cycles of uPhase
    float pulse = 0.48 + 0.52 * (0.5 + 0.5 * sin(uPhase * 6.2831853));

    vec3 viewDir = normalize(vViewPos);
    float facing = abs(dot(normalize(vNormalView), viewDir));
    float radial = uIsHalo > 0.5
      ? pow(clamp(facing, 0.0, 1.0), 1.95)
      : pow(clamp(facing, 0.0, 1.0), 0.55);

    float energy = (0.45 * pulse + 1.05 * runner) * uIntensity;
    vec3 col = mix(uColorPrimary, uColorHot, clamp(runner * 0.72, 0.0, 1.0));

    float alpha = uIsHalo > 0.5
      ? clamp(energy * radial * 0.72, 0.0, 0.94)
      : clamp((0.55 * pulse + 0.95 * runner) * radial * uIntensity, 0.0, 1.0);

    vec3 outRgb = col * (uIsHalo > 0.5 ? 1.25 : 1.65);
    gl_FragColor = vec4(outRgb, alpha);
  }
`;

/**
 * Pulsating Fresnel surface wash over the open door/lid itself so the entire open
 * panel radiates a rich red pulsating sheen while the rest of the car remains pure black!
 */
const AURA_FRAGMENT_SHADER = `
  uniform float uPhase;
  uniform float uIntensity;
  uniform vec3 uColorPrimary;
  uniform vec3 uColorHot;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    if (uIntensity <= 0.002) discard;

    vec3 viewDir = normalize(vViewPos);
    float ndotv = abs(dot(normalize(vNormalView), viewDir));
    float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.1);

    // Calm sweeping pulse wave across the open door surface
    float pulse = 0.42 + 0.58 * (0.5 + 0.5 * sin(uPhase * 6.2831853));
    float sweep = 0.5 + 0.5 * sin((vUv.x + vUv.y) * 3.5 - uPhase * 6.2831853);

    vec3 col = mix(uColorPrimary, uColorHot, fresnel * 0.45);
    float alpha = (0.12 + 0.38 * fresnel + 0.12 * sweep) * pulse * uIntensity;

    gl_FragColor = vec4(col * 1.25, clamp(alpha, 0.0, 0.65));
  }
`;

export function createRunningGlowMaterials(
  primaryHex: string,
  secondaryHex: string
): RunningGlowMaterialPair {
  const cPrimary = new THREE.Color(primaryHex);
  const cHot = new THREE.Color(secondaryHex);

  const coreMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uPhase: { value: 0 },
      uIntensity: { value: 0 },
      uIsHalo: { value: 0.0 },
      uColorPrimary: { value: cPrimary.clone() },
      uColorHot: { value: cHot.clone() },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: TUBE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });

  const haloMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uPhase: { value: 0 },
      uIntensity: { value: 0 },
      uIsHalo: { value: 1.0 },
      uColorPrimary: { value: cPrimary.clone() },
      uColorHot: { value: cHot.clone() },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: TUBE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const panelAuraMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uPhase: { value: 0 },
      uIntensity: { value: 0 },
      uColorPrimary: { value: cPrimary.clone() },
      uColorHot: { value: cHot.clone() },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: AURA_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  return {
    coreMaterial,
    haloMaterial,
    panelAuraMaterial,
    setIntensity(intensity: number) {
      coreMaterial.uniforms.uIntensity.value = intensity;
      haloMaterial.uniforms.uIntensity.value = intensity;
      panelAuraMaterial.uniforms.uIntensity.value = intensity;
    },
    setPhase(phaseCycles: number) {
      coreMaterial.uniforms.uPhase.value = phaseCycles;
      haloMaterial.uniforms.uPhase.value = phaseCycles;
      panelAuraMaterial.uniforms.uPhase.value = phaseCycles;
    },
    setColors(pHex: string, sHex: string) {
      coreMaterial.uniforms.uColorPrimary.value.set(pHex);
      coreMaterial.uniforms.uColorHot.value.set(sHex);
      haloMaterial.uniforms.uColorPrimary.value.set(pHex);
      haloMaterial.uniforms.uColorHot.value.set(sHex);
      panelAuraMaterial.uniforms.uColorPrimary.value.set(pHex);
      panelAuraMaterial.uniforms.uColorHot.value.set(sHex);
    },
    dispose() {
      coreMaterial.dispose();
      haloMaterial.dispose();
      panelAuraMaterial.dispose();
    },
  };
}
