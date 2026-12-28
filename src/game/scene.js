import * as THREE from 'three';

/**
 * Sets up the Three.js WebGLRenderer, scene lighting, golden-hour sky dome,
 * fog, and procedural environment reflections (optimized for desktop & Android).
 */
export function createGameScene(canvas) {
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile, // Save fill-rate on mobile GPUs
    powerPreference: 'high-performance',
  });

  // Clamp DPR for smooth framerates on high-DPI Android displays
  const maxDpr = isMobile ? 1.5 : 2.0;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(window.innerWidth, window.innerHeight);

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9bc0e0);
  scene.fog = new THREE.FogExp2(0xc9dae9, 0.0024);

  const camera = new THREE.PerspectiveCamera(
    58,
    window.innerWidth / window.innerHeight,
    0.15,
    1800
  );

  // --- Sky Gradient Dome ---
  const skyGeo = new THREE.SphereGeometry(750, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x285b96) },
      midColor: { value: new THREE.Color(0x88b6de) },
      bottomColor: { value: new THREE.Color(0xead8be) },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        vec3 col = mix(bottomColor, midColor, smoothstep(-0.08, 0.22, h));
        col = mix(col, topColor, smoothstep(0.22, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // --- Lighting ---
  const hemiLight = new THREE.HemisphereLight(0xcfe4ff, 0x6c614b, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.5);
  sunLight.position.set(48, 62, 36);
  sunLight.castShadow = true;

  const shadowSize = isMobile ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 180;
  const d = 32;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Subtle rim light for metallic car reflections
  const rimLight = new THREE.DirectionalLight(0x9bc4f0, 0.65);
  rimLight.position.set(-35, 22, -45);
  scene.add(rimLight);

  // Lightweight procedural environment map so clearcoat paint & glass gleam
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), skyMat));
  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  return {
    renderer,
    scene,
    camera,
    sunLight,
    hemiLight,
    rimLight,
    skyMat,
    maxAnisotropy,
    isMobile,
  };
}
