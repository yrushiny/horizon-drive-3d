import * as THREE from 'three';
import { getTerrainHeight } from './terrain.js';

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
    x: -215,
    z: -130,
    radius: 12.0,
    color: 0x10b981,
  },
  {
    id: 'fuel_village',
    type: 'fuel',
    name: 'Valley Service Pump',
    actionLabel: 'Refuel & Quick Repair (Free)',
    x: -195,
    z: -205,
    radius: 11.5,
    color: 0x38bdf8,
  },
  {
    id: 'shop_village',
    type: 'shop',
    name: 'Sakura Village Market',
    actionLabel: 'Visit Market · +500 CR & Repair',
    x: -268,
    z: -185,
    radius: 12.0,
    color: 0xeab308,
  },
  {
    id: 'summit_pavilion',
    type: 'scenic',
    name: 'Alpine Summit Overlook',
    actionLabel: 'Claim Scenic Viewpoint (+1,000 CR)',
    x: 40,
    z: -990,
    radius: 14.0,
    color: 0xf8fafc,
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
      const y = getTerrainHeight(loc.x, loc.z) + 0.18;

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

      this.beacons.push({ loc, ring, inner, ringMat });
    }
  }

  update(dt, playerPos) {
    this._time += dt;
    let found = null;

    for (const b of this.beacons) {
      const pulse = 0.62 + Math.sin(this._time * 3.2) * 0.22;
      b.ringMat.opacity = pulse;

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
