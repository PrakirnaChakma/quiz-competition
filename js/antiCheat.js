//js/antiCheat.js Anti-Cheat System
const antiCheatLog = {
  tabSwitches: 0,
  fullscreenExits: 0,
  copyAttempts: 0,
  pasteAttempts: 0,
  refreshes: 0,
  blurEvents: 0,
  questionTimings: {},
  answerChanges: {},
  idleTime: 0,
  totalActiveTime: 0,
  suspiciousPatterns: [],
  deviceInfo: {},
  timestamps: {
    started: null,
    lastActivity: null
  }
};

let fullscreenEnabled = false;
let fullscreenPromptShown = false;
let lastActivityTime = Date.now();
let activityCheckInterval = null;
let currentQuestionStartTime = {};

// Device fingerprinting
function collectDeviceInfo() {
  antiCheatLog.deviceInfo = {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    language: navigator.language,
    screenResolution: `${window.screen.width}x${window.screen.height}`,
    colorDepth: window.screen.colorDepth,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    cookieEnabled: navigator.cookieEnabled,
    doNotTrack: navigator.doNotTrack,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory || 'unknown',
    connection: navigator.connection ? {
      effectiveType: navigator.connection.effectiveType,
      downlink: navigator.connection.downlink
    } : 'unknown'
  };
  
  antiCheatLog.timestamps.started = Date.now();
  antiCheatLog.timestamps.lastActivity = Date.now();
}

// Fullscreen enforcement
function enforceFullscreen() {
  if (fullscreenEnabled || fullscreenPromptShown) return;
  
  if (!fullscreenPromptShown && window.Toast) {
    fullscreenPromptShown = true;
    
    setTimeout(() => {
      Toast.info(
        'Click anywhere on the page to enable fullscreen mode for better focus.',
        '🖥️ Fullscreen Mode',
        { duration: 8000 }
      );
    }, 1000);
  }
}

function requestFullscreenOnInteraction() {
  if (fullscreenEnabled || document.fullscreenElement) return;
  
  document.documentElement.requestFullscreen().then(() => {
    fullscreenEnabled = true;
    if (window.Toast) {
      Toast.success('Fullscreen mode activated', 'Focus Mode', { duration: 2000 });
    }
  }).catch((err) => {
    console.warn('Fullscreen request failed:', err);
    antiCheatLog.suspiciousPatterns.push({
      type: 'fullscreen_denied',
      timestamp: Date.now(),
      details: err.message
    });
  });
}

document.addEventListener('click', requestFullscreenOnInteraction, { once: true });

// Fullscreen monitoring
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && fullscreenEnabled) {
    antiCheatLog.fullscreenExits++;
    antiCheatLog.suspiciousPatterns.push({
      type: 'fullscreen_exit',
      timestamp: Date.now(),
      count: antiCheatLog.fullscreenExits
    });
    
    console.warn("Exited fullscreen");
    
    if (window.Toast) {
      Toast.warning(
        'You exited fullscreen mode. Click to re-enable for better focus.',
        'Fullscreen Exited'
      );
    }
    
    fullscreenEnabled = false;
    document.addEventListener('click', requestFullscreenOnInteraction, { once: true });
  }
});

// Tab switching detection
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    antiCheatLog.tabSwitches++;
    const now = Date.now();
    antiCheatLog.suspiciousPatterns.push({
      type: 'tab_switch',
      timestamp: now,
      count: antiCheatLog.tabSwitches
    });
    console.warn("Tab switched");
  } else {
    antiCheatLog.timestamps.lastActivity = Date.now();
  }
});

// Window blur (alt-tab, minimize)
window.addEventListener("blur", () => {
  antiCheatLog.blurEvents++;
  antiCheatLog.suspiciousPatterns.push({
    type: 'window_blur',
    timestamp: Date.now(),
    count: antiCheatLog.blurEvents
  });
});

