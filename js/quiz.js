// Quiz System JavaScript
let quizData = [];
let answers = {};
let submitted = false;
let autoSaveTimeout = null;

// Add this function to help debug
function debugLog(message, data = null) {
  console.log(`[Quiz Debug] ${message}`, data || '');
  
  // Also log to a debug div if it exists
  const debugDiv = document.getElementById('debug-info');
  if (debugDiv) {
    debugDiv.innerHTML += `<div>${message} ${data ? JSON.stringify(data) : ''}</div>`;
  }
}

// ==================== LOADING UTILITIES ====================
function showLoader(message = 'Loading...') {
  hideLoader();
  const loader = document.createElement('div');
  loader.id = 'app-loader';
  loader.className = 'spinner-overlay';
  loader.innerHTML = `
    <div class="spinner-container">
      <div class="spinner"></div>
      <div class="spinner-text">${message}</div>
    </div>
  `;
  document.body.appendChild(loader);
  return loader;
}

function hideLoader() {
  const loader = document.getElementById('app-loader');
  if (loader) {
    loader.style.opacity = '0';
    setTimeout(() => loader.remove(), 200);
  }
}

function showSkeletons(count = 3) {
  const container = document.getElementById('quiz-container');
  if (!container) return;
  
  container.innerHTML = Array(count).fill(0).map(() => `
    <div class="skeleton-card">
      <div class="skeleton skeleton-title"></div>
      <div class="skeleton skeleton-image"></div>
      <div class="skeleton skeleton-option"></div>
      <div class="skeleton skeleton-option"></div>
      <div class="skeleton skeleton-option"></div>
      <div class="skeleton skeleton-option"></div>
    </div>
  `).join('');
}

// ==================== AUTO-SAVE ====================
const AutoSave = {
  indicator: null,
  
  init() {
    if (!this.indicator) {
      this.indicator = document.createElement('div');
      this.indicator.className = 'autosave-indicator';
      this.indicator.innerHTML = `
        <svg class="autosave-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/>
          <polyline points="17 21 17 13 7 13 7 21"/>
          <polyline points="7 3 7 8 15 8"/>
        </svg>
        <span class="autosave-text">Saved</span>
      `;
      document.body.appendChild(this.indicator);
    }
  },

  show(status = 'saved', message = 'Saved') {
    this.init();
    this.indicator.className = `autosave-indicator show ${status}`;
    const textEl = this.indicator.querySelector('.autosave-text');
    if (textEl) textEl.textContent = message;
    
    const icon = this.indicator.querySelector('.autosave-icon');
    if (icon) icon.classList.toggle('spinning', status === 'saving');

    if (status !== 'saving') {
      setTimeout(() => this.indicator.classList.remove('show'), 2000);
    }
  }
};

function scheduleAutoSave() {
  if (autoSaveTimeout) clearTimeout(autoSaveTimeout);
  AutoSave.show('saving', 'Saving...');

  autoSaveTimeout = setTimeout(() => {
    try {
      sessionStorage.setItem('quiz_answers_draft', JSON.stringify(answers));
      sessionStorage.setItem('quiz_answers_timestamp', Date.now().toString());
      AutoSave.show('saved', 'Auto-saved');
    } catch (err) {
      console.error('Auto-save failed:', err);
      AutoSave.show('error', 'Save failed');
    }
  }, 1000);
}

function loadSavedAnswers() {
  try {
    const saved = sessionStorage.getItem('quiz_answers_draft');
    if (saved) {
      const savedAnswers = JSON.parse(saved);
      const timestamp = sessionStorage.getItem('quiz_answers_timestamp');
      
      if (timestamp) {
        const minutesAgo = Math.floor((Date.now() - parseInt(timestamp)) / 60000);
        
        if (minutesAgo < 60) {
          Toast?.info(
            `Restored ${Object.keys(savedAnswers).length} saved answers from ${minutesAgo} minutes ago`,
            'Progress Restored'
          );
          return savedAnswers;
        }
      }
    }
  } catch (err) {
    console.error('Failed to load saved answers:', err);
  }
  return {};
}

// ==================== UTILITIES ====================
function shuffleArray(arr) {
  return arr
    .map(v => ({ v, sort: Math.random() }))
    .sort((a, b) => a.sort - b.sort)
    .map(({ v }) => v);
}

