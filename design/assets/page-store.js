(function () {
  'use strict';

  // 编辑预览功能仅对本地作者开放（file:// 或 localhost / 127.0.0.1），线上访客版自动关闭
  var host = location.hostname;
  var isLocalAuthoring = location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (!isLocalAuthoring) document.documentElement.classList.add('is-public');

  var PREFIX = 'lngshot.page.';

  function pageId() {
    return document.body.dataset.previewEditor || document.body.dataset.videoCollection || 'members';
  }

  function storageKey(page) {
    return PREFIX + page + '.v1';
  }

  function read(page) {
    try {
      var raw = window.localStorage.getItem(storageKey(page));
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function write(page, data) {
    try {
      window.localStorage.setItem(storageKey(page), JSON.stringify(data));
      return true;
    } catch (error) {
      return false;
    }
  }

  function remove(page) {
    try {
      window.localStorage.removeItem(storageKey(page));
    } catch (error) {}
  }

  function stamp() {
    var d = new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
  }

  function download(filename, text) {
    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportJson(page, data) {
    var payload = { page: page, exportedAt: new Date().toISOString(), source: 'SHOTTIES HOME' };
    Object.keys(data || {}).forEach(function (key) { payload[key] = data[key]; });
    var filename = page + '-content-' + stamp() + '.json';
    download(filename, JSON.stringify(payload, null, 2));
    return filename;
  }

  window.ShottiesStore = {
    pageId: pageId,
    isLocal: isLocalAuthoring,
    read: read,
    write: write,
    remove: remove,
    exportJson: exportJson,
    stamp: stamp
  };

  // 歌曲 / 专辑页：仅本地作者环境在 main.js 初始化之前恢复本机保存的页面内容
  var previewPage = document.body.dataset.previewEditor || '';
  if (previewPage && isLocalAuthoring) {
    var saved = read(previewPage);
    var main = document.querySelector('main');
    if (saved && typeof saved.html === 'string' && main) main.innerHTML = saved.html;
  }
})();
