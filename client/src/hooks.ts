import { useEffect, useEffectEvent, useRef } from 'react';

export const wantsLessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Calls back with seconds since the last frame while the element is on screen. Return false to rest until woken. */
export function useFrames(target: React.RefObject<Element | null>, onFrame: (dt: number) => boolean) {
  const draw = useEffectEvent(onFrame);
  const wake = useRef(() => {});
  useEffect(() => {
    let frame = 0;
    let last = 0;
    let visible = false;
    const tick = (now: number) => {
      const busy = draw(Math.min((now - (last || now - 16)) / 1000, 1 / 30));
      last = now;
      frame = busy && visible ? requestAnimationFrame(tick) : 0;
    };
    wake.current = () => {
      if (frame || !visible) return;
      last = 0;
      frame = requestAnimationFrame(tick);
    };
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake.current();
    });
    if (target.current) seen.observe(target.current);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      wake.current = () => {};
    };
  }, [target]);
  return () => wake.current();
}

/** Keeps a canvas sharp at its on-screen size. */
export function useCanvas(canvas: React.RefObject<HTMLCanvasElement | null>, onSize: (w: number, h: number) => void) {
  const resized = useEffectEvent(onSize);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const watch = new ResizeObserver(() => {
      if (!canvas.current) return;
      const { width, height } = el.getBoundingClientRect();
      const ratio = Math.min(devicePixelRatio, 2);
      el.width = Math.round(width * ratio);
      el.height = Math.round(height * ratio);
      el.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, 0);
      resized(width, height);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [canvas]);
}