// ==================== LOAD QUESTIONS ====================
async function loadQuestionsFromServer() {
  try {
    // Check if already submitted
    if (sessionStorage.getItem("quizSubmitted") === "true") {
      document.body.innerHTML = `
        <div style="text-align: center; padding: 60px 20px;">
          <h2>Quiz Already Submitted</h2>
          <p style="color: var(--muted-text); margin-top: 12px;">
            Check/Wait for results.
          </p>
        </div>
      `;
      return;
    }

    // Show loading skeletons
    showSkeletons(5);

    // Get token from sessionStorage or URL
    let token = sessionStorage.getItem("token");
    if (!token) {
      const urlParams = new URLSearchParams(window.location.search);
      token = urlParams.get("token");
      if (token) sessionStorage.setItem("token", token);
    }

    if (!token) {
      throw new Error("No token found. Please access quiz through provided link.");
    }

    console.log("Fetching questions with token:", token);

    // Fetch questions from server
    const res = await fetch(`/.netlify/functions/getQuestions?token=${token}`);
    
    if (!res.ok) {
      const errorText = await res.text();
      console.error("Server response:", errorText);
      throw new Error(`Failed to fetch questions: ${res.status}`);
    }

    const data = await res.json();
    console.log("Received data:", data);

    // Check if we got questions
    if (!data.questions || data.questions.length === 0) {
      throw new Error("No questions available for this quiz.");
    }

    quizData = shuffleArray(data.questions);

    // Load saved answers if any
    const savedAnswers = loadSavedAnswers();
    if (Object.keys(savedAnswers).length > 0) {
      answers = savedAnswers;
    }

    // Update instructions if provided
    if (data.instructions) {
      const instrContainer = document.querySelector('.instructions-card');
      if (instrContainer) {
        instrContainer.innerHTML = '<strong>📋 Instructions:</strong> ' + data.instructions;
      }
    }

    // Render questions
    renderAllQuestions();
    
    if (window.Toast) {
      Toast.success(`Loaded ${quizData.length} questions`, 'Ready');
    }

  } catch (err) {
    console.error('Load error:', err);
    
    if (window.Toast) {
      Toast.error('Failed to load quiz: ' + err.message, 'Error');
    }
    
    const container = document.getElementById('quiz-container');
    if (container) {
      container.innerHTML = `
        <div style="text-align: center; padding: 40px 20px;">
          <p style="font-size: 1.2rem; color: var(--danger);">Failed to load quiz</p>
          <p style="color: var(--muted-text); margin: 10px 0;">${err.message}</p>
          <p style="color: var(--muted-text); font-size: 0.9rem; margin: 20px 0;">
            Make sure you're using a valid quiz link.
          </p>
          <button onclick="location.reload()" class="btn btn-primary" style="margin-top: 20px;">
            Retry
          </button>
        </div>
      `;
    }
  }
}

// ==================== RENDER ====================
function renderAllQuestions() {
  const container = document.getElementById("quiz-container");
  if (!container) return;
  
  container.innerHTML = "";
  container.classList.add('page-transition');

  quizData.forEach((q, index) => {
    const qCard = document.createElement("div");
    qCard.className = "question-card";
    qCard.dataset.questionId = q.id;

    // Track question view
    if (window.trackQuestionView) {
    window.trackQuestionView(q.id);
  }

    // Badge
    const badge = document.createElement("span");
    badge.className = "question-badge unanswered";
    badge.dataset.qid = q.id;
    badge.innerText = "Unanswered";
    qCard.appendChild(badge);

    // Title
    const title = document.createElement("h3");
    title.innerText = `Q${index + 1}. ${q.question}`;
    qCard.appendChild(title);

    // Image
    if (q.image) {
      const img = document.createElement("img");
      img.src = q.image;
      img.alt = `Image for Q${index + 1}`;
      img.className = "question-image";
      img.loading = "lazy";
      qCard.appendChild(img);
    }
    // Options - UPDATED to support option images
    const shuffledOptions = shuffleArray(
   q.options.map((opt, i) => ({ 
    text: opt.text || opt, 
    image: opt.image || '',
    originalIndex: i 
   }
  ))
  );

    const optionsDiv = document.createElement("div");
    optionsDiv.className = "options-list";

    shuffledOptions.forEach(optObj => {
    const label = document.createElement("label");
    label.className = "option-label";
    label.style.flexDirection = "column";
    label.style.alignItems = "flex-start";

    const radioContainer = document.createElement("div");
    radioContainer.style.display = "flex";
    radioContainer.style.alignItems = "center";
    radioContainer.style.gap = "10px";
    radioContainer.style.width = "100%";

    const input = document.createElement("input");
    input.type = "radio";
    input.name = q.id;
    input.value = optObj.originalIndex;
  
    if (answers[q.id] === optObj.originalIndex) {
      input.checked = true;
    }

    input.onclick = () => {
      answers[q.id] = optObj.originalIndex;
      updateProgress();
      markAnswered(q.id);
      scheduleAutoSave();
      // Track answer for anti-cheat
      if (window.trackQuestionAnswer) {
     window.trackQuestionAnswer(q.id, optObj.originalIndex);
    }
  };

    const span = document.createElement("span");
    span.innerText = optObj.text;
    span.style.flex = "1";

    radioContainer.appendChild(input);
    radioContainer.appendChild(span);
    label.appendChild(radioContainer);

    // Add image if present
    if (optObj.image && optObj.image.trim()) {
      const optImg = document.createElement("img");
      optImg.src = optObj.image;
      optImg.alt = "Option image";
      optImg.style.maxWidth = "100%";
      optImg.style.maxHeight = "200px";
      optImg.style.marginTop = "10px";
      optImg.style.borderRadius = "var(--radius-sm)";
      optImg.style.border = "1px solid rgba(138, 43, 226, 0.2)";
      optImg.loading = "lazy";
      label.appendChild(optImg);
    }

    optionsDiv.appendChild(label);
  });

    qCard.appendChild(optionsDiv);
    container.appendChild(qCard);
  });

  updateProgress();
  Object.keys(answers).forEach(qid => markAnswered(qid));
}

