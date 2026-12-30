import * as THREE from 'three';
import { createSkyShaderMaterial } from './atmosphere.js';

/**
 * Sets up the Three.js WebGLRenderer, golden-hour procedural sky dome,
 * expanded crisp soft shadows, cool-shadow / warm-key lighting, and
 * dynamic PMREM environment reflections driven by the live sky shader.
 */
export function createGameScene(canvas) {
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    powerPreference: 'high-performance',
  });

  const maxDpr = isMobile ? 1.5 : 2.0;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(window.innerWidth, window.innerHeight);

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9ca6c2);
  // Keep FogExp2 present so Three.js compiles USE_FOG branches (replaced by height/Mie fog shader)
  scene.fog = new THREE.FogExp2(0xb8a8be, 0.00145);

  const camera = new THREE.PerspectiveCamera(
    56,
    window.innerWidth / window.innerHeight,
    0.15,
    4600
  );

  // --- Procedural Golden-Hour Atmospheric Sky Dome ---
  const skyGeo = new THREE.SphereGeometry(2800, 32, 20);
  const skyMat = createSkyShaderMaterial();
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // --- Photographic Lighting (Cool lavender sky fill + warm golden key sun) ---
  const hemiLight = new THREE.HemisphereLight(0xc2c8e8, 0x4f4739, 0.95);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffd29b, 2.8);
  sunLight.position.set(-72, 24, -66);
  sunLight.castShadow = true;

  const shadowSize = isMobile ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  const d = isMobile ? 48 : 68;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.045;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Subtle cool-sky rim light opposite sun so car shoulders pop cleanly
  const rimLight = new THREE.DirectionalLight(0x8faee0, 0.72);
  rimLight.position.set(55, 28, 60);
  scene.add(rimLight);

  // --- Dynamic PMREM Environment Map from Live Sky Shader ---
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader?.();
  const envScene = new THREE.Scene();
  const envSphere = new THREE.Mesh(new THREE.SphereGeometry(60, 20, 14), skyMat);
  envScene.add(envSphere);

  let currentEnvRT = null;
  const rebuildEnvironmentMap = () => {
    try {
      const nextRT = pmrem.fromScene(envScene, 0.025);
      if (currentEnvRT) currentEnvRT.dispose();
      currentEnvRT = nextRT;
      scene.environment = currentEnvRT.texture;
    } catch {
      // Ignore context loss during disposal
    }
  };
  rebuildEnvironmentMap();

  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // --- Staggered Real-Time CubeCamera Reflection Probe (Vale-inspired!) ---
  // Captures live skyline, sakura blossoms, sunset & road around the player into
  // a dual-step 128² HalfFloat cubemap so car paint & glass reflect the real world!
  let cubeRT = null;
  let cubeCamera = null;
  try {
    cubeRT = new THREE.WebGLCubeRenderTarget(128, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    cubeCamera = new THREE.CubeCamera(0.7, 2600, cubeRT);
    scene.add(cubeCamera);
  } catch {
    cubeRT = null;
    cubeCamera = null;
  }

  let probeFaceCursor = 0;
  let probeFrameSkip = 0;
  const _probePos = new THREE.Vector3(1e6, 0, 0);
  const updateReflectionProbe = (playerPos, carRoot, qualityProfile = 'HIGH') => {
    if (!cubeRT || !cubeCamera || qualityProfile === 'LOW') return;
    // Skip dynamic CubeCamera on mobile MEDIUM/LOW for smooth Android FPS
    if (isMobile && qualityProfile !== 'HIGH') return;
    if (isMobile) {
      probeFrameSkip = (probeFrameSkip + 1) & 1;
      if (probeFrameSkip === 1) return;
    }
    const distSq = _probePos.distanceToSquared(playerPos);
    if (distSq < (qualityProfile === 'HIGH' && !isMobile ? 2.5 : 8.0) && probeFaceCursor === 0) return;

    const facesPerFrame = !isMobile && qualityProfile === 'HIGH' ? 2 : 1;
    if (probeFaceCursor === 0) {
      _probePos.copy(playerPos);
      cubeCamera.position.set(playerPos.x, playerPos.y + 1.35, playerPos.z);
      cubeCamera.updateMatrixWorld(true);
    }

    const prevAutoShadow = renderer.shadowMap.autoUpdate;
    const prevTarget = renderer.getRenderTarget();
    const prevFace = renderer.getActiveCubeFace();
    const prevMip = renderer.getActiveMipmapLevel();
    const prevCarVis = carRoot ? carRoot.visible : true;
    const prevSkyPosX = skyMesh.position.x;
    const prevSkyPosZ = skyMesh.position.z;

    renderer.shadowMap.autoUpdate = false;
    if (carRoot) carRoot.visible = false;
    skyMesh.position.set(cubeCamera.position.x, 0, cubeCamera.position.z);

    try {
      const end = Math.min(6, probeFaceCursor + facesPerFrame);
      for (; probeFaceCursor < end; probeFaceCursor++) {
        cubeRT.texture.generateMipmaps = probeFaceCursor === 5;
        renderer.setRenderTarget(cubeRT, probeFaceCursor);
        renderer.render(scene, cubeCamera.children[probeFaceCursor]);
      }
    } catch {
      probeFaceCursor = 0;
    } finally {
      renderer.setRenderTarget(prevTarget, prevFace, prevMip);
      if (carRoot) carRoot.visible = prevCarVis;
      skyMesh.position.set(prevSkyPosX, 0, prevSkyPosZ);
      renderer.shadowMap.autoUpdate = prevAutoShadow;
    }

    if (probeFaceCursor >= 6) {
      probeFaceCursor = 0;
      try {
        const nextRT = pmrem.fromCubemap(cubeRT.texture);
        if (currentEnvRT) currentEnvRT.dispose();
        currentEnvRT = nextRT;
        scene.environment = currentEnvRT.texture;
      } catch {
        // Ignore context loss
      }
    }
  };

  const resetReflectionProbe = () => {
    _probePos.set(1e6, 0, 0);
    probeFaceCursor = 0;
  };

  return {
    renderer,
    scene,
    camera,
    sunLight,
    hemiLight,
    rimLight,
    skyMat,
    skyMesh,
    pmrem,
    cubeRT,
    get currentEnvRT() {
      return currentEnvRT;
    },
    rebuildEnvironmentMap,
    updateReflectionProbe,
    resetReflectionProbe,
    maxAnisotropy,
    isMobile,
  };
}
