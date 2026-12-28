import * as THREE from 'three';
import { LANDMARKS, ROAD_PATHS, WORLD_BOUNDS, ZONES } from '../game/worldData.js';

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

    this._bindEvents();
    this._setupCanvases();
  }

  _bindEvents() {
    this.miniWrap?.addEventListener('click', () => this.toggle());
    this.closeBtn?.addEventListener('click', () => this.setExpanded(false));
    this.fullOverlay?.addEventListener('click', (e) => {
      if (e.target === this.fullOverlay) this.setExpanded(false);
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

  update(vehicle, trafficAgents = []) {
    _forward.set(0, 0, -1).applyQuaternion(vehicle.quaternion);
    const headingRad = Math.atan2(_forward.x, -_forward.z);

    this._drawMini(vehicle.position.x, vehicle.position.z, headingRad, trafficAgents);
    if (this.expanded) {
      this._drawFull(vehicle.position.x, vehicle.position.z, headingRad, trafficAgents);
    }
  }

  _strokeRoadPath(ctx, road, toX, toY, scale) {
    const pts = road.points;
    if (!pts || pts.length < 2) return;
    ctx.strokeStyle =
      road.type === 'highway'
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
    ctx.fillRect(toX(-1300), toY(-1350), toX(1300) - toX(-1300), toY(1100) - toY(-1350));

    // Main green peninsula matching images.jpg
    ctx.fillStyle = '#254229';
    ctx.beginPath();
    ctx.moveTo(toX(-1150), toY(-1200));
    ctx.lineTo(toX(1150), toY(-1200));
    ctx.lineTo(toX(1150), toY(-420));
    ctx.lineTo(toX(480), toY(-300));
    ctx.lineTo(toX(495), toY(-60));
    ctx.lineTo(toX(440), toY(180));
    ctx.lineTo(toX(270), toY(360));
    ctx.lineTo(toX(260), toY(645));
    ctx.lineTo(toX(140), toY(660));
    ctx.lineTo(toX(140), toY(765));
    ctx.lineTo(toX(-30), toY(765));
    ctx.lineTo(toX(-30), toY(660));
    ctx.lineTo(toX(-270), toY(645));
    ctx.lineTo(toX(-560), toY(420));
    ctx.lineTo(toX(-1150), toY(480));
    ctx.closePath();
    ctx.fill();

    // SE Coastal Island
    ctx.beginPath();
    ctx.ellipse(toX(555), toY(220), Math.abs(toX(665) - toX(555)), Math.abs(toY(340) - toY(220)), 0, 0, Math.PI * 2);
    ctx.fill();

    // Northern Alpine Snow Peaks hint
    ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.beginPath();
    ctx.ellipse(toX(0), toY(-940), Math.abs(toX(460) - toX(0)), Math.abs(toY(-760) - toY(-940)), 0, 0, Math.PI * 2);
    ctx.fill();

    // Valley Lake
    ctx.fillStyle = '#135773';
    ctx.beginPath();
    ctx.ellipse(toX(175), toY(-110), Math.abs(toX(255) - toX(175)), Math.abs(toY(-45) - toY(-110)), 0, 0, Math.PI * 2);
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

    const minX = -760;
    const maxX = 760;
    const minZ = -1120;
    const maxZ = 820;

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

    // Zone labels (positioned cleanly away from landmark clusters)
    ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    for (const z of ZONES) {
      if (z.id === 'city') continue;
      ctx.fillStyle = z.color;
      const lx = z.id === 'west_hwy' ? toMapX(z.x - 55) : toMapX(z.x);
      const ly =
        z.id === 'mountains'
          ? toMapY(z.z) + 34
          : z.id === 'village'
            ? toMapY(z.z) + 72
            : z.id === 'west_hwy'
              ? toMapY(z.z) - 80
              : toMapY(z.z) - 18;
      ctx.fillText(z.name, lx, ly);
    }

    // Landmarks
    ctx.font = '600 9.5px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    for (const lm of LANDMARKS) {
      const lx = toMapX(lm.x);
      const ly = toMapY(lm.z);
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#f1f5f9';
      if (lm.x < 0) {
        ctx.textAlign = 'right';
        ctx.fillText(lm.name, lx - 7, ly + 3);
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
