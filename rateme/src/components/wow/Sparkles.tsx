'use client';

import { useEffect, useRef } from 'react';

const STAR = 'M12 2.8l2.8 5.7 6.3.9-4.6 4.5 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.4l6.3-.9L12 2.8z';

/** Ambient twinkling stars that rise slowly. Fills its parent; decorative. */
export function Sparkles({ color = '#133526', count = 46 }: { color?: string; count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext('2d'); if (!ctx) return;
    const path = new Path2D(STAR);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, raf = 0, visible = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const stars = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), s: 6 + Math.random() * 20, v: 0.00005 + Math.random() * 0.00018, ph: Math.random() * 6.28, r: Math.random() * 6.28 }));
    const size = () => { const r = c.getBoundingClientRect(); W = r.width; H = r.height; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const draw = (t: number) => {
      ctx.clearRect(0, 0, W, H); ctx.fillStyle = color;
      for (const s of stars) {
        const a = 0.12 + 0.28 * Math.abs(Math.sin(t / 900 + s.ph));
        ctx.save(); ctx.globalAlpha = a; ctx.translate(s.x * W, s.y * H); ctx.rotate(s.r + t / 6000); const k = s.s / 24; ctx.scale(k, k); ctx.translate(-12, -12); ctx.fill(path); ctx.restore();
        if (!reduce) { s.y -= s.v * 16; if (s.y < -0.05) { s.y = 1.05; s.x = Math.random(); } }
      }
    };
    const loop = (t: number) => { raf = requestAnimationFrame(loop); if (visible) draw(t); };
    size();
    if (reduce) draw(0); else raf = requestAnimationFrame(loop);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(c);
    window.addEventListener('resize', size);
    return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener('resize', size); };
  }, [color, count]);
  return <canvas ref={ref} className="sparkles" aria-hidden="true" />;
}
