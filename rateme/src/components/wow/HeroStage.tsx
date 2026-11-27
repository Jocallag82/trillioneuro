'use client';

import { useEffect, useRef } from 'react';

/*
 * Hero stage: a field of gorse-coloured stars that swirls in and settles into the coastline of Ireland.
 * The pointer parts the stars like water, city beacons ping, and clicks (or the rating demo) throw stars.
 * Decorative only: the canvas is aria-hidden and every fact on the page also exists as real text.
 */

// Approximate coastline, clockwise from Malin Head. [longitude, latitude]
const OUTLINE: [number, number][] = [
  [-7.37, 55.38], [-7.17, 55.3], [-6.95, 55.2], [-6.65, 55.21], [-6.35, 55.24], [-6.15, 55.22], [-6.05, 55.08], [-5.9, 54.9],
  [-5.82, 54.8], [-5.7, 54.6], [-5.5, 54.5], [-5.52, 54.38], [-5.6, 54.25], [-5.85, 54.15], [-6.1, 54.04], [-6.25, 53.9],
  [-6.22, 53.72], [-6.08, 53.55], [-6.05, 53.39], [-6.15, 53.3], [-6.08, 53.2], [-6.0, 52.97], [-6.15, 52.75], [-6.25, 52.5],
  [-6.35, 52.3], [-6.37, 52.17], [-6.58, 52.17], [-6.93, 52.12], [-7.15, 52.16], [-7.6, 52.07], [-7.9, 51.95], [-8.2, 51.82],
  [-8.5, 51.72], [-8.55, 51.63], [-9.0, 51.5], [-9.4, 51.48], [-9.82, 51.45], [-10.0, 51.55], [-10.22, 51.59], [-10.35, 51.79],
  [-10.1, 51.95], [-10.45, 52.1], [-10.17, 52.26], [-9.85, 52.3], [-9.94, 52.41], [-9.67, 52.51], [-9.5, 52.6], [-9.93, 52.56],
  [-9.55, 52.73], [-9.45, 52.85], [-9.5, 52.95], [-9.27, 53.15], [-9.0, 53.12], [-9.05, 53.2], [-9.4, 53.22], [-9.7, 53.25],
  [-10.24, 53.4], [-10.0, 53.55], [-9.85, 53.62], [-9.8, 53.77], [-10.1, 53.95], [-10.2, 54.0], [-10.1, 54.15], [-10.0, 54.3],
  [-9.35, 54.33], [-8.9, 54.25], [-8.55, 54.3], [-8.45, 54.45], [-8.45, 54.57], [-8.68, 54.65], [-8.77, 54.7], [-8.6, 54.8],
  [-8.55, 54.98], [-8.28, 55.15], [-7.99, 55.22], [-7.63, 55.27], [-7.4, 55.3],
];

const CITIES: { n: string; lon: number; lat: number; side: 'l' | 'r' }[] = [
  { n: 'Dublin', lon: -6.26, lat: 53.35, side: 'r' },
  { n: 'Cork', lon: -8.47, lat: 51.9, side: 'l' },
  { n: 'Galway', lon: -9.05, lat: 53.27, side: 'l' },
  { n: 'Limerick', lon: -8.63, lat: 52.66, side: 'l' },
  { n: 'Waterford', lon: -7.11, lat: 52.26, side: 'r' },
  { n: 'Sligo', lon: -8.47, lat: 54.27, side: 'l' },
  { n: 'Donegal', lon: -8.11, lat: 54.65, side: 'l' },
  { n: 'Kilkenny', lon: -7.25, lat: 52.65, side: 'r' },
  { n: 'Athlone', lon: -7.94, lat: 53.42, side: 'l' },
  { n: 'Dundalk', lon: -6.4, lat: 54.0, side: 'r' },
];

const LON0 = -10.7, LON1 = -5.3, LAT0 = 51.35, LAT1 = 55.45;
const ASPECT = 0.785;
const px = (lon: number) => (lon - LON0) / (LON1 - LON0);
const py = (lat: number) => (LAT1 - lat) / (LAT1 - LAT0);

type P = { x: number; y: number; vx: number; vy: number; hx: number; hy: number; s: number; ph: number; d: number; edge: boolean };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; rot: number; vr: number };

const STAR = 'M12 2.8l2.8 5.7 6.3.9-4.6 4.5 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.4l6.3-.9L12 2.8z';

