/**
 * Telling a scanner from a person typing, and the shop's beep. Client-side.
 *
 * A scanner types a whole code in a few milliseconds per key and ends with
 * Enter; a person needs 100 ms or more per key. `isScanBurst` is pure and
 * tested (tests/unit/scan-code.test.ts).
 */

/** The slowest average gap between keys we still call a scanner (ms). */
export const SCAN_MAX_GAP_MS = 45

export function isScanBurst(text: string, keyTimes: readonly number[]): boolean {
  if (text.trim().length < 3 || keyTimes.length !== text.length) return false
  const span = keyTimes[keyTimes.length - 1]! - keyTimes[0]!
  return span / (keyTimes.length - 1) <= SCAN_MAX_GAP_MS
}

let audio: AudioContext | null = null

/** A short high beep for "added", a low double buzz for "not found". Silent where the browser has no audio. */
export function beep(ok: boolean): void {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    audio ??= new Ctor()
    const ctx = audio
    const tones = ok ? [[1760, 0, 0.09]] : [[220, 0, 0.12], [220, 0.16, 0.12]]
    for (const [freq, at, len] of tones as [number, number, number][]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = ok ? 'sine' : 'square'
      osc.frequency.value = freq
      gain.gain.value = 0.08
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + at)
      osc.stop(ctx.currentTime + at + len)
    }
  } catch {
    // A beep is a courtesy; the message on screen says the same.
  }
}
