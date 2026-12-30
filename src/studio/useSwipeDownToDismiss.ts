import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

interface SwipeDownOptions {
  /** Whether the bottom sheet is currently open */
  open: boolean;
  /** Called when the user swipes down past the distance or velocity threshold */
  onClose: () => void;
  /** Viewport width below which the modal renders as a bottom sheet (default 640px; use 768px for md+ side drawers) */
  maxViewportWidth?: number;
}

/**
 * Native-feeling swipe-down-to-dismiss gesture for mobile bottom sheets.
 * Attach `handleProps` to the sheet's grab-handle / header bar, `sheetStyle` to the sheet,
 * and `backdropStyle` to the overlay backdrop.
 */
export function useSwipeDownToDismiss({
  open,
  onClose,
  maxViewportWidth = 640,
}: SwipeDownOptions) {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      dragRef.current = null;
      setIsDragging(false);
      setDragY(0);
    }
  }, [open]);

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (typeof window !== 'undefined' && window.innerWidth >= maxViewportWidth) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      // Never hijack taps on buttons/links/inputs inside the header bar
      if ((e.target as HTMLElement | null)?.closest('button, a, input, select, textarea')) return;

      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startY: e.clientY,
        lastY: e.clientY,
        lastTime: performance.now(),
        velocityY: 0,
      };
      setIsDragging(true);
      setDragY(0);
    },
    [maxViewportWidth]
  );

  const onPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const now = performance.now();
    const dt = Math.max(1, now - state.lastTime);
    const instVy = (e.clientY - state.lastY) / dt;
    state.velocityY = state.velocityY * 0.4 + instVy * 0.6;
    state.lastY = e.clientY;
    state.lastTime = now;

    const rawDy = e.clientY - state.startY;
    // Gentle rubber-band resistance if pulled upward; 1:1 tracking downward
    const nextY = rawDy < 0 ? Math.max(-18, rawDy * 0.16) : rawDy;
    setDragY(nextY);
  }, []);

  const finishDrag = useCallback(
    (e: PointerEvent<HTMLElement>, cancelled = false) => {
      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      const rawDy = e.clientY - state.startY;
      const shouldDismiss =
        !cancelled && (rawDy >= 80 || (rawDy >= 28 && state.velocityY >= 0.45));

      dragRef.current = null;
      setIsDragging(false);
      setDragY(0);

      if (shouldDismiss) {
        onClose();
      }
    },
    [onClose]
  );

  const onPointerUp = useCallback(
    (e: PointerEvent<HTMLElement>) => finishDrag(e, false),
    [finishDrag]
  );

  const onPointerCancel = useCallback(
    (e: PointerEvent<HTMLElement>) => finishDrag(e, true),
    [finishDrag]
  );

  const sheetStyle: CSSProperties | undefined = isDragging
    ? {
        transform: `translate3d(0, ${dragY}px, 0)`,
        transition: 'none',
      }
    : undefined;

  const backdropStyle: CSSProperties | undefined =
    isDragging && dragY > 0
      ? {
          opacity: Math.max(0.15, 1 - dragY / 380),
          transition: 'none',
        }
      : undefined;

  return {
    isDragging,
    sheetStyle,
    backdropStyle,
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
  };
}
