/**
 * Compact, collapsible, touchscreen-friendly Vehicle Radio HUD widget.
 */
export class RadioWidget {
  constructor(radioController) {
    this.radio = radioController;

    this.root = document.getElementById('radio-widget');
    this.stationEl = document.getElementById('radio-station');
    this.countEl = document.getElementById('radio-count');
    this.titleEl = document.getElementById('radio-title');
    this.artistEl = document.getElementById('radio-artist');
    this.playBtn = document.getElementById('radio-play');
    this.prevBtn = document.getElementById('radio-prev');
    this.nextBtn = document.getElementById('radio-next');
    this.muteBtn = document.getElementById('radio-mute');
    this.volSlider = document.getElementById('radio-volume');
    this.minBtn = document.getElementById('radio-minimize');
    this.bodyWrap = document.getElementById('radio-body');

    this.minimized = false;
    this._bindEvents();
    this.render();
  }

  _bindEvents() {
    this.playBtn?.addEventListener('click', () => this.radio.togglePlay());
    this.prevBtn?.addEventListener('click', () => this.radio.prev(true));
    this.nextBtn?.addEventListener('click', () => this.radio.next(true));
    this.muteBtn?.addEventListener('click', () => this.radio.toggleMute());
    this.volSlider?.addEventListener('input', (e) => {
      this.radio.setVolume(parseFloat(e.target.value));
    });
    this.minBtn?.addEventListener('click', () => {
      this.minimized = !this.minimized;
      this.root?.classList.toggle('minimized', this.minimized);
      if (this.minBtn) {
        this.minBtn.textContent = this.minimized ? '♪' : '−';
        this.minBtn.setAttribute('aria-label', this.minimized ? 'Expand Radio' : 'Hide Radio');
      }
    });
  }

  render() {
    const track = this.radio.getCurrentTrack();
    const total = this.radio.tracks.length;

    if (this.stationEl) {
      this.stationEl.textContent = this.radio.isPlaying ? 'HORIZON FM · LIVE' : 'HORIZON FM';
    }
    if (this.countEl) {
      this.countEl.textContent = total > 0 ? `${this.radio.currentIndex + 1}/${total}` : '0/0';
    }
    if (this.titleEl) {
      this.titleEl.textContent = track ? track.title : (this.radio.statusMessage || 'No Tracks');
    }
    if (this.artistEl) {
      this.artistEl.textContent = this.radio.statusMessage
        ? this.radio.statusMessage
        : track
          ? track.artist
          : '—';
    }
    if (this.playBtn) {
      this.playBtn.textContent = this.radio.isPlaying ? '❚❚' : '▶';
      this.playBtn.setAttribute('aria-label', this.radio.isPlaying ? 'Pause' : 'Play');
    }
    if (this.muteBtn) {
      this.muteBtn.textContent = this.radio.muted || this.radio.volume === 0 ? '🔇' : '🔊';
    }
    if (this.volSlider) {
      this.volSlider.value = String(this.radio.muted ? 0 : this.radio.volume);
    }
    this.root?.classList.toggle('playing', this.radio.isPlaying);
  }
}
