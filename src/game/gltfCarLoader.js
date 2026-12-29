import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const MODEL_CACHE = new Map();
let sharedGltfLoader = null;

function getGltfLoader() {
  if (!sharedGltfLoader) {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('./draco/');
    dracoLoader.preload();

    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setDRACOLoader(dracoLoader);
  }
  return sharedGltfLoader;
}

/**
 * Loads and caches a Draco-compressed GLB car model (e.g. './models/ferrari.glb').
 * Uses relative './' paths so it works identically on localhost and GitHub Pages.
 */
export function loadCarGLB(url) {
  if (!MODEL_CACHE.has(url)) {
    const promise = new Promise((resolve, reject) => {
      getGltfLoader().load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => reject(err)
      );
    });
    MODEL_CACHE.set(url, promise);
  }
  return MODEL_CACHE.get(url).then((scene) => SkeletonUtils.clone(scene));
}

/**
 * Attaches the loaded Ferrari 458 Italia GLB (CC BY 4.0 by vicent091036,
 * via Three.js official examples) into the existing carMesh hierarchy so
 * physics, suspension, spinning/steering wheels, calipers, steering wheel,
 * brake lights, headlights, and live workshop paint customization all work seamlessly.
 */
export function buildFerrariGLBHierarchy({
  gltfScene,
  paintMat,
  carbonMat,
  chromeMat,
  alloyMat,
  headlightMat,
  tailLightMat,
  caliperMat,
  mods,
  id,
}) {
  const glbBody = new THREE.Group();
  const wheels = [];
  let steeringWheel = null;

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a0f18,
    metalness: 0.25,
    roughness: 0.04,
    transparent: true,
    opacity: 0.44,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.0,
    side: THREE.DoubleSide,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x15181d,
    metalness: 0.06,
    roughness: 0.80,
  });

  const trimDarkMat = new THREE.MeshStandardMaterial({
    color: 0x181c23,
    metalness: 0.32,
    roughness: 0.48,
  });

  const interiorDarkMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    metalness: 0.05,
    roughness: 0.82,
  });

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x3b1f1e,
    metalness: 0.04,
    roughness: 0.62,
  });

  // Select wheel rim finish based on workshop wheelDesign
  const design = mods.wheelDesign || 'sport_5';
  const rimFinishMat =
    design === 'track_dish'
      ? chromeMat
      : design === 'offroad'
        ? new THREE.MeshStandardMaterial({ color: 0x262a33, metalness: 0.72, roughness: 0.34 })
        : design === 'mesh_10'
          ? new THREE.MeshStandardMaterial({ color: 0xa38956, metalness: 0.88, roughness: 0.22 })
          : alloyMat;

  // Apply realistic PBR clearcoat / glass / carbon / chrome / tire / emissive materials
  const applyMat = (obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const mName = obj.material?.name || '';
    const oName = obj.name || '';

    // Check specific node names FIRST so shared materials never mis-assign brakes/grilles/wipers!
    if (oName === 'grills' || oName === 'wipers' || oName === 'trim') {
      obj.material = trimDarkMat;
    } else if (oName === 'centre') {
      // Preserve Ferrari_Yellow center crest caps instead of overwriting with alloy
      if (mName !== 'Ferrari_Yellow') obj.material = rimFinishMat;
    } else if (oName === 'brakes' || oName === 'steering_red_lights') {
      // Prevent brake housings & dash indicators from glowing bright red like taillights!
      obj.material = oName === 'brakes' ? trimDarkMat : leatherMat;
    } else if (oName === 'brake') {
      obj.material = caliperMat;
    } else if (oName === 'interior_dark') {
      obj.material = interiorDarkMat;
    } else if (mName === 'Body_Color' || oName === 'body') {
      obj.material = paintMat;
    } else if (mName === 'Glass_Gray' || oName === 'glass') {
      obj.material = glassMat;
      obj.castShadow = false;
    } else if (mName === 'Taillight_Glass' || oName === 'lights_red') {
      obj.material = tailLightMat;
    } else if (mName === 'Projector_Glass' || mName === 'Turn_Signal_LED' || oName === 'lights' || oName === 'leds') {
      obj.material = headlightMat;
    } else if (mName === 'Tires' || oName === 'tire') {
      obj.material = tireMat;
    } else if (mName === 'metal_chrome' || oName === 'chrome' || oName === 'nuts') {
      obj.material = chromeMat;
    } else if (mName === 'Carbon_Fiber' || oName.includes('carbon')) {
      obj.material = carbonMat;
    } else if (oName.startsWith('rim_') || oName === 'wheel') {
      obj.material = rimFinishMat;
    } else if (mName === 'Leather' || mName === 'Leather_red') {
      obj.material = leatherMat;
    } else if (mName === 'Interior_dark' || mName === 'Interior_light' || mName === 'Carpet') {
      obj.material = interiorDarkMat;
    } else if (mName === 'plastic_gray' || mName === 'metal_gray') {
      obj.material = trimDarkMat;
    }
  };

  gltfScene.traverse(applyMat);

  // Extract main body & steering wheel
  const mainNode = gltfScene.getObjectByName('main');
  if (mainNode) {
    glbBody.add(mainNode);
  }

  const swNode = gltfScene.getObjectByName('steering_wheel');
  if (swNode) {
    steeringWheel = swNode;
    glbBody.add(swNode);
  }

  // Optional aftermarket workshop spoilers mounted cleanly on the Ferrari rear deck
  const spoilerStyle = mods.spoiler || (id === 'drift_rx' ? 'carbon_gt' : 'none');
  if (spoilerStyle === 'carbon_gt') {
    const bigBlade = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.05, 0.32), carbonMat);
    bigBlade.position.set(0, 1.07, 2.02);
    bigBlade.rotation.x = 0.14;
    bigBlade.castShadow = true;
    glbBody.add(bigBlade);

    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.15), carbonMat);
      pylon.position.set(side * 0.56, 0.93, 2.00);
      glbBody.add(pylon);

      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.20, 0.38), paintMat);
      endplate.position.set(side * 0.97, 1.07, 2.02);
      glbBody.add(endplate);
    }
  } else if (spoilerStyle === 'ducktail') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.11, 0.18), paintMat);
    lip.position.set(0, 0.89, 2.12);
    lip.rotation.x = -0.32;
    glbBody.add(lip);
  }

  // Extract 4 independent wheel assemblies with stationary calipers & spinning rims/tires
  const wheelDefs = [
    { name: 'FL', nodeName: 'wheel_fl', isFront: true },
    { name: 'FR', nodeName: 'wheel_fr', isFront: true },
    { name: 'RL', nodeName: 'wheel_rl', isFront: false },
    { name: 'RR', nodeName: 'wheel_rr', isFront: false },
  ];

  for (const def of wheelDefs) {
    const node = gltfScene.getObjectByName(def.nodeName);
    if (!node) continue;

    const pivot = new THREE.Group();
    pivot.position.copy(node.position);
    // Keep pivot & spinGroup in car-space axes (Y up, X axle, -Z forward)
    // so vehicle.js steer (pivot.rotation.y) and spin (spinGroup.rotation.x) work perfectly!
    const spinGroup = new THREE.Group();
    pivot.add(spinGroup);

    const spinOffset = new THREE.Group();
    spinOffset.rotation.copy(node.rotation);
    spinOffset.scale.copy(node.scale);
    spinGroup.add(spinOffset);

    const brakeOffset = new THREE.Group();
    brakeOffset.rotation.copy(node.rotation);
    brakeOffset.scale.copy(node.scale);
    pivot.add(brakeOffset);

    const children = [...node.children];
    for (const child of children) {
      if (child.name === 'brake') {
        // Keep brake caliper upright on the knuckle pivot (steers, does not spin!)
        brakeOffset.add(child);
      } else {
        spinOffset.add(child);
      }
    }

    wheels.push({
      name: def.name,
      x: pivot.position.x,
      y: pivot.position.y,
      z: pivot.position.z,
      isFront: def.isFront,
      pivot,
      spinGroup,
      restY: pivot.position.y,
    });
  }

  // Add subtle glowing rear LED accent strip & real projector headlight SpotLights
  const headlightSpots = [];
  for (const side of [-1, 1]) {
    const lx = side * 0.68;
    const ly = 0.64;
    const spot = new THREE.SpotLight(0xeef6ff, 0, 62, Math.PI / 5.0, 0.48, 1.35);
    spot.position.set(lx, ly, -2.18);
    spot.target.position.set(lx * 1.4, ly - 0.6, -26);
    glbBody.add(spot);
    glbBody.add(spot.target);
    headlightSpots.push(spot);
  }

  return {
    glbBody,
    wheels,
    steeringWheel,
    headlightSpots,
    wheelRadius: 0.36,
  };
}

