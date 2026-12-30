import * as THREE from 'three';
import { LANDMARKS, ROAD_PATHS, ROUNDABOUTS, TOTAL_ROAD_KM, WORLD_AREA_KM2, WORLD_BOUNDS, ZONES } from '../game/worldData.js';

const _forward = new THREE.Vector3();

/**
 * Live top-right rotating minimap + expandable full-map overlay.
 * Renders the redesigned peninsula, turquoise coastal bay, alpine mountains,
 * curved highways, village lanes, mountain switchbacks, traffic, and landmarks.
 */
export class Minimap {
  constructor() {
    this.miniWrap = document.getElementById('minimap-wrap');
    this.miniCanvas = document.getElementById('minimap-canvas');
    this.northIndicator = document.getElementById('minimap-north');
    this.fullOverlay = document.getElementById('fullmap-overlay');
    this.fullCanvas = document.getElementById('fullmap-canvas');
    this.closeBtn = document.getElementById('fullmap-close');

    this.miniCtx = this.miniCanvas?.getContext('2d') || null;
    this.fullCtx = this.fullCanvas?.getContext('2d') || null;
    this.expanded = false;
    this._miniAccum = 1; // Force immediate first draw
    this.waypoint = null;
    this._onWaypointClick = null;

    this._bindEvents();
    this._setupCanvases();
  }

  onWaypointSelect(cb) {
    this._onWaypointClick = cb;
  }

  setWaypointData(wp) {
    this.waypoint = wp;
  }

  _bindEvents() {
    this.miniWrap?.addEventListener('click', () => this.toggle());
    this.closeBtn?.addEventListener('click', () => this.setExpanded(false));
    this.fullOverlay?.addEventListener('click', (e) => {
      if (e.target === this.fullOverlay) this.setExpanded(false);
    });
    this.fullCanvas?.addEventListener('click', (e) => {
      if (!this._onWaypointClick) return;
      const rect = this.fullCanvas.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * this.fullW;
      const cy = ((e.clientY - rect.top) / rect.height) * this.fullH;
      const pad = 26;
      const minX = -2050, maxX = 2050, minZ = -2150, maxZ = 1050;
      const scale = Math.min((this.fullW - pad * 2) / (maxX - minX), (this.fullH - pad * 2) / (maxZ - minZ));
      const offsetX = (this.fullW - (maxX - minX) * scale) / 2;
      const offsetY = (this.fullH - (maxZ - minZ) * scale) / 2;
      const wx = (cx - offsetX) / scale + minX;
      const wz = (cy - offsetY) / scale + minZ;
      this._onWaypointClick(wx, wz);
    });
  }

  _setupCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (this.miniCanvas) {
      const size = 160;
      this.miniCanvas.width = size * dpr;
      this.miniCanvas.height = size * dpr;
      this.miniCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.miniSize = size;
    }

