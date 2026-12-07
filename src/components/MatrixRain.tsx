/**
 * @file Full screen "digital rain" easter egg, drawn on canvas.
 *
 * How the effect works: the screen is split into 16 px columns, and each column has one
 * "drop" that remembers which row it is on. Every tick, each drop draws one random glyph
 * at its row and moves down a row. Instead of clearing the canvas, each tick paints a
 * nearly transparent black rectangle over everything, so older glyphs fade out gradually
 * and leave the classic trailing streaks. Cost per tick is O(columns).
 */
import { useEffect, useRef } from "react";
import { setMatrix, useMatrix } from "../lib/effects";
import { sfx } from "../lib/sound";

/** Characters the rain is made of. */
const GLYPHS = "アイウエオカキクケコサシスセソタチツテトナニヌネノ0101001101<>{}[]$#=;";

/**
 * Full screen digital rain. Unlocked by the Konami code or the `matrix` terminal command.
 *
 * Pseudocode:
 *   when turned on:
 *     size the canvas to the window; give every 16 px column a drop at a random row above
 *     the top
 *     every 45 ms:
 *       darken the whole canvas a little (old glyphs fade into trails)
 *       for each column: draw a random glyph at the drop's row (sometimes white),
 *                        then move the drop down; past the bottom it may restart at top
 *     stop after 9 seconds, on any key, or on click
 *   when turned off: render nothing
 */
export function MatrixRain() {
  const on = useMatrix();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!on) return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const color = getComputedStyle(document.documentElement).getPropertyValue("--good").trim() || "#39ff6a";
    const size = 16;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    // One "drop" per column, each holding its current row.
    // Negative starting rows stagger the columns, so drops enter the screen at different times.
    const drops = Array.from({ length: Math.ceil(canvas.width / size) }, () => Math.random() * -50);
    let raf = 0;
    let last = 0;
    sfx.power();

    // The animation loop. requestAnimationFrame passes a high resolution timestamp `t`,
    // which is used to throttle drawing to one tick every 45 ms.
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 45) return; // About 22 fps reads as more "retro".
      last = t;
      // Fade the previous frame slightly instead of clearing it. This creates the trails.
      ctx.fillStyle = "rgba(0, 0, 0, 0.08)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = `${size}px 'Geist Mono Variable', monospace`;
      drops.forEach((row, col) => {
        const ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)]!;
        ctx.fillStyle = Math.random() > 0.95 ? "#ffffff" : color;
        ctx.fillText(ch, col * size, row * size);
        // Once a drop falls past the bottom, it restarts at the top at a random moment, so the
        // columns drift out of step with each other.
        drops[col] = row * size > canvas.height && Math.random() > 0.975 ? 0 : row + 1;
      });
    };
    raf = requestAnimationFrame(draw);

    // End the effect after 9 seconds or on any key press. The cleanup function below cancels
    // the loop, the timer and the listener, so nothing keeps running after it closes.
    const stop = () => setMatrix(false);
    const timer = setTimeout(stop, 9000);
    window.addEventListener("keydown", stop);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("keydown", stop);
    };
  }, [on]);

  if (!on) return null;
  return (
    <div className="fixed inset-0 z-[100] cursor-pointer bg-black" onClick={() => setMatrix(false)} role="presentation">
      <canvas ref={canvasRef} className="h-full w-full" aria-hidden />
      <p className="pointer-events-none absolute inset-x-0 bottom-10 text-center font-mono text-sm text-good">
        Konami code accepted. You found the secret. Click or press any key to return.
      </p>
    </div>
  );
}