/**
 * Attaches a single-mesh CC0 GLB car/SUV (from mintdotgg/free-3d-models) scaled
 * to real-world length, centered on X/Z, grounded flush at y = 0, oriented to -Z forward,
 * with clearcoat sheen, glowing taillight/headlight strips, and real SpotLights.
 */
export function buildMintGLBHierarchy({
  gltfScene,
  spec,
}) {
  const glbBody = new THREE.Group();
  const targetLen = spec.glbLength || 4.6;
  const isSuv = spec.id === 'suv' || spec.id === 'coupe_suv';
  const wheelRadius = spec.wheelRadius || (isSuv ? 0.41 : 0.36);

  const box = new THREE.Box3().setFromObject(gltfScene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = targetLen / Math.max(0.01, size.z);
  const modelWrap = new THREE.Group();
  modelWrap.rotation.y = spec.glbRotateY ?? Math.PI;
  modelWrap.scale.setScalar(scale);

  gltfScene.position.set(-center.x, -box.min.y, -center.z);
  modelWrap.add(gltfScene);

  // Upgrade CC0 textured material from matte "clay" StandardMaterial to true glossy
  // dual-layer automotive clearcoat MeshPhysicalMaterial preserving all baked PBR detail!
  gltfScene.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    if (obj.material) {
      const old = obj.material;
      const boostAniso = (tex) => {
        if (!tex) return null;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        return tex;
      };
      const phys = new THREE.MeshPhysicalMaterial({
        map: boostAniso(old.map),
        normalMap: boostAniso(old.normalMap),
        // Balanced normal scale prevents baked mesh noise from looking like bumpy molded clay!
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: boostAniso(old.roughnessMap),
        metalnessMap: boostAniso(old.metalnessMap),
        aoMap: boostAniso(old.aoMap),
        aoMapIntensity: 0.72,
        emissive: old.emissive ? old.emissive.clone() : new THREE.Color(0x000000),
        emissiveMap: boostAniso(old.emissiveMap),
        emissiveIntensity: old.emissiveIntensity ?? 1.0,
        color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
        // Balanced satin-clearcoat so single-mesh tires/trim aren't forced into wet glossy plastic
        metalness: 0.26,
        roughness: 0.56,
        clearcoat: 0.42,
        clearcoatRoughness: 0.22,
        reflectivity: 0.8,
        envMapIntensity: 1.2,
      });
      obj.material = phys;
    }
  });

  glbBody.add(modelWrap);

  // Real headlight SpotLights & subtle rear taillight glow strips matched to car bounds
  const scaledW = size.x * scale;
  const scaledH = size.y * scale;
  const halfL = targetLen * 0.5;
  const lightY = isSuv ? scaledH * 0.52 : scaledH * 0.48;
  const headlightSpots = [];

  for (const side of [-1, 1]) {
    const lx = side * (scaledW * 0.33);
    const spot = new THREE.SpotLight(0xeef6ff, 0, 62, Math.PI / 5.0, 0.48, 1.35);
    spot.position.set(lx, lightY, -halfL);
    spot.target.position.set(lx * 1.4, lightY - 0.6, -26);
    glbBody.add(spot);
    glbBody.add(spot.target);
    headlightSpots.push(spot);
  }

  // Provide 4 virtual wheel anchors so VehicleController physics & tire smoke align cleanly
  const trackHalf = Math.min(1.06, scaledW * 0.45);
  const wheelZ = targetLen * 0.31;
  const wheels = [
    { name: 'FL', x: -trackHalf, y: wheelRadius, z: -wheelZ, isFront: true },
    { name: 'FR', x: trackHalf, y: wheelRadius, z: -wheelZ, isFront: true },
    { name: 'RL', x: -trackHalf, y: wheelRadius, z: wheelZ, isFront: false },
    { name: 'RR', x: trackHalf, y: wheelRadius, z: wheelZ, isFront: false },
  ].map((wp) => ({
    ...wp,
    pivot: new THREE.Group(),
    spinGroup: new THREE.Group(),
    restY: wp.y,
  }));

  return {
    glbBody,
    wheels,
    steeringWheel: null,
    headlightSpots,
    wheelRadius,
  };
}
