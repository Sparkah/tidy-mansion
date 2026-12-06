/**
 * Web Audio mixer powered by Mirelo Studio custom Foley SFX, seamless looping cordless-hoover hum,
 * and looping cozy mansion soundtrack, with graceful Web Audio synth fallback if offline.
 * Browsers only allow audio after a user gesture, so call `unlock()` on first click/key press.
 */
export type Sfx =
  | 'pickup'
  | 'place'
  | 'teach'
  | 'wrong'
  | 'door'
  | 'ui'
  | 'win'
  | 'spray'
  | 'scrub'
  | 'suck'
  | 'trash'
  | 'fix'
  | 'cleanPop'
  | 'scan'
  | 'popWrap'
  | 'popSilicone'
  | 'popAllDone'

export class Audio {
  readonly ctx: AudioContext
  private master: GainNode
  private music: GainNode
  private sfx: GainNode
  private musicTimer = 0
  private musicOn = false
  private musicBuffer?: AudioBuffer
  private musicSource?: AudioBufferSourceNode
  private buffers = new Map<string, AudioBuffer>()
  private cueBuffers = new Map<Sfx, AudioBuffer[]>()
  private noiseBuffer?: AudioBuffer

  // Continuous cordless-hoover motor hum (Mirelo seamless loop WAV preferred, synth fallback)
  private hooverLoopBuffer?: AudioBuffer
  private hooverLoopSource?: AudioBufferSourceNode
  private hooverOsc?: OscillatorNode
  private hooverGain?: GainNode
  private hooverActive = false
  private lastScrubTime = 0
  private lastSuckTime = 0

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
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        if (this.musicOn && !this.musicSource && this.musicBuffer) {
          this.startBufferMusicLoop()
        }
      })
    } else if (this.musicOn && !this.musicSource && this.musicBuffer) {
      this.startBufferMusicLoop()
    }
  }

  /** Volumes in 0..1. */
  setVolumes(music: number, sfx: number, muted = false): void {
    const t = this.ctx.currentTime
    this.music.gain.setTargetAtTime(muted ? 0 : music * 0.42, t, 0.05)
    this.sfx.gain.setTargetAtTime(muted ? 0 : sfx * 0.82, t, 0.05)
  }

  private getNoiseBuffer(): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer
    const len = this.ctx.sampleRate * 1.5
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    this.noiseBuffer = buf
    return buf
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
      this.cueBuffers.set(cue, [buf])
    } catch {
      // Fall back gracefully to synthesized cues if audio decoding is unavailable.
    }
  }

  async loadCueVariations(cue: Sfx, urls: readonly string[]): Promise<void> {
    const loaded: AudioBuffer[] = []
    for (const url of urls) {
      try {
        loaded.push(await this.load(url))
      } catch {
        // Skip missing variation gracefully
      }
    }
    if (loaded.length > 0) this.cueBuffers.set(cue, loaded)
  }

  async loadHooverLoop(url: string): Promise<void> {
    try {
      this.hooverLoopBuffer = await this.load(url)
    } catch {
      // Fallback synth hoover remains active
    }
  }

  async loadMusic(url: string): Promise<void> {
    try {
      this.musicBuffer = await this.load(url)
      if (this.musicOn && !this.musicSource && this.ctx.state === 'running') {
        clearTimeout(this.musicTimer)
        this.startBufferMusicLoop()
      }
    } catch {
      // Fallback ambient chord bed remains active
    }
  }

  playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx' = 'sfx', loop = false, rate = 1, gain = 1): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = loop
    src.playbackRate.value = rate
    const dest = bus === 'music' ? this.music : this.sfx
    if (gain !== 1) {
      const g = this.ctx.createGain()
      g.gain.value = gain
      src.connect(g).connect(dest)
    } else {
      src.connect(dest)
    }
    src.start()
    return src
  }

  /** Turn smooth continuous cordless-hoover suction hum on/off (Mirelo seamless loop WAV). */
  setHooverActive(active: boolean): void {
    if (this.ctx.state !== 'running') {
      if (!active) this.hooverActive = false
      return
    }
    if (active === this.hooverActive) return
    this.hooverActive = active
    const t = this.ctx.currentTime

    if (active) {
      if (!this.hooverGain) {
        this.hooverGain = this.ctx.createGain()
        this.hooverGain.gain.value = 0.0001
        this.hooverGain.connect(this.sfx)

        if (this.hooverLoopBuffer) {
          const src = this.ctx.createBufferSource()
          src.buffer = this.hooverLoopBuffer
          src.loop = true
          src.connect(this.hooverGain)
          src.start()
          this.hooverLoopSource = src
        } else {
          const filter = this.ctx.createBiquadFilter()
          filter.type = 'bandpass'
          filter.frequency.value = 480
          filter.Q.value = 1.1

          const noise = this.ctx.createBufferSource()
          noise.buffer = this.getNoiseBuffer()
          noise.loop = true
          noise.connect(filter)

          const osc = this.ctx.createOscillator()
          osc.type = 'sawtooth'
          osc.frequency.value = 138
          const oscGain = this.ctx.createGain()
          oscGain.gain.value = 0.28
          osc.connect(oscGain).connect(filter)

          filter.connect(this.hooverGain)
          noise.start()
          osc.start()
          this.hooverOsc = osc
        }
      } else if (this.hooverLoopBuffer && !this.hooverLoopSource) {
        const src = this.ctx.createBufferSource()
        src.buffer = this.hooverLoopBuffer
        src.loop = true
        src.connect(this.hooverGain)
        src.start()
        this.hooverLoopSource = src
      }
      this.hooverGain.gain.setTargetAtTime(this.hooverLoopSource ? 0.34 : 0.18, t, 0.06)
      this.hooverOsc?.frequency.setTargetAtTime(175, t, 0.08)
    } else if (this.hooverGain) {
      this.hooverGain.gain.setTargetAtTime(0.0001, t, 0.07)
      this.hooverOsc?.frequency.setTargetAtTime(110, t, 0.08)
    }
  }

  play(name: Sfx): void {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime

    // Rate-limit continuous tool strokes so Mirelo Foley layers cleanly without overlap clutter
    if (name === 'scrub') {
      if (t - this.lastScrubTime < 0.24) return
      this.lastScrubTime = t
    } else if (name === 'suck') {
      if (t - this.lastSuckTime < 0.3) return
      this.lastSuckTime = t
    }

    const mapped = this.cueBuffers.get(name)
    if (mapped && mapped.length > 0) {
      const buf = mapped[Math.floor(Math.random() * mapped.length)]
      const rate = this.playbackRateFor(name)
      const gain = this.gainFor(name)
      this.playBuffer(buf, 'sfx', false, rate, gain)
      return
    }

    // Graceful procedural fallback when offline or before decode completes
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
    const noiseBurst = (freq: number, q: number, dur: number, vol: number, delay = 0) => {
      const src = this.ctx.createBufferSource()
      src.buffer = this.getNoiseBuffer()
      const filt = this.ctx.createBiquadFilter()
      filt.type = 'bandpass'
      filt.frequency.setValueAtTime(freq, t + delay)
      filt.Q.value = q
      const g = this.ctx.createGain()
      g.gain.setValueAtTime(0.0001, t + delay)
      g.gain.exponentialRampToValueAtTime(vol, t + delay + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
      src.connect(filt).connect(g).connect(this.sfx)
      src.start(t + delay, Math.random() * 0.5, dur + 0.04)
    }

    switch (name) {
      case 'spray':
        noiseBurst(3800, 1.4, 0.14, 0.24)
        noiseBurst(5400, 2.2, 0.1, 0.16, 0.03)
        break
      case 'scrub':
        noiseBurst(1650 + Math.random() * 600, 2.6, 0.1, 0.14)
        if (Math.random() < 0.35) tone(1500, 2100, 0.06, 'sine', 0.05)
        break
      case 'suck':
        tone(340, 960, 0.09, 'sine', 0.18)
        noiseBurst(1200, 1.8, 0.08, 0.15)
        break
      case 'trash':
        noiseBurst(2100, 1.1, 0.11, 0.22)
        tone(220, 150, 0.09, 'triangle', 0.18, 0.02)
        break
      case 'fix':
        tone(420, 640, 0.07, 'triangle', 0.24)
        tone(880, 1175, 0.13, 'sine', 0.2, 0.05)
        break
      case 'cleanPop':
        tone(659, 988, 0.11, 'triangle', 0.24)
        tone(988, 1318, 0.15, 'sine', 0.22, 0.06)
        tone(1318, 1568, 0.16, 'sine', 0.18, 0.12)
        break
      case 'scan':
        tone(520, 1080, 0.28, 'sine', 0.16)
        tone(780, 1460, 0.22, 'triangle', 0.1, 0.08)
        break
      case 'popWrap': {
        const jitter = 0.9 + Math.random() * 0.22
        noiseBurst(3200 * jitter, 2.2, 0.032, 0.42)
        noiseBurst(6200 * jitter, 1.8, 0.022, 0.24, 0.004)
        tone(1420 * jitter, 240 * jitter, 0.038, 'triangle', 0.34)
        break
      }
      case 'popSilicone': {
        const jitter = 0.92 + Math.random() * 0.18
        tone(220 * jitter, 680 * jitter, 0.032, 'sine', 0.34)
        tone(640 * jitter, 310 * jitter, 0.052, 'triangle', 0.26, 0.022)
        noiseBurst(1900 * jitter, 3.4, 0.024, 0.16, 0.008)
        break
      }
      case 'popAllDone':
        ;[659, 880, 1047, 1318].forEach((f, i) => tone(f, f * 1.02, 0.16, 'triangle', 0.22, i * 0.055))
        break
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

  private playbackRateFor(name: Sfx): number {
    switch (name) {
      case 'popWrap':
        return 0.93 + Math.random() * 0.17
      case 'popSilicone':
        return 0.94 + Math.random() * 0.14
      case 'spray':
        return 0.96 + Math.random() * 0.1
      case 'scrub':
        return 0.95 + Math.random() * 0.12
      case 'fix':
        return 0.97 + Math.random() * 0.08
      default:
        return 1
    }
  }

  private gainFor(name: Sfx): number {
    switch (name) {
      case 'popWrap':
      case 'popSilicone':
        return 0.95
      case 'scrub':
        return 0.56
      case 'spray':
        return 0.68
      case 'suck':
        return 0.62
      case 'ui':
        return 0.45
      default:
        return 0.82
    }
  }

  private startBufferMusicLoop(): void {
    if (!this.musicBuffer || this.musicSource) return
    const src = this.ctx.createBufferSource()
    src.buffer = this.musicBuffer
    src.loop = true
    src.loopStart = 0.04
    src.loopEnd = Math.max(0.5, this.musicBuffer.duration - 0.04)
    src.connect(this.music)
    src.start()
    this.musicSource = src
  }

  /** Play our looping Mirelo Studio cozy mansion soundtrack (with gentle ambient synth fallback). */
  startMusic(): void {
    if (this.musicOn) return
    this.musicOn = true
    if (this.musicBuffer) {
      if (this.ctx.state === 'running') this.startBufferMusicLoop()
      return
    }
    // Gentle fallback chord bed only if Mirelo BGM failed to decode
    const chords = [
      [261.6, 329.6, 392.0],
      [220.0, 261.6, 329.6],
      [174.6, 220.0, 261.6],
      [196.0, 246.9, 293.7],
    ]
    let bar = 0
    const schedule = () => {
      if (!this.musicOn || this.musicSource) return
      if (this.musicBuffer && this.ctx.state === 'running') {
        this.startBufferMusicLoop()
        return
      }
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
          g.gain.linearRampToValueAtTime(0.032, t + 1.1)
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
    if (this.musicSource) {
      try {
        this.musicSource.stop()
        this.musicSource.disconnect()
      } catch {
        // already stopped
      }
      this.musicSource = undefined
    }
    this.setHooverActive(false)
  }
}