export function HeroStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current, map = mapRef.current;
    if (!canvas || !map) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const starPath = new Path2D(STAR);

    let W = 0, H = 0, dpr = 1, small = false;
    let parts: P[] = [];
    let ambient: { x: number; y: number; r: number; ph: number; sp: number }[] = [];
    const sparks: Spark[] = [];
    const ptr = { x: -9999, y: -9999, active: false };
    let visible = true, raf = 0, t0 = performance.now(), last = t0;

    // Where each point of the coast / body of the island sits, in 0..1 map space.
    function buildTargets() {
      const edge: [number, number][] = [];
      const pts = OUTLINE.map(([lo, la]) => [px(lo), py(la)] as [number, number]);
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const len = Math.hypot((b[0] - a[0]) * ASPECT, b[1] - a[1]);
        const n = Math.max(1, Math.round(len / (small ? 0.011 : 0.0075)));
        for (let k = 0; k < n; k++) edge.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
      }
      // Fill: rasterise the polygon and sample inside it.
      const rw = 120, rh = Math.round(rw / ASPECT);
      const off = document.createElement('canvas');
      off.width = rw; off.height = rh;
      const o = off.getContext('2d')!;
      o.fillStyle = '#fff';
      o.beginPath();
      pts.forEach(([x, y], i) => (i ? o.lineTo(x * rw, y * rh) : o.moveTo(x * rw, y * rh)));
      o.closePath(); o.fill();
      const data = o.getImageData(0, 0, rw, rh).data;
      const inside: [number, number][] = [];
      for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) if (data[(y * rw + x) * 4 + 3] > 128) inside.push([(x + Math.random()) / rw, (y + Math.random()) / rh]);
      return { edge, inside };
    }

    function setup() {
      small = matchMedia('(max-width: 767px)').matches;
      dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);
      const r = canvas!.getBoundingClientRect();
      W = r.width; H = r.height;
      canvas!.width = Math.round(W * dpr); canvas!.height = Math.round(H * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { edge, inside } = buildTargets();
      const nFill = small ? 620 : 1500, nEdge = Math.min(edge.length, small ? 260 : 520);
      const mr = map!.getBoundingClientRect();
      const home = (nx: number, ny: number) => [mr.left - r.left + nx * mr.width, mr.top - r.top + ny * mr.height] as const;
      const cx = W * 0.62, cy = H * 0.5, R = Math.max(W, H) * 0.75;
      const mk = (nx: number, ny: number, isEdge: boolean): P => {
        const [hx, hy] = home(nx, ny);
        const a = Math.random() * Math.PI * 2, rr = R * (0.35 + Math.random() * 0.9);
        return { x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr, vx: 0, vy: 0, hx, hy,
          s: isEdge ? 1.5 + Math.random() * 1.3 : 0.7 + Math.random() * 1.2, ph: Math.random() * 6.28,
          d: Math.random() * 1.4 + (nx + ny) * 0.5, edge: isEdge };
      };
      parts = [];
      for (let i = 0; i < nFill; i++) { const p = inside[(Math.random() * inside.length) | 0]; parts.push(mk(p[0], p[1], false)); }
      for (let i = 0; i < nEdge; i++) { const p = edge[Math.floor((i / nEdge) * edge.length)]; parts.push(mk(p[0], p[1], true)); }
      ambient = Array.from({ length: small ? 70 : 170 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 0.4 + Math.random() * 1.4, ph: Math.random() * 6.28, sp: 0.4 + Math.random() * 1.2 }));
      if (reduce) for (const p of parts) { p.x = p.hx; p.y = p.hy; }
    }

    function burst(clientX: number, clientY: number, n: number) {
      const r = canvas!.getBoundingClientRect();
      const x = clientX - r.left, y = clientY - r.top;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 7;
        sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 3, life: 0, max: 55 + Math.random() * 45, r: 5 + Math.random() * 9, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3 });
      }
      if (sparks.length > 260) sparks.splice(0, sparks.length - 260);
    }

    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      if (!visible) { last = now; return; }
      const dt = Math.min(2.2, (now - last) / 16.67); last = now;
      const t = (now - t0) / 1000;
      ctx!.clearRect(0, 0, W, H);
      ctx!.globalCompositeOperation = 'lighter';
      const alpha = small ? 0.62 : 1;

      for (const a of ambient) {
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * a.sp + a.ph));
        ctx!.fillStyle = `rgba(190,235,205,${0.55 * tw * alpha})`;
        ctx!.fillRect(a.x, a.y, a.r, a.r);
        a.y -= 0.04 * dt; if (a.y < -2) { a.y = H + 2; a.x = Math.random() * W; }
      }

      const REP = 110;
      for (const p of parts) {
        const k = Math.max(0, Math.min(1, (t - p.d * 0.9) / 1.6));
        const ease = k * k * (3 - 2 * k);
        const tx = p.hx + Math.cos(t * 0.7 + p.ph) * 1.6, ty = p.hy + Math.sin(t * 0.9 + p.ph) * 1.6;
        const spring = 0.0035 + 0.055 * ease;
        // Swirl while flying in, fading as the star arrives.
        const dx0 = tx - p.x, dy0 = ty - p.y;
        const swirl = (1 - ease) * 0.0016;
        p.vx += dx0 * spring * dt - dy0 * swirl * dt;
        p.vy += dy0 * spring * dt + dx0 * swirl * dt;
        if (ptr.active) {
          const mx = p.x - ptr.x, my = p.y - ptr.y, d2 = mx * mx + my * my;
          if (d2 < REP * REP && d2 > 1) { const d = Math.sqrt(d2), f = (1 - d / REP) * 1.9 * dt; p.vx += (mx / d) * f; p.vy += (my / d) * f; }
        }
        const damp = Math.pow(0.86 + 0.06 * (1 - ease), dt);
        p.vx *= damp; p.vy *= damp;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const tw = 0.55 + 0.45 * Math.sin(t * 2.1 + p.ph);
        const near = Math.min(1, Math.hypot(p.x - p.hx, p.y - p.hy) / 60);
        if (p.edge) ctx!.fillStyle = `rgba(255,${205 - near * 40},${70 + near * 60},${(0.9 * tw + 0.1) * alpha})`;
        else ctx!.fillStyle = `rgba(${233 + near * 20},${190 + near * 30},${80 + near * 90},${(0.55 * tw + 0.15) * alpha})`;
        const s = p.s * (1 + (1 - ease) * 0.8);
        ctx!.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }

      // Coast glow: soft halo on the map box once the stars have landed.
      const glow = Math.max(0, Math.min(1, (t - 2.2) / 1.5));
      if (glow > 0) {
        const mr = map!.getBoundingClientRect(), cr = canvas!.getBoundingClientRect();
        const gx = mr.left - cr.left + mr.width * 0.5, gy = mr.top - cr.top + mr.height * 0.5;
        const g = ctx!.createRadialGradient(gx, gy, 0, gx, gy, mr.height * 0.62);
        g.addColorStop(0, `rgba(233,165,20,${0.1 * glow * alpha})`); g.addColorStop(1, 'rgba(233,165,20,0)');
        ctx!.fillStyle = g; ctx!.fillRect(0, 0, W, H);
      }

      ctx!.globalCompositeOperation = 'source-over';
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt; s.vy += 0.16 * dt; s.vx *= 0.99; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
        const a = 1 - s.life / s.max;
        if (a <= 0) { sparks.splice(i, 1); continue; }
        ctx!.save(); ctx!.translate(s.x, s.y); ctx!.rotate(s.rot); const sc = (s.r / 24) * (0.5 + 0.5 * a); ctx!.scale(sc, sc); ctx!.translate(-12, -12);
        ctx!.globalAlpha = Math.min(1, a * 1.6); ctx!.fillStyle = '#ffc93c'; ctx!.fill(starPath); ctx!.restore();
      }
      ctx!.globalAlpha = 1;
    }

    function drawStatic() {
      ctx!.clearRect(0, 0, W, H);
      for (const p of parts) { ctx!.fillStyle = p.edge ? 'rgba(255,200,80,.9)' : 'rgba(233,190,90,.5)'; ctx!.fillRect(p.x, p.y, p.s, p.s); }
    }

    const heroEl = canvas.closest('[data-hero]');
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top;
      ptr.active = e.clientY >= r.top && e.clientY <= r.bottom;
    };
    const onLeave = () => { ptr.active = false; };
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (!el || !heroEl?.contains(el) || el.closest('a,button,input,select,textarea,label,[role="radio"]')) return;
      burst(e.clientX, e.clientY, 14);
    };
    const onBurst = (e: Event) => { const d = (e as CustomEvent<{ x: number; y: number; n: number }>).detail; burst(d.x, d.y, d.n); };
    let rt = 0;
    const onResize = () => { clearTimeout(rt); rt = window.setTimeout(() => { setup(); t0 = performance.now(); if (reduce) drawStatic(); }, 150); };

    setup();
    if (reduce) {
      drawStatic();
    } else {
      raf = requestAnimationFrame(frame);
      const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { threshold: 0 });
      io.observe(canvas);
      (canvas as unknown as { _io: IntersectionObserver })._io = io;
    }
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('rm-burst', onBurst);
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf); clearTimeout(rt);
      (canvas as unknown as { _io?: IntersectionObserver })._io?.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('rm-burst', onBurst);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <div className="stage" aria-hidden="true">
      <canvas ref={canvasRef} />
      <div ref={mapRef} className="stage-map" style={{ aspectRatio: String(ASPECT) }}>
        {CITIES.map((c, i) => (
          <span key={c.n} className={`pin pin-${c.side}`} style={{ left: `${px(c.lon) * 100}%`, top: `${py(c.lat) * 100}%`, '--pd': `${2.6 + i * 0.22}s` } as React.CSSProperties}>
            <i />
            <b>{c.n}</b>
          </span>
        ))}
      </div>
    </div>
  );
}
