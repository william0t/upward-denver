/* Upward Denver: line-art draw-in and the "What a Night Looks Like" scroller. */
(function () {
  var root = document.documentElement;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var canWatch = 'IntersectionObserver' in window;

  /* Line art draws itself in when it scrolls into view. */
  var draws = Array.prototype.slice.call(document.querySelectorAll('.draw'));
  if (draws.length) {
    if (still || !canWatch) {
      draws.forEach(function (el) { el.classList.add('is-drawn'); });
    } else {
      root.classList.add('draw-ready');
      var seen = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { e.target.classList.add('is-drawn'); seen.unobserve(e.target); }
        });
      }, { threshold: 0.3 });
      draws.forEach(function (el) { seen.observe(el); });
    }
  }

  /* Night steps: the step in the middle of the screen lights up and swaps the photo. */
  var list = document.querySelector('.night-steps');
  if (list && canWatch) {
    var steps = Array.prototype.slice.call(list.querySelectorAll('.night-step'));
    var photos = Array.prototype.slice.call(document.querySelectorAll('.night-media img'));
    var count = document.querySelector('.night-count .n');
    var set = function (i) {
      steps.forEach(function (s, k) { s.classList.toggle('is-on', k === i); });
      photos.forEach(function (p, k) { p.classList.toggle('is-on', k === i); });
      if (count) count.textContent = (i < 9 ? '0' : '') + (i + 1);
    };
    root.classList.add('night-ready');
    set(0);
    var watch = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) set(steps.indexOf(e.target));
      });
    }, { rootMargin: '-45% 0px -45% 0px' });
    steps.forEach(function (s) { watch.observe(s); });
  }
})();

/* Blog index: filter guides by topic. */
(function () {
  var bar = document.querySelector('.blog-filter');
  if (!bar) return;
  var buttons = Array.prototype.slice.call(bar.querySelectorAll('button'));
  var sections = Array.prototype.slice.call(document.querySelectorAll('.blog-section'));
  function show(key, push) {
    var ok = key === 'all' || sections.some(function (s) { return s.getAttribute('data-group') === key; });
    if (!ok) key = 'all';
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-filter') === key)); });
    sections.forEach(function (s) { s.hidden = key !== 'all' && s.getAttribute('data-group') !== key; });
    if (push && window.history && history.replaceState) {
      history.replaceState(null, '', key === 'all' ? location.pathname : location.pathname + '#' + key);
    }
  }
  bar.hidden = false;
  bar.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (b) show(b.getAttribute('data-filter'), true);
  });
  show((location.hash || '#all').slice(1), false);
})();
