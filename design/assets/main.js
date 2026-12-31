(function () {
  var items = document.querySelectorAll('.reveal');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduce || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('in'); });
    return;
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

  items.forEach(function (el) { io.observe(el); });
})();

(function () {
  var arrows = {
    prev: '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M7.5 2.25 3.75 6l3.75 3.75" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M4.5 2.25 8.25 6 4.5 9.75" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  function pad(number) {
    return number < 10 ? '0' + number : String(number);
  }

  document.querySelectorAll('.member-photo, .tmi-gallery').forEach(function (root) {
    if (root.dataset.carouselReady) return;

    var track = root.querySelector('.member-photo-track');
    if (!track) return;

    var slides = Array.prototype.slice.call(track.querySelectorAll('img'));
    if (!slides.length) return;

    root.dataset.carouselReady = 'true';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-roledescription', 'carousel');
    if (!root.hasAttribute('aria-label')) {
      root.setAttribute('aria-label', slides[0].alt + '的照片');
    }

    slides.forEach(function (img) {
      img.setAttribute('draggable', 'false');
      img.setAttribute('aria-roledescription', 'slide');
    });

    if (slides.length < 2) {
      slides[0].setAttribute('aria-hidden', 'false');
      root.dataset.currentIndex = '0';
      return;
    }

    root.classList.add('is-carousel');
    root.tabIndex = 0;
    slides.forEach(function (img) { img.loading = 'eager'; });

    var current = 0;
    var controls = document.createElement('div');
    controls.className = 'photo-controls';

    var counter = document.createElement('span');
    counter.className = 'photo-counter';
    counter.setAttribute('aria-live', 'polite');
    counter.setAttribute('aria-atomic', 'true');

    var arrowsWrap = document.createElement('div');
    arrowsWrap.className = 'photo-arrows';

    var prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'photo-arrow';
    prev.setAttribute('aria-label', '上一张照片');
    prev.innerHTML = arrows.prev;

    var next = document.createElement('button');
    next.type = 'button';
    next.className = 'photo-arrow';
    next.setAttribute('aria-label', '下一张照片');
    next.innerHTML = arrows.next;

    arrowsWrap.appendChild(prev);
    arrowsWrap.appendChild(next);
    controls.appendChild(counter);
    controls.appendChild(arrowsWrap);
    root.appendChild(controls);

    function render() {
      track.style.transform = 'translate3d(' + (-current * 100) + '%, 0, 0)';
      counter.textContent = pad(current + 1) + ' / ' + pad(slides.length);
      root.dataset.currentIndex = String(current);
      slides.forEach(function (img, index) {
        img.setAttribute('aria-hidden', index === current ? 'false' : 'true');
      });
    }

    function go(index) {
      current = (index + slides.length) % slides.length;
      render();
    }

    prev.addEventListener('click', function () { go(current - 1); });
    next.addEventListener('click', function () { go(current + 1); });

    root.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        go(current - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        go(current + 1);
      }
    });

    var startX = 0;
    var startY = 0;
    var dragging = false;

    track.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      dragging = true;
      startX = event.clientX;
      startY = event.clientY;
      root.classList.add('is-dragging');
      if (track.setPointerCapture) {
        try { track.setPointerCapture(event.pointerId); } catch (error) {}
      }
    });

    track.addEventListener('pointerup', function (event) {
      if (!dragging) return;
      dragging = false;
      root.classList.remove('is-dragging');
      var dx = event.clientX - startX;
      var dy = event.clientY - startY;
      if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy)) {
        go(current + (dx < 0 ? 1 : -1));
      }
    });

    track.addEventListener('pointercancel', function () {
      dragging = false;
      root.classList.remove('is-dragging');
    });

    render();
  });
})();
