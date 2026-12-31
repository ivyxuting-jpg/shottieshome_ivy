(function () {
  'use strict';

  // 编辑预览功能仅对本地作者开放（file:// 或 localhost / 127.0.0.1），线上访客版不初始化
  var host = location.hostname;
  var localAuthoring = location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (!localAuthoring) return;

  var STORAGE_KEY = 'lngshot.members.content.v2';
  var SESSION_KEY = 'lngshot.members.editing';

  var main = document.querySelector('main');
  var toolbar = document.getElementById('editorBar');
  var toggleBtn = document.getElementById('editorToggle');
  var resetBtn = document.getElementById('editorReset');
  var exportBtn = document.getElementById('editorExport');
  var statusEl = document.getElementById('editorStatus');

  var pasteModal = document.getElementById('pasteModal');
  var pasteTitle = document.getElementById('pasteTitle');
  var pasteZone = document.getElementById('pasteZone');
  var pastePreview = document.getElementById('pastePreview');
  var pasteMessage = document.getElementById('pasteMessage');
  var pasteCancel = document.getElementById('pasteCancel');
  var pasteConfirm = document.getElementById('pasteConfirm');

  if (!main || !toolbar || !toggleBtn || !resetBtn) return;

  var editing = false;
  var saveTimer = null;
  var activePhotoRoot = null;
  var pasteTargetRoot = null;
  var pendingPasteFiles = [];
  var previewUrls = [];

  // 在 main.js 初始化滚动显现和轮播前，先恢复上次保存的页面内容。
  try {
    var saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) main.innerHTML = saved;
  } catch (error) {}

  function setStatus(text, tone) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.dataset.tone = tone || '';
  }

  function cleanClone() {
    var clone = main.cloneNode(true);

    clone.querySelectorAll('.edit-only').forEach(function (el) {
      el.remove();
    });

    clone.querySelectorAll('[contenteditable]').forEach(function (el) {
      el.removeAttribute('contenteditable');
      el.removeAttribute('spellcheck');
      el.removeAttribute('data-single-line');
      el.classList.remove('is-editable');
    });

    clone.querySelectorAll('.member-photo, .tmi-gallery').forEach(function (root) {
      root.classList.remove('is-carousel', 'is-dragging', 'is-paste-target');
      [
        'data-carousel-ready',
        'data-current-index',
        'tabindex',
        'role',
        'aria-roledescription',
        'aria-label'
      ].forEach(function (attr) {
        root.removeAttribute(attr);
      });
    });

    clone.querySelectorAll('.photo-controls').forEach(function (el) { el.remove(); });

    clone.querySelectorAll('.member-photo-track').forEach(function (track) {
      track.removeAttribute('style');
    });

    clone.querySelectorAll('.member-photo img, .tmi-gallery img').forEach(function (img) {
      ['aria-hidden', 'aria-roledescription', 'draggable'].forEach(function (attr) {
        img.removeAttribute(attr);
      });
    });

    return clone;
  }

  function saveContent(showStatus) {
    try {
      window.localStorage.setItem(STORAGE_KEY, cleanClone().innerHTML);
      if (showStatus !== false) setStatus('已保存到本机', 'ok');
      return true;
    } catch (error) {
      setStatus('保存失败：内容过大或浏览器禁用了本地存储', 'error');
      return false;
    }
  }

  function scheduleSave() {
    if (saveTimer) window.clearTimeout(saveTimer);
    setStatus('正在保存…', 'saving');
    saveTimer = window.setTimeout(function () {
      saveTimer = null;
      saveContent(true);
    }, 350);
  }

  function saveNow() {
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    return saveContent(true);
  }

  function makeEditable(el, multiline) {
    if (!el || el.getAttribute('contenteditable') === 'true') return;
    el.setAttribute('contenteditable', 'true');
    el.setAttribute('spellcheck', 'false');
    el.classList.add('is-editable');
    if (!multiline) el.dataset.singleLine = 'true';
  }

  function removeEditable(el) {
    el.removeAttribute('contenteditable');
    el.removeAttribute('spellcheck');
    el.removeAttribute('data-single-line');
    el.classList.remove('is-editable');
  }

  function makeActionButton(action, label, title, danger) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'row-btn edit-only' + (danger ? ' is-danger' : '');
    btn.dataset.action = action;
    btn.setAttribute('aria-label', title);
    btn.title = title;
    btn.textContent = label;
    return btn;
  }

  function buildRowActions() {
    var wrap = document.createElement('span');
    wrap.className = 'row-actions edit-only';
    wrap.appendChild(makeActionButton('up', '↑', '上移'));
    wrap.appendChild(makeActionButton('down', '↓', '下移'));
    wrap.appendChild(makeActionButton('remove', '×', '删除', true));
    return wrap;
  }

  function enhanceTagRow(row) {
    var label = row.querySelector(':scope > span:not(.row-actions)');
    var value = row.querySelector(':scope > b');
    if (label) makeEditable(label, false);
    if (value) makeEditable(value, false);
    if (!row.querySelector(':scope > .row-actions')) row.appendChild(buildRowActions());
  }

  function ensureTagAddButton(tags) {
    if (tags.querySelector(':scope > .add-btn[data-add="tag"]')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'add-btn edit-only';
    btn.dataset.add = 'tag';
    btn.textContent = '＋ 新增标签';
    tags.appendChild(btn);
  }

  function updateTmiLink(input) {
    var entry = input.closest('.tmi-entry');
    var link = entry && entry.querySelector(':scope > .tmi-link');
    if (!link) return;

    var value = input.value.trim();
    if (!value) {
      link.removeAttribute('href');
      link.hidden = true;
      input.removeAttribute('aria-invalid');
      scheduleSave();
      return;
    }

    var candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : 'https://' + value;
    try {
      var parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Unsupported protocol');
      link.href = parsed.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.hidden = false;
      input.value = parsed.href;
      input.removeAttribute('aria-invalid');
      scheduleSave();
    } catch (error) {
      link.removeAttribute('href');
      link.hidden = true;
      input.setAttribute('aria-invalid', 'true');
      setStatus('链接格式不正确，请粘贴完整网页地址', 'error');
      scheduleSave();
    }
  }

  function enhanceTmiItem(li) {
    var entry = li.querySelector(':scope > .tmi-entry');
    if (!entry) {
      var oldText = li.querySelector(':scope > .tmi-text');
      var content = oldText ? oldText.textContent.trim() : li.textContent.trim();
      li.innerHTML = '';
      entry = document.createElement('div');
      entry.className = 'tmi-entry';
      li.appendChild(entry);
      var newText = document.createElement('span');
      newText.className = 'tmi-text';
      newText.textContent = content;
      entry.appendChild(newText);
    }

    var text = entry.querySelector(':scope > .tmi-text');
    if (!text) {
      text = document.createElement('span');
      text.className = 'tmi-text';
      entry.insertBefore(text, entry.firstChild);
    }
    makeEditable(text, false);

    var link = entry.querySelector(':scope > .tmi-link');
    if (!link) {
      link = document.createElement('a');
      link.className = 'tmi-link';
      link.textContent = '围观一下 ↗';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.hidden = true;
      entry.appendChild(link);
    } else if (link.getAttribute('href')) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.hidden = false;
    }

    var gallery = entry.querySelector(':scope > .tmi-gallery');
    if (!gallery) {
      gallery = document.createElement('div');
      gallery.className = 'tmi-gallery';
      gallery.setAttribute('aria-label', 'TMI 配图');
      var track = document.createElement('div');
      track.className = 'member-photo-track';
      gallery.appendChild(track);
      entry.appendChild(gallery);
    }
    gallery.hidden = !gallery.querySelector('.member-photo-track img');

    var tools = entry.querySelector(':scope > .tmi-edit-tools');
    if (!tools) {
      tools = document.createElement('div');
      tools.className = 'tmi-edit-tools edit-only';
      entry.appendChild(tools);
    }

    var linkInput = tools.querySelector(':scope > .tmi-link-input');
    if (!linkInput) {
      linkInput = document.createElement('input');
      linkInput.type = 'url';
      linkInput.className = 'tmi-link-input';
      linkInput.placeholder = '粘贴 B 站 / 小红书链接（可选）';
      linkInput.setAttribute('aria-label', 'TMI 外部链接');
      linkInput.value = link.getAttribute('href') || '';
      linkInput.addEventListener('input', function () { updateTmiLink(linkInput); });
      tools.appendChild(linkInput);
    }

    var addImageBtn = tools.querySelector(':scope > [data-photo-action="paste"]');
    if (!addImageBtn) {
      addImageBtn = document.createElement('button');
      addImageBtn.type = 'button';
      addImageBtn.className = 'add-btn';
      addImageBtn.dataset.photoAction = 'paste';
      addImageBtn.textContent = '＋ 粘贴 TMI 图片';
      tools.appendChild(addImageBtn);
    }

    var photoRow = tools.querySelector(':scope > .photo-tool-row');
    var imageCount = gallery.querySelectorAll('.member-photo-track img').length;
    if (imageCount > 0) {
      if (!photoRow) {
        photoRow = document.createElement('div');
        photoRow.className = 'photo-tool-row';
        tools.appendChild(photoRow);
      }
      photoRow.innerHTML = '';
      if (imageCount > 1) {
        var coverBtn = document.createElement('button');
        coverBtn.type = 'button';
        coverBtn.className = 'row-btn';
        coverBtn.dataset.photoAction = 'cover';
        coverBtn.textContent = '设为首图';
        coverBtn.title = '把当前图片设为第一张';
        photoRow.appendChild(coverBtn);
      }
      var deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'row-btn is-danger';
      deleteBtn.dataset.photoAction = 'delete';
      deleteBtn.textContent = '删除当前';
      deleteBtn.title = '删除当前显示的图片';
      photoRow.appendChild(deleteBtn);
    } else if (photoRow) {
      photoRow.remove();
    }

    var oldActions = li.querySelector(':scope > .row-actions');
    if (oldActions) oldActions.remove();
    li.appendChild(buildRowActions());
  }

  function ensureTmiAddButton(tmi) {
    var ul = tmi.querySelector('ul');
    if (!ul || tmi.querySelector(':scope > .add-btn[data-add="tmi"]')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'add-btn edit-only';
    btn.dataset.add = 'tmi';
    btn.textContent = '＋ 新增 TMI';
    tmi.insertBefore(btn, ul.nextSibling);
  }

  function enhanceFactRow(row) {
    var dt = row.querySelector('dt');
    var dd = row.querySelector('dd');
    if (dt) makeEditable(dt, false);
    if (dd) makeEditable(dd, true);
    if (!row.querySelector(':scope > .row-actions')) row.appendChild(buildRowActions());
  }

  function ensureFactAddButton(facts) {
    if (!facts.parentNode || facts.parentNode.querySelector(':scope > .add-btn[data-add="fact"]')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'add-btn edit-only';
    btn.dataset.add = 'fact';
    btn.textContent = '＋ 新增资料';
    facts.parentNode.insertBefore(btn, facts.nextSibling);
  }

  function enhancePhoto(root) {
    var wrap = root.closest('.member-photo-wrap');
    if (!wrap) return;

    var oldTools = wrap.querySelector(':scope > .photo-edit-tools');
    if (oldTools) oldTools.remove();

    var tools = document.createElement('div');
    tools.className = 'photo-edit-tools edit-only';

    var addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'add-btn';
    addBtn.dataset.photoAction = 'paste';
    addBtn.textContent = '＋ 粘贴照片';
    tools.appendChild(addBtn);

    var hint = document.createElement('p');
    hint.className = 'paste-hint';
    hint.hidden = true;
    hint.textContent = '按 Ctrl / ⌘ + V 粘贴';
    tools.appendChild(hint);

    var slides = root.querySelectorAll('.member-photo-track img');
    if (slides.length > 1) {
      var row = document.createElement('div');
      row.className = 'photo-tool-row';

      var coverBtn = document.createElement('button');
      coverBtn.type = 'button';
      coverBtn.className = 'row-btn';
      coverBtn.dataset.photoAction = 'cover';
      coverBtn.textContent = '设为封面';
      coverBtn.title = '把当前照片设为第一张';
      row.appendChild(coverBtn);

      var deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'row-btn is-danger';
      deleteBtn.dataset.photoAction = 'delete';
      deleteBtn.textContent = '删除当前';
      deleteBtn.title = '删除当前显示的照片';
      row.appendChild(deleteBtn);

      tools.appendChild(row);
    }

    wrap.appendChild(tools);
  }

  function enterEditMode() {
    if (editing) return;
    editing = true;
    document.body.classList.add('is-editing');
    toggleBtn.textContent = '完成编辑';
    resetBtn.hidden = false;
    setStatus('编辑中 · 自动保存到本机', 'editing');

    try { window.sessionStorage.setItem(SESSION_KEY, '1'); } catch (error) {}

    main.querySelectorAll('.intro-title .gothic-small, .intro-title h2').forEach(function (el) {
      makeEditable(el, false);
    });

    main.querySelectorAll('.intro .facts dt').forEach(function (el) {
      makeEditable(el, false);
    });

    main.querySelectorAll('.intro .facts dd').forEach(function (el) {
      makeEditable(el, true);
    });

    main.querySelectorAll('.tmi-band li').forEach(function (el) {
      makeEditable(el, false);
    });

    main.querySelectorAll('.member-head h3, .member-head .cn').forEach(function (el) {
      makeEditable(el, false);
    });

    main.querySelectorAll('.tags').forEach(function (tags) {
      tags.querySelectorAll(':scope > p').forEach(enhanceTagRow);
      ensureTagAddButton(tags);
    });

    main.querySelectorAll('.member-info > .facts.compact').forEach(function (facts) {
      facts.querySelectorAll(':scope > div').forEach(enhanceFactRow);
      ensureFactAddButton(facts);
    });

    main.querySelectorAll('.member-tmi').forEach(function (tmi) {
      tmi.querySelectorAll('ul > li').forEach(enhanceTmiItem);
      ensureTmiAddButton(tmi);
    });

    main.querySelectorAll('.member-photo').forEach(enhancePhoto);
  }

  function exitEditMode() {
    if (!editing) return;

    saveNow();

    if (pasteModal && !pasteModal.hidden) closePasteModal();

    if (activePhotoRoot) activePhotoRoot.classList.remove('is-paste-target');
    activePhotoRoot = null;

    main.querySelectorAll('.edit-only').forEach(function (el) {
      el.remove();
    });

    main.querySelectorAll('[contenteditable]').forEach(removeEditable);

    document.body.classList.remove('is-editing');
    toggleBtn.textContent = '编辑页面';
    resetBtn.hidden = true;
    setStatus('本地编辑', '');
    editing = false;

    try { window.sessionStorage.removeItem(SESSION_KEY); } catch (error) {}
  }

  function focusEditable(el) {
    if (!el) return;
    window.setTimeout(function () {
      el.focus();
      try {
        var range = document.createRange();
        range.selectNodeContents(el);
        var selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      } catch (error) {}
    }, 0);
  }

  function reloadAfterSave() {
    if (!saveNow()) return;
    try { window.sessionStorage.setItem(SESSION_KEY, '1'); } catch (error) {}
    window.location.reload();
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var image = new Image();
        image.onload = function () {
          var max = 1000;
          var scale = Math.min(1, max / Math.max(image.width, image.height));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#0c0d0f';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        image.onerror = reject;
        image.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function addPhotos(root, files) {
    var track = root.querySelector('.member-photo-track');
    if (!track) return;

    var isTmi = root.classList.contains('tmi-gallery');
    var existing = track.querySelectorAll('img').length;
    var limit = 8;
    var allowed = Array.prototype.slice.call(files).filter(function (file) {
      return isImageFile(file);
    });

    if (!allowed.length) return;

    if (existing + allowed.length > limit) {
      window.alert((isTmi ? '每条 TMI' : '每位成员') + '最多保存 ' + limit + ' 张图片，多出的图片已跳过。');
      allowed = allowed.slice(0, Math.max(0, limit - existing));
    }

    if (!allowed.length) return;

    var memberName = '成员';
    var article = root.closest('.member');
    if (article) {
      var heading = article.querySelector('.member-head h3');
      if (heading) memberName = heading.textContent.trim() || memberName;
    }
    var imageLabel = isTmi ? memberName + ' TMI 配图 ' : memberName + ' 照片 ';

    Promise.all(allowed.map(compressImage)).then(function (urls) {
      var added = [];
      urls.forEach(function (url, index) {
        var img = document.createElement('img');
        img.src = url;
        img.alt = imageLabel + (existing + index + 1);
        img.loading = 'eager';
        img.setAttribute('draggable', 'false');
        track.appendChild(img);
        added.push(img);
      });
      if (isTmi) root.hidden = false;

      if (!saveNow()) {
        added.forEach(function (img) { img.remove(); });
        if (isTmi && !track.querySelector('img')) root.hidden = true;
        window.alert('照片保存失败，可能是浏览器本地存储空间不足。请先删除一些照片或恢复默认内容。');
        return;
      }

      try { window.sessionStorage.setItem(SESSION_KEY, '1'); } catch (error) {}
      window.location.reload();
    }).catch(function () {
      window.alert('读取照片失败，请换一张图片再试。');
    });
  }

  function setPasteTarget(root) {
    if (activePhotoRoot && activePhotoRoot !== root) {
      activePhotoRoot.classList.remove('is-paste-target');
      var oldWrap = activePhotoRoot.closest('.member-photo-wrap');
      var oldHint = oldWrap && oldWrap.querySelector('.paste-hint');
      if (oldHint) oldHint.hidden = true;
    }

    activePhotoRoot = root;
    if (!root) return;

    root.classList.add('is-paste-target');
    var wrap = root.closest('.member-photo-wrap');
    var hint = wrap && wrap.querySelector('.paste-hint');
    if (hint) hint.hidden = false;
  }

  function isImageFile(file) {
    if (!file) return false;
    if (file.type && file.type.indexOf('image/') === 0) return true;
    return /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(file.name || '');
  }

  function getClipboardImages(clipboardData) {
    var files = [];
    if (!clipboardData) return files;

    if (clipboardData.items) {
      Array.prototype.forEach.call(clipboardData.items, function (item) {
        if (item.kind !== 'file') return;
        var file = item.getAsFile();
        if (file && (isImageFile(file) || !file.type)) files.push(file);
      });
    }

    if (!files.length && clipboardData.files) {
      Array.prototype.forEach.call(clipboardData.files, function (file) {
        if (file && (isImageFile(file) || !file.type)) files.push(file);
      });
    }

    return files;
  }

  function clearPastePreview() {
    previewUrls.forEach(function (url) {
      try { URL.revokeObjectURL(url); } catch (error) {}
    });
    previewUrls = [];
    if (pastePreview) pastePreview.innerHTML = '';
  }

  function setPasteMessage(text, tone) {
    if (!pasteMessage) return;
    pasteMessage.textContent = text || '';
    if (tone) pasteMessage.dataset.tone = tone;
    else pasteMessage.removeAttribute('data-tone');
  }

  function setPendingPasteFiles(files) {
    var images = Array.prototype.slice.call(files || []).filter(function (file) {
      return file && (isImageFile(file) || !file.type);
    });

    if (!images.length) {
      pendingPasteFiles = [];
      clearPastePreview();
      if (pasteConfirm) {
        pasteConfirm.disabled = true;
        pasteConfirm.textContent = '添加到照片';
      }
      setPasteMessage('剪贴板里没有图片，请复制图片后再试。', 'error');
      return;
    }

    clearPastePreview();
    pendingPasteFiles = images;

    images.forEach(function (file) {
      var url = URL.createObjectURL(file);
      previewUrls.push(url);
      var img = document.createElement('img');
      img.src = url;
      img.alt = '待添加的照片预览';
      if (pastePreview) pastePreview.appendChild(img);
    });

    if (pasteConfirm) {
      pasteConfirm.disabled = false;
      pasteConfirm.textContent = '添加 ' + images.length + ' 张照片';
    }
    setPasteMessage('已读取到 ' + images.length + ' 张图片，确认后添加到照片栏。', '');
  }

  function closePasteModal() {
    if (pasteModal) pasteModal.hidden = true;
    pendingPasteFiles = [];
    clearPastePreview();
    if (pasteConfirm) {
      pasteConfirm.disabled = true;
      pasteConfirm.textContent = '添加到照片';
    }
    pasteTargetRoot = null;
    setPasteTarget(null);
  }

  function tryClipboardForPreview() {
    if (!navigator.clipboard || !navigator.clipboard.read) {
      setPasteMessage('请直接按 Ctrl / ⌘ + V 粘贴图片。', '');
      return;
    }

    navigator.clipboard.read().then(function (items) {
      var jobs = [];
      Array.prototype.forEach.call(items, function (item) {
        var imageType = (item.types || []).filter(function (type) {
          return type.indexOf('image/') === 0;
        })[0];
        if (imageType) jobs.push(item.getType(imageType));
      });
      return Promise.all(jobs);
    }).then(function (blobs) {
      if (!pasteModal || pasteModal.hidden || !pasteTargetRoot) return;
      if (!blobs.length) {
        setPasteMessage('剪贴板里暂时没有图片，请复制图片后按 Ctrl / ⌘ + V 粘贴。', '');
        return;
      }
      setPendingPasteFiles(blobs);
    }).catch(function () {
      if (!pasteModal || pasteModal.hidden || !pasteTargetRoot) return;
      setPasteMessage('无法自动读取剪贴板，请直接按 Ctrl / ⌘ + V 粘贴图片。', '');
    });
  }

  function openPasteModal(root) {
    if (!pasteModal) return;

    pasteTargetRoot = root;
    pendingPasteFiles = [];
    clearPastePreview();
    if (pasteConfirm) {
      pasteConfirm.disabled = true;
      pasteConfirm.textContent = '添加到照片';
    }
    setPasteMessage('', '');

    var memberName = '成员';
    var article = root.closest('.member');
    if (article) {
      var heading = article.querySelector('.member-head h3');
      if (heading) memberName = heading.textContent.trim() || memberName;
    }
    var isTmi = root.classList.contains('tmi-gallery');
    if (pasteTitle) pasteTitle.textContent = isTmi ? '给 ' + memberName + ' 的 TMI 粘贴图片' : '给 ' + memberName + ' 粘贴照片';

    pasteModal.hidden = false;
    setPasteTarget(root);
    window.setTimeout(function () {
      if (pasteZone) pasteZone.focus();
    }, 0);

    tryClipboardForPreview();
  }

  function confirmPendingPaste() {
    if (!pasteTargetRoot || !pendingPasteFiles.length) return;
    var root = pasteTargetRoot;
    var files = pendingPasteFiles.slice();
    closePasteModal();
    addPhotos(root, files);
  }

  function handleModalPaste(files) {
    if (files && files.length) {
      setPendingPasteFiles(files);
      return;
    }
    if (pendingPasteFiles.length) {
      setPasteMessage('这次粘贴的不是图片，上面的预览仍然保留。', '');
      return;
    }
    setPasteMessage('剪贴板里没有图片，请复制图片后再试。', 'error');
  }

  if (pasteZone) {
    pasteZone.addEventListener('paste', function (event) {
      var clipboard = event.clipboardData || window.clipboardData;
      var files = getClipboardImages(clipboard);
      event.preventDefault();
      event.stopPropagation();
      handleModalPaste(files);
    });

    pasteZone.addEventListener('beforeinput', function (event) {
      var type = event.inputType || '';
      if (type.indexOf('insertFromPaste') === 0) return;
      event.preventDefault();
    });

    pasteZone.addEventListener('click', function () {
      pasteZone.focus();
    });
  }

  if (pasteConfirm) {
    pasteConfirm.addEventListener('click', confirmPendingPaste);
  }

  if (pasteCancel) {
    pasteCancel.addEventListener('click', closePasteModal);
  }

  if (pasteModal) {
    pasteModal.addEventListener('click', function (event) {
      if (event.target === pasteModal) closePasteModal();
    });
  }

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || !pasteModal || pasteModal.hidden) return;
    event.preventDefault();
    closePasteModal();
  });

  function handleRowAction(button) {
    var row = button.closest('.tags > p, .member-tmi ul > li, .facts.compact > div');
    if (!row) return;

    var action = button.dataset.action;
    var selector = '.tags > p';
    if (row.matches('.member-tmi ul > li')) selector = '.member-tmi ul > li';
    else if (row.matches('.facts.compact > div')) selector = '.facts.compact > div';

    if (action === 'remove') {
      if (!window.confirm('删除这一条内容？')) return;
      row.remove();
      saveNow();
      return;
    }

    var sibling = action === 'up' ? row.previousElementSibling : row.nextElementSibling;
    if (!sibling || !sibling.matches(selector)) return;

    if (action === 'up') row.parentNode.insertBefore(row, sibling);
    else row.parentNode.insertBefore(sibling, row);
    saveNow();
  }

  function handleAddButton(button) {
    var type = button.dataset.add;
    if (type === 'tag') {
      var tags = button.closest('.tags');
      if (!tags) return;
      var row = document.createElement('p');
      row.innerHTML = '<span>新标签</span><b>填写内容</b>';
      tags.insertBefore(row, button);
      enhanceTagRow(row);
      focusEditable(row.querySelector(':scope > span:not(.row-actions)'));
      saveNow();
      return;
    }

    if (type === 'tmi') {
      var tmi = button.closest('.member-tmi');
      var ul = tmi && tmi.querySelector('ul');
      if (!ul) return;
      var li = document.createElement('li');
      li.innerHTML = '<span class="tmi-text">新 TMI，点击填写</span>';
      ul.appendChild(li);
      enhanceTmiItem(li);
      focusEditable(li.querySelector('.tmi-text'));
      saveNow();
      return;
    }

    if (type === 'fact') {
      var facts = button.closest('.member-info') && button.closest('.member-info').querySelector('.facts.compact');
      if (!facts) return;
      var fact = document.createElement('div');
      fact.innerHTML = '<dt>新资料</dt><dd>填写内容</dd>';
      facts.appendChild(fact);
      enhanceFactRow(fact);
      focusEditable(fact.querySelector('dd'));
      saveNow();
    }
  }

  function handlePhotoAction(button) {
    var action = button.dataset.photoAction;
    var tmiEntry = button.closest('.tmi-entry');
    var root;
    if (tmiEntry) {
      root = tmiEntry.querySelector(':scope > .tmi-gallery');
    } else {
      var wrap = button.closest('.member-photo-wrap');
      root = wrap && wrap.querySelector('.member-photo');
    }
    if (!root) return;

    if (action === 'paste') {
      openPasteModal(root);
      return;
    }

    var track = root.querySelector('.member-photo-track');
    if (!track) return;
    var slides = Array.prototype.slice.call(track.querySelectorAll('img'));
    if (!slides.length || (action === 'cover' && slides.length < 2)) return;

    var current = parseInt(root.dataset.currentIndex || '0', 10);
    if (isNaN(current) || current < 0 || current >= slides.length) current = 0;

    if (action === 'cover') {
      if (current === 0) return;
      var slide = slides[current];
      track.insertBefore(slide, track.firstChild);
      reloadAfterSave();
      return;
    }

    if (action === 'delete') {
      if (!window.confirm('删除当前显示的这张照片？')) return;
      slides[current].remove();
      if (root.classList.contains('tmi-gallery')) root.hidden = !track.querySelector('img');
      reloadAfterSave();
    }
  }

  toggleBtn.addEventListener('click', function () {
    if (editing) exitEditMode();
    else enterEditMode();
  });

  if (exportBtn) {
    exportBtn.addEventListener('click', function () {
      saveNow();
      var store = window.ShottiesStore;
      if (!store) {
        setStatus('导出失败：导出组件未加载', 'error');
        return;
      }
      var file = store.exportJson('members', { html: cleanClone().innerHTML });
      setStatus('已导出 ' + file, 'ok');
    });
  }

  resetBtn.addEventListener('click', function () {
    if (!window.confirm('恢复为最初的页面内容？你后来添加和修改的内容会被清除。')) return;
    window.__shottiesResetting = true;
    editing = false;
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch (error) {}
    window.location.reload();
  });

  main.addEventListener('input', function (event) {
    if (!editing) return;
    if (event.target.closest('[contenteditable="true"]')) scheduleSave();
  });

  main.addEventListener('keydown', function (event) {
    if (!editing) return;
    var target = event.target.closest('[contenteditable="true"]');
    if (!target) return;

    if (event.key === 'Enter') {
      if (target.classList.contains('is-prose')) return;
      event.preventDefault();
      target.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      target.blur();
    }
  });

  document.addEventListener('paste', function (event) {
    if (!editing) return;

    var clipboard = event.clipboardData || window.clipboardData;

    if (pasteModal && !pasteModal.hidden) {
      event.preventDefault();
      handleModalPaste(getClipboardImages(clipboard));
      return;
    }

    var imageFiles = getClipboardImages(clipboard);

    if (imageFiles.length) {
      var targetRoot = activePhotoRoot;
      if (!targetRoot && event.target && event.target.closest) {
        var photoWrap = event.target.closest('.member-photo-wrap');
        if (photoWrap) targetRoot = photoWrap.querySelector('.member-photo');
      }

      event.preventDefault();
      if (!targetRoot) {
        setStatus('请先点击某位成员照片下的「粘贴照片」', 'error');
        return;
      }

      addPhotos(targetRoot, imageFiles);
      return;
    }

    var target = event.target && event.target.closest
      ? event.target.closest('[contenteditable="true"]')
      : null;
    if (!target) return;

    event.preventDefault();
    var text = clipboard ? clipboard.getData('text/plain') : '';
    if (!text) return;

    if (target.classList.contains('is-prose')) {
      text = text.replace(/\r?\n/g, '\n');
      document.execCommand('insertText', false, text);
    } else {
      document.execCommand('insertText', false, text.replace(/\s+/g, ' '));
    }
  });

  main.addEventListener('click', function (event) {
    if (!editing) return;

    var addButton = event.target.closest('.add-btn[data-add]');
    if (addButton) {
      event.preventDefault();
      handleAddButton(addButton);
      return;
    }

    var rowButton = event.target.closest('.row-actions .row-btn');
    if (rowButton) {
      event.preventDefault();
      handleRowAction(rowButton);
      return;
    }

    var photoButton = event.target.closest('[data-photo-action]');
    if (photoButton) {
      event.preventDefault();
      handlePhotoAction(photoButton);
    }
  });

  window.addEventListener('beforeunload', function () {
    if (window.__shottiesResetting) return;
    if (editing) saveNow();
  });

  try {
    if (window.sessionStorage.getItem(SESSION_KEY) === '1') enterEditMode();
  } catch (error) {}
})();
