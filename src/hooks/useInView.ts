/**
 * @file Viewport visibility hook built on IntersectionObserver.
 */
import { useEffect, useRef, useState } from "react";

/**
 * Reports when an element scrolls into view using IntersectionObserver.
 * With `once`, it disconnects after the first hit, so there is zero ongoing cost.
 *
 * Usage: const [ref, inView] = useInView<HTMLDivElement>();  then <div ref={ref}>.
 *
 * Pseudocode:
 *   on mount: observe the element the ref points at
 *   when it enters or leaves the viewport: update inView
 *   if `once` and it entered: stop observing (the reveal animation only plays once)
 */
export function useInView<T extends Element>(options: IntersectionObserverInit & { once?: boolean } = {}) {
  const { once = true, ...observerOptions } = options;
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The browser calls this whenever the element enters or leaves the viewport (adjusted
    // by any threshold or rootMargin). One observer per element is cheap: the browser
    // does the geometry work, not JavaScript on every scroll.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      setInView(entry.isIntersecting);
      if (entry.isIntersecting && once) observer.disconnect();
    }, observerOptions);
    observer.observe(el);
    return () => observer.disconnect();
    // Observer options are read once on mount and treated as static after that.
  }, [once]);

  return [ref, inView] as const;
}
