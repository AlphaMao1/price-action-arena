/* PA-Arena v3 · Xiaohongshu MiniTool Official Bridge & Runtime Compatibility Layer (ES2017 / Chrome 61) */
(function () {
  'use strict';

  var STORAGE_MIN_VER = 9460;
  var WINDOW_INFO_MIN_VER = 9490;
  var COMMENT_MIN_VER = 9490;
  var VIBRATE_MIN_VER = 9500;
  var SHARE_MIN_VER = 9530;
  var KEEP_SCREEN_MIN_VER = 9550;

  var memStore = {};
  var cachedBuildVersion = null;
  var cachedWindowInfo = null;

  function getXhs() {
    return typeof window !== 'undefined' && window.xhs ? window.xhs : null;
  }

  function getMiniTool() {
    var xhs = getXhs();
    return xhs && xhs.miniTool ? xhs.miniTool : null;
  }

  function readBuildVersion(launchOptions) {
    var env = launchOptions && launchOptions.miniToolEnv;
    return Number(env && env.buildVersion) || 0;
  }

  function getClientVersion(buildVersion) {
    return Math.floor((Number(buildVersion) || 0) / 1000);
  }

  function isClientAtLeast(buildVersion, minVer) {
    return getClientVersion(buildVersion) >= minVer;
  }

  async function getBuildVersion() {
    if (cachedBuildVersion !== null) return cachedBuildVersion;
    var xhs = getXhs();
    var syncVer = readBuildVersion(xhs && xhs.launchOptions);
    if (syncVer) {
      cachedBuildVersion = syncVer;
      return syncVer;
    }
    var mt = getMiniTool();
    if (!mt || typeof mt.getLaunchOptions !== 'function') {
      cachedBuildVersion = 0;
      return 0;
    }
    try {
      var opts = await mt.getLaunchOptions();
      cachedBuildVersion = readBuildVersion(opts);
      return cachedBuildVersion;
    } catch (e) {
      cachedBuildVersion = 0;
      return 0;
    }
  }

  function isInXhsContainer() {
    return Boolean(getMiniTool());
  }

  /* ------------------------------------------------------------- Layout & Flex Gap Detection */
  function detectFlexGap() {
    if (!document.body) return false;
    var flex = document.createElement('div');
    flex.style.position = 'absolute';
    flex.style.visibility = 'hidden';
    flex.style.display = 'flex';
    flex.style.flexDirection = 'column';
    flex.style.rowGap = '1px';
    flex.appendChild(document.createElement('div'));
    flex.appendChild(document.createElement('div'));
    document.body.appendChild(flex);
    var supported = flex.scrollHeight === 1;
    if (flex.parentNode) flex.parentNode.removeChild(flex);
    return supported;
  }

  function syncViewportHeight() {
    var h = window.innerHeight || document.documentElement.clientHeight || 0;
    if (h > 0) {
      document.documentElement.style.setProperty('--app-height', h + 'px');
    }
  }

  async function applyCapsuleSafeInsets() {
    var mt = getMiniTool();
    var root = document.documentElement;
    if (!mt || typeof mt.getWindowInfo !== 'function') return null;
    var bv = await getBuildVersion();
    if (bv && !isClientAtLeast(bv, WINDOW_INFO_MIN_VER)) return null;
    try {
      var info = await mt.getWindowInfo();
      cachedWindowInfo = info || null;
      if (info && info.safeArea && typeof info.safeArea.top === 'number' && info.safeArea.top > 0) {
        root.style.setProperty('--xhs-safe-top', info.safeArea.top + 'px');
      }
      var cap = info && (info.capsule || info.menuButton || info.capsuleRect);
      if (cap && typeof cap.width === 'number' && cap.width > 0) {
        var winW = (info.windowWidth || window.innerWidth || 390);
        var rightReserve = typeof cap.left === 'number'
          ? Math.max(0, Math.round(winW - cap.left + 8))
          : Math.round(cap.width + 16);
        root.style.setProperty('--xhs-capsule-right', Math.min(132, rightReserve) + 'px');
        if (typeof cap.bottom === 'number' && cap.bottom > 0) {
          root.style.setProperty('--xhs-capsule-bottom', Math.round(cap.bottom + 6) + 'px');
        }
      } else if (isInXhsContainer()) {
        root.style.setProperty('--xhs-capsule-right', '96px');
      }
      return cachedWindowInfo;
    } catch (e) {
      if (isInXhsContainer()) {
        root.style.setProperty('--xhs-capsule-right', '96px');
      }
      return null;
    }
  }

  /* ------------------------------------------------------------- Storage (Official XHS 9.46+ / Session Memory) */
  async function getStorage(key) {
    var mt = getMiniTool();
    var bv = await getBuildVersion();
    if (mt && typeof mt.getStorage === 'function' && (!bv || isClientAtLeast(bv, STORAGE_MIN_VER))) {
      try {
        var res = await mt.getStorage({ key: key });
        if (res && typeof res.data === 'string' && res.data.length > 0) {
          var parsed = JSON.parse(res.data);
          memStore[key] = parsed;
          return parsed;
        }
        return null;
      } catch (e) {
        return Object.prototype.hasOwnProperty.call(memStore, key) ? memStore[key] : null;
      }
    }
    return Object.prototype.hasOwnProperty.call(memStore, key) ? memStore[key] : null;
  }

  async function setStorage(key, value) {
    memStore[key] = value;
    var serialized;
    try {
      serialized = JSON.stringify(value);
    } catch (e) {
      return false;
    }
    var mt = getMiniTool();
    var bv = await getBuildVersion();
    if (mt && typeof mt.setStorage === 'function' && (!bv || isClientAtLeast(bv, STORAGE_MIN_VER))) {
      try {
        var res = await mt.setStorage({ key: key, data: serialized });
        return Boolean(res && res.errMsg === 'setStorage:ok');
      } catch (e) {
        return false;
      }
    }
    return false;
  }

  /* ------------------------------------------------------------- Haptics & Keep Screen On */
  async function vibrate(type) {
    var mt = getMiniTool();
    if (!mt || typeof mt.vibrateShort !== 'function') return;
    var bv = await getBuildVersion();
    if (bv && !isClientAtLeast(bv, VIBRATE_MIN_VER)) return;
    try {
      await mt.vibrateShort({ type: type || 'light' });
    } catch (e) {
      /* ignore unsupported haptic */
    }
  }

  async function setKeepScreenOn(enabled) {
    var mt = getMiniTool();
    if (!mt || typeof mt.setKeepScreenOn !== 'function') return;
    var bv = await getBuildVersion();
    if (bv && !isClientAtLeast(bv, KEEP_SCREEN_MIN_VER)) return;
    try {
      await mt.setKeepScreenOn({ keepScreenOn: Boolean(enabled) });
    } catch (e) {
      /* ignore */
    }
  }

  /* ------------------------------------------------------------- Image Export & Share */
  async function writePosterTempFile(dataUrl) {
    var mt = getMiniTool();
    if (!mt || typeof mt.writeTempFile !== 'function') return dataUrl;
    try {
      var tmp = await mt.writeTempFile({ data: dataUrl });
      if (tmp && tmp.filePath) return tmp.filePath;
    } catch (e) {
      /* fallback to dataUrl */
    }
    return dataUrl;
  }

  async function sharePoster(dataUrl, title, content) {
    var mt = getMiniTool();
    if (!mt) {
      return { ok: false, mode: 'preview', message: '请在小红书客户端内使用一键分享，当前可长按保存战报图' };
    }
    var filePath = await writePosterTempFile(dataUrl);
    var bv = await getBuildVersion();
    if (typeof mt.share === 'function' && (!bv || isClientAtLeast(bv, SHARE_MIN_VER))) {
      try {
        await mt.share({ imageUrl: filePath, title: title || 'K线价格行为实战战报' });
        return { ok: true, mode: 'share', message: '已唤起小红书分享面板' };
      } catch (e) {
        /* fall through to postNote */
      }
    }
    if (typeof mt.postNote === 'function') {
      try {
        await mt.postNote({
          title: (title || 'K线价格行为盲测战报').slice(0, 20),
          content: (content || '真实历史裸K盲测对决，你能跑赢价格行为AI吗？').slice(0, 1000),
          pageType: 'photo_publish',
          mediaInfo: { image_resources: [{ url: filePath }] },
        });
        return { ok: true, mode: 'postNote', message: '已带入小红书笔记发布页' };
      } catch (e) {
        return { ok: false, mode: 'error', message: '暂未拉起发布页，请点击「保存到相册」' };
      }
    }
    return { ok: false, mode: 'preview', message: '当前端内版本不支持直发，请点击「保存到相册」' };
  }

  async function postToComment(dataUrl, content, snapshotObj) {
    var mt = getMiniTool();
    if (!mt || typeof mt.interactionOpenApi !== 'function') {
      return { ok: false, mode: 'unsupported', message: '请在小红书 App 内使用「一键晒到评论区」，当前可先保存战报图' };
    }
    var bv = await getBuildVersion();
    if (bv && !isClientAtLeast(bv, COMMENT_MIN_VER)) {
      return { ok: false, mode: 'low_ver', message: '请升级小红书客户端后使用一键晒评论，当前可先保存战报图' };
    }
    var filePath = '';
    if (dataUrl) {
      var tmp = await writePosterTempFile(dataUrl);
      if (tmp && tmp.indexOf('data:') !== 0) filePath = tmp;
    }
    var payload = {
      action: 'post_comment',
      content: String(content || '刚打完一局裸K盲测对决，来评论区比比盘感！').slice(0, 300),
    };
    if (filePath) {
      payload.media_bean = [{ media_type: 'image', cover_image_url: filePath }];
    }
    if (snapshotObj) {
      try {
        var snapStr = JSON.stringify(snapshotObj);
        if (snapStr.length <= 1800) payload.miniToolSnapshotInfo = snapStr;
      } catch (e) {}
    }
    try {
      var res = await mt.interactionOpenApi({ payload: payload, saveToAlbum: true });
      if (res && res.routed) {
        return { ok: true, mode: 'comment', message: '已带战报图唤起评论区' };
      }
      return { ok: false, mode: 'fallback', message: '未唤起评论区，可先保存战报图手动晒单' };
    } catch (e) {
      return { ok: false, mode: 'error', message: '唤起评论区失败，可先保存战报图手动晒单' };
    }
  }

  function initEnvironment() {
    if (detectFlexGap()) {
      document.documentElement.classList.add('supports-flex-gap');
    }
    syncViewportHeight();
    window.addEventListener('resize', syncViewportHeight);
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', syncViewportHeight);
    }
    applyCapsuleSafeInsets();
    setKeepScreenOn(true);
  }

  window.PA_XHS = {
    initEnvironment: initEnvironment,
    isInXhsContainer: isInXhsContainer,
    getBuildVersion: getBuildVersion,
    getStorage: getStorage,
    setStorage: setStorage,
    vibrate: vibrate,
    setKeepScreenOn: setKeepScreenOn,
    writePosterTempFile: writePosterTempFile,
    sharePoster: sharePoster,
    postToComment: postToComment,
  };
}());
