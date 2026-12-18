"use strict";
// Client signals only. Server recomputes risk and ignores any client score.
const AC = (() => {
  const L = {
    tabSwitches: 0,
    fullscreenExits: 0,
    copyAttempts: 0,
    pasteAttempts: 0,
    blurEvents: 0,
    rapidAnswers: 0,
    excessiveChanges: 0,
    duplicateTabs: 0,
    blockedKeys: 0,
    patterns: [],
    timings: {},
  };
  let key = "",
    fs = false,
    viewAt = {},
    changes = {},
    chan = null;
  const id = Math.random().toString(36).slice(2);
  const save = () => {
    try {
      sessionStorage.setItem(key, JSON.stringify(L));
    } catch {}
  };
  const note = (type) => {
    L.patterns.push({ type, at: Date.now() });
    if (L.patterns.length > 80) L.patterns.shift();
    save();
  };
  const warn = (m) => window.toast && toast(m, "warning");
  const enterFS = () => {
    const r = document.documentElement.requestFullscreen;
    if (r)
      r.call(document.documentElement)
        .then(() => (fs = true))
        .catch(() => {});
  };

  const on = {
    visibilitychange() {
      if (document.hidden) {
        L.tabSwitches++;
        note("tab_switch");
        warn("Tab switch recorded.");
      }
    },
    blur() {
      if (!document.hidden) {
        L.blurEvents++;
        note("blur");
      }
    },
    fullscreenchange() {
      if (!document.fullscreenElement && fs) {
        fs = false;
        L.fullscreenExits++;
        note("fullscreen_exit");
        warn("Fullscreen exited. Click to return.");
        document.addEventListener("click", enterFS, { once: true });
      }
    },
    copy(e) {
      e.preventDefault();
      L.copyAttempts++;
      note("copy");
    },
    cut(e) {
      e.preventDefault();
      L.copyAttempts++;
      note("cut");
    },
    paste(e) {
      e.preventDefault();
      L.pasteAttempts++;
      note("paste");
    },
    contextmenu(e) {
      e.preventDefault();
    },
    keydown(e) {
      const k = e.key.toLowerCase(),
        m = e.ctrlKey || e.metaKey;
      if (
        (m && ["c", "v", "x", "a", "p", "s", "u", "f"].includes(k)) ||
        e.key === "F12" ||
        (e.ctrlKey && e.shiftKey && ["i", "j", "c"].includes(k)) ||
        e.key === "PrintScreen"
      ) {
        e.preventDefault();
        L.blockedKeys++;
        note("blocked_key");
      }
    },
  };

  return {
    enterFS,
    start(token) {
      key = `edu:ac:${token}`;
      try {
        Object.assign(L, JSON.parse(sessionStorage.getItem(key) || "{}"));
      } catch {}
      for (const [ev, fn] of Object.entries(on))
        (ev === "blur" ? window : document).addEventListener(ev, fn);
      if ("BroadcastChannel" in window) {
        chan = new BroadcastChannel(`edu-exam-${token}`);
        chan.onmessage = (m) => {
          if (m.data && m.data.id !== id) {
            L.duplicateTabs++;
            note("duplicate_tab");
            if (m.data.t === "hello") chan.postMessage({ t: "here", id });
          }
        };
        chan.postMessage({ t: "hello", id });
      }
    },
    view(qid) {
      viewAt[qid] = Date.now();
    },
    track(qid) {
      const dt = Date.now() - (viewAt[qid] || Date.now());
      L.timings[qid] = (L.timings[qid] || 0) + dt;
      if (dt < 1500) L.rapidAnswers++;
      changes[qid] = (changes[qid] || 0) + 1;
      if (changes[qid] === 6) L.excessiveChanges++;
      viewAt[qid] = Date.now();
      save();
    },
    snapshot() {
      return {
        ...L,
        device: {
          userAgent: navigator.userAgent,
          platform: navigator.platform,
          language: navigator.language,
          screen: `${screen.width}x${screen.height}@${devicePixelRatio}`,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          cores: navigator.hardwareConcurrency || 0,
          memory: navigator.deviceMemory || 0,
        },
      };
    },
  };
})();
