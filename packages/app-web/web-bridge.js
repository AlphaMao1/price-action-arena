/* Price Action Arena · Web / Desktop / Offline HTML Bridge (implements PA_XHS interface) */
(function () {
  'use strict';

  var memStore = {};

  function getStorage(key) {
    try {
      var raw = window.localStorage.getItem(key);
      if (raw !== null && raw !== undefined) return Promise.resolve(JSON.parse(raw));
    } catch (e) {}
    return Promise.resolve(Object.prototype.hasOwnProperty.call(memStore, key) ? memStore[key] : null);
  }

  function setStorage(key, value) {
    memStore[key] = value;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
    return Promise.resolve(true);
  }

  function vibrate() {
    try {
      if (navigator.vibrate) navigator.vibrate(10);
    } catch (e) {}
  }

  function downloadDataUrl(dataUrl, filename) {
    try {
      var a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename || 'price-action-arena-report.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return true;
    } catch (e) {
      return false;
    }
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    }
    return Promise.resolve(false);
  }

  function sharePoster(dataUrl, title) {
    var ok = downloadDataUrl(dataUrl, (title || 'price-action-arena-report') + '.png');
    return Promise.resolve({
      ok: ok,
      mode: 'download',
      message: ok ? '已下载 3:4 战报海报图，可直接发小红书/抖音评论区！' : '请长按或右键保存战报图',
    });
  }

  function postToComment(dataUrl, content) {
    var ok = downloadDataUrl(dataUrl, 'price-action-arena-battle.png');
    copyText(content || '');
    return Promise.resolve({
      ok: ok,
      mode: 'web_download',
      message: ok ? '已下载战报图并复制战绩文案，去评论区直接粘贴晒单！' : '请保存战报图并分享到评论区',
    });
  }

  function syncViewportHeight() {
    var h = (window.visualViewport && window.visualViewport.height) || window.innerHeight || document.documentElement.clientHeight || 720;
    document.documentElement.style.setProperty('--app-height', Math.round(h) + 'px');
  }

  function initEnvironment() {
    syncViewportHeight();
    window.addEventListener('resize', syncViewportHeight);
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', syncViewportHeight);
    }
  }

  window.PA_XHS = {
    initEnvironment: initEnvironment,
    isInXhsContainer: function () { return false; },
    getBuildVersion: function () { return Promise.resolve(0); },
    getStorage: getStorage,
    setStorage: setStorage,
    vibrate: vibrate,
    setKeepScreenOn: function () { return Promise.resolve(); },
    writePosterTempFile: function (dataUrl) { return Promise.resolve(dataUrl); },
    sharePoster: sharePoster,
    postToComment: postToComment,
  };
}());
