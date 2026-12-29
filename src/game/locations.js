import * as THREE from 'three';
import { getTerrainHeight } from './terrain.js';
import { searchRoadSurface } from './worldData.js';

export const INTERACTIVE_LOCATIONS = [
  {
    id: 'dealership_city',
    type: 'dealership',
    name: 'Horizon Motors Dealership',
    actionLabel: 'Browse & Switch Vehicles',
    x: 75,
    z: 545,
    radius: 14.0,
    color: 0xf97316,
  },
  {
    id: 'workshop_city',
    type: 'workshop',
    name: 'Velocity Workshop',
    actionLabel: 'Customize & Upgrade Car',
    x: -85,
    z: 545,
    radius: 14.0,
    color: 0xa855f7,
  },
  {
    id: 'fuel_city',
    type: 'fuel',
    name: 'Apex Fuel & Service',
    actionLabel: 'Refuel & Quick Repair (Free)',
    x: 85,
    z: 380,
    radius: 12.5,
    color: 0x38bdf8,
  },
  {
    id: 'bistro_city',
    type: 'shop',
    name: 'Sakura Bistro & Cafe',
    actionLabel: 'Visit Bistro · +500 CR & Refresh',
    x: -85,
    z: 380,
    radius: 12.5,
    color: 0xf472b6,
  },
  {
    id: 'exchange_village',
    type: 'exchange',
    name: 'Sakura Vehicle Exchange',
    actionLabel: 'Switch Owned Vehicles',
    x: -520,
    z: -360,
    radius: 12.0,
    color: 0x10b981,
  },
  {
    id: 'fuel_village',
    type: 'fuel',
    name: 'Valley Service Pump',
    actionLabel: 'Refuel & Quick Repair (Free)',
    x: -460,
    z: -460,
    radius: 11.5,
    color: 0x38bdf8,
  },
  {
    id: 'shop_village',
    type: 'shop',
    name: 'Sakura Village Market',
    actionLabel: 'Visit Market · +500 CR & Repair',
    x: -640,
    z: -480,
    radius: 12.0,
    color: 0xeab308,
  },
  {
    id: 'summit_pavilion',
    type: 'scenic',
    name: 'Alpine Summit Overlook',
    actionLabel: 'Claim Scenic Viewpoint (+1,000 CR)',
    x: 148,
    z: -2008,
    radius: 14.0,
    color: 0xf8fafc,
  },
  {
    id: 'circuit_paddock',
    type: 'dealership',
    name: 'Horizon Circuit Paddock',
    actionLabel: 'Switch Cars / Buy SUVs & Supercars',
    x: -315,
    z: 460,
    radius: 14.5,
    color: 0xf43f5e,
  },
];

/**
 * Renders physical glowing 3D zone beacons on the map and tracks
 * when the player drives into a Dealership, Workshop, Fuel Station, Shop, or Summit.
 */
export class LocationManager {
  constructor(scene) {
    this.scene = scene;
    this.beacons = [];
    this.activeLocation = null;
    this._time = 0;

    for (const loc of INTERACTIVE_LOCATIONS) {
      const s = searchRoadSurface(loc.x, loc.z);
      const roadTop = s.road && s.dist <= s.halfW + 3 ? s.roadY + 0.12 : -Infinity;
      const y = Math.max(getTerrainHeight(loc.x, loc.z), roadTop) + 0.18;

      const ringGeo = new THREE.RingGeometry(loc.radius * 0.52, loc.radius * 0.60, 36);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: loc.color,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(loc.x, y, loc.z);
      scene.add(ring);

      const innerGeo = new THREE.CircleGeometry(loc.radius * 0.48, 32);
      innerGeo.rotateX(-Math.PI / 2);
      const innerMat = new THREE.MeshBasicMaterial({
        color: loc.color,
        transparent: true,
        opacity: 0.16,
      });
      const inner = new THREE.Mesh(innerGeo, innerMat);
      inner.position.set(loc.x, y - 0.02, loc.z);
      scene.add(inner);

      // Tall translucent sky beacon pillar for high-visibility landmarks (dealerships, workshops, track paddock)
      let pillarMat = null;
      if (loc.type === 'dealership' || loc.type === 'workshop' || loc.type === 'exchange') {
        const pillarGeo = new THREE.CylinderGeometry(0.65, 2.2, 34, 14, 1, true);
        pillarMat = new THREE.MeshBasicMaterial({
          color: loc.color,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const pillar = new THREE.Mesh(pillarGeo, pillarMat);
        pillar.position.set(loc.x, y + 17, loc.z);
        scene.add(pillar);
      }

      this.beacons.push({ loc, ring, inner, ringMat, pillarMat });
    }
  }

  update(dt, playerPos) {
    this._time += dt;
    let found = null;

    for (const b of this.beacons) {
      const pulse = 0.62 + Math.sin(this._time * 3.2) * 0.22;
      b.ringMat.opacity = pulse;
      if (b.pillarMat) {
        b.pillarMat.opacity = 0.14 + Math.sin(this._time * 2.4) * 0.08;
      }

      const dx = playerPos.x - b.loc.x;
      const dz = playerPos.z - b.loc.z;
      if (dx * dx + dz * dz <= b.loc.radius * b.loc.radius) {
        found = b.loc;
      }
    }

    this.activeLocation = found;
    return found;
  }
}