window.addEventListener("focus", () => {
  antiCheatLog.timestamps.lastActivity = Date.now();
});

// Copy/paste blocking
document.addEventListener("copy", (e) => {
  e.preventDefault();
  antiCheatLog.copyAttempts++;
  antiCheatLog.suspiciousPatterns.push({
    type: 'copy_attempt',
    timestamp: Date.now(),
    count: antiCheatLog.copyAttempts
  });
  
  if (window.Toast) {
    Toast.warning('Copying is disabled during the quiz.', 'Copy Blocked');
  }
});

document.addEventListener("paste", (e) => {
  e.preventDefault();
  antiCheatLog.pasteAttempts++;
  antiCheatLog.suspiciousPatterns.push({
    type: 'paste_attempt',
    timestamp: Date.now(),
    count: antiCheatLog.pasteAttempts
  });
});

// Context menu blocking
document.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  antiCheatLog.suspiciousPatterns.push({
    type: 'context_menu',
    timestamp: Date.now()
  });
  
  if (window.Toast) {
    Toast.warning('Right-click is disabled during the quiz.', 'Context Menu Blocked');
  }
});

// Detect text selection (suspicious)
document.addEventListener("selectstart", (e) => {
  if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
    antiCheatLog.suspiciousPatterns.push({
      type: 'text_selection',
      timestamp: Date.now()
    });
  }
});

