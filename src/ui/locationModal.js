import {
  BODYKIT_OPTIONS,
  BRAKE_STAGES,
  DEFAULT_CUSTOMIZATION,
  ENGINE_STAGES,
  PAINT_OPTIONS,
  RIDE_HEIGHT_OPTIONS,
  SPOILER_OPTIONS,
  TIRE_COMPOUNDS,
  VEHICLE_SPECS,
  WHEEL_OPTIONS,
} from '../game/vehicleSpecs.js';

/**
 * Interactive physical-location modal for Dealership & Customization Workshop.
 * Triggered ONLY when driving into the physical Dealership or Workshop zone.
 * Workshop keeps the 3D scene visible with a live orbiting camera around the car.
 */
export class LocationModal {
  constructor(callbacks) {
    this.callbacks = callbacks; // { getState, onBuyOrSelectVehicle, onApplyMod, onRepair, onClose }
    this.overlay = document.getElementById('location-modal');
    this.titleEl = document.getElementById('loc-modal-title');
    this.subtitleEl = document.getElementById('loc-modal-sub');
    this.creditsEl = document.getElementById('loc-modal-credits');
    this.bodyEl = document.getElementById('loc-modal-body');
    this.closeBtn = document.getElementById('loc-modal-close');

    this.isOpen = false;
    this.mode = null; // 'dealership' | 'workshop'

    this.closeBtn?.addEventListener('click', () => this.close());
  }

  open(mode) {
    this.mode = mode;
    this.isOpen = true;
    this.overlay?.classList.remove('hidden');
    this.overlay?.classList.toggle('workshop-side', mode === 'workshop' || mode === 'dealership' || mode === 'exchange');
    this.render();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.mode = null;
    this.overlay?.classList.add('hidden');
    this.overlay?.classList.remove('workshop-side');
    this.callbacks.onClose?.();
  }

  render() {
    if (!this.isOpen) return;
    const state = this.callbacks.getState();
    if (this.creditsEl) {
      this.creditsEl.textContent = `${state.credits.toLocaleString()} CR`;
    }

    if (this.mode === 'dealership') {
      if (this.titleEl) this.titleEl.textContent = 'HORIZON MOTORS DEALERSHIP';
      if (this.subtitleEl) this.subtitleEl.textContent = 'Drive out in any owned car or purchase a new chassis';
      this._renderDealership(state, false);
    } else if (this.mode === 'exchange') {
      if (this.titleEl) this.titleEl.textContent = 'OAKRIDGE VEHICLE EXCHANGE';
      if (this.subtitleEl) this.subtitleEl.textContent = 'Switch between your saved owned vehicles';
      this._renderDealership(state, true);
    } else if (this.mode === 'workshop') {
      if (this.titleEl) this.titleEl.textContent = 'VELOCITY WORKSHOP';
      if (this.subtitleEl) this.subtitleEl.textContent = 'Live 3D preview · Saved automatically per vehicle';
      this._renderWorkshop(state);
    }
  }

