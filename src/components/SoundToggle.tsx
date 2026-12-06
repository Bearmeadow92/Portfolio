/**
 * @file Mute and unmute control for the synthesized sound effects.
 */
import { setMuted, sfx, useMuted } from "../lib/sound";

/**
 * Toggles the global mute flag. Plays a click when unmuting, as instant confirmation.
 * Pseudocode: on click -> flip the flag (saved and shared site-wide); if sound just came
 * on, click. aria-pressed tells screen readers whether sound is currently on.
 */
export function SoundToggle() {
  const muted = useMuted();
  return (
    <button
      onClick={() => {
        setMuted(!muted);
        // `muted` is still the old value here, so this plays only when sound was just turned on.
        if (muted) sfx.click();
      }}
      className="label py-1 hover:text-accent"
      aria-pressed={!muted}
      title={muted ? "Unmute sound effects" : "Mute sound effects"}
    >
      Sound {muted ? "off" : "on"}
    </button>
  );
}