// Keyboard shortcuts blocking
document.addEventListener("keydown", (e) => {
  // Block common shortcuts
  if (
    e.ctrlKey && (e.key === 'c' || e.key === 'v' || e.key === 'x' || e.key === 'a' || e.key === 'p' || e.key === 'f') ||
    e.metaKey && (e.key === 'c' || e.key === 'v' || e.key === 'x' || e.key === 'a' || e.key === 'p' || e.key === 'f') ||
    e.key === 'F12' ||
    (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C')) ||
    e.key === 'PrintScreen'
  ) {
    e.preventDefault();
    antiCheatLog.suspiciousPatterns.push({
      type: 'blocked_shortcut',
      timestamp: Date.now(),
      key: e.key,
      ctrlKey: e.ctrlKey,
      shiftKey: e.shiftKey
    });
  }
  
  // Update last activity
  lastActivityTime = Date.now();
  antiCheatLog.timestamps.lastActivity = Date.now();
});

// Mouse movement tracking (activity indicator)
document.addEventListener("mousemove", () => {
  lastActivityTime = Date.now();
  antiCheatLog.timestamps.lastActivity = Date.now();
});

// Click tracking (activity indicator)
document.addEventListener("click", () => {
  lastActivityTime = Date.now();
  antiCheatLog.timestamps.lastActivity = Date.now();
});

// Idle time detection
function startIdleDetection() {
  activityCheckInterval = setInterval(() => {
    const now = Date.now();
    const timeSinceLastActivity = now - lastActivityTime;
    const idleThreshold = 30000; // 30 seconds
    
    if (timeSinceLastActivity > idleThreshold) {
      antiCheatLog.idleTime += 1000; // Add 1 second
      
      // Log if idle for too long
      if (timeSinceLastActivity > 60000 && timeSinceLastActivity % 60000 < 1000) {
        antiCheatLog.suspiciousPatterns.push({
          type: 'extended_idle',
          timestamp: now,
          duration: timeSinceLastActivity
        });
      }
    } else {
      antiCheatLog.totalActiveTime += 1000;
    }
  }, 1000);
}

// Question timing tracking
window.trackQuestionView = function(questionId) {
  currentQuestionStartTime[questionId] = Date.now();
};

window.trackQuestionAnswer = function(questionId, answer) {
  const now = Date.now();
  const startTime = currentQuestionStartTime[questionId];
  
  if (!antiCheatLog.questionTimings[questionId]) {
    antiCheatLog.questionTimings[questionId] = {
      firstView: startTime,
      timeSpent: 0,
      answered: false,
      answerTime: null
    };
  }
  
  if (startTime) {
    const timeSpent = now - startTime;
    antiCheatLog.questionTimings[questionId].timeSpent += timeSpent;
    antiCheatLog.questionTimings[questionId].answered = true;
    antiCheatLog.questionTimings[questionId].answerTime = now;
    
    // Flag suspiciously fast answers (< 2 seconds)
    if (timeSpent < 2000) {
      antiCheatLog.suspiciousPatterns.push({
        type: 'rapid_answer',
        timestamp: now,
        questionId: questionId,
        timeSpent: timeSpent
      });
    }
  }
  
  // Track answer changes
  if (!antiCheatLog.answerChanges[questionId]) {
    antiCheatLog.answerChanges[questionId] = [];
  }
  
  antiCheatLog.answerChanges[questionId].push({
    answer: answer,
    timestamp: now
  });
  
  // Flag excessive answer changes
  if (antiCheatLog.answerChanges[questionId].length > 5) {
    antiCheatLog.suspiciousPatterns.push({
      type: 'excessive_changes',
      timestamp: now,
      questionId: questionId,
      changeCount: antiCheatLog.answerChanges[questionId].length
    });
  }
};

// Refresh detection
window.addEventListener("beforeunload", () => {
  antiCheatLog.refreshes++;
  antiCheatLog.timestamps.lastActivity = Date.now();
  sessionStorage.setItem("antiCheatLog", JSON.stringify(antiCheatLog));
});

// Restore log on reload
const savedLog = sessionStorage.getItem("antiCheatLog");
if (savedLog) {
  try {
    Object.assign(antiCheatLog, JSON.parse(savedLog));
    antiCheatLog.refreshes++; // Increment on restore
  } catch (e) {
    console.error('Failed to restore anti-cheat log:', e);
  }
}

// Calculate risk score
function calculateRiskScore() {
  let score = 0;
  
  // Major violations
  score += antiCheatLog.tabSwitches * 10;
  score += antiCheatLog.fullscreenExits * 15;
  score += antiCheatLog.refreshes * 20;
  
  // Minor violations
  score += antiCheatLog.copyAttempts * 5;
  score += antiCheatLog.pasteAttempts * 5;
  score += antiCheatLog.blurEvents * 3;
  
  // Suspicious patterns
  const rapidAnswers = antiCheatLog.suspiciousPatterns.filter(p => p.type === 'rapid_answer').length;
  const excessiveChanges = antiCheatLog.suspiciousPatterns.filter(p => p.type === 'excessive_changes').length;
  const extendedIdle = antiCheatLog.suspiciousPatterns.filter(p => p.type === 'extended_idle').length;
  
  score += rapidAnswers * 8;
  score += excessiveChanges * 6;
  score += extendedIdle * 4;
  
  // Idle time penalty (if more than 20% of total time)
  const totalTime = antiCheatLog.totalActiveTime + antiCheatLog.idleTime;
  if (totalTime > 0) {
    const idlePercentage = (antiCheatLog.idleTime / totalTime) * 100;
    if (idlePercentage > 20) {
      score += Math.floor(idlePercentage - 20) * 2;
    }
  }
  
  return Math.min(score, 100); // Cap at 100
};

// Expose for submission
window.getAntiCheatLog = () => {
  const log = {
    ...antiCheatLog,
    riskScore: calculateRiskScore(),
    totalTime: antiCheatLog.totalActiveTime + antiCheatLog.idleTime,
    activityPercentage: antiCheatLog.totalActiveTime / (antiCheatLog.totalActiveTime + antiCheatLog.idleTime) * 100
  };
  
  return log;
};

// Initialize
collectDeviceInfo();
startIdleDetection();

// Safe export of enforceFullscreen
window.enforceFullscreen = enforceFullscreen;

console.log('✅ Enhanced anti-cheat system initialized');
