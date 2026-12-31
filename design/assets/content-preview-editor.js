(function () {
  'use strict';

  // 编辑预览功能仅对本地作者开放（file:// 或 localhost / 127.0.0.1），线上访客版不初始化
  var host = location.hostname;
  var localAuthoring = location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (!localAuthoring) return;

  var pageType = document.body.dataset.previewEditor || '';
  var videoPage = document.body.dataset.videoCollection || '';
  if (!pageType && !videoPage) return;

  var main = document.querySelector('main');
  if (!main) return;

  var store = window.ShottiesStore;
  var pageKey = pageType || videoPage;
  var hasSaved = !!(store && store.read(pageKey));

  var editing = false;
  var saveTimer = null;
  var status;
  var toggle;
  var addButton;
  var resetButton;
  var exportButton;

  function setStatus(message, tone) {
    if (!status) return;
    status.textContent = message;
    status.dataset.tone = tone || '';
  }

  function cleanMainHTML() {
    var clone = main.cloneNode(true);
    clone.querySelectorAll('.edit-only').forEach(function (el) { el.remove(); });
    clone.querySelectorAll('[contenteditable]').forEach(function (el) {
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
      el.removeAttribute('data-single-line');
    });
    clone.querySelectorAll('.preview-editable-record').forEach(function (el) {
      el.classList.remove('preview-editable-record');
    });
    return clone.innerHTML;
  }

  function persist(showStatus) {
    if (!pageType || !store) return true;
    var ok = store.write(pageType, { savedAt: new Date().toISOString(), html: cleanMainHTML() });
    if (ok) {
      hasSaved = true;
      if (resetButton) resetButton.hidden = false;
      if (showStatus !== false) setStatus('已保存到本机', 'ok');
    } else {
      setStatus('保存失败：浏览器本地存储不可用或空间已满', 'error');
    }
    return ok;
  }

  function scheduleSave() {
    if (!pageType) return;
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

  function exportPage() {
    if (pageType && store) {
      persist(false);
      var file = store.exportJson(pageType, { html: cleanMainHTML() });
      setStatus('已导出 ' + file, 'ok');
      return;
    }
    if (typeof window.ShottiesVideoExport === 'function') window.ShottiesVideoExport();
  }

  window.ShottiesEditorSaved = function () {
    hasSaved = true;
    if (resetButton) resetButton.hidden = false;
  };

  function makeField(label, value, className, type) {
    var wrap = document.createElement('label');
    wrap.className = 'preview-field';
    var title = document.createElement('span');
    title.textContent = label;
    var input = document.createElement('input');
    input.type = type || 'url';
    input.className = className;
    input.value = value || '';
    input.placeholder = type === 'url' ? '粘贴完整链接' : '';
    wrap.appendChild(title);
    wrap.appendChild(input);
    return { wrap: wrap, input: input };
  }

  function validWebUrl(raw) {
    var text = (raw || '').trim();
    if (!text) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text;
    try {
      var url = new URL(text);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch (error) {
      return '';
    }
  }

  function addRecordActions(record, selector) {
    var actions = document.createElement('div');
    actions.className = 'preview-record-actions edit-only';
    [['up', '↑', '上移'], ['down', '↓', '下移'], ['remove', '×', '删除']].forEach(function (item) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'row-btn' + (item[0] === 'remove' ? ' is-danger' : '');
      button.dataset.recordAction = item[0];
      button.dataset.recordSelector = selector;
      button.title = item[2];
      button.setAttribute('aria-label', item[2]);
      button.textContent = item[1];
      actions.appendChild(button);
    });
    record.appendChild(actions);
  }

  function setIntroCopyEditable(enabled) {
    main.querySelectorAll('.head-aside .kicker, .head-aside > p:not(.kicker)').forEach(function (el) {
      if (enabled) {
        el.setAttribute('contenteditable', 'true');
        el.setAttribute('spellcheck', 'false');
      } else {
        el.removeAttribute('contenteditable');
        el.removeAttribute('spellcheck');
      }
    });
  }

  function makeEditableFields(record, selectors) {
    selectors.forEach(function (selector) {
      record.querySelectorAll(selector).forEach(function (el) {
        if (el.matches('.dot, .num, .arr, .song-no')) return;
        if (editing) {
          el.setAttribute('contenteditable', 'true');
          el.setAttribute('spellcheck', 'false');
        } else {
          el.removeAttribute('contenteditable');
          el.removeAttribute('spellcheck');
        }
      });
    });
  }

  function prepareSong(record) {
    record.classList.add('preview-editable-record');
    makeEditableFields(record, ['.song-no', 'h2', 'blockquote', '.song-meta']);
    var body = record.querySelector('.song-body');
    var img = record.querySelector('.song-cover img');
    var coverAnchor = record.querySelector('.song-cover');
    var buttonLink = record.querySelector('.song-body > .btn');
    if (!body || !img || !coverAnchor || !buttonLink) return;

    var fields = body.querySelector(':scope > .preview-fields');
    if (!fields) {
      fields = document.createElement('div');
      fields.className = 'preview-fields edit-only';
      var coverField = makeField('封面图片地址', img.getAttribute('src'), 'preview-cover-url', 'url');
      var videoField = makeField('B 站 / 外部链接', buttonLink.getAttribute('href'), 'preview-video-url', 'url');
      fields.appendChild(coverField.wrap);
      fields.appendChild(videoField.wrap);
      body.appendChild(fields);
      coverField.input.addEventListener('input', function () {
        var url = validWebUrl(coverField.input.value);
        if (!coverField.input.value.trim()) {
          img.removeAttribute('src');
          img.hidden = true;
          setStatus('已清空封面地址', '');
          return;
        }
        if (!url) { setStatus('封面地址需要是 http 或 https 图片链接', 'error'); return; }
        img.src = url;
        img.hidden = false;
        setStatus('封面预览已更新', '');
      });
      videoField.input.addEventListener('input', function () {
        var url = validWebUrl(videoField.input.value);
        if (!videoField.input.value.trim()) {
          coverAnchor.removeAttribute('href');
          buttonLink.removeAttribute('href');
          buttonLink.hidden = true;
          setStatus('已清空视频链接', '');
          return;
        }
        if (!url) { setStatus('视频链接需要是 http 或 https 网页地址', 'error'); return; }
        coverAnchor.href = url;
        buttonLink.href = url;
        buttonLink.hidden = false;
        coverAnchor.target = buttonLink.target = '_blank';
        coverAnchor.rel = buttonLink.rel = 'noopener noreferrer';
        setStatus('视频链接已更新', '');
      });
    }
    if (!record.querySelector(':scope > .preview-record-actions')) addRecordActions(record, '.song');
  }

  function prepareAlbum(record) {
    record.classList.add('preview-editable-record');
    makeEditableFields(record, ['.album-meta span:not(.dot)', 'h2', '.album-quote', '.album-credit', '.tl-label', '.tracklist .t', '.tracklist .a']);
    var body = record.querySelector('.album-body');
    var img = record.querySelector('.album-cover img');
    var audioLink = record.querySelector('.album-body > .btn');
    if (!body || !img || !audioLink) return;

    record.querySelectorAll('.tracklist li').forEach(function (row) {
      if (row.querySelector('.track-edit-remove')) return;
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'row-btn is-danger track-edit-remove edit-only';
      remove.textContent = '×';
      remove.title = '删除曲目';
      row.appendChild(remove);
    });

    var trackAdd = body.querySelector(':scope > .track-add.edit-only');
    if (!trackAdd) {
      trackAdd = document.createElement('button');
      trackAdd.type = 'button';
      trackAdd.className = 'add-btn track-add edit-only';
      trackAdd.textContent = '＋ 新增曲目';
      trackAdd.dataset.trackAdd = 'true';
      var list = body.querySelector('.tracklist');
      if (list) list.appendChild(trackAdd);
    }

    var fields = body.querySelector(':scope > .preview-fields');
    if (!fields) {
      fields = document.createElement('div');
      fields.className = 'preview-fields edit-only';
      var coverField = makeField('专辑封面地址', img.getAttribute('src'), 'preview-cover-url', 'url');
      var linkField = makeField('全专链接', audioLink.getAttribute('href'), 'preview-video-url', 'url');
      fields.appendChild(coverField.wrap);
      fields.appendChild(linkField.wrap);
      body.appendChild(fields);
      coverField.input.addEventListener('input', function () {
        var url = validWebUrl(coverField.input.value);
        if (!coverField.input.value.trim()) {
          img.removeAttribute('src');
          img.hidden = true;
          setStatus('已清空封面地址', '');
          return;
        }
        if (!url) { setStatus('封面地址需要是 http 或 https 图片链接', 'error'); return; }
        img.src = url;
        img.hidden = false;
        setStatus('专辑封面预览已更新', '');
      });
      linkField.input.addEventListener('input', function () {
        var url = validWebUrl(linkField.input.value);
        if (!linkField.input.value.trim()) {
          audioLink.removeAttribute('href');
          audioLink.hidden = true;
          setStatus('已清空全专链接', '');
          return;
        }
        if (!url) { setStatus('链接需要是 http 或 https 网页地址', 'error'); return; }
        audioLink.href = url;
        audioLink.hidden = false;
        audioLink.target = '_blank';
        audioLink.rel = 'noopener noreferrer';
        setStatus('全专链接已更新', '');
      });
    }

    if (!record.querySelector(':scope > .preview-record-actions')) addRecordActions(record, '.album');
  }

  function makeEditorBar() {
    var note = document.createElement('div');
    note.className = 'prototype-notice';
    note.innerHTML = '<strong>改动自动保存在本机</strong><span>保存在当前浏览器，刷新不丢；其他设备与访客看不到，可点「导出」备份内容。</span>';
    var nav = document.querySelector('.nav');
    if (nav) nav.insertAdjacentElement('afterend', note);

    var bar = document.createElement('div');
    bar.className = 'editor-bar preview-editor-bar';
    status = document.createElement('span');
    status.className = 'editor-status';
    status.id = 'previewEditorStatus';
    status.textContent = hasSaved ? '已恢复本机保存的内容' : '改动会自动保存在本机';
    status.dataset.tone = hasSaved ? 'ok' : '';
    toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'editor-toggle';
    toggle.textContent = '编辑预览';

    resetButton = document.createElement('button');
    resetButton.type = 'button';
    resetButton.className = 'editor-reset';
    resetButton.textContent = '恢复默认';
    resetButton.title = '清除本机保存的改动，恢复为页面默认内容';
    resetButton.hidden = !hasSaved;
    resetButton.addEventListener('click', function () {
      if (!window.confirm('恢复为页面默认内容？本机保存的改动会被清除（可先导出备份）。')) return;
      window.__shottiesResetting = true;
      editing = false;
      if (saveTimer) {
        window.clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (store) store.remove(pageKey);
      window.location.reload();
    });

    exportButton = document.createElement('button');
    exportButton.type = 'button';
    exportButton.className = 'editor-reset';
    exportButton.textContent = '导出';
    exportButton.title = '把当前页面内容导出为 JSON 文件';
    exportButton.addEventListener('click', exportPage);

    bar.appendChild(status);
    if (pageType === 'songs' || pageType === 'albums') {
      var add = document.createElement('button');
      add.type = 'button';
      add.className = 'editor-reset preview-add-record';
      add.textContent = pageType === 'songs' ? '＋ 新增歌曲' : '＋ 新增专辑';
      add.dataset.addRecord = pageType;
      bar.appendChild(add);
    }
    bar.appendChild(resetButton);
    bar.appendChild(exportButton);
    bar.appendChild(toggle);
    document.body.appendChild(bar);

    toggle.addEventListener('click', function () {
      editing = !editing;
      document.body.classList.toggle('is-editing', editing);
      toggle.textContent = editing ? '退出编辑预览' : '编辑预览';
      if (editing) {
        setStatus('编辑中 · 自动保存到本机', 'editing');
        setIntroCopyEditable(true);
        enhancePage();
        document.querySelectorAll('.video-title, .video-reason').forEach(function (el) { el.setAttribute('contenteditable', 'true'); });
      } else {
        if (pageType) saveNow();
        else if (typeof window.ShottiesVideoSave === 'function') window.ShottiesVideoSave();
        setStatus(hasSaved ? '已保存到本机' : '改动会自动保存在本机', hasSaved ? 'ok' : '');
        setIntroCopyEditable(false);
        document.querySelectorAll('[contenteditable="true"]').forEach(function (el) { el.blur(); el.removeAttribute('contenteditable'); el.removeAttribute('spellcheck'); });
      }
    });
  }

  function makeSong() {
    var record = document.createElement('article');
    record.className = 'song reveal in preview-editable-record';
    record.innerHTML = '<div class="song-media"><a class="song-cover preview-empty-cover" target="_blank" rel="noopener noreferrer"><img alt="待填写歌曲封面" hidden><span class="preview-cover-placeholder">封面预览</span></a></div><div class="song-body"><span class="song-no">TRACK NEW</span><h2>新歌曲名称</h2><blockquote>在这里写下推荐理由</blockquote><p class="song-meta">歌曲信息</p><a class="btn preview-watch-link" target="_blank" rel="noopener noreferrer" hidden>去 B 站观看 <span class="arr">↗</span></a></div></article>';
    prepareSong(record);
    return record;
  }

  function makeAlbum() {
    var record = document.createElement('article');
    record.className = 'album reveal in preview-editable-record';
    record.innerHTML = '<div class="album-cover preview-empty-cover"><img alt="待填写专辑封面" hidden><span class="preview-cover-placeholder">封面预览</span></div><div class="album-body"><p class="album-meta"><span>EP</span><span class="dot"></span><span>发行日期</span></p><h2>新专辑名称</h2><p class="album-quote">在这里写下专辑介绍</p><p class="album-credit">艺人 / 发行信息</p><div class="tracklist"><p class="tl-label">全专曲目</p><ol></ol></div><button type="button" class="add-btn track-add edit-only" data-track-add="true">＋ 新增曲目</button><a class="btn preview-album-link" target="_blank" rel="noopener noreferrer" hidden>畅听全专 <span class="arr">↗</span></a></div>';
    var list = record.querySelector('.tracklist ol');
    list.appendChild(makeTrack());
    prepareAlbum(record);
    return record;
  }

  function makeTrack() {
    var li = document.createElement('li');
    li.innerHTML = '<span class="num">01</span><div class="tt"><span class="t" contenteditable="true">歌曲名称</span><span class="a" contenteditable="true">演唱者</span></div>';
    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'row-btn is-danger track-edit-remove edit-only';
    remove.textContent = '×';
    remove.title = '删除曲目';
    li.appendChild(remove);
    return li;
  }

  function enhancePage() {
    if (pageType === 'songs') document.querySelectorAll('.song').forEach(prepareSong);
    if (pageType === 'albums') document.querySelectorAll('.album').forEach(prepareAlbum);
    document.querySelectorAll('.preview-empty-cover').forEach(function (cover) {
      var img = cover.querySelector('img');
      var placeholder = cover.querySelector('.preview-cover-placeholder');
      if (img && placeholder) placeholder.hidden = !img.hidden;
    });
  }

  function updateTrackNumbers(list) {
    if (!list) return;
    Array.prototype.forEach.call(list.querySelectorAll(':scope > li'), function (li, index) {
      var number = li.querySelector('.num');
      if (number) number.textContent = String(index + 1).padStart(2, '0');
    });
  }

  makeEditorBar();
  if (pageType) enhancePage();

  document.addEventListener('click', function (event) {
    if (!editing) return;
    var action = event.target.closest('[data-record-action]');
    if (action) {
      var record = action.closest(action.dataset.recordSelector);
      if (!record) return;
      if (action.dataset.recordAction === 'remove') {
        if (!window.confirm('删除这条内容？')) return;
        record.remove();
      } else {
        var sibling = action.dataset.recordAction === 'up' ? record.previousElementSibling : record.nextElementSibling;
        while (sibling && !sibling.matches(action.dataset.recordSelector)) sibling = action.dataset.recordAction === 'up' ? sibling.previousElementSibling : sibling.nextElementSibling;
        if (sibling) {
          if (action.dataset.recordAction === 'up') record.parentNode.insertBefore(record, sibling);
          else record.parentNode.insertBefore(sibling, record);
        }
      }
      scheduleSave();
      return;
    }

    var addRecord = event.target.closest('[data-add-record]');
    if (addRecord) {
      var targetList = pageType === 'songs' ? document.querySelector('.songs') : document.querySelector('.album:last-of-type');
      var record = pageType === 'songs' ? makeSong() : makeAlbum();
      if (pageType === 'songs') targetList.appendChild(record);
      else targetList.insertAdjacentElement('afterend', record);
      record.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setStatus('已添加新条目 · 正在保存…', 'saving');
      scheduleSave();
      return;
    }

    var trackAddButton = event.target.closest('[data-track-add]');
    if (trackAddButton) {
      var list = trackAddButton.closest('.album-body').querySelector('.tracklist ol');
      var track = makeTrack();
      list.appendChild(track);
      updateTrackNumbers(list);
      scheduleSave();
      return;
    }

    var trackRemove = event.target.closest('.track-edit-remove');
    if (trackRemove) {
      var row = trackRemove.closest('li');
      var parentList = row && row.parentNode;
      if (row && parentList && parentList.children.length > 1) {
        row.remove();
        updateTrackNumbers(parentList);
      } else if (row) {
        row.querySelector('.t').textContent = '歌曲名称';
        row.querySelector('.a').textContent = '演唱者';
      }
      scheduleSave();
    }
  });

  main.addEventListener('input', function () {
    if (editing && pageType) scheduleSave();
  });

  window.addEventListener('beforeunload', function () {
    if (window.__shottiesResetting) return;
    if (pageType && (editing || saveTimer)) saveNow();
  });
})();
