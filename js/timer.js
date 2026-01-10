// js/timer.js
let QUIZ_DURATION_MS = 30 * 60 * 1000; // Default 30 minutes
let timerInterval = null;
let warningsShown = {
  fiveMin: false,
  oneMin: false,
  thirtySeconds: false
};

async function startTimer() {
  // Prevent running if quiz already submitted
  if (sessionStorage.getItem("quizSubmitted") === "true") return;

  const token = sessionStorage.getItem("token");
  if (!token) {
    if (window.Toast) {
      Toast.error("Your session has expired. Please use your access link again.", "Session Expired");
    }
    setTimeout(() => {
      window.location.href = "/";
    }, 3000);
    return;
  }

  try {
    console.log("⏰ Starting timer with token:", token);
    
    // Get participant and event data
    const res = await fetch(`/.netlify/functions/getQuestions?token=${token}`);
    if (!res.ok) throw new Error("Failed to get event data");

    const data = await res.json();
    const eventId = data.eventId;
    
    console.log("📋 Event ID:", eventId);
    
    // Get event details to get duration
    const eventRes = await fetch(`/.netlify/functions/getEventDetails?eventId=${eventId}`);
    if (!eventRes.ok) {
      console.warn("⚠️ Could not fetch event details, using default duration");
    } else {
      const eventData = await eventRes.json();
      if (eventData.duration) {
        QUIZ_DURATION_MS = eventData.duration * 60 * 1000; // Convert minutes to milliseconds
        console.log("✅ Using event duration:", eventData.duration, "minutes");
      }
    }
    
    // Get start time from participant
    const participantRes = await fetch(`/.netlify/functions/getStartTime?token=${token}`);
    if (!participantRes.ok) throw new Error("Failed to get start time");

    const participantData = await participantRes.json();
    const startTime = participantData.startedAt;
    const endTime = startTime + QUIZ_DURATION_MS;

    console.log("⏱️ Timer configuration:", {
      durationMinutes: QUIZ_DURATION_MS / 60000,
      startTime: new Date(startTime).toLocaleString(),
      endTime: new Date(endTime).toLocaleString()
    });

    timerInterval = setInterval(() => {
      const now = Date.now();
      const remaining = endTime - now;

      if (remaining <= 0) {
        clearInterval(timerInterval);
        handleTimeUp();
        return;
      }

      updateDisplay(remaining);
      showTimeWarnings(remaining);
    }, 1000);

    // Show initial time info only if Toast is available
    if (window.Toast) {
      const minutes = Math.floor(QUIZ_DURATION_MS / 60000);
      Toast.info(
        `You have ${minutes} minutes to complete the quiz. Good luck!`,
        'Timer Started'
      );
    }

  } catch (err) {
    console.error("❌ Timer error:", err);
    if (window.Toast) {
      Toast.error(
        "Failed to start the quiz timer. Using default 30 minutes.",
        "Timer Warning"
      );
    }
    
    // Fallback to default timer
    const startTime = Date.now();
    const endTime = startTime + QUIZ_DURATION_MS;
    
    timerInterval = setInterval(() => {
      const now = Date.now();
      const remaining = endTime - now;

      if (remaining <= 0) {
        clearInterval(timerInterval);
        handleTimeUp();
        return;
      }

      updateDisplay(remaining);
      showTimeWarnings(remaining);
    }, 1000);
  }
}

function updateDisplay(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  const timerEl = document.getElementById("timer");
  const floatingTimerEl = document.getElementById("floating-timer");
  
  const timeString = `${minutes}:${seconds.toString().padStart(2, "0")}`;

  if (timerEl) {
    timerEl.innerText = timeString;
    
    if (totalSeconds <= 300) {
      timerEl.classList.add("timer-warning");
    }
  }

  if (floatingTimerEl) {
    floatingTimerEl.innerText = timeString;
  }
}

function showTimeWarnings(remainingMs) {
  const totalSeconds = Math.floor(remainingMs / 1000);

  // Only show toasts if Toast system is available
  if (!window.Toast) return;

  // 5 minutes warning
  if (totalSeconds <= 300 && totalSeconds > 299 && !warningsShown.fiveMin) {
    warningsShown.fiveMin = true;
    Toast.warning(
      "You have 5 minutes remaining to complete the quiz.",
      "⏰ Time Warning"
    );
  }

  // 1 minute warning
  if (totalSeconds <= 60 && totalSeconds > 59 && !warningsShown.oneMin) {
    warningsShown.oneMin = true;
    Toast.error(
      "Only 1 minute left! Please submit your answers soon.",
      "⚠️ Final Warning"
    );
  }

  // 30 seconds warning
  if (totalSeconds <= 30 && totalSeconds > 29 && !warningsShown.thirtySeconds) {
    warningsShown.thirtySeconds = true;
    Toast.error(
      "30 seconds remaining! The quiz will auto-submit soon.",
      "🚨 Critical Warning",
      { duration: 10000 }
    );
  }
}

function handleTimeUp() {
  if (window.Toast) {
    Toast.error(
      "Time is up! Your quiz is being submitted automatically.",
      "⏱️ Time Expired",
      { duration: 0, closable: false }
    );
  }

  // Small delay to let user see the message
  setTimeout(() => {
    if (window.submitQuiz) {
      submitQuiz(true);
    } else {
      console.error("submitQuiz function not found");
      window.location.href = "submitted.html";
    }
  }, 2000);
}

// Export for use in other scripts
window.startTimer = startTimer;
