/**
 * Parses clean display title & artist metadata from the user's audio filename.
 */
function parseTrackMetadata(filename) {
  const noExt = filename.replace(/\.[^.]+$/, '').trim();
  const sepIdx = noExt.lastIndexOf(' - ');
  if (sepIdx > 0) {
    const title = noExt.slice(0, sepIdx).trim();
    const artist = noExt.slice(sepIdx + 3).trim();
    return {
      title: title || noExt,
      artist: artist || 'Horizon FM',
    };
  }
  // Handle trailing '-' like "Departure Lane -.flac"
  const cleanTitle = noExt.replace(/\s*-\s*$/, '').trim();
  return {
    title: cleanTitle || filename,
    artist: 'Horizon FM',
  };
}

/**
 * Persistent in-game vehicle radio controller powered strictly by the user's
 * supplied audio files. Continues uninterrupted across city/highway/village driving,
 * vehicle swaps, dealerships, and workshops.
 */
export class VehicleRadioController {
  constructor(initialPrefs = {}, onChange = () => {}) {
    this.stationName = 'HORIZON FM';
    this.tracks = [];
    this.currentIndex = Math.max(0, initialPrefs.radioTrackIndex || 0);
    this.volume = typeof initialPrefs.radioVolume === 'number' ? initialPrefs.radioVolume : 0.65;
    this.muted = Boolean(initialPrefs.radioMuted);
    this.isPlaying = false;
    this.statusMessage = 'Loading library…';
    this.onChange = onChange;

    this._loadedUrl = '';
    this._consecutiveErrors = 0;

    this.audio = new Audio();
    this.audio.preload = 'metadata';
    this.audio.volume = this.volume;
    this.audio.muted = this.muted;

    this._bindAudioEvents();
  }

  _bindAudioEvents() {
    this.audio.addEventListener('play', () => {
      this.isPlaying = true;
      this._consecutiveErrors = 0;
      this.statusMessage = '';
      this._updateMediaSession();
      this.onChange();
    });

    this.audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.onChange();
    });

    this.audio.addEventListener('ended', () => {
      this.next(true);
    });

    this.audio.addEventListener('error', () => {
      if (this.tracks.length === 0) return;
      const cur = this.getCurrentTrack();
      this._consecutiveErrors++;
      if (this._consecutiveErrors >= this.tracks.length) {
        this.isPlaying = false;
        this.statusMessage = 'No supported audio track playable';
        this.onChange();
        return;
      }
      this.statusMessage = `Skipped unreadable: ${cur?.title || 'track'}`;
      if (this.isPlaying) {
        this.next(true);
      } else {
        this.currentIndex = (this.currentIndex + 1) % this.tracks.length;
        this._prepareTrack(false);
        this.onChange();
      }
    });
  }

  async loadLibrary() {
    try {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
      let rawTracks = [];

      // On localhost dev server, prefer the full local folder API; fallback to static ./radio/manifest.json
      if (isLocal) {
        try {
          const localResp = await fetch('/api/radio/tracks');
          if (localResp.ok) {
            const localData = await localResp.json();
            if (Array.isArray(localData.tracks) && localData.tracks.length > 0) {
              rawTracks = localData.tracks;
            }
          }
        } catch {
          // Fall through to static manifest
        }
      }

      if (rawTracks.length === 0) {
        const resp = await fetch('./radio/manifest.json');
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        rawTracks = Array.isArray(data.tracks) ? data.tracks : [];
      }

      this.tracks = rawTracks.map((t) => {
        const meta = parseTrackMetadata(t.filename);
        return {
          ...t,
          title: meta.title,
          artist: meta.artist,
          playable: t.size > 0 && Boolean(this.audio.canPlayType(t.mime)),
        };
      });

      if (this.tracks.length === 0) {
        this.statusMessage = 'No audio files found';
      } else {
        if (this.currentIndex >= this.tracks.length) this.currentIndex = 0;
        // Advance initial index past any 0-byte file cleanly without modifying playlist
        let guard = 0;
        while (this.tracks[this.currentIndex]?.size === 0 && guard < this.tracks.length) {
          this.currentIndex = (this.currentIndex + 1) % this.tracks.length;
          guard++;
        }
        this.statusMessage = 'Ready · Click Play';
        this._prepareTrack(false);
      }
    } catch {
      this.statusMessage = 'Radio offline';
    }
    this.onChange();
  }

  getCurrentTrack() {
    if (this.tracks.length === 0) return null;
    return this.tracks[this.currentIndex] || this.tracks[0];
  }

  _prepareTrack(autoPlay) {
    if (this.tracks.length === 0) return;

    // Bounded loop skips 0-byte / unreadable entries cleanly without recursion
    let track = null;
    for (let step = 0; step < this.tracks.length; step++) {
      const candidate = this.tracks[this.currentIndex] || this.tracks[0];
      if (candidate && candidate.size > 0) {
        track = candidate;
        break;
      }
      this._consecutiveErrors++;
      this.currentIndex = (this.currentIndex + 1) % this.tracks.length;
    }
    if (!track) return;

    // Avoid re-downloading the exact same audio URL
    if (this._loadedUrl !== track.url) {
      this._loadedUrl = track.url;
      this.audio.src = track.url;
    }

    this._updateMediaSession();

    if (autoPlay) {
      const playPromise = this.audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          this.isPlaying = false;
          if (err?.name === 'NotAllowedError') {
            this.statusMessage = 'Tap Play to start audio';
          } else {
            this.statusMessage = 'Unable to play format';
          }
          this.onChange();
        });
      }
    }
  }

  togglePlay() {
    if (this.tracks.length === 0) return;
    if (this.isPlaying) {
      this.audio.pause();
    } else {
      this._prepareTrack(true);
    }
    this.onChange();
  }

  next(forcePlay = this.isPlaying) {
    if (this.tracks.length === 0) return;
    this.currentIndex = (this.currentIndex + 1) % this.tracks.length;
    this._prepareTrack(forcePlay);
    this.onChange();
  }

  prev(forcePlay = this.isPlaying) {
    if (this.tracks.length === 0) return;
    // If > 3 seconds into song, restart current track first like a real car stereo
    if (this.audio.currentTime > 3.0) {
      this.audio.currentTime = 0;
      if (forcePlay) this.audio.play().catch(() => {});
      return;
    }
    this.currentIndex = (this.currentIndex - 1 + this.tracks.length) % this.tracks.length;
    this._prepareTrack(forcePlay);
    this.onChange();
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    this.audio.volume = this.volume;
    if (this.volume > 0 && this.muted) {
      this.muted = false;
      this.audio.muted = false;
    }
    this.onChange();
  }

  toggleMute() {
    this.muted = !this.muted;
    this.audio.muted = this.muted;
    this.onChange();
  }

  _updateMediaSession() {
    const track = this.getCurrentTrack();
    if (!track || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: this.stationName,
      });
      navigator.mediaSession.setActionHandler('play', () => this.togglePlay());
      navigator.mediaSession.setActionHandler('pause', () => this.togglePlay());
      navigator.mediaSession.setActionHandler('nexttrack', () => this.next(true));
      navigator.mediaSession.setActionHandler('previoustrack', () => this.prev(true));
    } catch {
      // Ignore MediaSession errors on older browsers
    }
  }

  dispose() {
    this.audio.pause();
    this.audio.src = '';
  }
}
