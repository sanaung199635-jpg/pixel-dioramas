/** SAN GAME ROOM：移除了配乐（原 audio-tracks.js / 音序器），仅保留音效共用的 AudioContext。 */
export class AudioEngine {
  constructor() { this.ctx = null; }
  ensure() { if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)(); return this.ctx; }
  playTrack() {}
  stopTrack() {}
  setMuted() {}
}
