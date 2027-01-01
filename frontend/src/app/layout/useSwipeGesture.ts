import { useRef } from 'react';
import type { PointerEventHandler } from 'react';

const DEFAULT_THRESHOLD = 48;

const DEFAULT_EDGE_MARGIN = 16;

const INTERACTIVE_SELECTOR =
  'a, button, input, textarea, select, option, label, [role="button"], [role="link"], [contenteditable="true"]';

export interface SwipeGestureOptions {
  enabled?: boolean;
  threshold?: number;
  edgeMargin?: number;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
}

export interface SwipeGestureHandlers {
  onPointerDown: PointerEventHandler<HTMLElement>;
  onPointerMove: PointerEventHandler<HTMLElement>;
  onPointerUp: PointerEventHandler<HTMLElement>;
  onPointerCancel: PointerEventHandler<HTMLElement>;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE_SELECTOR) !== null;
}

export function useSwipeGesture({
  enabled = true,
  threshold = DEFAULT_THRESHOLD,
  edgeMargin = DEFAULT_EDGE_MARGIN,
  onSwipeLeft,
  onSwipeRight,
}: SwipeGestureOptions): SwipeGestureHandlers {
  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  const onPointerDown: PointerEventHandler<HTMLElement> = (event) => {
    if (!enabled) {
      return;
    }
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') {
      return;
    }
    if (event.isPrimary === false) {
      return;
    }
    if (event.clientX < edgeMargin) {
      return;
    }
    if (isInteractiveTarget(event.target)) {
      return;
    }
    startRef.current = {
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
    };
  };

  const onPointerMove: PointerEventHandler<HTMLElement> = (event) => {
    const start = startRef.current;
    if (start === null || start.pointerId !== event.pointerId) {
      return;
    }
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (Math.abs(deltaY) > Math.abs(deltaX)) {
      return;
    }
    if (Math.abs(deltaX) < threshold) {
      return;
    }
    startRef.current = null;
    if (deltaX < 0) {
      onSwipeLeft?.();
    } else {
      onSwipeRight?.();
    }
  };

  const onPointerEnd: PointerEventHandler<HTMLElement> = () => {
    startRef.current = null;
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
  };
}