  _renderDealership(state, ownedOnly = false) {
    const list = Object.values(VEHICLE_SPECS).filter(
      (spec) => !ownedOnly || state.ownedVehicles.includes(spec.id)
    );
    const cards = list.map((spec) => {
      const owned = state.ownedVehicles.includes(spec.id);
      const isCurrent = state.currentVehicleId === spec.id;
      const canAfford = state.credits >= spec.price;

      const btnLabel = isCurrent
        ? 'Currently Driving'
        : owned
          ? 'Switch to Vehicle'
          : canAfford
            ? `Buy · ${spec.price.toLocaleString()} CR`
            : `Need ${spec.price.toLocaleString()} CR`;

      const disabled = isCurrent || (!owned && !canAfford);

      return `
        <div class="dealer-card ${isCurrent ? 'active' : ''}">
          <div class="dealer-top">
            <div>
              <div class="dealer-name">${spec.name}</div>
              <div class="dealer-cat">${spec.category} · ${spec.drivetrain}</div>
            </div>
            <span class="dealer-badge ${owned ? 'owned' : ''}">
              ${isCurrent ? 'ACTIVE' : owned ? 'OWNED' : `${spec.price.toLocaleString()} CR`}
            </span>
          </div>
          <div class="dealer-specs">
            <div><span>POWER</span><b>${spec.horsepower} HP</b></div>
            <div><span>MASS</span><b>${spec.mass} kg</b></div>
            <div><span>GRIP</span><b>${spec.tireGripMu.toFixed(2)} μ</b></div>
            <div><span>REDLINE</span><b>${spec.redlineRpm}</b></div>
          </div>
          <button
            class="dealer-btn ${isCurrent ? 'is-active' : ''}"
            data-vehicle-id="${spec.id}"
            ${disabled ? 'disabled' : ''}
          >${btnLabel}</button>
        </div>
      `;
    });

    this.bodyEl.innerHTML = `<div class="dealer-grid">${cards.join('')}</div>`;
    this.bodyEl.querySelectorAll('[data-vehicle-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onBuyOrSelectVehicle(btn.dataset.vehicleId);
        this.render();
      });
    });
  }

  _renderWorkshop(state) {
    const mods = state.mods || DEFAULT_CUSTOMIZATION;
    const cond = Math.round(state.condition);

    const paintSwatches = PAINT_OPTIONS.map(
      (p) => `
        <button
          class="swatch ${mods.paintColor === p.hex ? 'selected' : ''}"
          style="background:${p.hex}"
          title="${p.name}"
          data-mod-key="paintColor"
          data-mod-val="${p.hex}"
          data-mod-cost="500"
        ></button>
      `
    ).join('');

    const optionPills = (key, mapOrArr, currentVal) => {
      const entries = Array.isArray(mapOrArr)
        ? mapOrArr.map((item) => [String(item.stage), item])
        : Object.entries(mapOrArr);

      return entries
        .map(([val, info]) => {
          const active = String(currentVal) === String(val);
          const cost = info.price || 0;
          const costText = active ? 'Active' : cost === 0 ? 'Free' : `${cost.toLocaleString()} CR`;
          return `
            <button
              class="mod-pill ${active ? 'selected' : ''}"
              data-mod-key="${key}"
              data-mod-val="${val}"
              data-mod-cost="${active ? 0 : cost}"
              ${!active && state.credits < cost ? 'disabled' : ''}
            >
              <span>${info.label}</span>
              <small>${costText}</small>
            </button>
          `;
        })
        .join('');
    };

    const repairCost = Math.max(0, Math.round((100 - cond) * 25));

    const switchRow =
      state.ownedVehicles.length > 1
        ? `
        <div class="ws-section">
          <div class="ws-label">SWITCH OWNED VEHICLE</div>
          <div class="pill-grid">
            ${state.ownedVehicles
              .map((vid) => {
                const vSpec = VEHICLE_SPECS[vid];
                if (!vSpec) return '';
                const isCur = vid === state.currentVehicleId;
                return `
                  <button
                    class="mod-pill ${isCur ? 'selected' : ''}"
                    data-switch-vehicle="${vid}"
                    ${isCur ? 'disabled' : ''}
                  >
                    <span>${vSpec.name}</span>
                    <small>${isCur ? 'Active' : 'Switch'}</small>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>`
        : '';

    this.bodyEl.innerHTML = `
      <div class="workshop-sections">
        ${switchRow}
        <div class="ws-section">
          <div class="ws-label">VEHICLE REPAIR (Condition: ${cond}%)</div>
          <button id="ws-repair-btn" class="mod-pill full" ${cond >= 100 || state.credits < repairCost ? 'disabled' : ''}>
            <span>${cond >= 100 ? 'Condition 100%' : 'Full Chassis Repair'}</span>
            <small>${cond >= 100 ? 'Optimal' : `${repairCost} CR`}</small>
          </button>
        </div>

        <div class="ws-section">
          <div class="ws-label">BODY PAINT (500 CR)</div>
          <div class="swatch-row">${paintSwatches}</div>
        </div>

        <div class="ws-section">
          <div class="ws-label">WHEEL DESIGN</div>
          <div class="pill-grid">${optionPills('wheelDesign', WHEEL_OPTIONS, mods.wheelDesign)}</div>
        </div>

        <div class="ws-section">
          <div class="ws-label">TIRE COMPOUND (Affects Real Grip)</div>
          <div class="pill-grid">${optionPills('tireCompound', TIRE_COMPOUNDS, mods.tireCompound)}</div>
        </div>

        <div class="ws-section">
          <div class="ws-label">SPOILER & DOWNFORCE</div>
          <div class="pill-grid">${optionPills('spoiler', SPOILER_OPTIONS, mods.spoiler)}</div>
        </div>

        <div class="ws-section">
          <div class="ws-label">BODY KIT</div>
          <div class="pill-grid">${optionPills('bodyKit', BODYKIT_OPTIONS, mods.bodyKit)}</div>
        </div>

        <div class="ws-section">
          <div class="ws-label">SUSPENSION HEIGHT</div>
          <div class="pill-grid">${optionPills('rideHeight', RIDE_HEIGHT_OPTIONS, mods.rideHeight)}</div>
        </div>

        <div class="ws-section">
          <div class="ws-label">ENGINE UPGRADES (Affects Real Torque)</div>
          <div class="pill-grid">${optionPills('engineStage', ENGINE_STAGES, mods.engineStage)}</div>
        </div>

        <div class="ws-section">
          <div class="ws-label">BRAKE UPGRADES (Affects Stopping Power)</div>
          <div class="pill-grid">${optionPills('brakeStage', BRAKE_STAGES, mods.brakeStage)}</div>
        </div>
      </div>
    `;

    this.bodyEl.querySelectorAll('[data-mod-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.modKey;
        let val = btn.dataset.modVal;
        if (key === 'engineStage' || key === 'brakeStage') val = Number(val);
        const cost = Number(btn.dataset.modCost || 0);
        this.callbacks.onApplyMod(key, val, cost);
        this.render();
      });
    });

    this.bodyEl.querySelector('#ws-repair-btn')?.addEventListener('click', () => {
      this.callbacks.onRepair(repairCost);
      this.render();
    });

    this.bodyEl.querySelectorAll('[data-switch-vehicle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onBuyOrSelectVehicle(btn.dataset.switchVehicle);
        this.render();
      });
    });
  }
}
