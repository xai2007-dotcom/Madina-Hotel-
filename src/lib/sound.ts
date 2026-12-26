/** Plays the notes one after another, `gap` seconds apart. */
export function play(audio: AudioContext, notes: number[], gap: number, volume: number) {
  notes.forEach((hz, i) => {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    const at = audio.currentTime + i * gap
    osc.frequency.value = hz
    gain.gain.setValueAtTime(volume, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.5)
    osc.connect(gain).connect(audio.destination)
    osc.start(at)
    osc.stop(at + 0.5)
  })
}
