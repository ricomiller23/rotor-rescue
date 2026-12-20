import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { QualityLevel, QUALITY_PRESETS } from './types';

let gradient3Tex: THREE.DataTexture | null = null;
let gradient4Tex: THREE.DataTexture | null = null;

/**
 * Creates a stepped 1D DataTexture for crisp anime cel-shading bands.
 */
export function getToonGradient(bands: 3 | 4 = 4): THREE.DataTexture {
  if (bands === 3 && gradient3Tex) return gradient3Tex;
  if (bands === 4 && gradient4Tex) return gradient4Tex;

  const values =
    bands === 3 ? [68, 155, 255] : [55, 118, 192, 255];
  const data = new Uint8Array(values.length * 4);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    data[i * 4 + 0] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, values.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  if (bands === 3) gradient3Tex = tex;
  else gradient4Tex = tex;
  return tex;
}

export interface ToonMaterialOptions {
  color: THREE.ColorRepresentation;
  bands?: 3 | 4;
  rimColor?: THREE.ColorRepresentation;
  rimStrength?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
}

/**
 * Creates a stepped MeshToonMaterial enhanced with an anime Fresnel rim light.
 */
export function createToonMaterial(opts: ToonMaterialOptions): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color: opts.color,
    gradientMap: getToonGradient(opts.bands ?? 4),
    emissive: opts.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });

  const rimStrength = opts.rimStrength ?? 0.32;
  if (rimStrength > 0) {
    const rimCol = new THREE.Color(opts.rimColor ?? 0xfff3d6);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRimColor = { value: rimCol };
      shader.uniforms.uRimStrength = { value: rimStrength };
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        uniform float uRimStrength;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `vec3 viewDirNorm = normalize(vViewPosition);
        float rimDot = 1.0 - max(dot(normalize(normal), viewDirNorm), 0.0);
        float rimBand = smoothstep(0.58, 0.72, rimDot);
        gl_FragColor.rgb += uRimColor * rimBand * uRimStrength;
        #include <dithering_fragment>`
      );
    };
    mat.customProgramCacheKey = () => `toon-rim-${rimStrength.toFixed(2)}`;
  }

  return mat;
}

const outlineMaterialCache = new Map<string, THREE.ShaderMaterial>();

function getOutlineMaterial(thickness: number, colorHex: number): THREE.ShaderMaterial {
  const key = `${thickness.toFixed(4)}_${colorHex}`;
  const cached = outlineMaterialCache.get(key);
  if (cached) return cached;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `
      uniform float uThickness;
      void main() {
        vec3 displaced = position + normalize(normal) * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
  });
  outlineMaterialCache.set(key, mat);
  return mat;
}

/**
 * Adds a crisp inverted-hull ink outline child mesh to a source mesh.
 * Tagged with userData.isOutline = true so quality presets can toggle outlines cleanly.
 */
export function addInkOutline(
  mesh: THREE.Mesh,
  thickness = 0.045,
  colorHex = 0x16141a
): THREE.Mesh {
  const outline = new THREE.Mesh(mesh.geometry, getOutlineMaterial(thickness, colorHex));
  outline.userData.isOutline = true;
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.renderOrder = -1;
  mesh.add(outline);
  return outline;
}

/**
 * Recursively toggles visibility of all inverted-hull ink outlines in a scene.
 */
export function setSceneOutlinesEnabled(root: THREE.Object3D, enabled: boolean): void {
  root.traverse((obj) => {
    if (obj.userData.isOutline) {
      obj.visible = enabled;
    }
  });
}

/**
 * Custom color grading + subtle far-sky/horizon depth-of-field softening shader pass.
 */
const ColorGradeDOFShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uSaturation: { value: 1.12 },
    uContrast: { value: 1.05 },
    uDofAmount: { value: 1.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform vec3 uTint;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uDofAmount;
    varying vec2 vUv;

    void main() {
      vec2 texel = 1.0 / uResolution;
      vec4 base = texture2D(tDiffuse, vUv);

      // Subtle tilt-shift / horizon atmospheric DOF softening on far upper/edge layers
      float edgeDist = abs(vUv.y - 0.36);
      float blurMask = smoothstep(0.28, 0.72, edgeDist) * uDofAmount;
      vec3 col = base.rgb;
      if (blurMask > 0.01) {
        vec2 o = texel * (1.5 * blurMask);
        vec3 blurred = (
          texture2D(tDiffuse, vUv + vec2(o.x, o.y)).rgb +
          texture2D(tDiffuse, vUv + vec2(-o.x, o.y)).rgb +
          texture2D(tDiffuse, vUv + vec2(o.x, -o.y)).rgb +
          texture2D(tDiffuse, vUv + vec2(-o.x, -o.y)).rgb
        ) * 0.25;
        col = mix(col, blurred, clamp(blurMask * 0.65, 0.0, 0.65));
      }

      // Per-level anime color grading
      col *= uTint;
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;

      // Subtle cinematic vignette
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * 0.26;
      col *= clamp(vig, 0.76, 1.0);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), base.a);
    }
  `,
};

export class AnimeRenderPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private gradePass: ShaderPass;
  private quality: QualityLevel = 'high';

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    this.composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5)),
      0.34, // subtle bloom on explosions & muzzle flashes
      0.42,
      0.82
    );
    this.composer.addPass(this.bloomPass);

    this.gradePass = new ShaderPass(ColorGradeDOFShader);
    this.composer.addPass(this.gradePass);
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
    const preset = QUALITY_PRESETS[quality];
    const dpr = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = preset.shadows;
    this.bloomPass.enabled = preset.useBloom;
    this.gradePass.uniforms.uDofAmount.value = preset.useDof ? 1.0 : 0.0;
    setSceneOutlinesEnabled(this.scene, preset.outlines);
    this.resize(window.innerWidth, window.innerHeight);
  }

  public setLevelGrading(
    tint: [number, number, number],
    saturation: number,
    contrast: number,
    isNight: boolean
  ): void {
    this.gradePass.uniforms.uTint.value.set(tint[0], tint[1], tint[2]);
    this.gradePass.uniforms.uSaturation.value = saturation;
    this.gradePass.uniforms.uContrast.value = contrast;
    this.bloomPass.strength = isNight ? 0.5 : 0.32;
    this.bloomPass.threshold = isNight ? 0.72 : 0.84;
  }

  public resize(width: number, height: number): void {
    const preset = QUALITY_PRESETS[this.quality];
    const dpr = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(Math.floor(width * 0.5), Math.floor(height * 0.5));
    this.gradePass.uniforms.uResolution.value.set(width * dpr, height * dpr);
  }

  public render(): void {
    const preset = QUALITY_PRESETS[this.quality];
    if (preset.useComposer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