    if (this.fullCanvas) {
      const w = 520;
      const h = 560;
      this.fullCanvas.width = w * dpr;
      this.fullCanvas.height = h * dpr;
      this.fullCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.fullW = w;
      this.fullH = h;
    }
  }

  toggle() {
    this.setExpanded(!this.expanded);
  }

  setExpanded(state) {
    this.expanded = state;
    this.fullOverlay?.classList.toggle('hidden', !state);
  }

  update(vehicle, trafficAgents = [], dt = 0.016, isMobile = false) {
    _forward.set(0, 0, -1).applyQuaternion(vehicle.quaternion);
    const headingRad = Math.atan2(_forward.x, -_forward.z);

    // Throttle Canvas2D minimap redraws to ~20 Hz on mobile (saves CPU with smooth visuals)
    this._miniAccum += dt;
    const interval = isMobile ? 0.05 : 0.0;
    if (this._miniAccum >= interval) {
      this._miniAccum = 0;
      this._drawMini(vehicle.position.x, vehicle.position.z, headingRad, trafficAgents);
    }
    if (this.expanded) {
      this._drawFull(vehicle.position.x, vehicle.position.z, headingRad, trafficAgents);
    }
  }

  _strokeRoadPath(ctx, road, toX, toY, scale) {
    const pts = road.points;
    if (!pts || pts.length < 2) return;
    ctx.strokeStyle =
      road.id === 'horizon_circuit'
        ? '#f43f5e'
        : road.type === 'highway'
          ? '#eab308'
          : road.type === 'dirt'
            ? '#a17c52'
            : road.type === 'village'
              ? '#94a3b8'
              : '#e2e8f0';
    ctx.lineWidth = Math.max(2.0, road.width * scale * 1.05);
    ctx.beginPath();
    ctx.moveTo(toX(pts[0].x), toY(pts[0].z));
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(toX(pts[i].x), toY(pts[i].z));
    }
    ctx.stroke();
  }

  _drawLandmass(ctx, toX, toY) {
    // Turquoise ocean bay backdrop
    ctx.fillStyle = '#0e3c54';
    ctx.fillRect(toX(-2600), toY(-2600), toX(2600) - toX(-2600), toY(2600) - toY(-2600));

    // Massive 4.8km × 4.8km (23.04 km²) peninsula
    ctx.fillStyle = '#254229';
    ctx.beginPath();
    ctx.moveTo(toX(-2400), toY(-2400));
    ctx.lineTo(toX(2400), toY(-2400));
    ctx.lineTo(toX(2400), toY(-700));
    ctx.lineTo(toX(1040), toY(-450));
    ctx.lineTo(toX(960), toY(-80));
    ctx.lineTo(toX(940), toY(360));
    ctx.lineTo(toX(760), toY(720));
    ctx.lineTo(toX(420), toY(910));
    ctx.lineTo(toX(320), toY(940));
    ctx.lineTo(toX(300), toY(950));
    ctx.lineTo(toX(-60), toY(950));
    ctx.lineTo(toX(-420), toY(890));
    ctx.lineTo(toX(-980), toY(740));
    ctx.lineTo(toX(-2400), toY(820));
    ctx.closePath();
    ctx.fill();

    // Emerald Southeast Island
    ctx.beginPath();
    ctx.ellipse(toX(1580), toY(420), Math.abs(toX(1890) - toX(1580)), Math.abs(toY(700) - toY(420)), 0, 0, Math.PI * 2);
    ctx.fill();

    // Northern Alpine Snow Peaks hint
    ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.beginPath();
    ctx.ellipse(toX(100), toY(-1850), Math.abs(toX(1180) - toX(100)), Math.abs(toY(-1420) - toY(-1850)), 0, 0, Math.PI * 2);
    ctx.fill();

    // Central Emerald Lake
    ctx.fillStyle = '#135773';
    ctx.beginPath();
    ctx.ellipse(toX(380), toY(-260), Math.abs(toX(525) - toX(380)), Math.abs(toY(-145) - toY(-260)), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawMini(px, pz, headingRad, trafficAgents) {
    const ctx = this.miniCtx;
    if (!ctx) return;
    const size = this.miniSize;
    const half = size / 2;
    const scale = 0.22; // ~720m radar diameter for larger world

    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#0e3c54';
    ctx.fillRect(0, 0, size, size);

    ctx.translate(half, half);
    ctx.rotate(-headingRad);

    const toX = (wx) => (wx - px) * scale;
    const toY = (wz) => (wz - pz) * scale;
    this._drawLandmass(ctx, toX, toY);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const road of ROAD_PATHS) {
      this._strokeRoadPath(ctx, road, toX, toY, scale);
    }

    // Real-life circular roundabouts
    for (const rb of ROUNDABOUTS) {
      const rMid = (rb.innerR + rb.outerR) * 0.5 * scale;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = Math.max(2.2, rb.width * scale);
      ctx.beginPath();
      ctx.arc(toX(rb.x), toY(rb.z), rMid, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Nearby traffic vehicle blips
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    for (const ag of trafficAgents) {
      const tx = toX(ag.x);
      const ty = toY(ag.z);
      if (tx * tx + ty * ty > half * half) continue;
      ctx.beginPath();
      ctx.arc(tx, ty, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Landmark dots
    for (const lm of LANDMARKS) {
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(toX(lm.x), toY(lm.z), 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // GPS waypoint route line & pin
    if (this.waypoint?.route?.length > 1) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(toX(this.waypoint.route[0].x), toY(this.waypoint.route[0].z));
      for (let i = 1; i < this.waypoint.route.length; i++) {
        ctx.lineTo(toX(this.waypoint.route[i].x), toY(this.waypoint.route[i].z));
      }
      ctx.stroke();
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(toX(this.waypoint.x), toY(this.waypoint.z), 4.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (this.northIndicator) {
      const r = half - 10;
      const nx = half - Math.sin(headingRad) * r;
      const ny = half - Math.cos(headingRad) * r;
      this.northIndicator.style.left = `${nx}px`;
      this.northIndicator.style.top = `${ny}px`;
    }

    // Player heading arrow
    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = '#ff5a1f';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawFull(px, pz, headingRad, trafficAgents = []) {
    const ctx = this.fullCtx;
    if (!ctx) return;
    const w = this.fullW;
    const h = this.fullH;
    const pad = 26;

    const minX = -2050;
    const maxX = 2050;
    const minZ = -2150;
    const maxZ = 1050;
    const subEl = document.querySelector('#fullmap-overlay .fullmap-sub');
    if (subEl && !subEl.dataset.sized) {
      subEl.dataset.sized = '1';
      subEl.textContent = `${WORLD_AREA_KM2.toFixed(1)} km² · ${TOTAL_ROAD_KM} km Roads · 5 Roundabouts · Expressways · Alpine Touge`;
    }

    const scaleX = (w - pad * 2) / (maxX - minX);
    const scaleZ = (h - pad * 2) / (maxZ - minZ);
    const scale = Math.min(scaleX, scaleZ);

    const offsetX = (w - (maxX - minX) * scale) / 2;
    const offsetY = (h - (maxZ - minZ) * scale) / 2;

    const toMapX = (wx) => offsetX + (wx - minX) * scale;
    const toMapY = (wz) => offsetY + (wz - minZ) * scale;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0e3c54';
    ctx.fillRect(0, 0, w, h);

    this._drawLandmass(ctx, toMapX, toMapY);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const road of ROAD_PATHS) {
      this._strokeRoadPath(ctx, road, toMapX, toMapY, scale);
    }

    // Circular roundabouts
    for (const rb of ROUNDABOUTS) {
      const rMid = (rb.innerR + rb.outerR) * 0.5 * scale;
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = Math.max(2.4, rb.width * scale);
      ctx.beginPath();
      ctx.arc(toMapX(rb.x), toMapY(rb.z), rMid, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Zone labels (positioned cleanly away from landmark clusters)
    ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    for (const z of ZONES) {
      if (z.id === 'city') continue;
      ctx.fillStyle = z.color;
      const lx = z.id === 'west_hwy' ? toMapX(z.x - 55) : toMapX(z.x);
      const ly =
        z.id === 'mountains'
          ? toMapY(z.z) + 28
          : z.id === 'village'
            ? toMapY(z.z) - 82
            : z.id === 'forest'
              ? toMapY(z.z) - 10
              : z.id === 'west_hwy'
                ? toMapY(z.z) - 96
                : toMapY(z.z) - 22;
      ctx.fillText(z.name, lx, ly);
    }

    // Landmarks
    ctx.font = '600 9px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    for (const lm of LANDMARKS) {
      const lx = toMapX(lm.x);
      const ly = toMapY(lm.z);
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Hide secondary overlapping label inside dense clusters while keeping the dot visible
      if (lm.id === 'fuel_village' || lm.id === 'bistro_city' || lm.id === 'fuel_city') continue;

      ctx.fillStyle = '#f1f5f9';
      if (lm.x < 0) {
        ctx.textAlign = 'right';
        ctx.fillText(lm.name, lx - 7, ly + (lm.id === 'shop_village' ? -3 : 3));
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(lm.name, lx + 7, ly + 3);
      }
    }

    // Traffic blips
    ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
    for (const ag of trafficAgents) {
      ctx.beginPath();
      ctx.arc(toMapX(ag.x), toMapY(ag.z), 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // GPS waypoint route & pulsing pin on expanded map
    if (this.waypoint?.route?.length > 1) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(toMapX(this.waypoint.route[0].x), toMapY(this.waypoint.route[0].z));
      for (let i = 1; i < this.waypoint.route.length; i++) {
        ctx.lineTo(toMapX(this.waypoint.route[i].x), toMapY(this.waypoint.route[i].z));
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#22d3ee';
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(toMapX(this.waypoint.x), toMapY(this.waypoint.z), 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Player arrow
    const mx = toMapX(px);
    const my = toMapY(pz);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(headingRad);
    ctx.fillStyle = '#ff5a1f';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▲ N', w - 26, 26);

    void WORLD_BOUNDS;
  }
}
