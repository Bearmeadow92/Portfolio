/**
 * @file Scrollspy: which page section is currently being read.
 */
import { useEffect, useState } from "react";

/**
 * Scrollspy: reports which section currently crosses the middle band of the viewport.
 * One IntersectionObserver watches every section, so there are no scroll listeners.
 *
 * Pseudocode:
 *   on mount:
 *     create one observer that watches a thin band near the middle of the screen
 *     observe every section element by id
 *     whenever a section enters the band: active = that section's id
 *   on unmount: stop observing
 * The navbar uses the result to underline the link for the section being read.
 */
export function useActiveSection(ids: readonly string[]) {
  // `ids` must be a stable array (module constant), or the observer would be rebuilt every render.
  const [active, setActive] = useState(ids[0] ?? "");

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
      },
      // Shrink the observed area to a thin band just above the middle of the screen
      // (45% trimmed from the top, 50% from the bottom). A section counts as "active" while
      // it crosses that band, so exactly one section is active at a time.
      { rootMargin: "-45% 0px -50% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    // Stop watching everything when the component unmounts.
    return () => observer.disconnect();
  }, [ids]);

  return active;
}
