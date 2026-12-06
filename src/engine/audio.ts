/**
 * Web Audio mixer with music and SFX buses. Browsers only allow audio after a user gesture, so
 * call `unlock()` from the first click/key press. Supports loaded catalog AudioBuffers with
 * warm synthesized fallbacks.
 */
export type Sfx = 'pickup' | 'place' | 'teach' | 'wrong' | 'robot' | 'door' | 'ui' | 'win'

export class Audio {
  readonly ctx: AudioContext
  private master: GainNode
  private music: GainNode
  private sfx: GainNode
  private musicTimer = 0
  private musicOn = false
  private buffers = new Map<string, AudioBuffer>()
  private cueBuffers = new Map<Sfx, AudioBuffer>()

  constructor() {
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.music = this.ctx.createGain()
    this.sfx = this.ctx.createGain()
    this.music.connect(this.master)
    this.sfx.connect(this.master)
    this.master.connect(this.ctx.destination)
  }

  unlock(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  /** Volumes in 0..1. */
  setVolumes(music: number, sfx: number, muted = false): void {
    const t = this.ctx.currentTime
    this.music.gain.setTargetAtTime(muted ? 0 : music * 0.42, t, 0.05)
    this.sfx.gain.setTargetAtTime(muted ? 0 : sfx * 0.78, t, 0.05)
  }

  async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const data = await (await fetch(url)).arrayBuffer()
    const buffer = await this.ctx.decodeAudioData(data)
    this.buffers.set(url, buffer)
    return buffer
  }

  async loadCue(cue: Sfx, url: string): Promise<void> {
    try {
      const buf = await this.load(url)
      this.cueBuffers.set(cue, buf)
    } catch {
      // Fall back gracefully to warm synthesized cues if audio decoding is unavailable.
    }
  }

  playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx' = 'sfx', loop = false, rate = 1): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = loop
    src.playbackRate.value = rate
    src.connect(bus === 'music' ? this.music : this.sfx)
    src.start()
    return src
  }

  play(name: Sfx): void {
    if (this.ctx.state !== 'running') return

    const mapped = this.cueBuffers.get(name)
    if (mapped) {
      const rate = name === 'pickup' ? 1.15 : name === 'robot' ? 1.24 : 1.0
      this.playBuffer(mapped, 'sfx', false, rate)
      return
    }

    const t = this.ctx.currentTime
    const tone = (freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      const o = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, t + delay)
      o.frequency.exponentialRampToValueAtTime(Math.max(end, 20), t + delay + dur)
      g.gain.setValueAtTime(0.0001, t + delay)
      g.gain.exponentialRampToValueAtTime(vol, t + delay + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
      o.connect(g).connect(this.sfx)
      o.start(t + delay)
      o.stop(t + delay + dur + 0.05)
    }

    switch (name) {
      case 'pickup':
        tone(520, 740, 0.09, 'triangle', 0.24)
        tone(780, 920, 0.08, 'sine', 0.16, 0.04)
        break
      case 'place':
        tone(587, 880, 0.12, 'triangle', 0.28)
        tone(880, 1175, 0.16, 'sine', 0.2, 0.06)
        break
      case 'teach':
        ;[523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.22, 'triangle', 0.24, i * 0.08))
        break
      case 'robot':
        tone(740, 980, 0.08, 'sine', 0.18)
        tone(980, 1240, 0.1, 'triangle', 0.16, 0.07)
        break
      case 'wrong':
        tone(280, 210, 0.18, 'triangle', 0.22)
        tone(210, 165, 0.2, 'sine', 0.16, 0.1)
        break
      case 'door':
        ;[392, 494, 587, 784, 988].forEach((f, i) => tone(f, f * 1.01, 0.34, 'triangle', 0.24, i * 0.09))
        break
      case 'ui':
        tone(660, 720, 0.06, 'triangle', 0.16)
        break
      case 'win':
        ;[523, 659, 784, 1047, 1318].forEach((f, i) => tone(f, f * 1.01, 0.34, 'triangle', 0.24, i * 0.1))
        break
    }
  }

  /** Cozy warm acoustic-style ambient chord bed for the mansion. */
  startMusic(): void {
    if (this.musicOn) return
    this.musicOn = true
    const chords = [
      [261.6, 329.6, 392.0], // C major
      [220.0, 261.6, 329.6], // A minor
      [174.6, 220.0, 261.6], // F major
      [196.0, 246.9, 293.7], // G major
    ]
    let bar = 0
    const schedule = () => {
      if (!this.musicOn) return
      const t = this.ctx.currentTime + 0.05
      const chord = chords[bar % chords.length]
      for (const f of chord) {
        for (const detune of [-4, 4]) {
          const o = this.ctx.createOscillator()
          const g = this.ctx.createGain()
          o.type = 'sine'
          o.frequency.value = f / 2
          o.detune.value = detune
          g.gain.setValueAtTime(0.0001, t)
          g.gain.linearRampToValueAtTime(0.04, t + 1.1)
          g.gain.linearRampToValueAtTime(0.0001, t + 4.0)
          o.connect(g).connect(this.music)
          o.start(t)
          o.stop(t + 4.2)
        }
      }
      bar += 1
      this.musicTimer = window.setTimeout(schedule, 3800)
    }
    schedule()
  }

  stopMusic(): void {
    this.musicOn = false
    clearTimeout(this.musicTimer)
  }
}
