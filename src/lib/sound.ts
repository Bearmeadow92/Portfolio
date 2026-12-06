/**
 * @file Tiny synthesizer built on the Web Audio API.
 * No audio files are downloaded: every sound effect is generated from oscillators,
 * which keeps the bundle small and shows off a lesser-known HTML5 API.
 *
 * How a sound is made: Web Audio builds a little signal graph, like patching cables on
 * a synth. An OscillatorNode generates a raw waveform at a pitch (square sounds buzzy
 * and retro, triangle soft, sawtooth harsh). It feeds a GainNode, a volume knob that is
 * automated over time to shape the note, which feeds the speakers (ac.destination).
 * Chords and jingles are just several notes started a few milliseconds apart.
 */
import { useSyncExternalStore } from "react";

type Wave = OscillatorType;

// One shared AudioContext for the whole site. Creating one per sound would leak audio
// resources, and browsers cap how many can exist.
let ctx: AudioContext | null = null;
// The mute flag, loaded once at startup, and the components listening for changes to it.
let muted = readMuted();
const listeners = new Set<() => void>();

// Reads the saved mute choice. A try/catch because storage can throw (privacy modes).
function readMuted() {
  try {
    return localStorage.getItem("ngt:muted") === "1";
  } catch {
    return false;
  }
}

function audio() {
  // Browsers only allow audio after a user gesture, so the context is created lazily.
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/**
 * Plays one synthesized note.
 * @param freq     Starting pitch in hertz.
 * @param duration Length in seconds.
 * @param wave     Oscillator shape, which sets the timbre.
 * @param volume   Peak gain. Kept low so effects never startle.
 * @param slideTo  Optional pitch to glide to, for "pew" style sweeps.
 *
 * Pseudocode:
 *   if muted: do nothing
 *   create an oscillator (the sound source) and a gain node (the volume knob)
 *   set the pitch, and optionally schedule a glide to `slideTo`
 *   schedule the volume: silent -> full in 10 ms -> fade to silent by `duration`
 *   connect oscillator -> gain -> speakers, start now, stop just after the fade ends
 * All timing uses the audio clock (ac.currentTime), which is far more precise than
 * setTimeout, so notes start and stop exactly when scheduled.
 */
function tone(freq: number, duration: number, wave: Wave = "square", volume = 0.06, slideTo?: number) {
  if (muted) return;
  try {
    const ac = audio();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const now = ac.currentTime;
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    // Quick attack and exponential decay avoid clicks.
    // Exponential ramps cannot start or end at exactly 0 (log of zero), so near silence
    // is 0.0001. 10 ms to reach full volume, then a decay to silence by the end.
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    // Wire the graph: oscillator -> volume envelope -> speakers. Nodes are single use:
    // after stop() the browser garbage collects them, so nothing needs cleaning up.
    osc.connect(gain).connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    /* audio not supported, fail silently */
  }
}

/** Named sound effects used by the games and UI. Each is a no-op while muted. */
// Each effect is one or more tones. Reading a line: tone(pitch Hz, seconds, wave, volume,
// glide to Hz). High and short reads as a click; a falling sawtooth reads as "bad".
export const sfx = {
  click: () => tone(660, 0.05, "square", 0.03),
  hit: () => tone(880, 0.08, "square", 0.05, 1320),
  zap: () => tone(1200, 0.12, "sawtooth", 0.04, 200),
  bounce: () => tone(440, 0.06, "triangle", 0.07),
  bad: () => tone(160, 0.3, "sawtooth", 0.06, 60),
  power: () => {
    // C5, E5, G5: a rising major arpeggio. Frequencies are in hertz.
    tone(523, 0.08, "square", 0.04);
    setTimeout(() => tone(659, 0.08, "square", 0.04), 80);
    setTimeout(() => tone(784, 0.14, "square", 0.04), 160);
  },
  win: () => {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.16, "triangle", 0.06), i * 110));
  },
  lose: () => {
    [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.2, "sawtooth", 0.04), i * 140));
  },
};

/**
 * Mutes or unmutes all sound, remembers the choice, and notifies subscribed components.
 * Pseudocode: update the flag -> save it -> call every listener so the toggle re-renders.
 */
export function setMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem("ngt:muted", value ? "1" : "0");
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

/**
 * React binding for the global mute flag. useSyncExternalStore takes three functions:
 *   subscribe(callback)  add the component's callback, and return how to remove it
 *   getSnapshot()        the current value on the client
 *   getServerSnapshot()  the value during server rendering (false, never used here)
 */
export function useMuted() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => muted,
    () => false,
  );
}

/** Current mute flag, for non-React callers. */
export const getMuted = () => muted;