// ==================== PROGRESS ====================
function updateProgress() {
  const answered = Object.keys(answers).length;
  const progressEl = document.getElementById("progress");
  if (progressEl) {
    progressEl.innerText = `Answered ${answered} / ${quizData.length}`;
  }
}

function markAnswered(qid) {
  const badge = document.querySelector(`.question-badge[data-qid="${qid}"]`);
  if (!badge) return;
  badge.classList.remove("unanswered");
  badge.classList.add("answered");
  badge.innerText = "Answered";
}

// ==================== MODAL ====================
function openConfirmModal() {
  const unanswered = quizData.length - Object.keys(answers).length;
  
  if (unanswered > 0) {
    Toast?.warning(
      `You have ${unanswered} unanswered question(s). You can still submit.`,
      'Incomplete Quiz'
    );
  }

  const modal = document.getElementById("confirm-modal");
  if (modal) {
    modal.classList.remove("modal-hidden");
    modal.classList.add("modal-visible");
  }
}

function closeConfirmModal() {
  const modal = document.getElementById("confirm-modal");
  if (modal) {
    modal.classList.remove("modal-visible");
    modal.classList.add("modal-hidden");
  }
}

// ==================== SUBMIT ====================
async function submitQuiz(auto = false) {
  if (submitted) return;
  
  submitted = true;
  const loader = showLoader('Submitting your quiz...');

  // Disable all inputs
  document.querySelectorAll("input, button").forEach(el => el.disabled = true);

  const token = sessionStorage.getItem("token");
  const antiCheatLog = window.getAntiCheatLog ? window.getAntiCheatLog() : {};

  const payload = {
    token: token,
    answers: answers,
    antiCheatLog: antiCheatLog,
    autoSubmitted: auto
  };

  try {
    const res = await fetch("/.netlify/functions/submitQuiz", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (res.status === 403) {
      hideLoader();
      Toast?.error('This quiz has already been submitted.', 'Already Submitted');
      return;
    }

    if (!res.ok) {
      throw new Error(`Server responded with ${res.status}`);
    }

    const data = await res.json();
    
    if (data.success) {
      // Set session storage
      sessionStorage.setItem("quizSubmitted", "true");
      sessionStorage.setItem("answersSnapshot", JSON.stringify(answers));
      
      // Clear auto-save data
      sessionStorage.removeItem('quiz_answers_draft');
      sessionStorage.removeItem('quiz_answers_timestamp');
      
      hideLoader();
      Toast?.success('Quiz submitted successfully!', 'Submission Complete');
      
      // Redirect
      setTimeout(() => {
        window.location.href = "./submitted.html";
      }, 500);
    } else {
      throw new Error('Submission failed');
    }
    
  } catch (err) {
    console.error('Submit error:', err);
    hideLoader();
    
    Toast?.error(
      'Failed to submit. Please check your connection and try again.',
      'Submission Failed'
    );
    
    // Re-enable inputs on error
    document.querySelectorAll("input, button").forEach(el => el.disabled = false);
    submitted = false;
  }
}

// ==================== INITIALIZATION ====================
function initializeQuiz() {
  loadQuestionsFromServer();
  wireFloatingControls();
  setupModalHandlers();
  AutoSave.init();

  window.addEventListener('beforeunload', (e) => {
    if (!submitted && Object.keys(answers).length > 0) {
      e.preventDefault();
      e.returnValue = 'You have unsaved progress. Are you sure you want to leave?';
      return e.returnValue;
    }
  });
}

function setupModalHandlers() {
  const cancelBtn = document.getElementById("modal-cancel");
  const confirmBtn = document.getElementById("modal-confirm");
  const backdrop = document.getElementById("modal-backdrop");

  if (cancelBtn) cancelBtn.onclick = closeConfirmModal;
  if (backdrop) backdrop.onclick = closeConfirmModal;
  if (confirmBtn) confirmBtn.onclick = async () => {
    closeConfirmModal();
    await submitQuiz(false);
  };
}

function wireFloatingControls() {
  const floatTimer = document.getElementById("floating-timer");
  const floatSubmit = document.getElementById("floating-submit");
  const originalSubmit = document.getElementById("original-submit");

  // Sync timer
  setInterval(() => {
    const mainTimer = document.getElementById("timer");
    if (mainTimer && floatTimer) {
      floatTimer.innerText = mainTimer.innerText;
    }
  }, 400);

  if (floatSubmit) {
    floatSubmit.addEventListener("click", openConfirmModal);
  }

  if (originalSubmit) {
    originalSubmit.addEventListener("click", (e) => {
      e.preventDefault();
      openConfirmModal();
    });
  }
}

// ==================== START ====================
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeQuiz);
} else {
  initializeQuiz();
}

// Export for timer.js
window.submitQuiz = submitQuiz;
