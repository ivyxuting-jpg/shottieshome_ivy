(function () {
  'use strict';

  var list = document.querySelector('[data-video-list]');
  var addButton = document.querySelector('[data-video-add]');
  var empty = document.querySelector('.video-empty');
  var status = document.getElementById('previewEditorStatus');
  if (!list || !addButton) return;

  var title = document.body.dataset.videoCollection === 'interviews' ? '采访视频' : '舞台视频';
  var collection = document.body.dataset.videoCollection || 'stages';
  var store = window.ShottiesStore;
  var host = location.hostname;
  var localAuthoring = location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  var activeFetch = new WeakMap();
  var saveTimer = null;

  // 只有本地作者且处于编辑预览状态时，标题/推荐理由才可编辑；线上访客版始终保持只读
  function canEditFields() {
    return localAuthoring && document.body.classList.contains('is-editing');
  }

  function syncEditable(el) {
    if (!el) return;
    if (canEditFields()) el.setAttribute('contenteditable', 'true');
    else el.removeAttribute('contenteditable');
  }

  function setStatus(message, tone) {
    if (!status) return;
    status.textContent = message;
    status.dataset.tone = tone || '';
  }

  function heroEls() {
    return {
      kicker: document.querySelector('.head-aside .kicker'),
      copy: document.querySelector('.head-aside > p:not(.kicker)')
    };
  }

  function collect() {
    var hero = heroEls();
    return {
      hero: {
        kicker: hero.kicker ? hero.kicker.innerHTML : '',
        copy: hero.copy ? hero.copy.innerHTML : ''
      },
      videos: Array.prototype.map.call(list.querySelectorAll('.video-card'), function (card) {
        var titleEl = card.querySelector('.video-title');
        var reasonEl = card.querySelector('.video-reason');
        var urlInput = card.querySelector('.video-url-input');
        var coverInput = card.querySelector('.video-cover-input');
        var watch = card.querySelector('.video-open-link');
        var img = card.querySelector('.video-thumb img');
        return {
          title: titleEl ? titleEl.textContent.trim() : '',
          reason: reasonEl ? reasonEl.textContent.trim() : '',
          url: (urlInput && urlInput.value.trim()) || (watch && watch.getAttribute('href')) || '',
          cover: (coverInput && coverInput.value.trim()) || (img && img.getAttribute('src')) || ''
        };
      })
    };
  }

  function persist(showStatus) {
    if (!store) return true;
    if (!localAuthoring) return true;
    var data = collect();
    data.savedAt = new Date().toISOString();
    var ok = store.write(collection, data);
    if (ok) {
      if (typeof window.ShottiesEditorSaved === 'function') window.ShottiesEditorSaved();
      if (showStatus !== false) setStatus('已保存到本机', 'ok');
    } else {
      setStatus('保存失败：浏览器本地存储不可用或空间已满', 'error');
    }
    return ok;
  }

  function scheduleSave() {
    if (!store) return;
    if (saveTimer) window.clearTimeout(saveTimer);
    setStatus('正在保存…', 'saving');
    saveTimer = window.setTimeout(function () {
      saveTimer = null;
      persist(true);
    }, 350);
  }

  function saveNow() {
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    return persist(true);
  }

  function validUrl(raw) {
    var value = (raw || '').trim();
    if (!value) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = 'https://' + value;
    try {
      var parsed = new URL(value);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.href;
    } catch (error) {
      return '';
    }
  }

  function parseVideoId(url) {    var parsed;
    try { parsed = new URL(url); } catch (error) { return null; }
    var match = parsed.pathname.match(/\/(BV[a-zA-Z0-9]+)/i);
    if (match) return { key: 'bvid', value: match[1] };
    match = parsed.pathname.match(/\/av(\d+)/i);
    if (match) return { key: 'aid', value: match[1] };
    match = parsed.search.match(/[?&]bvid=(BV[a-zA-Z0-9]+)/i);
    if (match) return { key: 'bvid', value: match[1] };
    return null;
  }

  function refreshEmpty() {
    if (empty) empty.hidden = list.querySelectorAll('.video-card').length > 0;
  }

  // 封面既支持 http(s) 链接，也支持站内相对路径（如 assets/covers/stage-01.jpg）
  function coverUrl(raw) {
    var value = (raw || '').trim();
    if (!value) return '';
    if (/^(\.\/|\/|assets\/)/.test(value)) return value;
    return validUrl(value);
  }

  function setCover(card, raw, source) {
    var url = coverUrl(raw);
    var image = card.querySelector('.video-thumb img');
    var placeholder = card.querySelector('.video-thumb-placeholder');
    var input = card.querySelector('.video-cover-input');
    if (!url) {
      if (input) input.setAttribute('aria-invalid', 'true');
      setStatus('封面地址需要是 http 或 https 链接。', 'error');
      return false;
    }
    if (input) {
      input.value = url;
      input.removeAttribute('aria-invalid');
    }
    image.onload = function () {
      image.hidden = false;
      if (placeholder) placeholder.hidden = true;
      setStatus(source === 'auto' ? '已取得 B 站封面预览' : '封面预览已更新', '');
    };
    image.onerror = function () {
      image.hidden = true;
      if (placeholder) {
        placeholder.hidden = false;
        placeholder.textContent = '封面图片加载失败，请更换图片地址';
      }
      setStatus('封面地址已读取，但图片无法加载；请检查地址或尝试手动补充。', 'error');
    };
    image.hidden = true;
    if (placeholder) {
      placeholder.hidden = false;
      placeholder.textContent = '封面已找到，正在加载预览…';
    }
    image.src = url;
    return true;
  }

  function applyVideoUrl(card, raw) {
    var url = validUrl(raw);
    var input = card.querySelector('.video-url-input');
    var anchor = card.querySelector('.video-thumb');
    var watch = card.querySelector('.video-open-link');
    if (!url) {
      if (input) input.setAttribute('aria-invalid', 'true');
      setStatus('请粘贴有效的 B 站视频网页链接。', 'error');
      return '';
    }
    if (input) {
      input.value = url;
      input.removeAttribute('aria-invalid');
    }
    anchor.href = url;
    watch.href = url;
    anchor.target = watch.target = '_blank';
    anchor.rel = watch.rel = 'noopener noreferrer';
    watch.hidden = false;
    setStatus('视频链接已添加 · 正在尝试获取封面…', '');
    return url;
  }

  function requestJsonp(id, controller) {
    return new Promise(function (resolve, reject) {
      var callbackName = '__shottiesBili_' + Date.now() + '_' + Math.floor(Math.random() * 1000000);
      var script = document.createElement('script');
      var finished = false;
      var timer = window.setTimeout(function () { finish(new Error('JSONP timeout')); }, 12000);
      function finish(error, payload) {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        script.remove();
        try { delete window[callbackName]; } catch (cleanupError) { window[callbackName] = undefined; }
        if (error) reject(error);
        else resolve(payload);
      }
      window[callbackName] = function (payload) { finish(null, payload); };
      script.onerror = function () { finish(new Error('JSONP blocked')); };
      controller.signal.addEventListener('abort', function () { finish(new Error('Aborted')); }, { once: true });
      script.src = 'https://api.bilibili.com/x/web-interface/view?' + encodeURIComponent(id.key) + '=' + encodeURIComponent(id.value) + '&jsonp=jsonp&callback=' + encodeURIComponent('window.' + callbackName);
      document.head.appendChild(script);
    });
  }

  function fetchCover(card) {
    var input = card.querySelector('.video-url-input');
    var url = applyVideoUrl(card, input.value);
    if (!url) return;
    var id = parseVideoId(url);
    if (!id) {
      setStatus('未识别到 BV / av 号，请手动填写封面图片地址。', 'error');
      return;
    }
    if (activeFetch.has(card)) activeFetch.get(card).abort();
    var controller = new AbortController();
    activeFetch.set(card, controller);
    var endpoint = 'https://api.bilibili.com/x/web-interface/view?' + encodeURIComponent(id.key) + '=' + encodeURIComponent(id.value);
    setStatus('正在向 B 站请求视频封面…', '');
    fetch(endpoint, { mode: 'cors', credentials: 'omit', signal: controller.signal })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .catch(function () {
        if (controller.signal.aborted) throw new Error('Aborted');
        return requestJsonp(id, controller);
      })
      .then(function (payload) {
        if (!payload || payload.code !== 0 || !payload.data || !payload.data.pic) throw new Error('封面不可用');
        var imageUrl = payload.data.pic.replace(/^http:/i, 'https:');
        setCover(card, imageUrl, 'auto');
        var heading = card.querySelector('.video-title');
        if (heading && (!heading.textContent.trim() || heading.textContent.indexOf('新') === 0)) heading.textContent = payload.data.title || heading.textContent;
        if (heading) heading.dispatchEvent(new Event('input', { bubbles: true }));
        scheduleSave();
      })
      .catch(function (error) {
        if (error && error.message === 'Aborted') return;
        setStatus('自动获取失败（B站接口或浏览器限制），可粘贴封面图片地址继续。', 'error');
      });
  }

  function createButton(label, action, extraClass) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'row-btn' + (extraClass ? ' ' + extraClass : '');
    button.dataset.videoAction = action;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.textContent = action === 'up' ? '↑' : action === 'down' ? '↓' : '×';
    return button;
  }

  function createCard() {
    var card = document.createElement('article');
    card.className = 'video-card reveal in';
    var media = document.createElement('div');
    media.className = 'video-card-media';
    var thumb = document.createElement('a');
    thumb.className = 'video-thumb preview-empty-cover';
    thumb.target = '_blank';
    thumb.rel = 'noopener noreferrer';
    var image = document.createElement('img');
    image.alt = '';
    image.hidden = true;
    var placeholder = document.createElement('span');
    placeholder.className = 'video-thumb-placeholder';
    placeholder.textContent = '粘贴视频链接后自动尝试获取封面';
    thumb.appendChild(image);
    thumb.appendChild(placeholder);
    media.appendChild(thumb);

    var body = document.createElement('div');
    body.className = 'video-card-body';
    var heading = document.createElement('h3');
    heading.className = 'video-title';
    heading.textContent = '新视频标题';
    var reason = document.createElement('p');
    reason.className = 'video-reason';
    reason.textContent = '写下推荐理由或这段内容的看点。';
    var watch = document.createElement('a');
    watch.className = 'btn video-open-link';
    watch.href = '#';
    watch.target = '_blank';
    watch.rel = 'noopener noreferrer';
    watch.hidden = true;
    watch.innerHTML = '去 B 站围观 <span class="arr">↗</span>';

    var fields = document.createElement('div');
    fields.className = 'video-fields edit-only';
    var linkLabel = document.createElement('label');
    linkLabel.className = 'preview-field';
    linkLabel.innerHTML = '<span>B 站视频链接</span>';
    var linkInput = document.createElement('input');
    linkInput.type = 'url';
    linkInput.className = 'video-url-input';
    linkInput.placeholder = 'https://www.bilibili.com/video/BV...';
    linkLabel.appendChild(linkInput);
    var fetch = document.createElement('button');
    fetch.type = 'button';
    fetch.className = 'add-btn video-fetch-cover';
    fetch.textContent = '重新获取封面';
    var coverLabel = document.createElement('label');
    coverLabel.className = 'preview-field';
    coverLabel.innerHTML = '<span>手动封面图片地址（自动获取失败时使用）</span>';
    var coverInput = document.createElement('input');
    coverInput.type = 'url';
    coverInput.className = 'video-cover-input';
    coverInput.placeholder = '粘贴可公开访问的封面图片地址';
    coverLabel.appendChild(coverInput);
    fields.appendChild(linkLabel);
    fields.appendChild(fetch);
    fields.appendChild(coverLabel);

    var actions = document.createElement('div');
    actions.className = 'video-card-actions edit-only';
    actions.appendChild(createButton('上移', 'up'));
    actions.appendChild(createButton('下移', 'down'));
    actions.appendChild(createButton('删除视频', 'remove', 'is-danger'));

    body.appendChild(heading);
    body.appendChild(reason);
    body.appendChild(watch);
    body.appendChild(fields);
    body.appendChild(actions);
    card.appendChild(media);
    card.appendChild(body);

    syncEditable(heading);
    syncEditable(reason);
    linkInput.addEventListener('change', function () { fetchCover(card); });
    linkInput.addEventListener('paste', function () {
      window.setTimeout(function () {
        var parsed = validUrl(linkInput.value);
        if (parsed) fetchCover(card);
      }, 0);
    });
    fetch.addEventListener('click', function () { fetchCover(card); });
    coverInput.addEventListener('input', function () {
      if (!coverInput.value.trim()) {
        image.removeAttribute('src');
        image.hidden = true;
        placeholder.hidden = false;
        setStatus('已清空封面图片地址。', '');
      } else setCover(card, coverInput.value, 'manual');
    });
    return card;
  }

  function enhanceCard(card) {
    var heading = card.querySelector('.video-title');
    var reason = card.querySelector('.video-reason');
    syncEditable(heading);
    syncEditable(reason);
  }

  function addCard() {
    if (!localAuthoring) return;
    var card = createCard();
    list.appendChild(card);
    refreshEmpty();
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    var input = card.querySelector('.video-url-input');
    if (input) input.focus();
    setStatus('已添加空白视频条目，请填写链接和推荐理由', '');
    scheduleSave();
  }

  addButton.addEventListener('click', addCard);

  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-video-action]');
    if (!button || !document.body.classList.contains('is-editing')) return;
    var card = button.closest('.video-card');
    if (!card) return;
    var action = button.dataset.videoAction;
    if (action === 'remove') {
      if (!window.confirm('删除这条视频条目？')) return;
      card.remove();
      refreshEmpty();
      scheduleSave();
      return;
    }
    var sibling = action === 'up' ? card.previousElementSibling : card.nextElementSibling;
    while (sibling && !sibling.matches('.video-card')) sibling = action === 'up' ? sibling.previousElementSibling : sibling.nextElementSibling;
    if (sibling) {
      if (action === 'up') list.insertBefore(card, sibling);
      else list.insertBefore(sibling, card);
      scheduleSave();
    }
  });

  document.addEventListener('input', function (event) {
    if (!document.body.classList.contains('is-editing')) return;
    if (!event.target.closest) return;
    if (event.target.closest('.video-card') || event.target.closest('.head-aside')) scheduleSave();
  });

  function buildCardFromData(item) {
    var card = createCard();
    var heading = card.querySelector('.video-title');
    var reason = card.querySelector('.video-reason');
    if (heading) heading.textContent = item.title || '';
    if (reason) reason.textContent = item.reason || '';

    var rawUrl = (item.url || '').trim();
    var urlInput = card.querySelector('.video-url-input');
    if (urlInput) urlInput.value = rawUrl;
    var url = validUrl(rawUrl);
    if (url) {
      var thumb = card.querySelector('.video-thumb');
      var watch = card.querySelector('.video-open-link');
      thumb.href = url;
      thumb.target = '_blank';
      thumb.rel = 'noopener noreferrer';
      watch.href = url;
      watch.hidden = false;
    }

    var rawCover = (item.cover || '').trim();
    var coverInput = card.querySelector('.video-cover-input');
    if (coverInput) coverInput.value = rawCover;
    var cover = coverUrl(rawCover);
    if (cover) {
      var image = card.querySelector('.video-thumb img');
      var placeholder = card.querySelector('.video-thumb-placeholder');
      image.onload = function () {
        image.hidden = false;
        if (placeholder) placeholder.hidden = true;
      };
      image.onerror = function () {
        image.hidden = true;
        if (placeholder) {
          placeholder.hidden = false;
          placeholder.textContent = '封面图片加载失败，请更换图片地址';
        }
      };
      image.src = cover;
    }
    return card;
  }

  function restore(data) {
    if (!data) return;
    var hero = heroEls();
    if (data.hero) {
      if (hero.kicker && typeof data.hero.kicker === 'string') hero.kicker.innerHTML = data.hero.kicker;
      if (hero.copy && typeof data.hero.copy === 'string') hero.copy.innerHTML = data.hero.copy;
    }
    if (Array.isArray(data.videos)) {
      data.videos.forEach(function (item) {
        list.appendChild(buildCardFromData(item || {}));
      });
    }
    refreshEmpty();
  }

  window.ShottiesVideoSave = saveNow;
  window.ShottiesVideoExport = function () {
    saveNow();
    var data = collect();
    var file = store.exportJson(collection, data);
    setStatus('已导出 ' + file, 'ok');
  };

  window.addEventListener('beforeunload', function () {
    if (window.__shottiesResetting) return;
    if (saveTimer) saveNow();
  });

  function readSeed() {
    var node = document.querySelector('script[data-video-seed]');
    if (!node) return [];
    try {
      var parsed = JSON.parse(node.textContent || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  var savedData = (store && store.isLocal !== false) ? store.read(collection) : null;
  if (savedData) {
    restore(savedData);
    setStatus('已恢复本机保存的内容', 'ok');
  } else {
    readSeed().forEach(function (item) {
      list.appendChild(buildCardFromData(item || {}));
    });
  }
  refreshEmpty();
})();
