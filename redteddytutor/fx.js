/* Red Teddy Tutor: the motion layer (see fx.css). Plain script, no dependencies,
   works on the home page, the stage pages and the learning app. Everything here
   is decoration on top of content that already works without it, and nothing is
   stored or sent anywhere. */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  root.classList.add('fx');

  /* ---------- particles ---------- */
  const COLORS = ['#d9a441', '#f3d79c', '#c8353d', '#2b4c8c', '#2f6b3a', '#f6c34a'];
  const GLYPHS = ['★', '✦', '●', '✿', '♥'];
  let live = 0;
  function burst(x, y, n = 18, spread = 190) {
    if (reduce) return;
    for (let i = 0; i < n && live < 70; i++) {
      const p = document.createElement('span');
      const a = Math.random() * Math.PI * 2;
      const d = spread * (0.35 + Math.random() * 0.65);
      p.className = 'fx-p';
      p.textContent = GLYPHS[(Math.random() * GLYPHS.length) | 0];
      p.setAttribute('aria-hidden', 'true');
      p.style.cssText = `--x:${x}px;--y:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 40}px;--r:${(Math.random() - 0.5) * 540}deg;` +
        `--s:${12 + Math.random() * 18}px;--c:${COLORS[(Math.random() * COLORS.length) | 0]};--t:${700 + Math.random() * 500}ms`;
      live++;
      p.addEventListener('animationend', () => { p.remove(); live--; }, { once: true });
      document.body.appendChild(p);
    }
  }
  const centre = (node) => { const r = node.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  window.rttBurst = burst;

  /* ---------- scroll progress + sticky CTA ---------- */
  const bar = document.createElement('div');
  bar.className = 'fx-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);

  const hero = $('.hx') || $('.pg-hero');
  let sticky = null;
  if (hero && !$('#app') && !location.pathname.startsWith('/learn')) {
    sticky = document.createElement('a');
    sticky.className = 'btn btn-red btn-lg fx-sticky';
    sticky.href = '/learn/';
    sticky.textContent = 'Start learning — it’s free';
    document.body.appendChild(sticky);
  }
  const endZones = $$('#plans, .site-foot, footer');
  let tick = false;
  function onScroll() {
    if (tick) return;
    tick = true;
    requestAnimationFrame(() => {
      tick = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      root.style.setProperty('--fx-sp', max > 0 ? Math.min(1, scrollY / max).toFixed(4) : '0');
      if (sticky) {
        const past = hero.getBoundingClientRect().bottom < 0;
        const atEnd = endZones.some((z) => { const r = z.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
        sticky.classList.toggle('show', past && !atEnd);
      }
    });
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();

  /* ---------- reveal on scroll ---------- */
  // Below-the-fold blocks start hidden once measured; anything already on
  // screen is left alone so nothing flashes. Existing .reveal blocks keep
  // the older system (paths.css).
  if (!reduce && 'IntersectionObserver' in window) {
    const targets = $$('main > section:not(.hx):not(.pg-hero):not(.fx-marq):not(.fx-stats) > .wrap > *, main .pg-sec > .wrap > *')
      .filter((n) => !n.classList.contains('reveal') && !n.closest('.reveal'));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.dataset.fxr = 'in';
        io.unobserve(e.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    targets.forEach((n, i) => {
      const r = n.getBoundingClientRect();
      if (r.top < innerHeight * 0.95 && r.bottom > 0) return;
      n.dataset.fxr = 'p';
      n.style.setProperty('--fxd', `${(i % 3) * 90}ms`);
      io.observe(n);
    });
    // Grid children (cards, tiles, plans) rise one after another.
    $$('.path-grid > li, .pz-games > li, .plan-grid > article, .age-pick > li, .journey > li, .subjects > article, .evidence > div').forEach((n, i) => {
      if (n.dataset.fxr || n.classList.contains('reveal')) return;
      const r = n.getBoundingClientRect();
      if (r.top < innerHeight * 0.95 && r.bottom > 0) return;
      n.dataset.fxr = 'p';
      n.style.setProperty('--fxd', `${(i % 5) * 110}ms`);
      io.observe(n);
    });
  }

  /* ---------- hero: parallax + rising sparkles + scroll cue ---------- */
  const hx = $('.hx');
  if (hx) {
    if (!reduce) {
      for (let i = 0; i < 16; i++) {
        const s = document.createElement('i');
        s.className = 'fx-spark';
        s.textContent = i % 3 ? '✦' : '★';
        s.setAttribute('aria-hidden', 'true');
        s.style.cssText = `left:${(i * 61 + 7) % 100}%;--s:${10 + (i % 4) * 5}px;--t:${11 + (i % 6) * 2}s;--dl:${-(i * 1.9)}s;--dx:${((i % 5) - 2) * 26}px;--r:${120 + i * 17}deg`;
        hx.appendChild(s);
      }
      const cue = document.createElement('a');
      cue.className = 'fx-cue';
      cue.href = '#play-zone';
      cue.setAttribute('aria-label', 'Scroll down');
      hx.appendChild(cue);
    }
    if (fine && !reduce) {
      let raf = 0;
      hx.addEventListener('pointermove', (e) => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const r = hx.getBoundingClientRect();
          hx.style.setProperty('--fx-px', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
          hx.style.setProperty('--fx-py', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
        });
      });
      hx.addEventListener('pointerleave', () => { hx.style.setProperty('--fx-px', '0'); hx.style.setProperty('--fx-py', '0'); });
    }

    // A strip of real topics, then a counted-up facts band.
    const topics = ['Counting', 'Letter sounds', 'Rhyme', 'Shapes & patterns', 'Phonics', 'Spelling', 'Telling the time', 'Times tables', 'Fractions',
      'Decimals', 'Word problems', 'Reading comprehension', 'Logic puzzles', 'Algebra', 'Quadratics', 'Trigonometry', 'Derivatives', 'Cells',
      'Photosynthesis', 'Forces & motion', 'Chemistry', 'States & capitals', 'Supply & demand', 'Reading Python'];
    const row = () => `<div class="fx-marq-row">${topics.map((t) => `<span>${t}</span>`).join('')}</div>`;
    const marq = document.createElement('div');
    marq.className = 'fx-marq';
    marq.setAttribute('aria-hidden', 'true');
    marq.innerHTML = `<div class="fx-marq-track">${row()}${row()}</div>`;
    hx.after(marq);

    const stats = document.createElement('section');
    stats.className = 'fx-stats';
    stats.setAttribute('aria-label', 'Red Teddy Tutor at a glance');
    stats.innerHTML = '<div class="wrap"><ul>' +
      '<li><b data-fxc="skills">80</b><span>skills, K to grade 12</span></li>' +
      '<li><b data-fxc="16">16</b><span>Play Zone games, ages 1–5</span></li>' +
      '<li><b data-fxc="6">6</b><span>spaced reviews per skill</span></li>' +
      '<li><b data-fxc="0">0</b><span>adverts. Ever.</span></li></ul></div>';
    marq.after(stats);

    const countUp = (node) => {
      const to = node.dataset.fxc === 'skills' ? parseInt($('#obj-count')?.textContent || '80', 10) : parseInt(node.dataset.fxc, 10);
      if (reduce || to === 0) { node.textContent = String(to); return; }
      const t0 = performance.now(); const dur = 1400;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        node.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
        if (k < 1) requestAnimationFrame(step);
      };
      node.textContent = '0';
      requestAnimationFrame(step);
    };
    if ('IntersectionObserver' in window) {
      const cio = new IntersectionObserver((es) => es.forEach((e) => {
        if (e.isIntersecting) { $$('[data-fxc]', e.target).forEach(countUp); cio.disconnect(); }
      }), { threshold: 0.4 });
      cio.observe(stats);
    }
  }

  /* ---------- 3D tilt cards ---------- */
  if (fine && !reduce) {
    $$('.path-card, .pz-tile, .plan, .fx-stats li').forEach((card) => {
      card.classList.add('fx-tilt');
      let raf = 0;
      card.addEventListener('pointermove', (e) => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const r = card.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
          card.style.setProperty('--fx-rx', `${((0.5 - y) * 9).toFixed(2)}deg`);
          card.style.setProperty('--fx-ry', `${((x - 0.5) * 11).toFixed(2)}deg`);
          card.style.setProperty('--fx-gx', `${(x * 100).toFixed(1)}%`);
          card.style.setProperty('--fx-gy', `${(y * 100).toFixed(1)}%`);
          card.classList.add('is-on');
        });
      });
      card.addEventListener('pointerleave', () => {
        cancelAnimationFrame(raf);
        card.classList.remove('is-on');
        card.style.setProperty('--fx-rx', '0deg'); card.style.setProperty('--fx-ry', '0deg');
      });
    });
  }

  /* ---------- timeline: lights up as you scroll ---------- */
  const steps = $$('.journey > li');
  if (steps.length && 'IntersectionObserver' in window) {
    const sio = new IntersectionObserver((es) => es.forEach((e) => {
      e.target.classList.toggle('fx-lit', e.isIntersecting && e.intersectionRatio > 0.5);
    }), { threshold: [0, 0.55, 1], rootMargin: '-12% 0px -12% 0px' });
    steps.forEach((s) => sio.observe(s));
  }

  /* ---------- Play Zone: a trail of stars under the pointer ---------- */
  const pz = $('.pz');
  if (pz && fine && !reduce) {
    let last = 0;
    pz.addEventListener('pointermove', (e) => {
      const now = performance.now();
      if (now - last < 55 || live > 40) return;
      last = now;
      const p = document.createElement('span');
      p.className = 'fx-p trail';
      p.textContent = '★';
      p.setAttribute('aria-hidden', 'true');
      p.style.cssText = `--x:${e.clientX}px;--y:${e.clientY}px;--dx:${(Math.random() - 0.5) * 50}px;--r:${(Math.random() - 0.5) * 200}deg;--s:${10 + Math.random() * 12}px;--c:${COLORS[(Math.random() * 3) | 0]}`;
      live++;
      p.addEventListener('animationend', () => { p.remove(); live--; }, { once: true });
      document.body.appendChild(p);
    });
  }

  /* ---------- live demo: streak + celebration ---------- */
  const fb = $('#demo-feedback');
  const book = $('.book');
  if (fb && book) {
    const chip = document.createElement('p');
    chip.className = 'fx-streak';
    chip.setAttribute('aria-live', 'polite');
    chip.innerHTML = '<span class="st" aria-hidden="true">⭐</span><span class="tx">Get one right first time to start a streak. Nothing is saved.</span>';
    $('.book-tabs', book)?.before(chip);
    let streak = 0;
    const setChip = (pop) => {
      chip.classList.toggle('is-hot', streak >= 2);
      chip.querySelector('.tx').textContent = streak === 0
        ? 'Get one right first time to start a streak. Nothing is saved.'
        : `${streak} right first time in a row${streak >= 3 ? '. Teddy is impressed.' : ''}`;
      if (pop) { chip.classList.add('pop'); setTimeout(() => chip.classList.remove('pop'), 420); }
    };
    new MutationObserver(() => {
      const right = $('.fb-right', fb); const reveal = $('.fb-reveal', fb);
      if (right) {
        const first = /first/i.test(right.textContent);
        streak = first ? streak + 1 : streak;
        const target = $('.demo-opt.is-right') || right;
        const [x, y] = centre(target);
        burst(x, y, first ? 26 : 12, first ? 230 : 150);
        setChip(true);
      } else if (reveal) { streak = 0; setChip(false); }
    }).observe(fb, { childList: true });
    // Switching age band is a fresh start.
    $$('.book-tabs [role=tab]').forEach((t) => t.addEventListener('click', () => { streak = 0; setChip(false); }));
  }

  /* ---------- the learning app: celebrate a correct answer ---------- */
  if (location.pathname.startsWith('/learn')) {
    new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          const ok = n.matches?.('.fb-correct') ? n : n.querySelector?.('.fb-correct');
          if (ok) { const [x, y] = centre(ok); burst(x, y, 22, 200); return; }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }

  /* ---------- the chooser: a little pop when a path is picked ---------- */
  $$('#stage-chooser input').forEach((i) => i.addEventListener('change', () => {
    const [x, y] = centre(i.closest('label') || i);
    burst(x, y, 10, 110);
  }));
})();
