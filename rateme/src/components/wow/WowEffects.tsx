'use client';

import { useEffect, useRef } from 'react';

/*
 * One small engine behind the homepage motion. Server-rendered markup opts in with data attributes:
 *   data-reveal            fades/slides in once when scrolled into view (value: up | left | right | zoom | wipe)
 *   data-count="26"        counts up to the number when scrolled into view (the real number is in the HTML already)
 *   data-story             scroll-pinned story: sets --p (0..1) and data-step (0..n-1)
 *   data-parallax          sets --sy (scroll) and --px/--py (pointer) for children that use them
 *   data-tilt / data-spot  3D tilt and a cursor spotlight (--mx / --my)
 *   data-magnet            button that leans toward the cursor
 * Nothing here is needed to read or use the page; reduced-motion visitors get the finished state.
 */
export function WowEffects() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.classList.add('js', 'wow');
    const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

    // Reveal on scroll.
    const reveals = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });
    if (reduce) reveals.forEach((el) => el.classList.add('in')); else reveals.forEach((el) => io.observe(el));

    // Count-up.
    const counters = Array.from(document.querySelectorAll<HTMLElement>('[data-count]'));
    const co = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      co.unobserve(e.target);
      const el = e.target as HTMLElement, to = Number(el.dataset.count), t0 = performance.now(), dur = 1700;
      const tick = (now: number) => {
        const k = clamp((now - t0) / dur), eased = k === 1 ? 1 : 1 - Math.pow(2, -10 * k);
        el.textContent = Math.round(to * eased).toLocaleString('en-IE');
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }), { threshold: 0.6 });
    if (!reduce) counters.forEach((el) => { el.textContent = '0'; co.observe(el); });

    // Scroll-linked: progress bar, pinned stories, parallax depth.
    const stories = Array.from(document.querySelectorAll<HTMLElement>('[data-story]'));
    const plx = Array.from(document.querySelectorAll<HTMLElement>('[data-parallax]'));
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const vh = innerHeight, max = root.scrollHeight - vh;
        if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? clamp(scrollY / max) : 0})`;
        for (const s of stories) {
          const r = s.getBoundingClientRect(), total = r.height - vh;
          if (r.bottom < -vh || r.top > vh * 2) continue;
          const p = total > 0 ? clamp(-(r.top - 64) / total) : 1;
          s.style.setProperty('--p', p.toFixed(4));
          const n = Number(s.dataset.story) || 3;
          s.dataset.step = String(Math.min(n - 1, Math.floor(p * n * 0.999)));
        }
        for (const el of plx) {
          const r = el.getBoundingClientRect();
          if (r.bottom < -100 || r.top > vh + 100) continue;
          el.style.setProperty('--sy', clamp((r.top + r.height / 2 - vh / 2) / vh, -1, 1).toFixed(3));
        }
      });
    };

    // Pointer: spotlight, tilt, magnet, parallax.
    let activePlx: HTMLElement | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const t = e.target as Element | null;
      if (!t) return;
      const spot = t.closest<HTMLElement>('[data-spot],[data-tilt]');
      if (spot) {
        const r = spot.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        spot.style.setProperty('--mx', `${x}px`); spot.style.setProperty('--my', `${y}px`);
        if (spot.hasAttribute('data-tilt') && !reduce) {
          spot.style.setProperty('--ry', `${((x / r.width) - 0.5) * 12}deg`);
          spot.style.setProperty('--rx', `${-((y / r.height) - 0.5) * 12}deg`);
        }
      }
      const mag = t.closest<HTMLElement>('[data-magnet]');
      if (mag && !reduce) {
        const r = mag.getBoundingClientRect();
        mag.style.setProperty('--tx', `${clamp((e.clientX - (r.left + r.width / 2)) * 0.28, -12, 12)}px`);
        mag.style.setProperty('--ty', `${clamp((e.clientY - (r.top + r.height / 2)) * 0.28, -10, 10)}px`);
      }
      const p = t.closest<HTMLElement>('[data-parallax]');
      if (p && !reduce) {
        const r = p.getBoundingClientRect();
        p.style.setProperty('--px', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        p.style.setProperty('--py', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
        activePlx = p;
      }
    };
    const onOut = (e: PointerEvent) => {
      const el = e.target as Element | null;
      const leave = (sel: string, vars: string[]) => {
        const h = el?.closest<HTMLElement>(sel);
        if (h && !h.contains(e.relatedTarget as Node | null)) vars.forEach((v) => h.style.removeProperty(v));
      };
      leave('[data-tilt]', ['--rx', '--ry']);
      leave('[data-magnet]', ['--tx', '--ty']);
      if (activePlx && !activePlx.contains(e.relatedTarget as Node | null)) { activePlx.style.setProperty('--px', '0'); activePlx.style.setProperty('--py', '0'); }
    };

    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerout', onOut);
    return () => {
      io.disconnect(); co.disconnect();
      removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll);
      document.removeEventListener('pointermove', onMove); document.removeEventListener('pointerout', onOut);
    };
  }, []);

  return <div ref={bar} className="scroll-bar" aria-hidden="true" />;
}
