/** Two high tones by turns, about where a phone's speaker and the ear are strongest. Each screen has its own order. */
export const BELLS = { ready: [2093, 2794], new: [2794, 1865] }

/** Rings for `seconds` as loud as the phone's media volume allows: a square wave at full level. */
export function bell(audio: BaseAudioContext, tones: number[], seconds = 1.6) {
  const out = new GainNode(audio, { gain: 0 })
  const osc = new OscillatorNode(audio, { type: 'square' })
  const start = audio.currentTime + 0.01
  const step = 0.08
  for (let i = 0; i * step < seconds; i++) {
    osc.frequency.setValueAtTime(tones[i % tones.length], start + i * step)
    // A short gap after every seven steps makes it a ring, not a whistle.
    out.gain.setTargetAtTime(i % 8 === 7 ? 0 : 1, start + i * step, 0.003)
  }
  out.gain.setTargetAtTime(0, start + seconds, 0.01)
  osc.connect(out).connect(audio.destination)
  osc.start(start)
  osc.stop(start + seconds + 0.1)
}
