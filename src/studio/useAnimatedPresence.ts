import { useEffect, useState } from 'react';

/**
 * Lightweight zero-dependency presence hook that keeps modals, drawers, and popovers
 * mounted just long enough for CSS exit transitions to finish cleanly across all browsers
 * (Chrome, Safari, and Firefox), while respecting prefers-reduced-motion.
 */
export function useAnimatedPresence(open: boolean, exitMs = 240) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf1 = 0;
      let raf2 = 0;
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setVisible(false);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const delay = reduced ? 90 : exitMs;
    const timer = setTimeout(() => setMounted(false), delay);
    return () => clearTimeout(timer);
  }, [open, exitMs]);

  return {
    mounted: open || mounted,
    state: open && visible ? ('open' as const) : ('closed' as const),
  };
}
