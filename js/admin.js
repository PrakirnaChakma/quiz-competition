// Admin Dashboard JavaScript
// Uses sessionStorage for security
// ==================== ADMIN SESSION MANAGEMENT ====================
const Admin = {
  get token() { return sessionStorage.getItem('adminToken'); },
  get expiresAt() { return sessionStorage.getItem('adminExpiresAt'); },
  
  async checkSession() {
    if (!this.token || !this.expiresAt) return false;
    if (Date.now() > parseInt(this.expiresAt)) {
      this.clearSession();
      return false;
    }
    
    try {
      const response = await fetch('/.netlify/functions/adminAuth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', token: this.token })
      });
      return response.ok;
    } catch (error) {
      console.error('Session check error:', error);
      return false;
    }
  },
  
  setSession(token, expiresAt) {
    sessionStorage.setItem('adminToken', token);
    sessionStorage.setItem('adminExpiresAt', expiresAt);
  },
  
  clearSession() {
    sessionStorage.removeItem('adminToken');
    sessionStorage.removeItem('adminExpiresAt');
  }
};

// ==================== UI UTILITIES ====================
function showMessage(elementId, message, isError = true) {
  const element = document.getElementById(elementId);
  if (!element) return;
  
  element.textContent = message;
  element.style.display = 'block';
  element.className = isError ? 'error-message' : 'success-message';
  setTimeout(() => element.style.display = 'none', 5000);
}

function showSection(sectionId) {
  document.querySelectorAll('.admin-section').forEach(s => {
    s.style.display = 'none';
    s.classList.remove('active');
  });
  
  const section = document.getElementById(sectionId);
  if (section) {
    section.style.display = 'block';
    section.classList.add('active');
  }
  
  document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
  const tab = document.querySelector(`.admin-tab[data-tab="${sectionId.replace('Section', '')}"]`);
  if (tab) tab.classList.add('active');
}

function checkPasswordStrength(password) {
  const bar = document.getElementById('passwordStrengthBar');
  if (!bar) return;
  
  let score = 0;
  
  if (password.length >= 6) score++;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  
  const widths = [0, 33, 66, 85, 100];
  const classes = ['', 'strength-weak', 'strength-fair', 'strength-good', 'strength-strong'];
  
  bar.style.width = widths[Math.min(score, 4)] + '%';
  bar.className = 'password-strength-bar ' + (classes[Math.min(score, 4)] || '');
}

// ==================== DASHBOARD ====================
let currentEventId = null;
let currentQuestionId = null;

async function loadDashboardStats() {
  try {
    const response = await fetch('/.netlify/functions/adminStats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: Admin.token })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      const stats = data.stats;
      document.getElementById('dashboardContent').innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 15px; margin-bottom: 30px;">
          ${createStatCard(stats.total.events, 'Events', '#8a2be2')}
          ${createStatCard(stats.total.questions, 'Questions', '#4caf50')}
          ${createStatCard(stats.total.participants, 'Participants', '#2196f3')}
          ${createStatCard(stats.total.submissions, 'Submissions', '#ff9800')}
        </div>
        
        <div style="background: rgba(255, 255, 255, 0.02); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(255, 255, 255, 0.05);">
          <h3 style="margin-top: 0;">Recent Events</h3>
          <div id="eventsList" style="margin-top: 15px;">
            ${stats.events.map(event => createEventCard(event)).join('')}
          </div>
        </div>
      `;
    }
  } catch (error) {
    console.error('Dashboard stats error:', error);
  }
}

function createStatCard(value, label, color) {
  return `
    <div style="padding: 20px; background: ${color}1A; border-radius: var(--radius-md); border: 1px solid ${color}33;">
      <div style="font-size: 2rem; font-weight: 700; color: ${color};">${value}</div>
      <div style="font-size: 0.9rem; color: var(--muted-text);">${label}</div>
    </div>
  `;
}

function createEventCard(event) {
  const statusColor = event.isActive ? '#4caf50' : '#ff9800';
  return `
    <div style="padding: 12px; background: rgba(255, 255, 255, 0.03); border-radius: var(--radius-sm); margin-bottom: 10px;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <div>
          <strong>${event.name}</strong>
          <div style="font-size: 0.85rem; color: var(--muted-text);">Created: ${new Date(event.createdAt).toLocaleDateString()}</div>
        </div>
        <span style="padding: 4px 8px; background: ${statusColor}33; color: ${statusColor}; border-radius: 12px; font-size: 0.75rem;">
          ${event.isActive ? 'Active' : 'Inactive'}
        </span>
      </div>
    </div>
  `;
}

function showDashboard() {
  showSection('dashboardSection');
  loadDashboardStats();
}

// ==================== EVENT MANAGEMENT ====================
async function loadEventManagement() {
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvents', token: Admin.token })
    });
    
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error);
    
    renderEventManagement(data.events);
  } catch (error) {
    showMessage('errorMessage', 'Error loading events: ' + error.message);
  }
}

function renderEventManagement(events) {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
      <h3 style="margin: 0;">Event Management</h3>
      <button class="admin-btn" onclick="showCreateEventForm()">+ Create Event</button>
    </div>
    <div id="eventsContainer">
      ${events.length === 0 ? 
        '<div style="text-align: center; padding: 40px;">No events found. Create your first event!</div>' : 
        events.map(renderEventItem).join('')}
    </div>
    <div style="margin-top: 20px; text-align: center;">
      <button class="admin-btn admin-btn-secondary" onclick="showDashboard()">← Back to Dashboard</button>
    </div>
  `;
}

function renderEventItem(event) {
  return `
    <div class="event-card">
      <div style="display: flex; justify-content: space-between; align-items: flex-start;">
        <div style="flex: 1;">
          <h4 style="margin: 0 0 8px;">${event.name}</h4>
          <div class="event-badges">
            <span class="event-badge ${event.isActive ? 'badge-active' : 'badge-inactive'}">
              ${event.isActive ? 'Active' : 'Inactive'}
            </span>
            <span class="event-badge ${event.resultVisible ? 'badge-results-visible' : 'badge-results-hidden'}">
              Results: ${event.resultVisible ? 'Visible' : 'Hidden'}
            </span>
          </div>
          <div style="margin-top: 10px; font-size: 0.9rem; color: var(--muted-text);">
            Duration: ${event.duration}min | Max Participants: ${event.maxParticipants} | Created: ${new Date(event.createdAt).toLocaleDateString()}
          </div>
        </div>
        <div style="display: flex; gap: 8px; margin-left: 15px; flex-wrap: wrap;">
          <button class="admin-btn admin-btn-success" onclick="manageEventQuestions('${event.id}')">Questions</button>
          <button class="admin-btn admin-btn-info" onclick="manageEventParticipants('${event.id}')">Participants</button>
          <button class="admin-btn admin-btn-warning" onclick="viewEventResults('${event.id}')">Results</button>
          <button class="admin-btn" onclick="editEvent('${event.id}')">Edit</button>
          <button class="admin-btn admin-btn-danger" onclick="deleteEvent('${event.id}')">Delete</button>
        </div>
      </div>
    </div>
  `;
}

// EVENT CREATE/EDIT FUNCTIONS
function showCreateEventForm(eventId = null) {
  const isEdit = !!eventId;
  currentEventId = eventId;
  
  if (isEdit) {
    fetchEventDataForEdit(eventId);
    return;
  }
  
  // For NEW events, eventData is null/empty
  const eventData = null;
  
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="loadEventManagement()">← Back</button>
        <h3 style="margin: 0;">Create New Event</h3>
      </div>
    </div>
    
    <form id="eventForm" class="admin-form">
      <input type="text" class="admin-input" id="eventName" placeholder="Event Name" required>
      <textarea class="admin-input" id="eventDescription" placeholder="Description (optional)"></textarea>
      <input type="text" class="admin-input" id="eventInstructions" placeholder="Instructions (shown to participants)">
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
        <input type="number" class="admin-input" id="eventDuration" placeholder="Duration (minutes)" min="1" required>
        <input type="number" class="admin-input" id="eventMaxParticipants" placeholder="Max Participants" min="1" required>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
        <input type="datetime-local" class="admin-input" id="eventStartDate" placeholder="Start Date (optional)">
        <input type="datetime-local" class="admin-input" id="eventEndDate" placeholder="End Date (optional)">
      </div>
      
      <div style="display: flex; gap: 15px; align-items: center;">
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
          <input type="checkbox" id="eventIsActive">
          <span>Active (participants can join)</span>
        </label>
        
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
          <input type="checkbox" id="eventResultVisible">
          <span>Results visible immediately</span>
        </label>
      </div>

      <!-- Welcome Screen Settings -->
      <div style="margin: 20px 0; padding: 15px; background: rgba(138, 43, 226, 0.05); border-radius: var(--radius-md); border: 1px solid rgba(138, 43, 226, 0.2);">
        <h4 style="margin-top: 0; color: var(--accent-light);">🎯 Quiz Start Screen</h4>
        <p style="color: var(--muted-text); font-size: 0.9rem; margin-bottom: 15px;">
          Customize what participants see before starting the quiz
        </p>
        
        <input type="text" class="admin-input" id="eventWelcomeImage" 
               placeholder="Welcome screen image URL (optional)">
        
        <textarea class="admin-input" id="eventWelcomeMessage" 
                  placeholder="Welcome message/instructions (optional)" 
                  rows="4"></textarea>
      </div>
      
      <!-- Results Hidden Message -->
      <div style="margin: 20px 0; padding: 15px; background: rgba(255, 152, 0, 0.05); border-radius: var(--radius-md); border: 1px solid rgba(255, 152, 0, 0.2);">
        <h4 style="margin-top: 0; color: #ff9800;">📋 Results Hidden Message</h4>
        <p style="color: var(--muted-text); font-size: 0.9rem; margin-bottom: 15px;">
          Message shown when results are not immediately visible
        </p>
        
        <input type="text" class="admin-input" id="eventResultsHiddenImage" 
               placeholder="Results hidden screen image URL (optional)">
        
        <textarea class="admin-input" id="eventResultsHiddenMessage" 
                  placeholder="Message to show when results are hidden (optional)" 
                  rows="4">Results are not yet visible. Please check back later or contact the administrator.</textarea>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn" id="submitEventBtn">Create Event</button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="loadEventManagement()">Cancel</button>
      </div>
    </form>
  `;
  
  document.getElementById('eventForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveEvent(false);
  });
}

async function fetchEventDataForEdit(eventId) {
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvent', token: Admin.token, eventId })
    });
    
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error);
    
    showEventFormWithData(data.event);
  } catch (error) {
    showMessage('errorMessage', 'Error loading event: ' + error.message);
  }
}

function showEventFormWithData(event) {
  const formatDateForInput = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toISOString().slice(0, 16);
  };
  
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="loadEventManagement()">← Back</button>
        <h3 style="margin: 0;">Edit Event: ${event.name}</h3>
      </div>
    </div>
    
    <form id="eventForm" class="admin-form">
      <input type="hidden" id="eventId" value="${event.id}">
      <input type="text" class="admin-input" id="eventName" value="${event.name || ''}" placeholder="Event Name" required>
      <textarea class="admin-input" id="eventDescription" placeholder="Description (optional)">${event.description || ''}</textarea>
      <input type="text" class="admin-input" id="eventInstructions" value="${event.instructions || ''}" placeholder="Instructions (shown to participants)">
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
        <input type="number" class="admin-input" id="eventDuration" value="${event.duration || 30}" placeholder="Duration (minutes)" min="1" required>
        <input type="number" class="admin-input" id="eventMaxParticipants" value="${event.maxParticipants || 100}" placeholder="Max Participants" min="1" required>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
        <input type="datetime-local" class="admin-input" id="eventStartDate" value="${formatDateForInput(event.startDate)}" placeholder="Start Date (optional)">
        <input type="datetime-local" class="admin-input" id="eventEndDate" value="${formatDateForInput(event.endDate)}" placeholder="End Date (optional)">
      </div>
      
      <div style="display: flex; gap: 15px; align-items: center;">
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
          <input type="checkbox" id="eventIsActive" ${event.isActive ? 'checked' : ''}>
          <span>Active (participants can join)</span>
        </label>
        
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
          <input type="checkbox" id="eventResultVisible" ${event.resultVisible ? 'checked' : ''}>
          <span>Results visible immediately</span>
        </label>
      </div>

      <!-- Welcome Screen Settings -->
      <div style="margin: 20px 0; padding: 15px; background: rgba(138, 43, 226, 0.05); border-radius: var(--radius-md); border: 1px solid rgba(138, 43, 226, 0.2);">
        <h4 style="margin-top: 0; color: var(--accent-light);">🎯 Quiz Start Screen</h4>
        <p style="color: var(--muted-text); font-size: 0.9rem; margin-bottom: 15px;">
          Customize what participants see before starting the quiz
        </p>
        
        <input type="text" class="admin-input" id="eventWelcomeImage" 
               value="${event.welcomeImage || ''}" 
               placeholder="Welcome screen image URL (optional)">
        
        <textarea class="admin-input" id="eventWelcomeMessage" 
                  placeholder="Welcome message/instructions (optional)" 
                  rows="4">${event.welcomeMessage || ''}</textarea>
      </div>
      
      <!-- Results Hidden Message -->
      <div style="margin: 20px 0; padding: 15px; background: rgba(255, 152, 0, 0.05); border-radius: var(--radius-md); border: 1px solid rgba(255, 152, 0, 0.2);">
        <h4 style="margin-top: 0; color: #ff9800;">📋 Results Hidden Message</h4>
        <p style="color: var(--muted-text); font-size: 0.9rem; margin-bottom: 15px;">
          Message shown when results are not immediately visible
        </p>
        
        <input type="text" class="admin-input" id="eventResultsHiddenImage" 
               value="${event.resultsHiddenImage || ''}" 
               placeholder="Results hidden screen image URL (optional)">
        
        <textarea class="admin-input" id="eventResultsHiddenMessage" 
                  placeholder="Message to show when results are hidden (optional)" 
                  rows="4">${event.resultsHiddenMessage || 'Results are not yet visible. Please check back later or contact the administrator.'}</textarea>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn" id="submitEventBtn">Update Event</button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="loadEventManagement()">Cancel</button>
      </div>
    </form>
  `;
  
  document.getElementById('eventForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveEvent(true);
  });
}

async function saveEvent(isEdit = false) {
  const btn = document.getElementById('submitEventBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = isEdit ? 'Updating...' : 'Creating...';
    
    const eventData = {
     name: document.getElementById('eventName').value,
      description: document.getElementById('eventDescription').value || '',
      instructions: document.getElementById('eventInstructions').value || '',
      duration: parseInt(document.getElementById('eventDuration').value),
      maxParticipants: parseInt(document.getElementById('eventMaxParticipants').value),
      startDate: document.getElementById('eventStartDate').value || null,
      endDate: document.getElementById('eventEndDate').value || null,
      isActive: document.getElementById('eventIsActive').checked,
      resultVisible: document.getElementById('eventResultVisible').checked,
      welcomeImage: document.getElementById('eventWelcomeImage')?.value || '',
      welcomeMessage: document.getElementById('eventWelcomeMessage')?.value || '',
      resultsHiddenImage: document.getElementById('eventResultsHiddenImage')?.value || '',
      resultsHiddenMessage: document.getElementById('eventResultsHiddenMessage')?.value || 'Results are not yet visible. Please check back later or contact the administrator.'
    };
    
    const action = isEdit ? 'updateEvent' : 'createEvent';
    const eventId = isEdit ? document.getElementById('eventId').value : null;
    
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action, 
        token: Admin.token, 
        eventData,
        eventId: isEdit ? eventId : undefined
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      Toast?.success(isEdit ? 'Event updated!' : 'Event created!', 'Success');
      loadEventManagement();
    } else {
      showMessage('errorMessage', data.error || 'Failed to save event');
      btn.disabled = false;
      btn.textContent = originalText;
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function editEvent(eventId) {
  showCreateEventForm(eventId);
}

async function deleteEvent(eventId) {
  console.log("Attempting to delete event:", eventId);
  
  if (!eventId) {
    Toast?.error('No event ID provided', 'Error');
    return;
  }
  
  if (!confirm('⚠️ Delete this event?\n\nThis will also delete:\n• All questions\n• All participants\n• All submissions\n\nThis action cannot be undone!')) {
    return;
  }
  
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'deleteEvent', 
        token: Admin.token, 
        eventId: eventId
      })
    });
    
    console.log('Delete response status:', response.status);
    
    const data = await response.json();
    console.log('Delete response data:', data);
    
    if (response.ok && data.success) {
      Toast?.success('Event and all related data deleted!', 'Success');
      loadEventManagement();
    } else {
      showMessage('errorMessage', data.error || 'Failed to delete event');
    }
  } catch (error) {
    console.error('Delete error:', error);
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

// ==================== QUESTION MANAGEMENT ====================
async function manageEventQuestions(eventId) {
  currentEventId = eventId;
  
  try {
    const [eventRes, questionsRes] = await Promise.all([
      fetch('/.netlify/functions/adminEvents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'getEvent', token: Admin.token, eventId })
      }),
      fetch('/.netlify/functions/adminQuestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'getQuestions', token: Admin.token, eventId })
      })
    ]);
    
    const eventData = await eventRes.json();
    const questionsData = await questionsRes.json();
    
    if (!eventRes.ok || !questionsRes.ok) throw new Error('Failed to load data');
    
    renderQuestionManagement(eventData.event, questionsData.questions);
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

function renderQuestionManagement(event, questions) {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="loadEventManagement()">← Back to Events</button>
        <h3 style="margin: 0;">Questions: ${event.name}</h3>
      </div>
      <div style="color: var(--muted-text);">${questions.length} questions | Event ID: ${event.id}</div>
    </div>
    
    <div style="display: flex; gap: 10px; margin-bottom: 20px; flex-wrap: wrap;">
      <button class="admin-btn" onclick="showCreateQuestionForm('${event.id}')">+ Add Question</button>
      <button class="admin-btn admin-btn-warning" onclick="showBulkImportForm('${event.id}')">📥 Bulk Import</button>
      <button class="admin-btn admin-btn-info" onclick="exportQuestions('${event.id}')">📤 Export</button>
    </div>
    
    <div id="questionsContainer">
      ${questions.length === 0 ? 
        '<div style="text-align: center; padding: 40px; color: var(--muted-text);">No questions found. Add your first question!</div>' : 
        questions.map((q, i) => renderQuestionItem(q, i)).join('')}
    </div>
  `;
}

function renderQuestionItem(q, index) {
  return `
    <div class="question-card" style="margin-bottom: 15px;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start;">
        <div style="flex: 1;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
            <h4 style="margin: 0;">Q${index + 1}. ${q.text.substring(0, 100)}${q.text.length > 100 ? '...' : ''}</h4>
            <div style="display: flex; gap: 10px; font-size: 0.8rem;">
              <span style="background: rgba(138, 43, 226, 0.1); color: var(--accent); padding: 4px 8px; border-radius: 12px;">
                📊 Order: ${q.order || 0}
              </span>
              <span style="background: rgba(76, 175, 80, 0.1); color: var(--success); padding: 4px 8px; border-radius: 12px;">
                ⭐ Marks: ${q.marks || 1}
              </span>
            </div>
          </div>
          
          ${q.image ? `
            <div style="margin: 10px 0;">
              <div style="font-size: 0.85rem; color: var(--muted-text); margin-bottom: 5px;">Question Image:</div>
              <img src="${q.image}" style="max-width: 300px; max-height: 200px; border-radius: var(--radius-sm); border: 1px solid rgba(138, 43, 226, 0.2);">
            </div>
          ` : ''}
          
          <div style="margin: 15px 0;">
            <div style="font-size: 0.85rem; color: var(--muted-text); margin-bottom: 8px;">Options:</div>
            ${q.options.map((opt, i) => `
              <div style="padding: 10px 12px; background: ${opt.correct ? 'rgba(76, 175, 80, 0.1)' : 'rgba(255,255,255,0.03)'}; 
                   border-radius: 6px; margin: 8px 0; border-left: 3px solid ${opt.correct ? '#4caf50' : 'rgba(255,255,255,0.1)'};">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;">
                  <div style="flex: 1;">
                    ${opt.correct ? '✅ ' : '○ '}${opt.text}
                    ${opt.image ? `
                      <div style="margin-top: 8px;">
                        <img src="${opt.image}" style="max-width: 150px; max-height: 100px; border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.1);">
                      </div>
                    ` : ''}
                  </div>
                  ${opt.correct ? '<span style="color: #4caf50; font-weight: 600;">✓ Correct</span>' : ''}
                </div>
              </div>
            `).join('')}
          </div>
          
          <div style="font-size: 0.8rem; color: var(--muted-text); display: flex; gap: 15px;">
            <span>Category: ${q.category || 'Uncategorized'}</span>
            <span>|</span>
            <span>Difficulty: ${q.difficulty || 'medium'}</span>
          </div>
        </div>
        <div style="display: flex; gap: 8px; margin-left: 15px; flex-direction: column;">
          <button class="admin-btn" onclick="editEventQuestion('${q.id}')">Edit</button>
          <button class="admin-btn admin-btn-danger" onclick="deleteEventQuestion('${q.id}')">Delete</button>
        </div>
      </div>
    </div>
  `;
}

function showQuestionFormWithData(question) {
  const correctIndex = question.options.findIndex(opt => opt.correct);
  
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="manageEventQuestions('${question.eventId}')">← Back to Questions</button>
        <h3 style="margin: 0;">Edit Question</h3>
      </div>
    </div>
    
    <form id="questionForm" class="admin-form">
      <input type="hidden" id="questionEventId" value="${question.eventId}">
      <input type="hidden" id="questionId" value="${question.id}">
      
      <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 15px;">
        <input type="text" class="admin-input" id="questionCategory" value="${question.category || ''}" placeholder="Category" required>
        <select class="admin-input" id="questionDifficulty">
          <option value="easy" ${question.difficulty === 'easy' ? 'selected' : ''}>Easy</option>
          <option value="medium" ${!question.difficulty || question.difficulty === 'medium' ? 'selected' : ''}>Medium</option>
          <option value="hard" ${question.difficulty === 'hard' ? 'selected' : ''}>Hard</option>
        </select>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
        <input type="number" class="admin-input" id="questionOrder" value="${question.order || 0}" placeholder="Order">
        <input type="number" class="admin-input" id="questionMarks" value="${question.marks || 1}" placeholder="Marks" min="1">
      </div>
      
      <textarea class="admin-input" id="questionText" placeholder="Question text..." rows="3" required>${question.text || ''}</textarea>
      <input type="text" class="admin-input" id="questionImage" value="${question.image || ''}" placeholder="Image URL">
      
      <div style="margin: 20px 0; padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
        <h4 style="margin-top: 0;">Options</h4>
        <p style="color: var(--muted-text); font-size: 0.9rem; margin-bottom: 15px;">
          Mark one option as correct. You can add images to options.
        </p>
        
        <div id="optionsContainer">
          ${question.options.map((opt, i) => `
            <div class="option-container" data-index="${i}" style="margin-bottom: 15px; padding: 15px; background: rgba(255,255,255,0.02); border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.05);">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                  <span style="font-weight: 500; color: var(--accent-light);">Option ${i+1}</span>
                  <label style="display: flex; align-items: center; gap: 5px; font-size: 0.9rem;">
                    <input type="radio" name="correctOption" value="${i}" ${opt.correct ? 'checked' : ''}>
                    Correct Answer
                  </label>
                </div>
                ${i >= 2 ? `<button type="button" class="btn btn-ghost" onclick="removeOption(this)" style="font-size: 0.8rem; padding: 4px 8px;">Remove</button>` : ''}
              </div>
              
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
                <input type="text" class="admin-input option-text-input" data-index="${i}" value="${opt.text}" placeholder="Option text..." required>
                <input type="text" class="admin-input option-image-input" data-index="${i}" value="${opt.image || ''}" placeholder="Option Image URL (optional)">
              </div>
              
              ${opt.image ? `
                <div id="optionImagePreview${i}" class="option-image-preview" style="margin-top: 10px;">
                  <div style="font-size: 0.8rem; color: var(--muted-text); margin-bottom: 5px;">Image Preview:</div>
                  <img src="${opt.image}" style="max-width: 200px; max-height: 150px; border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.1);">
                </div>
              ` : `
                <div id="optionImagePreview${i}" class="option-image-preview" style="display: none; margin-top: 10px;">
                  <div style="font-size: 0.8rem; color: var(--muted-text); margin-bottom: 5px;">Image Preview:</div>
                  <img src="" style="max-width: 200px; max-height: 150px; border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.1);">
                </div>
              `}
            </div>
          `).join('')}
        </div>
        
        <button type="button" class="admin-btn admin-btn-secondary" onclick="addOption()" style="margin-top: 10px;">+ Add More Options</button>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn" id="submitQuestionBtn">Update Question</button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="manageEventQuestions('${question.eventId}')">Cancel</button>
      </div>
    </form>
  `;
  
  // Add event listeners for image previews
  document.querySelectorAll('.option-image-input').forEach(input => {
    input.addEventListener('input', function() {
      const previewDiv = document.getElementById(`optionImagePreview${this.dataset.index}`);
      const img = previewDiv.querySelector('img');
      if (this.value.trim()) {
        img.src = this.value;
        previewDiv.style.display = 'block';
      } else {
        previewDiv.style.display = 'none';
      }
    });
  });
  
  document.getElementById('questionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveQuestion(true);
  });
}

// QUESTION CREATE/EDIT FUNCTIONS
function showCreateQuestionForm(eventId, questionId = null) {
  const isEdit = !!questionId;
  currentQuestionId = questionId;
  currentEventId = eventId;
  
  if (isEdit) {
    fetchQuestionDataForEdit(questionId);
    return;
  }
  
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="manageEventQuestions('${eventId}')">← Back to Questions</button>
        <h3 style="margin: 0;">${isEdit ? 'Edit Question' : 'Add New Question'}</h3>
      </div>
    </div>
    
    <form id="questionForm" class="admin-form">
      <input type="hidden" id="questionEventId" value="${eventId}">
      
      <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 15px;">
        <div>
          <input type="text" class="admin-input" id="questionCategory" placeholder="Category (e.g., Physics, Math)" required>
        </div>
        <div>
          <select class="admin-input" id="questionDifficulty">
            <option value="easy">Easy</option>
            <option value="medium" selected>Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 10px;">
        <div>
          <input type="number" class="admin-input" id="questionOrder" placeholder="Order" value="0">
          <div style="font-size: 0.8rem; color: var(--muted-text); margin-top: 5px;">Display sequence (lower numbers first)</div>
        </div>
        <div>
          <input type="number" class="admin-input" id="questionMarks" placeholder="Marks" value="1" min="1">
          <div style="font-size: 0.8rem; color: var(--muted-text); margin-top: 5px;">Points for correct answer</div>
        </div>
      </div>
      
      <textarea class="admin-input" id="questionText" placeholder="Question text..." rows="3" required></textarea>
      <input type="text" class="admin-input" id="questionImage" placeholder="Question Image URL (optional)">
      
      <div style="margin: 20px 0; padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
        <h4 style="margin-top: 0;">Options</h4>
        <p style="color: var(--muted-text); font-size: 0.9rem; margin-bottom: 15px;">
          Mark one option as correct. You can add images to options.
        </p>
        
        <div id="optionsContainer">
          ${[0,1,2,3].map(i => `
            <div class="option-container" data-index="${i}" style="margin-bottom: 15px; padding: 15px; background: rgba(255,255,255,0.02); border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.05);">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                  <span style="font-weight: 500; color: var(--accent-light);">Option ${i+1}</span>
                  <label style="display: flex; align-items: center; gap: 5px; font-size: 0.9rem;">
                    <input type="radio" name="correctOption" value="${i}" ${i === 0 ? 'checked' : ''}>
                    Correct Answer
                  </label>
                </div>
                ${i >= 2 ? `<button type="button" class="btn btn-ghost" onclick="removeOption(this)" style="font-size: 0.8rem; padding: 4px 8px;">Remove</button>` : ''}
              </div>
              
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
                <input type="text" class="admin-input option-text-input" data-index="${i}" placeholder="Option text..." required>
                <input type="text" class="admin-input option-image-input" data-index="${i}" placeholder="Option Image URL (optional)">
              </div>
              
              <div id="optionImagePreview${i}" class="option-image-preview" style="display: none; margin-top: 10px;">
                <div style="font-size: 0.8rem; color: var(--muted-text); margin-bottom: 5px;">Image Preview:</div>
                <img src="" style="max-width: 200px; max-height: 150px; border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.1);">
              </div>
            </div>
          `).join('')}
        </div>
        
        <button type="button" class="admin-btn admin-btn-secondary" onclick="addOption()" style="margin-top: 10px;">+ Add More Options</button>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn" id="submitQuestionBtn">${isEdit ? 'Update Question' : 'Save Question'}</button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="manageEventQuestions('${eventId}')">Cancel</button>
      </div>
    </form>
  `;
  
  document.querySelectorAll('.option-image-input').forEach(input => {
    input.addEventListener('input', function() {
      const previewDiv = document.getElementById(`optionImagePreview${this.dataset.index}`);
      const img = previewDiv.querySelector('img');
      if (this.value.trim()) {
        img.src = this.value;
        previewDiv.style.display = 'block';
      } else {
        previewDiv.style.display = 'none';
      }
    });
  });
  
  document.getElementById('questionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveQuestion(isEdit);
  });
}

async function fetchQuestionDataForEdit(questionId) {
  try {
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getQuestion', token: Admin.token, questionId })
    });
    
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error);
    
    showQuestionFormWithData(data.question);
  } catch (error) {
    showMessage('errorMessage', 'Error loading question: ' + error.message);
  }
}

function addOption() {
  const container = document.getElementById('optionsContainer');
  const currentOptions = container.querySelectorAll('.option-container').length;
  
  const optionDiv = document.createElement('div');
  optionDiv.className = 'option-container';
  optionDiv.dataset.index = currentOptions;
  optionDiv.style.marginBottom = '15px';
  optionDiv.style.padding = '15px';
  optionDiv.style.background = 'rgba(255,255,255,0.02)';
  optionDiv.style.borderRadius = 'var(--radius-sm)';
  optionDiv.style.border = '1px solid rgba(255,255,255,0.05)';
  
  optionDiv.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
      <div style="display: flex; align-items: center; gap: 10px;">
        <span style="font-weight: 500; color: var(--accent-light);">Option ${currentOptions + 1}</span>
        <label style="display: flex; align-items: center; gap: 5px; font-size: 0.9rem;">
          <input type="radio" name="correctOption" value="${currentOptions}">
          Correct Answer
        </label>
      </div>
      <button type="button" class="btn btn-ghost" onclick="removeOption(this)" style="font-size: 0.8rem; padding: 4px 8px;">Remove</button>
    </div>
    
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
      <input type="text" class="admin-input option-text-input" data-index="${currentOptions}" placeholder="Option text..." required>
      <input type="text" class="admin-input option-image-input" data-index="${currentOptions}" placeholder="Option Image URL (optional)">
    </div>
    
    <div id="optionImagePreview${currentOptions}" class="option-image-preview" style="display: none; margin-top: 10px;">
      <div style="font-size: 0.8rem; color: var(--muted-text); margin-bottom: 5px;">Image Preview:</div>
      <img src="" style="max-width: 200px; max-height: 150px; border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.1);">
    </div>
  `;
  
  container.appendChild(optionDiv);
  
  const imageInput = optionDiv.querySelector('.option-image-input');
  imageInput.addEventListener('input', function() {
    const previewDiv = document.getElementById(`optionImagePreview${this.dataset.index}`);
    const img = previewDiv.querySelector('img');
    if (this.value.trim()) {
      img.src = this.value;
      previewDiv.style.display = 'block';
    } else {
      previewDiv.style.display = 'none';
    }
  });
}

function removeOption(button) {
  button.closest('div[style*="margin-bottom: 10px"]').remove();
  const options = document.querySelectorAll('.option-input');
  options.forEach((input, index) => {
    input.dataset.index = index;
    const label = input.closest('div').querySelector('span');
    if (label) label.textContent = `Option ${index + 1}`;
    const radio = input.closest('div').querySelector('input[type="radio"]');
    if (radio) radio.value = index;
  });
}

async function saveQuestion(isEdit = false) {
  const btn = document.getElementById('submitQuestionBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = isEdit ? 'Updating...' : 'Saving...';
    
    const optionContainers = document.querySelectorAll('.option-container');
    const options = [];
    
    optionContainers.forEach((container, index) => {
      const textInput = container.querySelector('.option-text-input');
      const imageInput = container.querySelector('.option-image-input');
      
      if (textInput && textInput.value.trim()) {
        options.push({
          text: textInput.value.trim(),
          image: imageInput ? imageInput.value.trim() : '',
          correct: false
        });
      }
    });
    
    if (options.length < 2) {
      throw new Error('At least 2 options are required');
    }
    
    const correctRadio = document.querySelector('input[name="correctOption"]:checked');
    if (!correctRadio) {
      throw new Error('Please select a correct option');
    }
    const correctIndex = parseInt(correctRadio.value);
    options[correctIndex].correct = true;
    
    const questionData = {
      text: document.getElementById('questionText').value,
      options: options,
      category: document.getElementById('questionCategory').value,
      difficulty: document.getElementById('questionDifficulty').value,
      order: parseInt(document.getElementById('questionOrder').value) || 0,
      marks: parseInt(document.getElementById('questionMarks').value) || 1,
      image: document.getElementById('questionImage').value || ''
    };
    
    const eventId = document.getElementById('questionEventId').value;
    const action = isEdit ? 'updateQuestion' : 'createQuestion';
    const questionId = isEdit ? document.getElementById('questionId').value : null;
    
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action, 
        token: Admin.token, 
        questionData,
        eventId: isEdit ? undefined : eventId,
        questionId: isEdit ? questionId : undefined
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      Toast?.success(isEdit ? 'Question updated!' : 'Question created!', 'Success');
      manageEventQuestions(eventId);
    } else {
      showMessage('errorMessage', data.error || 'Failed to save question');
      btn.disabled = false;
      btn.textContent = originalText;
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function editEventQuestion(questionId) {
  currentQuestionId = questionId;
  
  try {
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getQuestion', token: Admin.token, questionId })
    });
    
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error);
    
    showCreateQuestionForm(data.question.eventId, questionId);
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

function showBulkImportForm(eventId) {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="manageEventQuestions('${eventId}')">← Back to Questions</button>
        <h3 style="margin: 0;">Bulk Import Questions</h3>
      </div>
    </div>
    
    <div style="background: rgba(255, 152, 0, 0.1); border: 1px solid rgba(255, 152, 0, 0.3); border-radius: var(--radius-md); padding: 20px; margin-bottom: 20px;">
      <h4 style="margin-top: 0; color: #ff9800;">📋 Import Format</h4>
      <p style="margin: 10px 0; font-size: 0.9rem;">Format: JSON array of question objects. Each question should have:</p>
      <pre style="background: rgba(0,0,0,0.3); padding: 15px; border-radius: var(--radius-sm); overflow: auto; font-size: 0.85rem;">
{
  "text": "Question text here",
  "category": "Physics",
  "difficulty": "medium",
  "marks": 1,
  "options": [
    {"text": "Option 1", "correct": false},
    {"text": "Option 2", "correct": true},
    {"text": "Option 3", "correct": false},
    {"text": "Option 4", "correct": false}
  ]
}</pre>
    </div>
    
    <form id="bulkImportForm" class="admin-form">
      <textarea class="admin-input" id="questionsJson" placeholder="Paste JSON array of questions here..." rows="10" style="font-family: monospace;" required></textarea>
      
      <div style="margin: 15px 0;">
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
          <input type="checkbox" id="clearExisting" checked>
          <span>Clear existing questions before import?</span>
        </label>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn admin-btn-warning" id="importBtn">Import Questions</button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="manageEventQuestions('${eventId}')">Cancel</button>
      </div>
    </form>
  `;
  
  document.getElementById('bulkImportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await bulkImportQuestions(eventId);
  });
}

async function bulkImportQuestions(eventId) {
  const btn = document.getElementById('importBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = 'Importing...';
    
    const jsonText = document.getElementById('questionsJson').value;
    const clearExisting = document.getElementById('clearExisting').checked;
    
    let questions;
    try {
      questions = JSON.parse(jsonText);
    } catch (error) {
      throw new Error('Invalid JSON format: ' + error.message);
    }
    
    if (!Array.isArray(questions)) {
      throw new Error('JSON must be an array of questions');
    }
    
    if (clearExisting) {
      const deleteResponse = await fetch('/.netlify/functions/adminQuestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'getQuestions', 
          token: Admin.token, 
          eventId 
        })
      });
      
      const deleteData = await deleteResponse.json();
      if (deleteResponse.ok && deleteData.success) {
        for (const question of deleteData.questions) {
          await fetch('/.netlify/functions/adminQuestions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              action: 'deleteQuestion', 
              token: Admin.token, 
              questionId: question.id 
            })
          });
        }
      }
    }
    
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'bulkImport', 
        token: Admin.token, 
        eventId,
        questionData: questions
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      Toast?.success(`Imported ${data.imported} questions, ${data.failed} failed`, 'Import Complete');
      manageEventQuestions(eventId);
    } else {
      showMessage('errorMessage', data.error || 'Import failed');
      btn.disabled = false;
      btn.textContent = originalText;
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function exportQuestions(eventId) {
  try {
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getQuestions', token: Admin.token, eventId })
    });
    
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error);
    
    const questions = data.questions.map(q => ({
      text: q.text,
      category: q.category,
      difficulty: q.difficulty,
      marks: q.marks,
      image: q.image,
      options: q.options
    }));
    
    const jsonStr = JSON.stringify(questions, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `questions_${eventId}_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    Toast?.success(`Exported ${questions.length} questions`, 'Export Complete');
  } catch (error) {
    showMessage('errorMessage', 'Export failed: ' + error.message);
  }
}

async function deleteEventQuestion(questionId) {
  if (!confirm('Delete this question?')) return;
  
  try {
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'deleteQuestion', token: Admin.token, questionId })
    });
    
    const data = await response.json();
    if (response.ok && data.success) {
      Toast?.success('Question deleted!', 'Success');
      manageEventQuestions(currentEventId);
    } else {
      showMessage('errorMessage', data.error || 'Failed to delete question');
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

// ==================== ALL QUESTIONS DASHBOARD ====================
let allQuestionsData = [];
let selectedQuestionIds = new Set();

async function showAllQuestionsDashboard() {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex-wrap: wrap;">
        <button class="admin-btn admin-btn-secondary" onclick="showDashboard()">← Back to Dashboard</button>
        <h3 style="margin: 0;">📚 All Questions Database</h3>
      </div>
      <div style="color: var(--muted-text);">View and manage all questions across all events</div>
    </div>
    
    <div style="display: flex; gap: 10px; margin-bottom: 20px; flex-wrap: wrap;">
      <button class="admin-btn" onclick="showCreateQuestionGlobal()">+ Create Global Question</button>
      <button class="admin-btn admin-btn-warning" onclick="showBulkAssignForm()">🔗 Bulk Assign to Event</button>
      <button class="admin-btn admin-btn-info" onclick="exportAllQuestions()">📤 Export All Questions</button>
      <button class="admin-btn admin-btn-danger" onclick="showBulkDeleteQuestions()">🗑️ Bulk Delete</button>
    </div>
    
    <!-- Filters and Search -->
    <div style="background: rgba(255, 255, 255, 0.02); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(255, 255, 255, 0.05); margin-bottom: 20px;">
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px;">
        <div>
          <label style="display: block; margin-bottom: 8px; font-size: 0.9rem; color: var(--muted-text);">Search</label>
          <input type="text" class="admin-input" id="searchQuestions" placeholder="Search questions..." oninput="filterQuestions()">
        </div>
        <div>
          <label style="display: block; margin-bottom: 8px; font-size: 0.9rem; color: var(--muted-text);">Category</label>
          <select class="admin-input" id="filterCategory" onchange="filterQuestions()">
            <option value="">All Categories</option>
          </select>
        </div>
        <div>
          <label style="display: block; margin-bottom: 8px; font-size: 0.9rem; color: var(--muted-text);">Difficulty</label>
          <select class="admin-input" id="filterDifficulty" onchange="filterQuestions()">
            <option value="">All Difficulty</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>
        <div>
          <label style="display: block; margin-bottom: 8px; font-size: 0.9rem; color: var(--muted-text);">Event</label>
          <select class="admin-input" id="filterEvent" onchange="filterQuestions()">
            <option value="">All Events</option>
          </select>
        </div>
      </div>
    </div>
    
    <!-- Statistics -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 15px; margin-bottom: 20px;">
      <div style="padding: 15px; background: rgba(138, 43, 226, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(138, 43, 226, 0.3);">
        <div style="font-size: 1.5rem; font-weight: 700; color: var(--accent);" id="totalQuestions">0</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Total Questions</div>
      </div>
      <div style="padding: 15px; background: rgba(76, 175, 80, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(76, 175, 80, 0.3);">
        <div style="font-size: 1.5rem; font-weight: 700; color: var(--success);" id="uniqueCategories">0</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Categories</div>
      </div>
      <div style="padding: 15px; background: rgba(33, 150, 243, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(33, 150, 243, 0.3);">
        <div style="font-size: 1.5rem; font-weight: 700; color: #2196f3;" id="activeEvents">0</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Events with Questions</div>
      </div>
      <div style="padding: 15px; background: rgba(255, 152, 0, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(255, 152, 0, 0.3);">
        <div style="font-size: 1.5rem; font-weight: 700; color: #ff9800;" id="totalMarks">0</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Total Marks</div>
      </div>
    </div>
    
    <!-- Questions Table -->
    <div style="background: rgba(255, 255, 255, 0.02); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(255, 255, 255, 0.05);">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 10px;">
        <div>
          <h4 style="margin: 0;">All Questions</h4>
          <div style="color: var(--muted-text); font-size: 0.9rem;" id="filteredCount">Showing 0 questions</div>
        </div>
        <div style="display: flex; gap: 10px; flex-wrap: wrap;">
          <button class="admin-btn admin-btn-secondary" onclick="selectAllQuestions()">Select All</button>
          <button class="admin-btn admin-btn-secondary" onclick="deselectAllQuestions()">Deselect All</button>
        </div>
      </div>
      
      <div id="questionsTableContainer">
        <div style="text-align: center; padding: 60px 20px; color: var(--muted-text);">
          <div class="loading-spinner" style="margin: 0 auto 20px;"></div>
          Loading questions...
        </div>
      </div>
    </div>
  `;
  
  await loadAllQuestions();
}
async function loadAllQuestions() {
  try {
    // DEBUG: Check if token exists
    console.log('Loading all questions, token exists:', !!Admin.token);
    
    if (!Admin.token) {
      console.error('No admin token found');
      Toast?.error('Please log in again', 'Session Expired');
      logout();
      return;
    }
    
    const response = await fetch('/.netlify/functions/adminAllQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        token: Admin.token, 
        actions: 'getAll' 
      })
    });

    console.log('Response status:', response.status);
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('Response error:', errorText);
      throw new Error(`HTTP ${response.status}: ${errorText}`);
    }
    
    const data = await response.json();
    console.log('Response data:', data);
    
    if (response.ok && data.success) {
      allQuestionsData = data.questions || [];
      
      document.getElementById('totalQuestions').textContent = data.stats?.total || 0;
      document.getElementById('uniqueCategories').textContent = data.stats?.categories || 0;
      document.getElementById('activeEvents').textContent = data.stats?.events || 0;
      document.getElementById('totalMarks').textContent = data.stats?.totalMarks || 0;
      
      const categoryFilter = document.getElementById('filterCategory');
      if (categoryFilter) {
        categoryFilter.innerHTML = '<option value="">All Categories</option>';
        const categories = [...new Set(data.questions?.map(q => q.category) || [])];
        categories.forEach(cat => {
          const option = document.createElement('option');
          option.value = cat;
          option.textContent = cat;
          categoryFilter.appendChild(option);
        });
      }
      
      const eventFilter = document.getElementById('filterEvent');
      if (eventFilter) {
        eventFilter.innerHTML = '<option value="">All Events</option>';
        data.events?.forEach(event => {
          const option = document.createElement('option');
          option.value = event.id;
          option.textContent = event.name;
          eventFilter.appendChild(option);
        });
      }
      
      renderAllQuestionsTable(allQuestionsData);
      filterQuestions();
    } else {
      throw new Error(data.error || 'Failed to load questions');
    }
  } catch (error) {
    console.error('Error loading all questions:', error);
    document.getElementById('questionsTableContainer').innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--danger);">
        Failed to load questions: ${error.message}
        <br><br>
        <button class="admin-btn admin-btn-secondary" onclick="loadAllQuestions()">
          Retry
        </button>
      </div>
    `;
  }
}
function renderAllQuestionsTable(questions) {
  const container = document.getElementById('questionsTableContainer');
  
  if (questions.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 60px 20px; color: var(--muted-text);">
        No questions found. Create your first question!
      </div>
    `;
    return;
  }
  
  const tableHTML = `
    <div style="overflow-x: auto;">
      <table style="width: 100%; border-collapse: collapse;">
        <thead>
          <tr style="background: rgba(255,255,255,0.05);">
            <th style="padding: 12px; text-align: left; width: 40px;">
              <input type="checkbox" id="selectAllCheckbox" onchange="toggleSelectAll(this)">
            </th>
            <th style="padding: 12px; text-align: left;">Question</th>
            <th style="padding: 12px; text-align: left;">Category</th>
            <th style="padding: 12px; text-align: left;">Event</th>
            <th style="padding: 12px; text-align: left;">Difficulty</th>
            <th style="padding: 12px; text-align: left;">Marks</th>
            <th style="padding: 12px; text-align: left; width: 200px;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${questions.map(q => `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
              <td style="padding: 12px;">
                <input type="checkbox" class="question-checkbox" value="${q.id}" 
                       ${selectedQuestionIds.has(q.id) ? 'checked' : ''}
                       onchange="toggleQuestionSelection('${q.id}', this.checked)">
              </td>
              <td style="padding: 12px;">
                <div style="font-weight: 500; margin-bottom: 4px; max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                  ${q.text || q.question || 'No text'}
                </div>
                <div style="font-size: 0.8rem; color: var(--muted-text);">
                  ${q.options?.length || 0} options
                </div>
              </td>
              <td style="padding: 12px;">
                <span style="padding: 4px 8px; background: rgba(138, 43, 226, 0.1); color: var(--accent); border-radius: 12px; font-size: 0.75rem;">
                  ${q.category || 'Uncategorized'}
                </span>
              </td>
              <td style="padding: 12px;">
                <div style="font-weight: 500;">${q.eventName || 'N/A'}</div>
                <div style="font-size: 0.8rem; color: var(--muted-text);">
                  ${q.eventActive ? '🟢 Active' : '🔴 Inactive'}
                </div>
              </td>
              <td style="padding: 12px;">
                <span class="difficulty-badge difficulty-${q.difficulty || 'medium'}">
                  ${q.difficulty === 'easy' ? '🟢 Easy' : q.difficulty === 'hard' ? '🔴 Hard' : '🟡 Medium'}
                </span>
              </td>
              <td style="padding: 12px; font-weight: 600;">${q.marks || 1}</td>
              <td style="padding: 12px;">
                <div style="display: flex; gap: 5px; flex-wrap: wrap;">
                  <button class="admin-btn" onclick="editGlobalQuestion('${q.id}')" style="padding: 6px 10px; font-size: 0.8rem;">Edit</button>
                  <button class="admin-btn admin-btn-info" onclick="duplicateQuestion('${q.id}')" style="padding: 6px 10px; font-size: 0.8rem;">Duplicate</button>
                  <button class="admin-btn admin-btn-danger" onclick="deleteQuestionGlobal('${q.id}')" style="padding: 6px 10px; font-size: 0.8rem;">Delete</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
  
  container.innerHTML = tableHTML;
}
function filterQuestions() {
  const searchTerm = document.getElementById('searchQuestions').value.toLowerCase();
  const categoryFilter = document.getElementById('filterCategory').value;
  const difficultyFilter = document.getElementById('filterDifficulty').value;
  const eventFilter = document.getElementById('filterEvent').value;
  
  const filtered = allQuestionsData.filter(q => {
    let matchesSearch = false;
    if (!searchTerm) {
      matchesSearch = true;
    } else {
      if (q.text && q.text.toLowerCase().includes(searchTerm)) matchesSearch = true;
      if (q.question && q.question.toLowerCase().includes(searchTerm)) matchesSearch = true;
      if (q.category && q.category.toLowerCase().includes(searchTerm)) matchesSearch = true;
      if (q.eventName && q.eventName.toLowerCase().includes(searchTerm)) matchesSearch = true;
    }
    
    const matchesCategory = !categoryFilter || q.category === categoryFilter;
    const matchesDifficulty = !difficultyFilter || q.difficulty === difficultyFilter;
    const matchesEvent = !eventFilter || q.eventId === eventFilter;
    
    return matchesSearch && matchesCategory && matchesDifficulty && matchesEvent;
  });
  
  renderAllQuestionsTable(filtered);
  document.getElementById('filteredCount').textContent = `Showing ${filtered.length} of ${allQuestionsData.length} questions`;
}
function toggleSelectAll(checkbox) {
  const questionCheckboxes = document.querySelectorAll('.question-checkbox');
  questionCheckboxes.forEach(cb => {
    cb.checked = checkbox.checked;
    toggleQuestionSelection(cb.value, checkbox.checked);
  });
}
function toggleQuestionSelection(questionId, isSelected) {
  if (isSelected) {
    selectedQuestionIds.add(questionId);
  } else {
    selectedQuestionIds.delete(questionId);
  }
}
function selectAllQuestions() {
  const allIds = allQuestionsData.map(q => q.id);
  selectedQuestionIds = new Set(allIds);
  renderAllQuestionsTable(allQuestionsData);
}
function deselectAllQuestions() {
  selectedQuestionIds.clear();
  renderAllQuestionsTable(allQuestionsData);
}
async function duplicateQuestion(questionId) {
  try {
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getQuestion', 
        token: Admin.token, 
        questionId 
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      const question = data.question;
      
      const duplicateData = {
        text: `[Copy] ${question.text}`,
        options: question.options,
        category: question.category,
        difficulty: question.difficulty,
        order: (question.order || 0) + 1,
        marks: question.marks || 1,
        image: question.image || ''
      };
      
      const saveResponse = await fetch('/.netlify/functions/adminQuestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'createQuestion',
          token: Admin.token,
          questionData: duplicateData,
          eventId: question.eventId
        })
      });
      
      const saveData = await saveResponse.json();
      
      if (saveResponse.ok && saveData.success) {
        Toast?.success('Question duplicated successfully', 'Duplication Complete');
        await loadAllQuestions();
      } else {
        throw new Error(saveData.error || 'Failed to save duplicate');
      }
    } else {
      throw new Error(data.error || 'Failed to get question data');
    }
  } catch (error) {
    showMessage('errorMessage', 'Duplication failed: ' + error.message);
  }
}
async function deleteQuestionGlobal(questionId) {
  if (!confirm('Delete this question from the database? This action cannot be undone.')) return;
  
  try {
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'deleteQuestion', token: Admin.token, questionId })
    });
    
    const data = await response.json();
    if (response.ok && data.success) {
      Toast?.success('Question deleted!', 'Success');
      showAllQuestionsDashboard();
    } else {
      showMessage('errorMessage', data.error || 'Failed to delete question');
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}
async function exportAllQuestions() {
  try {
    const exportData = {
      exportDate: new Date().toISOString(),
      totalQuestions: allQuestionsData.length,
      questions: allQuestionsData
    };
    
    const jsonStr = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `questions_export_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    Toast?.success(`Exported ${allQuestionsData.length} questions`, 'Export Complete');
  } catch (error) {
    showMessage('errorMessage', 'Export failed: ' + error.message);
  }
}
async function showCreateQuestionGlobal() {
  showCreateGlobalQuestionForm(null);
}
async function editGlobalQuestion(questionId) {
  try {
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getQuestion', token: Admin.token, questionId })
    });
    
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error);
    
    showCreateGlobalQuestionForm(data.question);
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

function showCreateGlobalQuestionForm(question = null) {
  const isEdit = !!question;
  
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="showAllQuestionsDashboard()">← Back to All Questions</button>
        <h3 style="margin: 0;">${isEdit ? 'Edit Global Question' : 'Create Global Question'}</h3>
      </div>
      <div style="color: var(--muted-text);">Global questions can be assigned to multiple events</div>
    </div>
    
    <form id="globalQuestionForm" class="admin-form">
      <input type="hidden" id="questionId" value="${question?.id || ''}">
      
      <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 15px;">
        <input type="text" class="admin-input" id="questionCategory" 
               value="${question?.category || ''}" placeholder="Category (e.g., Physics, Math)" required>
        <select class="admin-input" id="questionDifficulty">
          <option value="easy" ${question?.difficulty === 'easy' ? 'selected' : ''}>Easy</option>
          <option value="medium" ${!question?.difficulty || question.difficulty === 'medium' ? 'selected' : ''} selected>Medium</option>
          <option value="hard" ${question?.difficulty === 'hard' ? 'selected' : ''}>Hard</option>
        </select>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 10px;">
        <div>
          <input type="number" class="admin-input" id="questionOrder" 
                 value="${question?.order || 0}" placeholder="Order">
          <div style="font-size: 0.8rem; color: var(--muted-text); margin-top: 5px;">Display sequence</div>
        </div>
        <div>
          <input type="number" class="admin-input" id="questionMarks" 
                 value="${question?.marks || 1}" placeholder="Marks" min="1">
          <div style="font-size: 0.8rem; color: var(--muted-text); margin-top: 5px;">Points for correct answer</div>
        </div>
      </div>
      
      <textarea class="admin-input" id="questionText" placeholder="Question text..." rows="3" required>${question?.text || ''}</textarea>
      <input type="text" class="admin-input" id="questionImage" 
             value="${question?.image || ''}" placeholder="Question Image URL (optional)">
      
      <div style="margin: 20px 0; padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
        <h4 style="margin-top: 0;">Options</h4>
        <p style="color: var(--muted-text); font-size: 0.9rem; margin-bottom: 15px;">
          Mark one option as correct. You can add images to options.
        </p>
        
        <div id="optionsContainer">
          ${(question?.options || [{text: '', image: '', correct: true}, {text: '', image: '', correct: false}, {text: '', image: '', correct: false}, {text: '', image: '', correct: false}]).map((opt, i) => `
            <div class="option-container" data-index="${i}" style="margin-bottom: 15px; padding: 15px; background: rgba(255,255,255,0.02); border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.05);">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                  <span style="font-weight: 500; color: var(--accent-light);">Option ${i+1}</span>
                  <label style="display: flex; align-items: center; gap: 5px; font-size: 0.9rem;">
                    <input type="radio" name="correctOption" value="${i}" ${opt.correct ? 'checked' : ''}>
                    Correct Answer
                  </label>
                </div>
                ${i >= 2 ? `<button type="button" class="btn btn-ghost" onclick="removeOption(this)" style="font-size: 0.8rem; padding: 4px 8px;">Remove</button>` : ''}
              </div>
              
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
                <input type="text" class="admin-input option-text-input" data-index="${i}" 
                       value="${opt.text}" placeholder="Option text..." required>
                <input type="text" class="admin-input option-image-input" data-index="${i}" 
                       value="${opt.image || ''}" placeholder="Option Image URL (optional)">
              </div>
              
              <div id="optionImagePreview${i}" class="option-image-preview" 
                   style="${opt.image ? '' : 'display: none;'} margin-top: 10px;">
                <div style="font-size: 0.8rem; color: var(--muted-text); margin-bottom: 5px;">Image Preview:</div>
                <img src="${opt.image || ''}" style="max-width: 200px; max-height: 150px; border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.1);">
              </div>
            </div>
          `).join('')}
        </div>
        
        <button type="button" class="admin-btn admin-btn-secondary" onclick="addOption()" style="margin-top: 10px;">+ Add More Options</button>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn" id="submitGlobalQuestionBtn">
          ${isEdit ? 'Update Global Question' : 'Create Global Question'}
        </button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="showAllQuestionsDashboard()">
          Cancel
        </button>
      </div>
    </form>
  `;
  
  // Add event listeners for image previews
  document.querySelectorAll('.option-image-input').forEach(input => {
    input.addEventListener('input', function() {
      const previewDiv = document.getElementById(`optionImagePreview${this.dataset.index}`);
      const img = previewDiv.querySelector('img');
      if (this.value.trim()) {
        img.src = this.value;
        previewDiv.style.display = 'block';
      } else {
        previewDiv.style.display = 'none';
      }
    });
  });
  
  document.getElementById('globalQuestionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveGlobalQuestion(isEdit);
  });
}

async function saveGlobalQuestion(isEdit) {
  const btn = document.getElementById('submitGlobalQuestionBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = isEdit ? 'Updating...' : 'Creating...';
    
    const optionContainers = document.querySelectorAll('.option-container');
    const options = [];
    
    optionContainers.forEach((container, index) => {
      const textInput = container.querySelector('.option-text-input');
      const imageInput = container.querySelector('.option-image-input');
      
      if (textInput && textInput.value.trim()) {
        options.push({
          text: textInput.value.trim(),
          image: imageInput ? imageInput.value.trim() : '',
          correct: false
        });
      }
    });
    
    if (options.length < 2) {
      throw new Error('At least 2 options are required');
    }
    
    const correctRadio = document.querySelector('input[name="correctOption"]:checked');
    if (!correctRadio) {
      throw new Error('Please select a correct option');
    }
    const correctIndex = parseInt(correctRadio.value);
    options[correctIndex].correct = true;
    
    const questionData = {
      text: document.getElementById('questionText').value,
      options: options,
      category: document.getElementById('questionCategory').value,
      difficulty: document.getElementById('questionDifficulty').value,
      order: parseInt(document.getElementById('questionOrder').value) || 0,
      marks: parseInt(document.getElementById('questionMarks').value) || 1,
      image: document.getElementById('questionImage').value || '',
      isGlobal: true
    };
    
    const questionId = isEdit ? document.getElementById('questionId').value : null;
    
    // For global questions, we need a special endpoint or parameter
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: isEdit ? 'updateQuestion' : 'createQuestion', 
        token: Admin.token, 
        questionData,
        questionId: isEdit ? questionId : undefined,
        // For new global questions, we don't send eventId
        ...(!isEdit && { isGlobal: true })
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      Toast?.success(isEdit ? 'Global question updated!' : 'Global question created!', 'Success');
      showAllQuestionsDashboard();
    } else {
      showMessage('errorMessage', data.error || 'Failed to save question');
      btn.disabled = false;
      btn.textContent = originalText;
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

function showBulkAssignForm() {
  if (selectedQuestionIds.size === 0) {
    Toast?.warning('Please select questions to assign', 'No Selection');
    return;
  }
  
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="showAllQuestionsDashboard()">← Back to All Questions</button>
        <h3 style="margin: 0;">Bulk Assign Questions to Events</h3>
      </div>
      <div style="color: var(--muted-text);">${selectedQuestionIds.size} questions selected</div>
    </div>
    
    <div style="background: rgba(255, 152, 0, 0.1); border: 1px solid rgba(255, 152, 0, 0.3); border-radius: var(--radius-md); padding: 20px; margin-bottom: 20px;">
      <h4 style="margin-top: 0; color: #ff9800;">📋 Assignment Instructions</h4>
      <p style="margin: 10px 0; font-size: 0.9rem;">
        Selected questions will be <strong>copied</strong> to the chosen events. Original questions will remain in the database.
      </p>
      <p style="margin: 10px 0; font-size: 0.9rem; color: var(--muted-text);">
        • You can assign to multiple events at once<br>
        • Optionally replace existing questions in target events<br>
        • Question properties (marks, difficulty, etc.) will be preserved
      </p>
    </div>
    
    <form id="bulkAssignForm" class="admin-form">
      <div style="margin-bottom: 20px;">
        <label style="display: block; margin-bottom: 12px; font-weight: 500; font-size: 1.1rem;">Select Target Events</label>
        <div id="eventsChecklist" style="max-height: 400px; overflow-y: auto; background: rgba(255,255,255,0.02); padding: 15px; border-radius: var(--radius-md); border: 1px solid rgba(255,255,255,0.05);">
          <div style="text-align: center; padding: 40px; color: var(--muted-text);">
            <div class="loading-spinner" style="margin: 0 auto 15px;"></div>
            Loading events...
          </div>
        </div>
        <div style="margin-top: 12px; display: flex; gap: 10px;">
          <button type="button" class="admin-btn admin-btn-secondary" onclick="selectAllEventsForBulk()" style="padding: 8px 16px; font-size: 0.9rem;">✓ Select All</button>
          <button type="button" class="admin-btn admin-btn-secondary" onclick="deselectAllEventsForBulk()" style="padding: 8px 16px; font-size: 0.9rem;">✗ Deselect All</button>
        </div>
      </div>
      
      <div style="margin: 20px 0; padding: 15px; background: rgba(244, 67, 54, 0.1); border: 1px solid rgba(244, 67, 54, 0.3); border-radius: var(--radius-md);">
        <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
          <input type="checkbox" id="replaceExisting">
          <span style="font-weight: 500;">⚠️ Replace existing questions in target events?</span>
        </label>
        <div style="font-size: 0.85rem; color: var(--muted-text); margin-left: 28px; margin-top: 8px;">
          <strong>Warning:</strong> If checked, all existing questions in selected events will be permanently deleted before assigning new ones.
        </div>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 25px;">
        <button type="submit" class="admin-btn admin-btn-warning" id="assignBtn" style="flex: 1;">
          🎯 Assign to Selected Events
        </button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="showAllQuestionsDashboard()">
          Cancel
        </button>
      </div>
    </form>
    
    <div id="assignmentProgress" style="display: none; margin-top: 20px; padding: 20px; background: rgba(255,255,255,0.02); border-radius: var(--radius-md); border: 1px solid rgba(255,255,255,0.05);">
      <h4 style="margin-top: 0;">Assignment Progress</h4>
      <div style="margin: 15px 0;">
        <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
          <span id="progressText">Processing...</span>
          <span id="progressCount">0 / 0</span>
        </div>
        <div style="width: 100%; height: 8px; background: rgba(255,255,255,0.1); border-radius: 4px; overflow: hidden;">
          <div id="progressBar" style="width: 0%; height: 100%; background: var(--accent); transition: width 0.3s;"></div>
        </div>
      </div>
      <div id="progressLog" style="max-height: 200px; overflow-y: auto; font-size: 0.85rem; color: var(--muted-text); margin-top: 15px;">
        <!-- Progress messages will appear here -->
      </div>
    </div>
  `;
  
  loadEventsForBulkAssign();
  
  document.getElementById('bulkAssignForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await bulkAssignQuestions();
  });
}

async function loadEventsForBulkAssign() {
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvents', token: Admin.token })
    });
    
    const data = await response.json();
    if (response.ok && data.success) {
      const eventsList = document.getElementById('eventsChecklist');
      
      if (data.events.length === 0) {
        eventsList.innerHTML = `
          <div style="text-align: center; padding: 40px; color: var(--muted-text);">
            No events found. Please create an event first.
          </div>
        `;
        return;
      }
      
      eventsList.innerHTML = '';
      
      data.events.forEach(event => {
        const eventDiv = document.createElement('div');
        eventDiv.style.cssText = 'margin-bottom: 10px;';
        eventDiv.innerHTML = `
          <label style="display: flex; align-items: center; gap: 12px; cursor: pointer; padding: 12px; background: rgba(255,255,255,0.03); border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.05); transition: all 0.2s;">
            <input type="checkbox" class="event-checkbox-bulk" value="${event.id}" style="margin: 0;">
            <div style="flex: 1;">
              <div style="font-weight: 500; margin-bottom: 4px;">${event.name}</div>
              <div style="font-size: 0.85rem; color: var(--muted-text); display: flex; gap: 15px; flex-wrap: wrap;">
                <span>${event.isActive ? '🟢 Active' : '🔴 Inactive'}</span>
                <span>📅 Created: ${new Date(event.createdAt).toLocaleDateString()}</span>
                ${event.maxParticipants ? `<span>👥 Max: ${event.maxParticipants}</span>` : ''}
                ${event.duration ? `<span>⏱️ ${event.duration} min</span>` : ''}
              </div>
            </div>
          </label>
        `;
        
        // Add hover effect
        const label = eventDiv.querySelector('label');
        label.addEventListener('mouseenter', () => {
          label.style.background = 'rgba(138, 43, 226, 0.1)';
          label.style.borderColor = 'rgba(138, 43, 226, 0.3)';
        });
        label.addEventListener('mouseleave', () => {
          label.style.background = 'rgba(255,255,255,0.03)';
          label.style.borderColor = 'rgba(255,255,255,0.05)';
        });
        
        eventsList.appendChild(eventDiv);
      });
    }
  } catch (error) {
    console.error('Error loading events:', error);
    document.getElementById('eventsChecklist').innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--danger);">
        Error loading events: ${error.message}
      </div>
    `;
  }
}

function selectAllEventsForBulk() {
  document.querySelectorAll('.event-checkbox-bulk').forEach(cb => {
    cb.checked = true;
  });
}

function deselectAllEventsForBulk() {
  document.querySelectorAll('.event-checkbox-bulk').forEach(cb => {
    cb.checked = false;
  });
}

async function bulkAssignQuestions() {
  const btn = document.getElementById('assignBtn');
  const originalText = btn.textContent;
  const progressDiv = document.getElementById('assignmentProgress');
  const progressBar = document.getElementById('progressBar');
  const progressText = document.getElementById('progressText');
  const progressCount = document.getElementById('progressCount');
  const progressLog = document.getElementById('progressLog');
  
  try {
    btn.disabled = true;
    btn.textContent = '⏳ Processing...';
    
    // Get selected events
    const selectedEvents = [];
    document.querySelectorAll('.event-checkbox:checked').forEach(cb => {
      selectedEvents.push(cb.value);
    });
    
    if (selectedEvents.length === 0) {
      Toast?.warning('Please select at least one event', 'No Events Selected');
      btn.disabled = false;
      btn.textContent = originalText;
      return;
    }
    
    const replaceExisting = document.getElementById('replaceExisting').checked;
    
    // Get the selected questions data
    const questionsToAssign = allQuestionsData.filter(q => selectedQuestionIds.has(q.id));
    
    if (questionsToAssign.length === 0) {
      Toast?.warning('No questions selected', 'Error');
      btn.disabled = false;
      btn.textContent = originalText;
      return;
    }
    
    // Show progress
    progressDiv.style.display = 'block';
    progressLog.innerHTML = '';
    
    let totalOperations = 0;
    let completedOperations = 0;
    let successCount = 0;
    let failCount = 0;
    
    // Calculate total operations
    totalOperations = selectedEvents.length * questionsToAssign.length;
    if (replaceExisting) {
      totalOperations += selectedEvents.length; // Add deletion operations
    }
    
    function updateProgress() {
      const percentage = totalOperations > 0 ? (completedOperations / totalOperations) * 100 : 0;
      progressBar.style.width = percentage + '%';
      progressCount.textContent = `${completedOperations} / ${totalOperations}`;
    }
    
    function logMessage(message, isError = false) {
      const logEntry = document.createElement('div');
      logEntry.style.cssText = `padding: 4px 0; color: ${isError ? 'var(--danger)' : 'var(--muted-text)'};`;
      logEntry.textContent = `${new Date().toLocaleTimeString()} - ${message}`;
      progressLog.appendChild(logEntry);
      progressLog.scrollTop = progressLog.scrollHeight;
    }
    
    // Process each event
    for (let eventIndex = 0; eventIndex < selectedEvents.length; eventIndex++) {
      const eventId = selectedEvents[eventIndex];
      
      // Get event name for logging
      let eventName = `Event ${eventIndex + 1}`;
      try {
        const eventResponse = await fetch('/.netlify/functions/adminEvents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'getEvent', token: Admin.token, eventId })
        });
        const eventData = await eventResponse.json();
        if (eventData.success) {
          eventName = eventData.event.name;
        }
      } catch (e) {
        console.log('Could not get event name');
      }
      
      progressText.textContent = `Processing: ${eventName} (${eventIndex + 1}/${selectedEvents.length})`;
      logMessage(`📂 Starting assignment to: ${eventName}`);
      
      // Delete existing questions if requested
      if (replaceExisting) {
        try {
          logMessage(`🗑️ Deleting existing questions from: ${eventName}`);
          
          const deleteResponse = await fetch('/.netlify/functions/adminQuestions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              action: 'getQuestions', 
              token: Admin.token, 
              eventId 
            })
          });
          
          const deleteData = await deleteResponse.json();
          if (deleteResponse.ok && deleteData.success && deleteData.questions.length > 0) {
            for (const question of deleteData.questions) {
              await fetch('/.netlify/functions/adminQuestions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                  action: 'deleteQuestion', 
                  token: Admin.token, 
                  questionId: question.id 
                })
              });
            }
            logMessage(`✓ Deleted ${deleteData.questions.length} existing questions`);
          }
          
          completedOperations++;
          updateProgress();
        } catch (e) {
          logMessage(`✗ Error deleting questions: ${e.message}`, true);
        }
      }
      
      // Add questions to event
for (let qIndex = 0; qIndex < questionsToAssign.length; qIndex++) {
  const question = questionsToAssign[qIndex];
  
  try {
    // Clean and validate question data before sending
    const questionData = {
      text: question.text || question.question || '',
      options: Array.isArray(question.options) ? question.options.map(opt => ({
        text: opt.text || '',
        image: opt.image || '',
        correct: Boolean(opt.correct)
      })) : [],
      category: question.category || 'Uncategorized',
      difficulty: question.difficulty || 'medium',
      order: typeof question.order === 'number' ? question.order : qIndex,
      marks: typeof question.marks === 'number' ? question.marks : 1,
      image: question.image || ''
    };
    
    // Validate before sending
    if (!questionData.text) {
      logMessage(`✗ Question ${qIndex + 1}: Missing text`, true);
      failCount++;
      completedOperations++;
      updateProgress();
      continue;
    }
    
    if (questionData.options.length < 2) {
      logMessage(`✗ Question ${qIndex + 1}: Not enough options (${questionData.options.length})`, true);
      failCount++;
      completedOperations++;
      updateProgress();
      continue;
    }
    
    const correctCount = questionData.options.filter(o => o.correct).length;
    if (correctCount !== 1) {
      logMessage(`✗ Question ${qIndex + 1}: Invalid correct options count (${correctCount})`, true);
      failCount++;
      completedOperations++;
      updateProgress();
      continue;
    }
    
    console.log(`Sending question ${qIndex + 1}:`, questionData);
    
    const response = await fetch('/.netlify/functions/adminQuestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'createQuestion', 
        token: Admin.token, 
        questionData,
        eventId
      })
    });
    
    let data;
    try {
      data = await response.json();
    } catch (e) {
      const errorText = await response.text();
      console.error(`Question ${qIndex + 1} response error:`, errorText);
      throw new Error(`Server returned invalid JSON: ${errorText.substring(0, 100)}`);
    }
    
    if (response.ok && data.success) {
      successCount++;
      if ((qIndex + 1) % 5 === 0 || qIndex === 0) {
        logMessage(`✓ Added ${qIndex + 1} of ${questionsToAssign.length} questions`);
      }
    } else {
      failCount++;
      console.error(`Question ${qIndex + 1} failed:`, data);
      logMessage(`✗ Question ${qIndex + 1}: ${data.error || 'Unknown error'}`, true);
    }
  } catch (e) {
    failCount++;
    console.error(`Question ${qIndex + 1} exception:`, e);
    logMessage(`✗ Question ${qIndex + 1}: ${e.message}`, true);
  }
  
  completedOperations++;
  updateProgress();
  
  // Small delay to avoid overwhelming the server
  if (qIndex % 10 === 0 && qIndex > 0) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}
      
      logMessage(`✓ Completed assignment to: ${eventName}`);
    }
    
    progressText.textContent = 'Assignment Complete!';
    
    // Show final summary
    const summaryMessage = `
      ✅ Successfully assigned ${successCount} questions to ${selectedEvents.length} event(s)
      ${failCount > 0 ? `❌ ${failCount} failed` : ''}
    `;
    
    logMessage('='.repeat(50));
    logMessage('📊 FINAL SUMMARY');
    logMessage(`Total Questions: ${questionsToAssign.length}`);
    logMessage(`Target Events: ${selectedEvents.length}`);
    logMessage(`Successful: ${successCount}`);
    logMessage(`Failed: ${failCount}`);
    logMessage('='.repeat(50));
    
    Toast?.success(summaryMessage, 'Assignment Complete', 5000);
    
    // Clear selection and offer to go back
    setTimeout(() => {
      if (confirm('Assignment complete! Would you like to return to All Questions?')) {
        selectedQuestionIds.clear();
        showAllQuestionsDashboard();
      }
    }, 2000);
    
  } catch (error) {
    logMessage(`❌ Critical Error: ${error.message}`, true);
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function loadEventsForBulkAssign() {
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvents', token: Admin.token })
    });
    
    const data = await response.json();
    if (response.ok && data.success) {
      const eventsList = document.getElementById('eventsChecklist');
      eventsList.innerHTML = '';
      
      data.events.forEach(event => {
        const eventDiv = document.createElement('div');
        eventDiv.style.cssText = 'margin-bottom: 8px;';
        eventDiv.innerHTML = `
          <label style="display: flex; align-items: center; gap: 10px; cursor: pointer; padding: 8px; background: rgba(255,255,255,0.02); border-radius: var(--radius-sm);">
            <input type="checkbox" class="event-checkbox" value="${event.id}">
            <div style="flex: 1;">
              <div style="font-weight: 500;">${event.name}</div>
              <div style="font-size: 0.8rem; color: var(--muted-text);">
                ${event.isActive ? '🟢 Active' : '🔴 Inactive'} • 
                Created: ${new Date(event.createdAt).toLocaleDateString()}
              </div>
            </div>
          </label>
        `;
        eventsList.appendChild(eventDiv);
      });
    }
  } catch (error) {
    console.error('Error loading events:', error);
  }
}

function selectAllEvents() {
  document.querySelectorAll('.event-checkbox').forEach(cb => {
    cb.checked = true;
  });
}

function deselectAllEvents() {
  document.querySelectorAll('.event-checkbox').forEach(cb => {
    cb.checked = false;
  });
}



function selectAllEvents() {
  selectAllEventsForBulk();
}

function deselectAllEvents() {
  deselectAllEventsForBulk();
}

async function showBulkDeleteQuestions() {
  if (selectedQuestionIds.size === 0) {
    Toast?.warning('Please select questions to delete', 'No Selection');
    return;
  }
  
  if (!confirm(`Delete ${selectedQuestionIds.size} selected questions? This cannot be undone!`)) return;
  
  try {
    let deletedCount = 0;
    let failedCount = 0;
    
    // Show loading
    Toast?.info('Deleting questions...', 'Processing');
    
    // Delete each selected question
    for (const questionId of selectedQuestionIds) {
      try {
        const response = await fetch('/.netlify/functions/adminQuestions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'deleteQuestion', 
            token: Admin.token, 
            questionId 
          })
        });
        
        const data = await response.json();
        if (response.ok && data.success) {
          deletedCount++;
        } else {
          failedCount++;
        }
      } catch (error) {
        failedCount++;
      }
    }
    
    Toast?.success(`Deleted ${deletedCount} questions${failedCount > 0 ? `, ${failedCount} failed` : ''}`, 'Complete');
    
    // Clear selection and reload
    selectedQuestionIds.clear();
    await loadAllQuestions();
    
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

// ==================== PARTICIPANT MANAGEMENT ====================
async function manageEventParticipants(eventId) {
  currentEventId = eventId;
  
  try {
    const [eventRes, participantsRes] = await Promise.all([
      fetch('/.netlify/functions/adminEvents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'getEvent', token: Admin.token, eventId })
      }),
      fetch('/.netlify/functions/adminParticipants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'getParticipants', token: Admin.token, eventId })
      })
    ]);
    
    const eventData = await eventRes.json();
    const participantsData = await participantsRes.json();
    
    if (!eventRes.ok || !participantsRes.ok) throw new Error('Failed to load data');
    
    renderParticipantManagement(eventData.event, participantsData.participants || []);
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

function renderParticipantRow(participant) {
  const profilePicture = participant.metadata?.picture || 
    `https://ui-avatars.com/api/?name=${encodeURIComponent(participant.metadata?.name || participant.email)}&background=8a2be2&color=fff&size=40`;
  
  const status = participant.used ? 
    `<span style="color: #4caf50;">✓ Used</span>` : 
    `<span style="color: #ff9800;">○ Unused</span>`;
  
  const startedAt = participant.startedAt ? 
    new Date(participant.startedAt).toLocaleString() : 
    'Not started';
  
  return `
    <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
      <td style="padding: 12px;">
        <img src="${profilePicture}" style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover;">
      </td>
      <td style="padding: 12px;">${participant.metadata?.name || '—'}</td>
      <td style="padding: 12px;">${participant.metadata?.institution || '—'}</td>
      <td style="padding: 12px;">${participant.metadata?.className || '—'}</td>
      <td style="padding: 12px;">${participant.email || '—'}</td>
      <td style="padding: 12px; font-family: monospace; font-size: 0.9rem;">${participant.token}</td>
      <td style="padding: 12px;">${status}</td>
      <td style="padding: 12px; font-size: 0.9rem;">${startedAt}</td>
      <td style="padding: 12px;">
        <button class="admin-btn" style="padding: 6px 12px; font-size: 0.85rem;" 
                onclick="viewParticipantDetailsFromManagement('${participant.id}', '${participant.eventId}')">
          View
        </button>
      </td>
    </tr>
  `;
}

async function viewParticipantDetailsFromManagement(participantId, eventId) {
  try {
    // Get participant data
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getParticipants', 
        token: Admin.token, 
        eventId 
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      const participant = data.participants.find(p => p.id === participantId);
      if (!participant) {
        Toast?.warning('Participant not found', 'Not Found');
        return;
      }
      
      // Get event data
      const eventResponse = await fetch('/.netlify/functions/adminEvents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'getEvent', 
          token: Admin.token, 
          eventId 
        })
      });
      
      const eventData = await eventResponse.json();
      const eventName = eventData.success ? eventData.event.name : 'Unknown Event';
      
      // Get submission data if any
      let submissionData = null;
      try {
        const resultsResponse = await fetch('/.netlify/functions/adminResults', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'getResults', 
            token: Admin.token, 
            eventId 
          })
        });
        
        if (resultsResponse.ok) {
          const resultsData = await resultsResponse.json();
          if (resultsData.success && resultsData.results) {
            submissionData = resultsData.results.find(s => s.token === participant.token);
          }
        }
      } catch (e) {
        console.log('No submission data found');
      }
      
      showParticipantDetailsModal(participant, eventName, submissionData);
    }
  } catch (error) {
    showMessage('errorMessage', 'Error loading participant details: ' + error.message);
  }
}

function showGenerateTokensForm(eventId) {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="manageEventParticipants('${eventId}')">← Back to Participants</button>
        <h3 style="margin: 0;">Generate & Assign Tokens</h3>
      </div>
    </div>
    
    <div style="background: rgba(138, 43, 226, 0.1); border: 1px solid rgba(138, 43, 226, 0.3); border-radius: var(--radius-md); padding: 20px; margin-bottom: 20px;">
      <h4 style="margin-top: 0; color: var(--accent);">🎯 Select Participants to Assign Tokens</h4>
      <p style="margin: 10px 0; font-size: 0.9rem;">
        Select existing participants or add new ones below. Tokens will be generated and assigned automatically.
      </p>
    </div>
    
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
      <!-- Existing Participants Section -->
      <div style="background: rgba(255,255,255,0.02); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(255,255,255,0.05);">
        <h4 style="margin-top: 0;">Existing Participants</h4>
        <div style="max-height: 300px; overflow-y: auto; margin-bottom: 15px;">
          <div id="existingParticipantsList" style="display: flex; flex-direction: column; gap: 10px;">
            <!-- Participants will be loaded here -->
          </div>
        </div>
        <button class="admin-btn" onclick="loadExistingParticipants('${eventId}')">Load Participants</button>
      </div>
      
      <!-- New Participants Section -->
      <div style="background: rgba(255,255,255,0.02); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(255,255,255,0.05);">
        <h4 style="margin-top: 0;">Add New Participants</h4>
        <div style="margin-bottom: 15px;">
          <label style="display: block; margin-bottom: 8px; font-weight: 500;">Number of Anonymous Tokens</label>
          <input type="number" class="admin-input" id="anonymousTokenCount" placeholder="Number of tokens" min="1" max="1000" value="10">
          <div style="font-size: 0.8rem; color: var(--muted-text); margin-top: 5px;">
            Generate tokens without email association
          </div>
        </div>
        
        <div style="margin-bottom: 15px;">
          <label style="display: block; margin-bottom: 8px; font-weight: 500;">Or Add Multiple Emails</label>
          <textarea class="admin-input" id="multipleEmails" placeholder="Enter emails (one per line)" rows="4"></textarea>
          <div style="font-size: 0.8rem; color: var(--muted-text); margin-top: 5px;">
            Each email will receive a unique token
          </div>
        </div>
      </div>
    </div>
    
    <div style="display: flex; gap: 10px; margin-top: 20px;">
      <button class="admin-btn" onclick="generateSelectedTokens('${eventId}')" id="generateSelectedBtn">Generate Selected Tokens</button>
      <button class="admin-btn admin-btn-secondary" onclick="manageEventParticipants('${eventId}')">Cancel</button>
    </div>
    
    <div id="tokensGeneratedList" style="margin-top: 30px; display: none;">
      <h4>Generated Tokens</h4>
      <div id="tokensList" style="background: rgba(255,255,255,0.02); padding: 15px; border-radius: var(--radius-md); border: 1px solid rgba(255,255,255,0.05);">
        <!-- Generated tokens will appear here -->
      </div>
    </div>
  `;
}

async function generateTokens(eventId) {
  const btn = document.getElementById('generateTokensBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = 'Generating...';
    
    const tokenType = document.querySelector('input[name="tokenType"]:checked').value;
    const count = parseInt(document.getElementById('tokenCount').value);
    
    let response;
    if (tokenType === 'anonymous') {
      response = await fetch('/.netlify/functions/adminParticipants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'generateTokens', 
          token: Admin.token, 
          eventId,
          count
        })
      });
    } else {
      const emailList = document.getElementById('emailList').value;
      const emails = emailList.split('\n')
        .map(email => email.trim())
        .filter(email => email.length > 0);
      
      if (emails.length > 0) {
        response = await fetch('/.netlify/functions/adminParticipants', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'generateTokenForEmail', 
            token: Admin.token, 
            eventId,
            email: emails[0]
          })
        });
      } else {
        throw new Error('Please enter at least one email');
      }
    }
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      Toast?.success(`Generated ${tokenType === 'anonymous' ? count : 1} token(s)`, 'Success');
      manageEventParticipants(eventId);
    } else {
      showMessage('errorMessage', data.error || 'Failed to generate tokens');
      btn.disabled = false;
      btn.textContent = originalText;
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function generateSelectedTokens(eventId) {
  const btn = document.getElementById('generateSelectedBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = 'Generating...';
    
    const tokensData = [];
    
    // Get selected participants
    const checkboxes = document.querySelectorAll('.participant-checkbox:checked');
    checkboxes.forEach(checkbox => {
      tokensData.push({
        email: checkbox.dataset.email,
        metadata: {}
      });
    });
    
    // Get anonymous tokens count
    const anonymousCount = parseInt(document.getElementById('anonymousTokenCount').value) || 0;
    for (let i = 0; i < anonymousCount; i++) {
      tokensData.push({
        email: `anonymous_${Date.now()}_${i}@example.com`,
        metadata: { isAnonymous: true }
      });
    }
    
    // Get multiple emails
    const emailsText = document.getElementById('multipleEmails').value;
    if (emailsText.trim()) {
      const emails = emailsText.split('\n')
        .map(email => email.trim())
        .filter(email => email && email.includes('@'));
      
      emails.forEach(email => {
        tokensData.push({
          email: email,
          metadata: {}
        });
      });
    }
    
    if (tokensData.length === 0) {
      showMessage('errorMessage', 'Please select participants or enter emails');
      btn.disabled = false;
      btn.textContent = originalText;
      return;
    }
    
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'bulkGenerateTokens', 
        token: Admin.token, 
        eventId,
        tokensData
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      // Show generated tokens
      const tokensList = document.getElementById('tokensList');
      const tokensGeneratedList = document.getElementById('tokensGeneratedList');
      
      let html = '<table style="width: 100%; border-collapse: collapse;">';
      html += '<tr style="background: rgba(255,255,255,0.05);"><th style="padding: 8px;">Email</th><th style="padding: 8px;">Token</th><th style="padding: 8px;">Status</th></tr>';
      
      data.results.forEach(result => {
        html += `
          <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
            <td style="padding: 8px;">${result.email}</td>
            <td style="padding: 8px; font-family: monospace;">${result.token}</td>
            <td style="padding: 8px;">${result.success ? '✅ Success' : '❌ Failed'}</td>
          </tr>
        `;
      });
      
      html += '</table>';
      tokensList.innerHTML = html;
      tokensGeneratedList.style.display = 'block';
      
      Toast?.success(`Generated ${data.results.filter(r => r.success).length} tokens`, 'Success');
    } else {
      showMessage('errorMessage', data.error || 'Failed to generate tokens');
    }
    
    btn.disabled = false;
    btn.textContent = originalText;
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

function showAddParticipantForm(eventId) {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="manageEventParticipants('${eventId}')">← Back to Participants</button>
        <h3 style="margin: 0;">Add Participant Profile</h3>
      </div>
    </div>
    
    <form id="addParticipantForm" class="admin-form">
      <div style="display: flex; align-items: center; gap: 20px; margin-bottom: 20px; flex-wrap: wrap;">
        <div id="picturePreview" style="width: 120px; height: 120px; border-radius: 50%; background: rgba(138, 43, 226, 0.1); border: 2px solid rgba(138, 43, 226, 0.3); display: flex; align-items: center; justify-content: center; overflow: hidden;">
          <span style="font-size: 3rem; color: var(--accent);">👤</span>
        </div>
        <div style="flex: 1;">
          <input type="text" class="admin-input" id="pictureUrl" placeholder="Profile Picture URL" oninput="updatePicturePreview(this.value)">
          <p style="font-size: 0.85rem; color: var(--muted-text); margin: 8px 0 0 0;">
            Enter an image URL or upload to a service like Imgur, Cloudinary, etc.
          </p>
        </div>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
        <input type="text" class="admin-input" id="participantName" placeholder="Full Name *" required>
        <input type="text" class="admin-input" id="participantInstitution" placeholder="Institution *" required>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
        <input type="text" class="admin-input" id="participantClass" placeholder="Class/Grade *" required>
        <input type="email" class="admin-input" id="participantEmail" placeholder="Email Address *" required>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
        <input type="tel" class="admin-input" id="participantContact" placeholder="Contact Number">
        <input type="text" class="admin-input" id="studentId" placeholder="Student ID (Optional)">
      </div>
      
      <div id="customFieldsContainer">
        <div style="margin: 20px 0; padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <h4 style="margin: 0;">Additional Information</h4>
            <button type="button" class="admin-btn admin-btn-secondary" onclick="addCustomParticipantField()" style="padding: 6px 12px; font-size: 0.85rem;">+ Add Field</button>
          </div>
          <div id="additionalFields">
            <!-- Additional fields will be added here -->
          </div>
        </div>
      </div>
      
      <input type="text" class="admin-input" id="customToken" placeholder="Custom token (optional, leave blank for auto-generate)">
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn" id="addParticipantBtn">Add Participant</button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="manageEventParticipants('${eventId}')">Cancel</button>
      </div>
    </form>
  `;
  
  document.getElementById('addParticipantForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await addParticipant(eventId);
  });
}

async function addParticipant(eventId) {
  const btn = document.getElementById('addParticipantBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = 'Adding...';
    
    const email = document.getElementById('participantEmail').value;
    const customToken = document.getElementById('customToken').value;
    const pictureUrl = document.getElementById('pictureUrl').value;
    
    // Collect metadata
    const metadata = {
      name: document.getElementById('participantName').value,
      institution: document.getElementById('participantInstitution').value,
      className: document.getElementById('participantClass').value,
      contact: document.getElementById('participantContact').value || '',
      studentId: document.getElementById('studentId').value || '',
      picture: pictureUrl || ''
    };
    
    // Collect additional fields
    const additionalFields = document.querySelectorAll('.custom-field');
    additionalFields.forEach(field => {
      const key = field.querySelector('.custom-field-key').value;
      const value = field.querySelector('.custom-field-value').value;
      if (key && value) {
        metadata[key] = value;
      }
    });
    
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'generateTokenForEmail', 
        token: Admin.token, 
        eventId,
        email,
        customToken,
        metadata
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      Toast?.success(`Added participant with token: ${data.token}`, 'Success');
      manageEventParticipants(eventId);
    } else {
      showMessage('errorMessage', data.error || 'Failed to add participant');
      btn.disabled = false;
      btn.textContent = originalText;
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function bulkDeleteUnusedTokens(eventId) {
  if (!confirm('Delete all unused tokens? This cannot be undone!')) return;
  
  try {
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'bulkDeleteUnused', 
        token: Admin.token, 
        eventId 
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      Toast?.success(`Deleted ${data.deleted} unused tokens`, 'Success');
      manageEventParticipants(eventId);
    } else {
      showMessage('errorMessage', data.error || 'Failed to delete tokens');
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

async function deleteEventParticipant(participantId) {
  if (!confirm('Delete this participant?')) return;
  
  try {
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'deleteParticipant', 
        token: Admin.token, 
        participantId 
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      Toast?.success('Participant deleted!', 'Success');
      manageEventParticipants(currentEventId);
    } else {
      showMessage('errorMessage', data.error || 'Failed to delete participant');
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

async function exportEventParticipants(eventId) {
  try {
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'exportTokens', 
        token: Admin.token, 
        eventId 
      })
    });
    
    if (response.ok) {
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = `participants_${eventId}_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } else {
      throw new Error('Export failed');
    }
  } catch (error) {
    showMessage('errorMessage', 'Export failed: ' + error.message);
  }
}

let selectedParticipantIds = new Set();

function renderParticipantManagement(event, participants) {
  // Reset selection when rendering
  selectedParticipantIds.clear();
  
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="loadEventManagement()">← Back to Events</button>
        <h3 style="margin: 0;">Participants: ${event.name}</h3>
      </div>
      <div style="color: var(--muted-text);">${participants.length} participants</div>
    </div>
    
    <div style="display: flex; gap: 10px; margin-bottom: 20px; flex-wrap: wrap;">
      <button class="admin-btn" onclick="showGenerateTokensForm('${event.id}')">🎫 Generate & Assign Tokens</button>
      <button class="admin-btn" onclick="showAddParticipantForm('${event.id}')">➕ Add Participant</button>
      <button class="admin-btn admin-btn-danger" onclick="bulkDeleteSelectedParticipants('${event.id}')">🗑️ Delete Selected (<span id="selectedCount">0</span>)</button>
      <button class="admin-btn admin-btn-danger" onclick="bulkDeleteUnusedTokens('${event.id}')">🗑️ Delete All Unused</button>
      <button class="admin-btn admin-btn-info" onclick="exportEventParticipants('${event.id}')">📤 Export CSV</button>
    </div>
    
    <div style="margin-bottom: 15px;">
      <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
        <input type="checkbox" id="selectAllParticipants" onchange="toggleSelectAllParticipants(this)">
        <span>Select All Participants</span>
      </label>
    </div>
    
    <div style="overflow-x: auto;">
      <table style="width: 100%; border-collapse: collapse;">
        <thead>
          <tr style="background: rgba(255,255,255,0.05);">
            <th style="padding: 12px; text-align: left; width: 40px;">
              <input type="checkbox" disabled style="opacity: 0;">
            </th>
            <th style="padding: 12px; text-align: left;">Profile</th>
            <th style="padding: 12px; text-align: left;">Name</th>
            <th style="padding: 12px; text-align: left;">Institution</th>
            <th style="padding: 12px; text-align: left;">Class</th>
            <th style="padding: 12px; text-align: left;">Email</th>
            <th style="padding: 12px; text-align: left;">Token</th>
            <th style="padding: 12px; text-align: left;">Status</th>
            <th style="padding: 12px; text-align: left;">Started At</th>
            <th style="padding: 12px; text-align: left;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${participants.length === 0 ? 
            `<tr><td colspan="10" style="padding: 40px; text-align: center; color: var(--muted-text);">No participants found</td></tr>` : 
            participants.map(renderParticipantRowWithCheckbox).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderParticipantRowWithCheckbox(participant) {
  const profilePicture = participant.metadata?.picture || 
    `https://ui-avatars.com/api/?name=${encodeURIComponent(participant.metadata?.name || participant.email)}&background=8a2be2&color=fff&size=40`;
  
  const status = participant.used ? 
    `<span style="color: #4caf50;">✓ Used</span>` : 
    `<span style="color: #ff9800;">○ Unused</span>`;
  
  const startedAt = participant.startedAt ? 
    new Date(participant.startedAt).toLocaleString() : 
    'Not started';
  
  return `
    <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
      <td style="padding: 12px;">
        <input type="checkbox" 
               class="participant-select-checkbox" 
               value="${participant.id}" 
               onchange="toggleParticipantSelection('${participant.id}', this.checked)">
      </td>
      <td style="padding: 12px;">
        <img src="${profilePicture}" style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover;">
      </td>
      <td style="padding: 12px;">${participant.metadata?.name || '—'}</td>
      <td style="padding: 12px;">${participant.metadata?.institution || '—'}</td>
      <td style="padding: 12px;">${participant.metadata?.className || '—'}</td>
      <td style="padding: 12px;">${participant.email || '—'}</td>
      <td style="padding: 12px; font-family: monospace; font-size: 0.9rem;">${participant.token}</td>
      <td style="padding: 12px;">${status}</td>
      <td style="padding: 12px; font-size: 0.9rem;">${startedAt}</td>
      <td style="padding: 12px;">
        <button class="admin-btn" style="padding: 6px 12px; font-size: 0.85rem;" 
                onclick="viewParticipantDetailsFromManagement('${participant.id}', '${participant.eventId}')">
          View
        </button>
      </td>
    </tr>
  `;
}

function toggleParticipantSelection(participantId, isSelected) {
  if (isSelected) {
    selectedParticipantIds.add(participantId);
  } else {
    selectedParticipantIds.delete(participantId);
  }
  
  // Update count
  const countEl = document.getElementById('selectedCount');
  if (countEl) {
    countEl.textContent = selectedParticipantIds.size;
  }
}

function toggleSelectAllParticipants(checkbox) {
  const checkboxes = document.querySelectorAll('.participant-select-checkbox');
  checkboxes.forEach(cb => {
    cb.checked = checkbox.checked;
    toggleParticipantSelection(cb.value, checkbox.checked);
  });
}

async function bulkDeleteSelectedParticipants(eventId) {
  if (selectedParticipantIds.size === 0) {
    Toast?.warning('Please select participants to delete', 'No Selection');
    return;
  }
  
  if (!confirm(`Delete ${selectedParticipantIds.size} selected participant(s)? This cannot be undone!`)) {
    return;
  }
  
  try {
    Toast?.info('Deleting participants...', 'Processing');
    
    let deletedCount = 0;
    let failedCount = 0;
    
    for (const participantId of selectedParticipantIds) {
      try {
        const response = await fetch('/.netlify/functions/adminParticipants', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'deleteParticipant', 
            token: Admin.token, 
            participantId 
          })
        });
        
        const data = await response.json();
        if (response.ok && data.success) {
          deletedCount++;
        } else {
          failedCount++;
        }
      } catch (error) {
        failedCount++;
      }
    }
    
    Toast?.success(
      `Deleted ${deletedCount} participant(s)${failedCount > 0 ? `, ${failedCount} failed` : ''}`, 
      'Complete'
    );
    
    // Reload participants
    selectedParticipantIds.clear();
    manageEventParticipants(eventId);
    
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

async function loadExistingParticipants(eventId) {
  try {
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getParticipants', 
        token: Admin.token, 
        eventId 
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      const container = document.getElementById('existingParticipantsList');
      container.innerHTML = '';
      
      data.participants.forEach(participant => {
        const participantDiv = document.createElement('div');
        participantDiv.className = 'participant-item';
        participantDiv.style.cssText = 'padding: 12px; background: rgba(255,255,255,0.03); border-radius: var(--radius-sm); border: 1px solid rgba(255,255,255,0.05);';
        
        participantDiv.innerHTML = `
          <div style="display: flex; align-items: center; gap: 10px; justify-content: space-between;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <input type="checkbox" class="participant-checkbox" value="${participant.id}" data-email="${participant.email}" ${participant.token ? 'checked' : ''}>
              <div>
                <div style="font-weight: 500;">${participant.metadata?.name || participant.email}</div>
                <div style="font-size: 0.8rem; color: var(--muted-text);">
                  ${participant.metadata?.institution || ''} ${participant.metadata?.className ? '• ' + participant.metadata.className : ''}
                </div>
              </div>
            </div>
            <div style="font-family: monospace; font-size: 0.8rem; color: var(--accent);">
              ${participant.token || 'No token'}
            </div>
          </div>
        `;
        
        container.appendChild(participantDiv);
      });
      
      Toast?.success(`Loaded ${data.participants.length} participants`, 'Success');
    }
  } catch (error) {
    showMessage('errorMessage', 'Error loading participants: ' + error.message);
  }
}

async function viewParticipantDetails(participantId, eventId) {
  try {
    // Get participant data
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getParticipants', 
        token: Admin.token, 
        eventId 
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      const participant = data.participants.find(p => p.id === participantId);
      if (!participant) return;
      
      // Get submission data if any
      let submissionData = null;
      try {
        const resultsResponse = await fetch('/.netlify/functions/adminResults', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'getResults', 
            token: Admin.token, 
            eventId 
          })
        });
        
        if (resultsResponse.ok) {
          const resultsData = await resultsResponse.json();
          if (resultsData.success && resultsData.results) {
            submissionData = resultsData.results.find(s => s.token === participant.token);
          }
        }
      } catch (e) {
        console.log('No submission data found');
      }
      
      const profilePicture = participant.metadata?.picture || 
        `https://ui-avatars.com/api/?name=${encodeURIComponent(participant.metadata?.name || participant.email)}&background=8a2be2&color=fff&size=100`;
      
      // Create modal
      const modalHTML = `
        <div id="participantModal" style="position: fixed; inset: 0; background: rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 20px;">
          <div style="background: var(--card-bg); border-radius: var(--radius-lg); padding: 30px; max-width: 800px; width: 100%; max-height: 90vh; overflow-y: auto; position: relative;">
            <button onclick="closeModal()" style="position: absolute; top: 15px; right: 15px; background: none; border: none; color: var(--text-color); font-size: 24px; cursor: pointer; padding: 5px;">×</button>
            
            <div style="display: flex; align-items: center; gap: 20px; margin-bottom: 30px; flex-wrap: wrap;">
              <img src="${profilePicture}" style="width: 100px; height: 100px; border-radius: 50%; object-fit: cover; border: 3px solid var(--accent);">
              <div style="flex: 1;">
                <h2 style="margin: 0 0 10px 0;">${participant.metadata?.name || 'Unnamed Participant'}</h2>
                <div style="color: var(--muted-text);">
                  ${participant.email}
                  ${participant.metadata?.institution ? `<div style="margin-top: 5px;">🏫 ${participant.metadata.institution}</div>` : ''}
                  ${participant.metadata?.className ? `<div style="margin-top: 5px;">📚 Class: ${participant.metadata.className}</div>` : ''}
                </div>
              </div>
            </div>
            
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 30px;">
              <div style="padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
                <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Status</div>
                <div style="font-size: 1.2rem; font-weight: 600; color: ${participant.used ? '#4caf50' : '#ff9800'}">
                  ${participant.used ? '✅ Used' : '⏳ Unused'}
                </div>
              </div>
              
              <div style="padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
                <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Token</div>
                <div style="font-family: monospace; font-size: 1.1rem; font-weight: 600; color: var(--accent);">
                  ${participant.token}
                </div>
              </div>
              
              <div style="padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
                <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Joined</div>
                <div style="font-size: 1rem;">
                  ${new Date(participant.createdAt).toLocaleString()}
                </div>
              </div>
            </div>
            
            ${participant.metadata?.contact || participant.metadata?.studentId ? `
              <div style="margin-bottom: 30px;">
                <h3 style="margin-bottom: 15px;">Contact Information</h3>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px;">
                  ${participant.metadata?.contact ? `
                    <div style="padding: 12px; background: rgba(255,255,255,0.02); border-radius: var(--radius-sm);">
                      <div style="font-size: 0.9rem; color: var(--muted-text);">Phone</div>
                      <div>${participant.metadata.contact}</div>
                    </div>
                  ` : ''}
                  
                  ${participant.metadata?.studentId ? `
                    <div style="padding: 12px; background: rgba(255,255,255,0.02); border-radius: var(--radius-sm);">
                      <div style="font-size: 0.9rem; color: var(--muted-text);">Student ID</div>
                      <div>${participant.metadata.studentId}</div>
                    </div>
                  ` : ''}
                </div>
              </div>
            ` : ''}
            
            ${submissionData ? `
              <div style="margin-bottom: 30px;">
                <h3 style="margin-bottom: 15px;">Quiz Results</h3>
                <div style="background: rgba(76, 175, 80, 0.1); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(76, 175, 80, 0.3);">
                  <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 20px;">
                    <div>
                      <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Score</div>
                      <div style="font-size: 2rem; font-weight: 700; color: var(--success);">
                        ${submissionData.score}/${submissionData.maxScore}
                      </div>
                    </div>
                    
                    <div>
                      <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Percentage</div>
                      <div style="font-size: 2rem; font-weight: 700; color: var(--accent);">
                        ${submissionData.percentage}%
                      </div>
                    </div>
                    
                    <div>
                      <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Submitted</div>
                      <div style="font-size: 1rem;">
                        ${new Date(submissionData.submittedAt).toLocaleString()}
                      </div>
                    </div>
                    
                    <div>
                      <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Type</div>
                      <div style="font-size: 1rem; color: ${submissionData.autoSubmitted ? '#ff9800' : '#4caf50'}">
                        ${submissionData.autoSubmitted ? '⏱️ Auto' : '✏️ Manual'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ` : ''}
            
            <div style="display: flex; gap: 10px; margin-top: 30px;">
              <button class="admin-btn" onclick="copyToken('${participant.token}')">Copy Token</button>
              <button class="admin-btn admin-btn-secondary" onclick="closeModal()">Close</button>
            </div>
          </div>
        </div>
      `;
      
      // Remove any existing modal
      const existingModal = document.getElementById('participantModal');
      if (existingModal) existingModal.remove();
      
      // Add new modal
      document.body.insertAdjacentHTML('beforeend', modalHTML);
    }
  } catch (error) {
    showMessage('errorMessage', 'Error loading participant details: ' + error.message);
  }
}

function closeModal() {
  const modal = document.getElementById('participantModal') || 
                document.getElementById('eventSelectModal');
  if (modal) {
    modal.remove();
  }
  
  // Remove any other modals that might exist
  document.querySelectorAll('[id$="Modal"]').forEach(m => m.remove());
  document.querySelectorAll('[style*="position: fixed"][style*="z-index"]').forEach(m => {
    if (m.id !== 'loadingOverlay') {
      m.remove();
    }
  });
}

// ==================== ADVANCED PARTICIPANT MANAGEMENT ====================
let allParticipantsData = [];
let selectedParticipantId = null;

async function showAdvancedParticipants() {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; flex-wrap: wrap;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <button class="admin-btn admin-btn-secondary" onclick="showDashboard()">← Back to Dashboard</button>
          <h3 style="margin: 0;">👥 Advanced Participant Management</h3>
        </div>
        <button class="admin-btn" onclick="showCreateParticipantForm()">+ Create New Participant</button>
      </div>
      <div style="color: var(--muted-text);">Comprehensive participant profiles and management</div>
    </div>
    
    <!-- Search and Filters -->
    <div style="background: rgba(255, 255, 255, 0.02); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(255, 255, 255, 0.05); margin-bottom: 20px;">
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px;">
        <div>
          <label style="display: block; margin-bottom: 8px; font-size: 0.9rem; color: var(--muted-text);">Search</label>
          <input type="text" class="admin-input" id="searchParticipants" placeholder="Name, ID, Email..." oninput="filterParticipants()">
        </div>
        <div>
          <label style="display: block; margin-bottom: 8px; font-size: 0.9rem; color: var(--muted-text);">Institution</label>
          <select class="admin-input" id="filterInstitution" onchange="filterParticipants()">
            <option value="">All Institutions</option>
          </select>
        </div>
        <div>
          <label style="display: block; margin-bottom: 8px; font-size: 0.9rem; color: var(--muted-text);">Class</label>
          <select class="admin-input" id="filterClass" onchange="filterParticipants()">
            <option value="">All Classes</option>
          </select>
        </div>
        <div>
          <label style="display: block; margin-bottom: 8px; font-size: 0.9rem; color: var(--muted-text);">Status</label>
          <select class="admin-input" id="filterStatus" onchange="filterParticipants()">
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>
    </div>
    
    <!-- Quick Actions -->
    <div style="display: flex; gap: 10px; margin-bottom: 20px; flex-wrap: wrap;">
      <button class="admin-btn admin-btn-info" onclick="showBulkImportParticipants()">📥 Bulk Import</button>
      <button class="admin-btn admin-btn-info" onclick="exportParticipants()">📤 Export All</button>
      <button class="admin-btn admin-btn-warning" onclick="showBulkTokenGenerator()">🎫 Generate Tokens</button>
    </div>
    
    <!-- Statistics -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 15px; margin-bottom: 20px;">
      <div style="padding: 15px; background: rgba(138, 43, 226, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(138, 43, 226, 0.3);">
        <div style="font-size: 1.5rem; font-weight: 700; color: var(--accent);" id="totalParticipants">0</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Total Participants</div>
      </div>
      <div style="padding: 15px; background: rgba(76, 175, 80, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(76, 175, 80, 0.3);">
        <div style="font-size: 1.5rem; font-weight: 700; color: var(--success);" id="activeParticipants">0</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Active</div>
      </div>
      <div style="padding: 15px; background: rgba(33, 150, 243, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(33, 150, 243, 0.3);">
        <div style="font-size: 1.5rem; font-weight: 700; color: #2196f3;" id="totalInstitutions">0</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Institutions</div>
      </div>
      <div style="padding: 15px; background: rgba(255, 152, 0, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(255, 152, 0, 0.3);">
        <div style="font-size: 1.5rem; font-weight: 700; color: #ff9800;" id="tokensGenerated">0</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Tokens Generated</div>
      </div>
    </div>
    
    <!-- Participants List -->
    <div style="background: rgba(255, 255, 255, 0.02); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(255, 255, 255, 0.05);">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
        <h4 style="margin: 0;">Participants Directory</h4>
        <div style="color: var(--muted-text); font-size: 0.9rem;" id="participantCount">Loading...</div>
      </div>
      
      <div id="participantsContainer">
        <div style="text-align: center; padding: 60px 20px; color: var(--muted-text);">
          <div class="loading-spinner" style="margin: 0 auto 20px;"></div>
          Loading participants...
        </div>
      </div>
    </div>
  `;
  
  await loadAllParticipants();
}

function showCreateParticipantForm(participantId = null, participantData = null) {
  const isEdit = !!participantId;
  
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="showAdvancedParticipants()">← Back to Participants</button>
        <h3 style="margin: 0;">${isEdit ? 'Edit Participant' : 'Create New Participant'}</h3>
      </div>
    </div>
    
    <form id="participantForm" class="admin-form">
      <!-- Profile Picture -->
      <div style="display: flex; align-items: center; gap: 20px; margin-bottom: 20px; flex-wrap: wrap;">
        <div id="picturePreview" style="width: 120px; height: 120px; border-radius: 50%; background: rgba(138, 43, 226, 0.1); border: 2px solid rgba(138, 43, 226, 0.3); display: flex; align-items: center; justify-content: center; overflow: hidden;">
          ${participantData?.metadata?.picture ? 
            `<img src="${participantData.metadata.picture}" style="width: 100%; height: 100%; object-fit: cover;">` :
            `<span style="font-size: 3rem; color: var(--accent);">👤</span>`}
        </div>
        <div style="flex: 1;">
          <input type="text" class="admin-input" id="pictureUrl" 
                 value="${participantData?.metadata?.picture || ''}" 
                 placeholder="Profile Picture URL" 
                 oninput="updatePicturePreview(this.value)">
          <p style="font-size: 0.85rem; color: var(--muted-text); margin: 8px 0 0 0;">
            Enter an image URL or upload to a service like Imgur, Cloudinary, etc.
          </p>
        </div>
      </div>
      
      <!-- Basic Information -->
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px;">
        <input type="text" class="admin-input" id="participantName" 
               value="${participantData?.metadata?.name || ''}" 
               placeholder="Full Name *" required>
        <input type="email" class="admin-input" id="participantEmail" 
               value="${participantData?.email || ''}" 
               placeholder="Email Address *" required>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px;">
        <input type="text" class="admin-input" id="participantInstitution" 
               value="${participantData?.metadata?.institution || ''}" 
               placeholder="Institution *" required>
        <input type="text" class="admin-input" id="participantClass" 
               value="${participantData?.metadata?.className || ''}" 
               placeholder="Class/Grade *" required>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px;">
        <input type="tel" class="admin-input" id="participantContact" 
               value="${participantData?.metadata?.contact || ''}" 
               placeholder="Contact Number">
        <input type="text" class="admin-input" id="studentId" 
               value="${participantData?.metadata?.studentId || ''}" 
               placeholder="Student ID (Optional)">
      </div>
      
      <!-- Additional Fields -->
      <div style="margin: 20px 0; padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
          <h4 style="margin: 0;">Additional Information</h4>
          <button type="button" class="admin-btn admin-btn-secondary" onclick="addCustomParticipantField()" style="padding: 6px 12px; font-size: 0.85rem;">+ Add Field</button>
        </div>
        <div id="additionalParticipantFields">
          ${!isEdit ? '' : Object.entries(participantData.metadata || {})
            .filter(([key]) => !['name', 'institution', 'className', 'contact', 'studentId', 'picture', 'generatedBy', 'generatedAt', 'lastUpdated'].includes(key))
            .map(([key, value]) => `
              <div class="custom-participant-field" style="display: grid; grid-template-columns: 1fr 2fr auto; gap: 10px; margin-bottom: 10px;">
                <input type="text" class="admin-input custom-field-key" value="${key}" placeholder="Field Name">
                <input type="text" class="admin-input custom-field-value" value="${value}" placeholder="Value">
                <button type="button" class="admin-btn admin-btn-danger" onclick="this.parentElement.remove()" style="padding: 6px 12px; font-size: 0.85rem;">Remove</button>
              </div>
            `).join('')}
        </div>
      </div>
      
      <!-- Event Assignment (only for new participants) -->
      ${!isEdit ? `
        <div style="margin-bottom: 15px;">
          <label style="display: block; margin-bottom: 8px; font-weight: 500;">Assign to Event</label>
          <select class="admin-input" id="assignEvent" required>
            <option value="">Select an event...</option>
          </select>
        </div>
      ` : `
        <div style="margin-bottom: 15px; padding: 15px; background: rgba(255,255,255,0.02); border-radius: var(--radius-md);">
          <div style="color: var(--muted-text); font-size: 0.9rem;">
            Event: ${participantData?.eventName || 'Unknown'}
          </div>
          <div style="color: var(--muted-text); font-size: 0.9rem; margin-top: 5px;">
            Token: ${participantData?.token || 'No token'}
          </div>
        </div>
      `}
      
      <!-- Status -->
      <div style="margin-bottom: 20px;">
        <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
          <input type="checkbox" id="participantActive" ${!(participantData?.metadata?.inactive) ? 'checked' : ''}>
          <span>Active Participant</span>
        </label>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn" id="saveParticipantBtn">
          ${isEdit ? 'Update Participant' : 'Create Participant'}
        </button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="showAdvancedParticipants()">
          Cancel
        </button>
      </div>
    </form>
  `;
  
  // Load events for new participants
  if (!isEdit) {
    loadEventsForDropdown();
  }
  
  document.getElementById('participantForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveParticipant(isEdit, participantId);
  });
}

function addCustomParticipantField() {
  const container = document.getElementById('additionalParticipantFields');
  if (!container) return;
  
  const fieldDiv = document.createElement('div');
  fieldDiv.className = 'custom-participant-field';
  fieldDiv.style.cssText = 'display: grid; grid-template-columns: 1fr 2fr auto; gap: 10px; margin-bottom: 10px;';
  fieldDiv.innerHTML = `
    <input type="text" class="admin-input custom-field-key" placeholder="Field Name">
    <input type="text" class="admin-input custom-field-value" placeholder="Value">
    <button type="button" class="admin-btn admin-btn-danger" onclick="this.parentElement.remove()" style="padding: 6px 12px; font-size: 0.85rem;">Remove</button>
  `;
  container.appendChild(fieldDiv);
}

async function saveAdvancedParticipant(isEdit, participantId) {
  const btn = document.getElementById('saveParticipantBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = isEdit ? 'Updating...' : 'Creating...';
    
    const metadata = {
      name: document.getElementById('participantName').value,
      institution: document.getElementById('participantInstitution').value,
      className: document.getElementById('participantClass').value,
      contact: document.getElementById('participantContact').value || '',
      studentId: document.getElementById('studentId').value || '',
      picture: document.getElementById('pictureUrl').value || '',
      inactive: !document.getElementById('participantActive').checked
    };
    
    // Collect additional fields
    document.querySelectorAll('.custom-participant-field').forEach(field => {
      const key = field.querySelector('.custom-field-key').value;
      const value = field.querySelector('.custom-field-value').value;
      if (key && value) {
        metadata[key] = value;
      }
    });
    
    const email = document.getElementById('participantEmail').value;
    
    if (isEdit && participantId) {
      // Update existing participant
      // First, find which event this participant belongs to
      const participant = allParticipantsData.find(p => p.id === participantId);
      if (participant) {
        const response = await fetch('/.netlify/functions/adminParticipants', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'updateParticipantMetadata', 
            token: Admin.token, 
            participantId,
            metadata
          })
        });
        
        const data = await response.json();
        if (response.ok && data.success) {
          Toast?.success('Participant updated successfully!', 'Success');
          showAdvancedParticipants();
        } else {
          throw new Error(data.error || 'Failed to update participant');
        }
      }
    } else {
      // Create new participant
      // We need to assign to an event - let user select
      const eventId = await promptForEventSelection();
      if (!eventId) {
        btn.disabled = false;
        btn.textContent = originalText;
        return;
      }
      
      const response = await fetch('/.netlify/functions/adminParticipants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'generateTokenForEmail', 
          token: Admin.token, 
          eventId,
          email,
          metadata
        })
      });
      
      const data = await response.json();
      if (response.ok && data.success) {
        Toast?.success(`Participant created with token: ${data.token}`, 'Success');
        showAdvancedParticipants();
      } else {
        throw new Error(data.error || 'Failed to create participant');
      }
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function promptForEventSelection() {
  return new Promise((resolve) => {
    // Create a modal for event selection
    const modalHTML = `
      <div id="eventSelectModal" style="position: fixed; inset: 0; background: rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 20px;">
        <div style="background: var(--card-bg); border-radius: var(--radius-lg); padding: 30px; max-width: 500px; width: 100%;">
          <h3 style="margin-top: 0;">Select Event</h3>
          <p style="color: var(--muted-text); margin-bottom: 20px;">
            Please select an event to assign this participant to:
          </p>
          <div id="eventSelectList" style="max-height: 300px; overflow-y: auto; margin-bottom: 20px;">
            <!-- Events will be loaded here -->
          </div>
          <div style="display: flex; gap: 10px;">
            <button class="admin-btn" onclick="selectEventAndClose()">Select</button>
            <button class="admin-btn admin-btn-secondary" onclick="closeEventModal()">Cancel</button>
          </div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    // Load events
    loadEventsForSelection().then(() => {
      window.selectEventAndClose = function() {
        const selected = document.querySelector('input[name="selectedEvent"]:checked');
        if (selected) {
          const modal = document.getElementById('eventSelectModal');
          if (modal) modal.remove();
          resolve(selected.value);
        } else {
          Toast?.warning('Please select an event', 'Selection Required');
        }
      };
      
      window.closeEventModal = function() {
        const modal = document.getElementById('eventSelectModal');
        if (modal) modal.remove();
        resolve(null);
      };
    });
  });
}

async function loadEventsForSelection() {
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvents', token: Admin.token })
    });
    
    const data = await response.json();
    if (response.ok && data.success) {
      const eventsList = document.getElementById('eventSelectList');
      eventsList.innerHTML = '';
      
      data.events.forEach(event => {
        const eventDiv = document.createElement('div');
        eventDiv.style.cssText = 'margin-bottom: 10px; padding: 12px; background: rgba(255,255,255,0.03); border-radius: var(--radius-sm); cursor: pointer;';
        eventDiv.innerHTML = `
          <label style="display: flex; align-items: center; gap: 10px; cursor: pointer; width: 100%;">
            <input type="radio" name="selectedEvent" value="${event.id}" style="margin: 0;">
            <div style="flex: 1;">
              <div style="font-weight: 500;">${event.name}</div>
              <div style="font-size: 0.8rem; color: var(--muted-text);">
                ${event.isActive ? '🟢 Active' : '🔴 Inactive'} • 
                Participants: Loading...
              </div>
            </div>
          </label>
        `;
        eventsList.appendChild(eventDiv);
      });
    }
  } catch (error) {
    console.error('Error loading events:', error);
  }
}

// Helper functions for participant management
function generateStudentId() {
  return 'STU-' + Date.now().toString().slice(-8);
}

function updatePicturePreview(url) {
  const preview = document.getElementById('picturePreview');
  if (!preview) return;
  
  if (url && url.trim()) {
    preview.innerHTML = `<img src="${url}" style="width: 100%; height: 100%; object-fit: cover;">`;
  } else {
    preview.innerHTML = '<span style="font-size: 3rem; color: var(--accent);">👤</span>';
  }
}

async function saveParticipant(isEdit, participantId) {
  const btn = document.getElementById('saveParticipantBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = isEdit ? 'Updating...' : 'Creating...';
    
    const metadata = {
      name: document.getElementById('participantName').value,
      institution: document.getElementById('participantInstitution').value,
      className: document.getElementById('participantClass').value,
      contact: document.getElementById('participantContact').value || '',
      studentId: document.getElementById('studentId').value || '',
      picture: document.getElementById('pictureUrl').value || '',
      inactive: !document.getElementById('participantActive').checked
    };
    
    // Collect additional fields
    document.querySelectorAll('.custom-participant-field').forEach(field => {
      const key = field.querySelector('.custom-field-key').value;
      const value = field.querySelector('.custom-field-value').value;
      if (key && value) {
        metadata[key] = value;
      }
    });
    
    const email = document.getElementById('participantEmail').value;
    
    if (isEdit && participantId) {
      // Update existing participant
      const participant = allParticipantsData.find(p => p.id === participantId);
      if (participant) {
        const response = await fetch('/.netlify/functions/adminParticipants', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'updateParticipantMetadata', 
            token: Admin.token, 
            participantId,
            metadata
          })
        });
        
        const data = await response.json();
        if (response.ok && data.success) {
          Toast?.success('Participant updated successfully!', 'Success');
          showAdvancedParticipants();
        } else {
          throw new Error(data.error || 'Failed to update participant');
        }
      }
    } else {
      // Create new participant
      const eventId = document.getElementById('assignEvent').value;
      if (!eventId) {
        throw new Error('Please select an event');
      }
      
      const response = await fetch('/.netlify/functions/adminParticipants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          action: 'generateTokenForEmail', 
          token: Admin.token, 
          eventId,
          email,
          metadata
        })
      });
      
      const data = await response.json();
      if (response.ok && data.success) {
        Toast?.success(`Participant created with token: ${data.token}`, 'Success');
        showAdvancedParticipants();
      } else {
        throw new Error(data.error || 'Failed to create participant');
      }
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

// ==================== COMPLETED PARTICIPANT MANAGEMENT ====================
async function loadAllParticipants() {
  try {
    console.log('Loading all participants, token exists:', !!Admin.token);
    
    if (!Admin.token) {
      console.error('No admin token found');
      Toast?.error('Please log in again', 'Session Expired');
      logout();
      return;
    }
    
    const response = await fetch('/.netlify/functions/adminAllParticipants', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ 
        token: Admin.token,
        action: 'getAllParticipants'
      })
    });
    
    console.log('Participants response status:', response.status);
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('Participants response error:', errorText);
      throw new Error(`HTTP ${response.status}: ${errorText}`);
    }
    
    const data = await response.json();
    console.log('Participants data:', data);
    
    if (data.success) {
      allParticipantsData = data.participants || [];
      
      // Update statistics
      document.getElementById('totalParticipants').textContent = data.stats?.total || 0;
      document.getElementById('activeParticipants').textContent = data.stats?.active || 0;
      document.getElementById('totalInstitutions').textContent = data.stats?.institutions || 0;
      document.getElementById('tokensGenerated').textContent = data.stats?.tokensGenerated || 0;
      
      // Populate filters
      const institutionFilter = document.getElementById('filterInstitution');
      if (institutionFilter) {
        institutionFilter.innerHTML = '<option value="">All Institutions</option>';
        data.institutions?.forEach(inst => {
          const option = document.createElement('option');
          option.value = inst;
          option.textContent = inst;
          institutionFilter.appendChild(option);
        });
      }
      
      const classFilter = document.getElementById('filterClass');
      if (classFilter) {
        classFilter.innerHTML = '<option value="">All Classes</option>';
        data.classes?.forEach(cls => {
          const option = document.createElement('option');
          option.value = cls;
          option.textContent = cls;
          classFilter.appendChild(option);
        });
      }
      
      renderParticipantsList(allParticipantsData);
      filterParticipants();
    } else {
      throw new Error(data.error || 'Failed to load participants');
    }
  } catch (error) {
    console.error('Error loading participants:', error);
    // Try to get some data from existing participants endpoint as fallback
    await loadParticipantsFallback();
  }
}

async function loadParticipantsFallback() {
  try {
    // Try to get events first, then participants for each event
    const eventsResponse = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvents', token: Admin.token })
    });
    
    if (eventsResponse.ok) {
      const eventsData = await eventsResponse.json();
      if (eventsData.success && eventsData.events) {
        allParticipantsData = [];
        
        // For each event, get participants
        for (const event of eventsData.events.slice(0, 5)) { // Limit to 5 events
          try {
            const participantsResponse = await fetch('/.netlify/functions/adminParticipants', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ 
                action: 'getParticipants', 
                token: Admin.token, 
                eventId: event.id 
              })
            });
            
            if (participantsResponse.ok) {
              const participantsData = await participantsResponse.json();
              if (participantsData.success && participantsData.participants) {
                // Add event info to each participant
                const participantsWithEvent = participantsData.participants.map(p => ({
                  ...p,
                  eventName: event.name,
                  eventId: event.id
                }));
                allParticipantsData.push(...participantsWithEvent);
              }
            }
          } catch (e) {
            console.log('Error loading participants for event:', event.id, e);
          }
        }
        
        if (allParticipantsData.length > 0) {
          // Update statistics with fallback data
          document.getElementById('totalParticipants').textContent = allParticipantsData.length;
          document.getElementById('activeParticipants').textContent = allParticipantsData.filter(p => p.used).length;
          document.getElementById('totalInstitutions').textContent = 0;
          document.getElementById('tokensGenerated').textContent = allParticipantsData.length;
          
          renderParticipantsList(allParticipantsData);
          filterParticipants();
          return;
        }
      }
    }
    
    // If all else fails, show error
    document.getElementById('participantsContainer').innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--danger);">
        Failed to load participants: Function not available
        <br><br>
        <button class="admin-btn admin-btn-secondary" onclick="loadAllParticipants()">
          Retry
        </button>
      </div>
    `;
  } catch (fallbackError) {
    console.error('Fallback also failed:', fallbackError);
    document.getElementById('participantsContainer').innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--danger);">
        Failed to load participants: ${fallbackError.message}
      </div>
    `;
  }
}

// Helper function as fallback
async function getMockParticipantsData() {
  try {
    // Try to get real participants from existing function
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getParticipants', 
        token: Admin.token,
        eventId: 'all'  // Try to get all participants
      })
    });
    
    if (response.ok) {
      const data = await response.json();
      if (data.success && data.participants) {
        return data.participants.map(p => ({
          ...p,
          eventName: 'Unknown Event',
          metadata: p.metadata || {}
        }));
      }
    }
  } catch (e) {
    console.log('Using mock data:', e);
  }
  
  // Return empty array if nothing works
  return [];
}

function renderParticipantsList(participants) {
  const container = document.getElementById('participantsContainer');
  
  if (participants.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 60px 20px; color: var(--muted-text);">
        No participants found. Create your first participant!
      </div>
    `;
    document.getElementById('participantCount').textContent = 'Showing 0 participants';
    return;
  }
  
  const participantsHTML = `
    <div style="margin-bottom: 15px; display: flex; gap: 10px; align-items: center;">
      <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
        <input type="checkbox" id="selectAllParticipants" onchange="toggleSelectAllGlobalParticipants(this)">
        <span>Select All</span>
      </label>
      <button class="admin-btn admin-btn-danger" onclick="bulkDeleteSelectedGlobalParticipants()" style="padding: 8px 16px; font-size: 0.9rem;">
        🗑️ Delete Selected (<span id="selectedGlobalCount">0</span>)
      </button>
      <button class="admin-btn admin-btn-danger" onclick="deleteAllUnusedGlobalParticipants()" style="padding: 8px 16px; font-size: 0.9rem;">
        🗑️ Delete All Unused
      </button>
    </div>
    
    <div style="overflow-x: auto;">
      <table style="width: 100%; border-collapse: collapse;">
        <thead>
          <tr style="background: rgba(255,255,255,0.05);">
            <th style="padding: 12px; text-align: left; width: 40px;">
              <input type="checkbox" disabled style="opacity: 0;">
            </th>
            <th style="padding: 12px; text-align: left;">Name/Email</th>
            <th style="padding: 12px; text-align: left;">Event</th>
            <th style="padding: 12px; text-align: left;">Institution</th>
            <th style="padding: 12px; text-align: left;">Class</th>
            <th style="padding: 12px; text-align: left;">Status</th>
            <th style="padding: 12px; text-align: left;">Token</th>
            <th style="padding: 12px; text-align: left; width: 150px;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${participants.map(p => `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
              <td style="padding: 12px;">
                <input type="checkbox" class="global-participant-checkbox" value="${p.id}" 
                       onchange="toggleGlobalParticipantSelection('${p.id}', this.checked)">
              </td>
              <td style="padding: 12px;">
                <div style="font-weight: 500;">${p.metadata?.name || p.email}</div>
                <div style="font-size: 0.8rem; color: var(--muted-text);">${p.email}</div>
              </td>
              <td style="padding: 12px;">
                <div style="font-size: 0.9rem;">${p.eventName || 'Unknown'}</div>
                <div style="font-size: 0.8rem; color: var(--muted-text);">
                  ${p.eventActive ? '🟢 Active' : '🔴 Inactive'}
                </div>
              </td>
              <td style="padding: 12px;">
                ${p.metadata?.institution ? `
                  <span style="padding: 4px 8px; background: rgba(138, 43, 226, 0.1); color: var(--accent); border-radius: 12px; font-size: 0.75rem;">
                    ${p.metadata.institution}
                  </span>
                ` : '—'}
              </td>
              <td style="padding: 12px;">
                ${p.metadata?.className || '—'}
              </td>
              <td style="padding: 12px;">
                <span style="padding: 4px 8px; background: ${p.used ? 'rgba(76, 175, 80, 0.1)' : 'rgba(255, 152, 0, 0.1)'}; 
                     color: ${p.used ? '#4caf50' : '#ff9800'}; border-radius: 12px; font-size: 0.75rem;">
                  ${p.used ? '✅ Used' : '⏳ Unused'}
                </span>
              </td>
              <td style="padding: 12px; font-family: monospace; font-size: 0.85rem;">
                ${p.token ? p.token.substring(0, 8) + '...' : '—'}
              </td>
              <td style="padding: 12px;">
                <div style="display: flex; gap: 5px; flex-wrap: wrap;">
                  <button class="admin-btn" onclick="viewParticipantDetails('${p.id}')" style="padding: 6px 10px; font-size: 0.8rem;">
                    View
                  </button>
                  <button class="admin-btn admin-btn-info" onclick="editParticipant('${p.id}')" style="padding: 6px 10px; font-size: 0.8rem;">
                    Edit
                  </button>
                  <button class="admin-btn admin-btn-danger" onclick="deleteParticipant('${p.id}')" style="padding: 6px 10px; font-size: 0.8rem;">
                    Delete
                  </button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
  
  container.innerHTML = participantsHTML;
  document.getElementById('participantCount').textContent = `Showing ${participants.length} participants`;
  updateGlobalSelectedCount();
}

// Global participant selection tracking
let selectedGlobalParticipantIds = new Set();

function toggleGlobalParticipantSelection(participantId, isSelected) {
  if (isSelected) {
    selectedGlobalParticipantIds.add(participantId);
  } else {
    selectedGlobalParticipantIds.delete(participantId);
  }
  updateGlobalSelectedCount();
}

function toggleSelectAllGlobalParticipants(checkbox) {
  const checkboxes = document.querySelectorAll('.global-participant-checkbox');
  checkboxes.forEach(cb => {
    cb.checked = checkbox.checked;
    toggleGlobalParticipantSelection(cb.value, checkbox.checked);
  });
}

function updateGlobalSelectedCount() {
  const countEl = document.getElementById('selectedGlobalCount');
  if (countEl) {
    countEl.textContent = selectedGlobalParticipantIds.size;
  }
}

async function bulkDeleteSelectedGlobalParticipants() {
  if (selectedGlobalParticipantIds.size === 0) {
    Toast?.warning('Please select participants to delete', 'No Selection');
    return;
  }
  
  if (!confirm(`Delete ${selectedGlobalParticipantIds.size} selected participant(s)? This cannot be undone!`)) {
    return;
  }
  
  try {
    Toast?.info('Deleting participants...', 'Processing');
    
    let deletedCount = 0;
    let failedCount = 0;
    
    for (const participantId of selectedGlobalParticipantIds) {
      try {
        const response = await fetch('/.netlify/functions/adminAllParticipants', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'deleteParticipantProfile', 
            token: Admin.token, 
            participantId 
          })
        });
        
        const data = await response.json();
        if (response.ok && data.success) {
          deletedCount++;
        } else {
          failedCount++;
        }
      } catch (error) {
        failedCount++;
      }
    }
    
    Toast?.success(
      `Deleted ${deletedCount} participant(s)${failedCount > 0 ? `, ${failedCount} failed` : ''}`, 
      'Complete'
    );
    
    selectedGlobalParticipantIds.clear();
    await loadAllParticipants();
    
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

async function deleteAllUnusedGlobalParticipants() {
  // Filter unused participants from current view
  const unusedParticipants = allParticipantsData.filter(p => !p.used);
  
  if (unusedParticipants.length === 0) {
    Toast?.info('No unused participants found', 'Info');
    return;
  }
  
  if (!confirm(`Delete all ${unusedParticipants.length} unused participant(s)? This cannot be undone!`)) {
    return;
  }
  
  try {
    Toast?.info('Deleting unused participants...', 'Processing');
    
    let deletedCount = 0;
    let failedCount = 0;
    
    for (const participant of unusedParticipants) {
      try {
        const response = await fetch('/.netlify/functions/adminAllParticipants', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'deleteParticipantProfile', 
            token: Admin.token, 
            participantId: participant.id 
          })
        });
        
        const data = await response.json();
        if (response.ok && data.success) {
          deletedCount++;
        } else {
          failedCount++;
        }
      } catch (error) {
        failedCount++;
      }
    }
    
    Toast?.success(
      `Deleted ${deletedCount} unused participant(s)${failedCount > 0 ? `, ${failedCount} failed` : ''}`, 
      'Complete'
    );
    
    await loadAllParticipants();
    
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

function filterParticipants() {
  const searchTerm = document.getElementById('searchParticipants').value.toLowerCase();
  const institutionFilter = document.getElementById('filterInstitution').value;
  const classFilter = document.getElementById('filterClass').value;
  const statusFilter = document.getElementById('filterStatus').value;
  
  const filtered = allParticipantsData.filter(p => {
    // Search filter
    const matchesSearch = !searchTerm || 
      (p.email && p.email.toLowerCase().includes(searchTerm)) ||
      (p.metadata?.name && p.metadata.name.toLowerCase().includes(searchTerm)) ||
      (p.eventName && p.eventName.toLowerCase().includes(searchTerm));
    
    // Institution filter
    const matchesInstitution = !institutionFilter || 
      (p.metadata?.institution && p.metadata.institution === institutionFilter);
    
    // Class filter
    const matchesClass = !classFilter || 
      (p.metadata?.className && p.metadata.className === classFilter);
    
    // Status filter
    const matchesStatus = !statusFilter || 
      (statusFilter === 'active' && p.used) ||
      (statusFilter === 'inactive' && !p.used);
    
    return matchesSearch && matchesInstitution && matchesClass && matchesStatus;
  });
  
  renderParticipantsList(filtered);
}

async function viewParticipantDetails(participantId) {
  try {
    const participant = allParticipantsData.find(p => p.id === participantId);
    if (!participant) return;
    
    // Get participant's submissions if any
    const response = await fetch('/.netlify/functions/adminResults', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getResults', 
        token: Admin.token, 
        eventId: participant.eventId 
      })
    });
    
    let submissionData = null;
    if (response.ok) {
      const data = await response.json();
      if (data.success && data.results) {
        submissionData = data.results.find(s => s.token === participant.token);
      }
    }
    
    showParticipantDetailsModal(participant, participant.eventName, submissionData);
  } catch (error) {
    showMessage('errorMessage', 'Error loading participant details: ' + error.message);
  }
}

function showParticipantDetailsModal(participant, eventName, submissionData) {
  const profilePicture = participant.metadata?.picture || 
    `https://ui-avatars.com/api/?name=${encodeURIComponent(participant.metadata?.name || participant.email)}&background=8a2be2&color=fff&size=100`;
  
  const modalHTML = `
    <div id="participantModal" style="position: fixed; inset: 0; background: rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 20px;">
      <div style="background: var(--card-bg); border-radius: var(--radius-lg); padding: 30px; max-width: 800px; width: 100%; max-height: 90vh; overflow-y: auto; position: relative;">
        <button onclick="closeParticipantModal()" style="position: absolute; top: 15px; right: 15px; background: rgba(255,255,255,0.1); border: none; color: var(--text-color); font-size: 24px; cursor: pointer; padding: 5px 12px; border-radius: 50%; width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; transition: all 0.2s;">×</button>
        
        <div style="display: flex; align-items: center; gap: 20px; margin-bottom: 30px; flex-wrap: wrap;">
          <img src="${profilePicture}" style="width: 100px; height: 100px; border-radius: 50%; object-fit: cover; border: 3px solid var(--accent);">
          <div style="flex: 1;">
            <h2 style="margin: 0 0 10px 0;">${participant.metadata?.name || 'Unnamed Participant'}</h2>
            <div style="color: var(--muted-text);">
              ${participant.email}
              ${participant.metadata?.institution ? `<div style="margin-top: 5px;">🏫 ${participant.metadata.institution}</div>` : ''}
              ${participant.metadata?.className ? `<div style="margin-top: 5px;">📚 Class: ${participant.metadata.className}</div>` : ''}
            </div>
          </div>
        </div>
        
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 30px;">
          <div style="padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
            <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Status</div>
            <div style="font-size: 1.2rem; font-weight: 600; color: ${participant.used ? '#4caf50' : '#ff9800'}">
              ${participant.used ? '✅ Used' : '⏳ Unused'}
            </div>
          </div>
          
          <div style="padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
            <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Token</div>
            <div style="font-family: monospace; font-size: 1.1rem; font-weight: 600; color: var(--accent);">
              ${participant.token}
            </div>
          </div>
          
          <div style="padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
            <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Event</div>
            <div style="font-size: 1rem;">
              ${eventName || 'Unknown Event'}
            </div>
          </div>
          
          <div style="padding: 15px; background: rgba(255,255,255,0.03); border-radius: var(--radius-md);">
            <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Joined</div>
            <div style="font-size: 0.9rem;">
              ${new Date(participant.createdAt).toLocaleString()}
            </div>
          </div>
        </div>
        
        ${participant.metadata?.contact || participant.metadata?.studentId ? `
          <div style="margin-bottom: 30px;">
            <h3 style="margin-bottom: 15px;">Contact Information</h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px;">
              ${participant.metadata?.contact ? `
                <div style="padding: 12px; background: rgba(255,255,255,0.02); border-radius: var(--radius-sm);">
                  <div style="font-size: 0.9rem; color: var(--muted-text);">Phone</div>
                  <div>${participant.metadata.contact}</div>
                </div>
              ` : ''}
              
              ${participant.metadata?.studentId ? `
                <div style="padding: 12px; background: rgba(255,255,255,0.02); border-radius: var(--radius-sm);">
                  <div style="font-size: 0.9rem; color: var(--muted-text);">Student ID</div>
                  <div>${participant.metadata.studentId}</div>
                </div>
              ` : ''}
            </div>
          </div>
        ` : ''}
        
        ${submissionData ? `
          <div style="margin-bottom: 30px;">
            <h3 style="margin-bottom: 15px;">Quiz Results</h3>
            <div style="background: rgba(76, 175, 80, 0.1); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(76, 175, 80, 0.3);">
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 20px;">
                <div>
                  <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Score</div>
                  <div style="font-size: 2rem; font-weight: 700; color: var(--success);">
                    ${submissionData.score}/${submissionData.maxScore}
                  </div>
                </div>
                
                <div>
                  <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Percentage</div>
                  <div style="font-size: 2rem; font-weight: 700; color: var(--accent);">
                    ${submissionData.percentage}%
                  </div>
                </div>
                
                <div>
                  <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Time Spent</div>
                  <div style="font-size: 1rem;">
                    ${submissionData.timeSpent || 'N/A'}
                  </div>
                </div>
                
                <div>
                  <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Submitted</div>
                  <div style="font-size: 0.9rem;">
                    ${new Date(submissionData.submittedAt).toLocaleString()}
                  </div>
                </div>
                
                <div>
                  <div style="font-size: 0.9rem; color: var(--muted-text); margin-bottom: 5px;">Type</div>
                  <div style="font-size: 1rem; color: ${submissionData.autoSubmitted ? '#ff9800' : '#4caf50'}">
                    ${submissionData.autoSubmitted ? '⏱️ Auto' : '✏️ Manual'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ` : ''}
        
        <div style="display: flex; gap: 10px; margin-top: 30px;">
          <button class="admin-btn admin-btn-info" onclick="copyToken('${participant.token}')">
            Copy Token
          </button>
          <button class="admin-btn" onclick="showAdvancedParticipants(); editParticipant('${participant.id}')">
            Edit Participant
          </button>
          <button class="admin-btn admin-btn-secondary" onclick="closeParticipantModal()">
            Close
          </button>
        </div>
      </div>
    </div>
  `;
  
  // Remove any existing modal
  const existingModal = document.getElementById('participantModal');
  if (existingModal) existingModal.remove();
  
  // Add new modal
  document.body.insertAdjacentHTML('beforeend', modalHTML);
}

function closeParticipantModal() {
  const modal = document.getElementById('participantModal');
  if (modal) {
    modal.remove();
  }
}

function copyToken(token) {
  navigator.clipboard.writeText(token).then(() => {
    Toast?.success('Token copied to clipboard!', 'Success');
  }).catch(err => {
    console.error('Copy failed:', err);
  });
}

async function editParticipant(participantId) {
  try {
    const participant = allParticipantsData.find(p => p.id === participantId);
    if (!participant) return;
    
    showCreateParticipantForm(participantId, participant);
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

async function deleteParticipant(participantId) {
  if (!confirm('Delete this participant? This action cannot be undone.')) return;
  
  try {
    const response = await fetch('/.netlify/functions/adminAllParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'deleteParticipantProfile', 
        token: Admin.token, 
        participantId 
      })
    });
    
    const data = await response.json();
    if (response.ok && data.success) {
      Toast?.success('Participant deleted!', 'Success');
      showAdvancedParticipants();
    } else {
      showMessage('errorMessage', data.error || 'Failed to delete participant');
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

async function loadEventsForDropdown() {
  const selectElement = document.getElementById('assignEvent') || 
                        document.getElementById('importEventId') || 
                        document.getElementById('tokenEventId');
  
  if (!selectElement) return;
  
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvents', token: Admin.token })
    });
    
    const data = await response.json();
    if (response.ok && data.success) {
      selectElement.innerHTML = '<option value="">Select an event...</option>';
      data.events.forEach(event => {
        const option = document.createElement('option');
        option.value = event.id;
        option.textContent = `${event.name} (${event.isActive ? 'Active' : 'Inactive'})`;
        selectElement.appendChild(option);
      });
    }
  } catch (error) {
    console.error('Error loading events:', error);
  }
}

// functions for bulk operations
function showBulkImportParticipants() {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="showAdvancedParticipants()">← Back to Participants</button>
        <h3 style="margin: 0;">Bulk Import Participants</h3>
      </div>
    </div>
    
    <div style="background: rgba(255, 152, 0, 0.1); border: 1px solid rgba(255, 152, 0, 0.3); border-radius: var(--radius-md); padding: 20px; margin-bottom: 20px;">
      <h4 style="margin-top: 0; color: #ff9800;">📋 Import Format</h4>
      <p style="margin: 10px 0; font-size: 0.9rem;">Format: CSV or JSON with the following columns:</p>
      <pre style="background: rgba(0,0,0,0.3); padding: 15px; border-radius: var(--radius-sm); overflow: auto; font-size: 0.85rem;">
email,name,institution,class
student1@example.com,John Doe,ABC School,10th
student2@example.com,Jane Smith,XYZ College,12th</pre>
    </div>
    
    <form id="bulkImportForm" class="admin-form">
      <div style="margin-bottom: 15px;">
        <label style="display: block; margin-bottom: 8px; font-weight: 500;">Select Event</label>
        <select class="admin-input" id="importEventId" required>
          <option value="">Select an event...</option>
        </select>
      </div>
      
      <textarea class="admin-input" id="participantsData" placeholder="Paste CSV data or JSON array here..." rows="10" style="font-family: monospace;" required></textarea>
      
      <div style="margin: 15px 0;">
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
          <input type="checkbox" id="sendEmailNotifications" checked>
          <span>Send email notifications to participants</span>
        </label>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn admin-btn-warning" id="importBtn">Import Participants</button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="showAdvancedParticipants()">Cancel</button>
      </div>
    </form>
  `;
  
  // Load events for dropdown
  loadEventsForImport();
  
  document.getElementById('bulkImportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await bulkImportParticipants();
  });
}

async function loadEventsForImport() {
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvents', token: Admin.token })
    });
    
    const data = await response.json();
    if (response.ok && data.success) {
      const eventSelect = document.getElementById('importEventId');
      data.events.forEach(event => {
        const option = document.createElement('option');
        option.value = event.id;
        option.textContent = `${event.name} (${event.isActive ? 'Active' : 'Inactive'})`;
        eventSelect.appendChild(option);
      });
    }
  } catch (error) {
    console.error('Error loading events:', error);
  }
}

async function bulkImportParticipants() {
  const btn = document.getElementById('importBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = 'Importing...';
    
    const eventId = document.getElementById('importEventId').value;
    const participantsText = document.getElementById('participantsData').value;
    const sendEmail = document.getElementById('sendEmailNotifications').checked;
    
    if (!eventId) {
      throw new Error('Please select an event');
    }
    
    let participants;
    try {
      // Try to parse as JSON first
      participants = JSON.parse(participantsText);
    } catch {
      // If not JSON, parse as CSV
      participants = parseCSV(participantsText);
    }
    
    if (!Array.isArray(participants) || participants.length === 0) {
      throw new Error('Invalid data format. Please provide valid CSV or JSON array.');
    }
    
    const response = await fetch('/.netlify/functions/adminAllParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'bulkImport', 
        token: Admin.token,
        participantData: { participants, eventId }
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      Toast?.success(`Imported ${data.imported} participants, ${data.failed} failed`, 'Import Complete');
      showAdvancedParticipants();
    } else {
      showMessage('errorMessage', data.error || 'Import failed');
      btn.disabled = false;
      btn.textContent = originalText;
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

function parseCSV(csvText) {
  const lines = csvText.trim().split('\n');
  const headers = lines[0].split(',').map(h => h.trim());
  const participants = [];
  
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',').map(v => v.trim());
    const participant = {};
    headers.forEach((header, index) => {
      participant[header] = values[index] || '';
    });
    participants.push(participant);
  }
  
  return participants;
}

function showBulkTokenGenerator() {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="showAdvancedParticipants()">← Back to Participants</button>
        <h3 style="margin: 0;">Bulk Token Generator</h3>
      </div>
    </div>
    
    <form id="bulkTokenForm" class="admin-form">
      <div style="margin-bottom: 15px;">
        <label style="display: block; margin-bottom: 8px; font-weight: 500;">Select Event</label>
        <select class="admin-input" id="tokenEventId" required>
          <option value="">Select an event...</option>
        </select>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
        <input type="number" class="admin-input" id="tokenCount" placeholder="Number of tokens" min="1" max="1000" value="10" required>
        <input type="text" class="admin-input" id="tokenPrefix" placeholder="Token prefix (optional)">
      </div>
      
      <div style="margin: 15px 0;">
        <label style="display: block; margin-bottom: 8px; font-weight: 500;">Token Type</label>
        <div style="display: flex; gap: 15px;">
          <label style="display: flex; align-items: center; gap: 8px;">
            <input type="radio" name="tokenType" value="anonymous" checked>
            <span>Anonymous tokens</span>
          </label>
          <label style="display: flex; align-items: center; gap: 8px;">
            <input type="radio" name="tokenType" value="numbered">
            <span>Numbered tokens</span>
          </label>
        </div>
      </div>
      
      <div style="display: flex; gap: 10px; margin-top: 20px;">
        <button type="submit" class="admin-btn admin-btn-warning" id="generateBtn">Generate Tokens</button>
        <button type="button" class="admin-btn admin-btn-secondary" onclick="showAdvancedParticipants()">Cancel</button>
      </div>
    </form>
  `;
  
  // Load events for dropdown
  loadEventsForTokenGeneration();
  
  document.getElementById('bulkTokenForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await bulkGenerateTokens();
  });
}

async function bulkGenerateTokens() {
  const btn = document.getElementById('generateBtn');
  const originalText = btn.textContent;
  
  try {
    btn.disabled = true;
    btn.textContent = 'Generating...';
    
    const eventId = document.getElementById('tokenEventId').value;
    const count = parseInt(document.getElementById('tokenCount').value);
    const prefix = document.getElementById('tokenPrefix').value;
    const tokenType = document.querySelector('input[name="tokenType"]:checked').value;
    
    if (!eventId) {
      throw new Error('Please select an event');
    }
    
    // Generate tokens in batches
    const batchSize = 50;
    const batches = Math.ceil(count / batchSize);
    let generatedCount = 0;
    
    for (let i = 0; i < batches; i++) {
      const batchCount = Math.min(batchSize, count - i * batchSize);
      
      // For anonymous tokens, we don't need email
      if (tokenType === 'anonymous') {
        for (let j = 0; j < batchCount; j++) {
          const token = prefix + Math.random().toString(36).substring(2, 15);
          
          await fetch('/.netlify/functions/adminParticipants', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              action: 'generateTokenForEmail', 
              token: Admin.token, 
              eventId,
              email: `anonymous_${Date.now()}_${j}@example.com`,
              customToken: token
            })
          });
          
          generatedCount++;
        }
      } else if (tokenType === 'numbered') {
        for (let j = 0; j < batchCount; j++) {
          const token = prefix + (i * batchSize + j + 1).toString().padStart(4, '0');
          
          await fetch('/.netlify/functions/adminParticipants', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              action: 'generateTokenForEmail', 
              token: Admin.token, 
              eventId,
              email: `participant_${token}@example.com`,
              customToken: token
            })
          });
          
          generatedCount++;
        }
      }
    }
    
    Toast?.success(`Generated ${generatedCount} tokens`, 'Success');
    showAdvancedParticipants();
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function loadEventsForTokenGeneration() {
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvents', token: Admin.token })
    });
    
    const data = await response.json();
    if (response.ok && data.success) {
      const eventSelect = document.getElementById('tokenEventId');
      data.events.forEach(event => {
        if (event.isActive) {
          const option = document.createElement('option');
          option.value = event.id;
          option.textContent = `${event.name} (Active)`;
          eventSelect.appendChild(option);
        }
      });
    }
  } catch (error) {
    console.error('Error loading events:', error);
  }
}

function exportParticipants() {
  try {
    // Filter participants if needed
    const filteredParticipants = allParticipantsData || [];
    
    const exportData = filteredParticipants.map(p => ({
      name: p.metadata?.name || '',
      email: p.email,
      institution: p.metadata?.institution || '',
      class: p.metadata?.className || '',
      event: p.eventName || '',
      token: p.token || '',
      status: p.used ? 'Used' : 'Unused',
      created: p.createdAt ? new Date(p.createdAt).toLocaleString() : '',
      started: p.startedAt ? new Date(p.startedAt).toLocaleString() : ''
    }));
    
    // Create CSV
    let csv = 'Name,Email,Institution,Class,Event,Token,Status,Created At,Started At\n';
    exportData.forEach(p => {
      csv += `"${p.name}","${p.email}","${p.institution}","${p.class}","${p.event}","${p.token}","${p.status}","${p.created}","${p.started}"\n`;
    });
    
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `participants_export_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    Toast?.success(`Exported ${exportData.length} participants`, 'Export Complete');
  } catch (error) {
    showMessage('errorMessage', 'Export failed: ' + error.message);
  }
}

// ==================== LOGOUT ====================
async function logout() {
  try {
    if (Admin.token) {
      await fetch('/.netlify/functions/adminAuth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout', token: Admin.token })
      });
    }
  } catch (error) {
    console.log('Logout error:', error);
  } finally {
    Admin.clearSession();
    showMessage('successMessage', 'Logged out successfully', false);
    setTimeout(() => showSection('loginSection'), 1000);
  }
}

// ==================== EVENT SELECTOR ====================
async function showEventSelector(actionType) {
  try {
    const response = await fetch('/.netlify/functions/adminEvents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEvents', token: Admin.token })
    });
    
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error);
    
    document.getElementById('dashboardContent').innerHTML = `
      <div style="margin-bottom: 20px;">
        <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
          <button class="admin-btn admin-btn-secondary" onclick="showDashboard()">← Back</button>
          <h3 style="margin: 0;">Select Event for ${actionType === 'participants' ? 'Participants' : 'Results'}</h3>
        </div>
      </div>
      
      <div style="background: rgba(255, 255, 255, 0.02); padding: 20px; border-radius: var(--radius-md); border: 1px solid rgba(255, 255, 255, 0.05);">
        <div id="eventsList">
          ${data.events.length === 0 ? 
            '<div style="text-align: center; padding: 40px;">No events found.</div>' : 
            data.events.map(event => `
              <div style="padding: 15px; background: rgba(255, 255, 255, 0.03); border-radius: var(--radius-sm); margin-bottom: 10px; cursor: pointer; transition: all var(--transition-fast);"
                   onclick="${actionType === 'participants' ? 'manageEventParticipants' : 'viewEventResults'}('${event.id}')">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <div>
                    <strong>${event.name}</strong>
                    <div style="font-size: 0.85rem; color: var(--muted-text); margin-top: 5px;">
                      ${event.isActive ? '🟢 Active' : '🔴 Inactive'} | 
                      Created: ${new Date(event.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <span style="color: var(--accent);">→</span>
                </div>
              </div>
            `).join('')}
        </div>
      </div>
    `;
  } catch (error) {
    showMessage('errorMessage', 'Error loading events: ' + error.message);
  }
}

// ==================== INITIALIZATION ====================
document.addEventListener('DOMContentLoaded', async () => {
  const isLoggedIn = await Admin.checkSession();
  if (isLoggedIn) {
    showDashboard();
  } else {
    showSection('loginSection');
  }
  
  // Tab switching
  document.querySelectorAll('.admin-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const tabName = tab.dataset.tab;
      showSection(tabName + 'Section');
    });
  });
  
  // Password strength
  document.getElementById('newPassword')?.addEventListener('input', (e) => {
    checkPasswordStrength(e.target.value);
  });
  
  // Login form
  document.getElementById('loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = document.getElementById('loginPassword').value;
    const btn = document.getElementById('loginBtn');
    
    btn.disabled = true;
    btn.textContent = 'Logging in...';
    
    try {
      const response = await fetch('/.netlify/functions/adminAuth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', password })
      });
      
      const data = await response.json();
      
      if (response.ok && data.success) {
        Admin.setSession(data.token, data.expiresAt);
        showMessage('successMessage', 'Login successful!', false);
        setTimeout(showDashboard, 1000);
      } else {
        showMessage('errorMessage', data.error || 'Login failed');
        document.getElementById('loginPassword').value = '';
      }
    } catch (error) {
      showMessage('errorMessage', 'Network error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Login';
    }
  });
  
  // Change password form
  document.getElementById('changePasswordForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    const btn = document.getElementById('changePasswordBtn');
    
    if (newPassword !== confirmPassword) {
      showMessage('errorMessage', 'Passwords do not match');
      return;
    }
    
    if (newPassword.length < 6) {
      showMessage('errorMessage', 'Password must be at least 6 characters');
      return;
    }
    
    btn.disabled = true;
    btn.textContent = 'Changing...';
    
    try {
      const response = await fetch('/.netlify/functions/adminAuth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'changePassword',
          token: Admin.token,
          currentPassword,
          newPassword
        })
      });
      
      const data = await response.json();
      
      if (response.ok && data.success) {
        showMessage('successMessage', 'Password changed!', false);
        document.getElementById('changePasswordForm').reset();
        document.getElementById('passwordStrengthBar').style.width = '0%';
        setTimeout(logout, 2000);
      } else {
        showMessage('errorMessage', data.error || 'Failed to change password');
      }
    } catch (error) {
      showMessage('errorMessage', 'Network error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Change Password';
    }
  });
  
  // Quick action buttons
  document.getElementById('manageEventsBtn')?.addEventListener('click', () => {
    showSection('dashboardSection');
    setTimeout(loadEventManagement, 100);
  });
  
  document.getElementById('manageQuestionsBtn')?.addEventListener('click', () => {
    showSection('dashboardSection');
    setTimeout(loadEventManagement, 100);
  });
  
  document.getElementById('manageParticipantsBtn')?.addEventListener('click', () => {
    showSection('dashboardSection');
    setTimeout(() => {
      showEventSelector('participants');
    }, 100);
  });
  
  document.getElementById('manageAllQuestionsBtn')?.addEventListener('click', () => {
  showSection('dashboardSection');
  setTimeout(() => {
    showAllQuestionsDashboard();
  }, 100);
  });
  
  document.getElementById('viewResultsBtn')?.addEventListener('click', () => {
    showSection('dashboardSection');
    setTimeout(() => {
      showEventSelector('results');
    }, 100);
  });
  
  document.getElementById('advancedParticipantsBtn')?.addEventListener('click', () => {
  showSection('dashboardSection');
  setTimeout(() => {
    showAdvancedParticipants();
  }, 100);
  });
  
  document.getElementById('analyticsBtn')?.addEventListener('click', () => {
  showAnalyticsDashboard();
  });
  
  document.getElementById('settingsBtn')?.addEventListener('click', () => {
    Toast?.info('System settings', 'Coming Soon');
  });
  
  document.getElementById('logoutBtn')?.addEventListener('click', logout);
});

// ==================== RESULTS VIEW ====================
async function viewEventResults(eventId) {
  currentEventId = eventId;
  
  try {
    const [eventRes, resultsRes] = await Promise.all([
      fetch('/.netlify/functions/adminEvents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'getEvent', token: Admin.token, eventId })
      }),
      fetch('/.netlify/functions/adminResults', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'getResults', token: Admin.token, eventId })
      })
    ]);
    
    const eventData = await eventRes.json();
    const resultsData = await resultsRes.json();
    
    if (!eventRes.ok || !resultsRes.ok) throw new Error('Failed to load data');
    
    renderResultsView(eventData.event, resultsData.results || [], resultsData.stats || {});
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

function renderResultsView(event, results, stats) {
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <button class="admin-btn admin-btn-secondary" onclick="showEventSelector('results')">← Back to Event Selection</button>
        <h3 style="margin: 0;">Results: ${event.name}</h3>
      </div>
      <div style="color: var(--muted-text);">${results.length} submissions</div>
    </div>
    
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 15px; margin-bottom: 30px;">
      <div style="padding: 20px; background: rgba(76, 175, 80, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(76, 175, 80, 0.3);">
        <div style="font-size: 2rem; font-weight: 700; color: #4caf50;">${stats.averageScore || 0}</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Average Score</div>
      </div>
      <div style="padding: 20px; background: rgba(33, 150, 243, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(33, 150, 243, 0.3);">
        <div style="font-size: 2rem; font-weight: 700; color: #2196f3;">${stats.averagePercentage || 0}%</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Average %</div>
      </div>
      <div style="padding: 20px; background: rgba(255, 152, 0, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(255, 152, 0, 0.3);">
        <div style="font-size: 2rem; font-weight: 700; color: #ff9800;">${results.length || 0}</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Total Submissions</div>
      </div>
      <div style="padding: 20px; background: rgba(244, 67, 54, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(244, 67, 54, 0.3);">
        <div style="font-size: 2rem; font-weight: 700; color: #f44336;">${stats.autoSubmittedCount || 0}</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Auto-submitted</div>
      </div>
    </div>
    
    <div style="display: flex; gap: 10px; margin-bottom: 20px;">
      <button class="admin-btn admin-btn-info" onclick="exportResults('${event.id}')">📤 Export CSV</button>
    </div>
    
    <div style="overflow-x: auto;">
      <table style="width: 100%; border-collapse: collapse;">
        <thead>
          <tr style="background: rgba(255,255,255,0.05);">
            <th style="padding: 12px; text-align: left;">Name</th>
            <th style="padding: 12px; text-align: left;">Institution</th>
            <th style="padding: 12px; text-align: left;">Class</th>
            <th style="padding: 12px; text-align: left;">Token</th>
            <th style="padding: 12px; text-align: left;">Score</th>
            <th style="padding: 12px; text-align: left;">Percentage</th>
            <th style="padding: 12px; text-align: left;">Time Spent</th>
            <th style="padding: 12px; text-align: left;">Submitted At</th>
            <th style="padding: 12px; text-align: left;">Type</th>
            <th style="padding: 12px; text-align: left;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${results.length === 0 ? 
            `<tr><td colspan="10" style="padding: 40px; text-align: center; color: var(--muted-text);">No submissions yet</td></tr>` : 
            results.map(renderResultRow).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderResultRow(result) {
  const submittedAt = result.submittedAt ? 
    new Date(result.submittedAt).toLocaleString() : 
    'Unknown';
  
  const type = result.autoSubmitted ? 
    `<span style="color: #ff9800;">Auto</span>` : 
    `<span style="color: #4caf50;">Manual</span>`;
  
  // Calculate time spent if available
  const timeSpent = result.timeSpent || result.duration || 'N/A';
  
  return `
    <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
      <td style="padding: 12px;">${result.name || result.participantName || '—'}</td>
      <td style="padding: 12px;">${result.institution || '—'}</td>
      <td style="padding: 12px;">${result.className || '—'}</td>
      <td style="padding: 12px; font-family: monospace; font-size: 0.9rem;">${result.token || result.id}</td>
      <td style="padding: 12px; font-weight: 600;">${result.score} / ${result.maxScore}</td>
      <td style="padding: 12px;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <span>${result.percentage}%</span>
          <div style="flex: 1; height: 6px; background: rgba(255,255,255,0.1); border-radius: 3px; overflow: hidden;">
            <div style="width: ${result.percentage}%; height: 100%; background: ${getPercentageColor(result.percentage)};"></div>
          </div>
        </div>
      </td>
      <td style="padding: 12px;">${timeSpent}</td>
      <td style="padding: 12px; font-size: 0.9rem;">${submittedAt}</td>
      <td style="padding: 12px;">${type}</td>
      <td style="padding: 12px;">
        <button class="admin-btn" style="padding: 6px 12px; font-size: 0.85rem;" 
                onclick="viewParticipantFromResult('${result.token}', '${result.eventId}')">
          Profile
        </button>
      </td>
    </tr>
  `;
}

function getPercentageColor(percentage) {
  if (percentage >= 80) return '#4caf50';
  if (percentage >= 60) return '#8bc34a';
  if (percentage >= 40) return '#ffc107';
  if (percentage >= 20) return '#ff9800';
  return '#f44336';
}

async function viewResultDetails(submissionId) {
  try {
    const response = await fetch('/.netlify/functions/adminResults', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getResultDetails', 
        token: Admin.token, 
        submissionId 
      })
    });
    
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error);
    
    alert(`Result Details:\nScore: ${data.submission.score}/${data.submission.maxScore}\nPercentage: ${data.submission.percentage}%\nSubmitted: ${new Date(data.submission.submittedAt).toLocaleString()}`);
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

async function exportResults(eventId) {
  try {
    const response = await fetch('/.netlify/functions/adminResults', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'exportResults', 
        token: Admin.token, 
        eventId 
      })
    });
    
    if (response.ok) {
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = `results_${eventId}_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } else {
      throw new Error('Export failed');
    }
  } catch (error) {
    showMessage('errorMessage', 'Export failed: ' + error.message);
  }
}

async function viewParticipantFromResult(token, eventId) {
  try {
    // Get participant by token
    const response = await fetch('/.netlify/functions/adminParticipants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getParticipants', 
        token: Admin.token, 
        eventId 
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      const participant = data.participants.find(p => p.token === token);
      if (participant) {
        // Get event name
        const eventResponse = await fetch('/.netlify/functions/adminEvents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'getEvent', 
            token: Admin.token, 
            eventId 
          })
        });
        
        const eventData = await eventResponse.json();
        const eventName = eventData.success ? eventData.event.name : 'Unknown Event';
        
        // Get submission data
        const resultsResponse = await fetch('/.netlify/functions/adminResults', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            action: 'getResults', 
            token: Admin.token, 
            eventId 
          })
        });
        
        let submissionData = null;
        if (resultsResponse.ok) {
          const resultsData = await resultsResponse.json();
          if (resultsData.success && resultsData.results) {
            submissionData = resultsData.results.find(s => s.token === token);
          }
        }
        
        showParticipantDetailsModal(participant, eventName, submissionData);
      } else {
        Toast?.warning('Participant not found', 'Not Found');
      }
    }
  } catch (error) {
    showMessage('errorMessage', 'Error: ' + error.message);
  }
}

// ==================== ANALYTICS DASHBOARD ====================
async function showAnalyticsDashboard() {
  showSection('dashboardSection');
  
  document.getElementById('dashboardContent').innerHTML = `
    <div style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; flex-wrap: wrap;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <button class="admin-btn admin-btn-secondary" onclick="showDashboard()">← Back to Dashboard</button>
          <h3 style="margin: 0;">📊 Anti-Cheat Analytics</h3>
        </div>
      </div>
      <div style="color: var(--muted-text);">Monitor suspicious activity and patterns across all events</div>
    </div>
    
    <div id="analyticsContainer">
      <div style="text-align: center; padding: 60px 20px; color: var(--muted-text);">
        <div class="loading-spinner" style="margin: 0 auto 20px;"></div>
        Loading analytics...
      </div>
    </div>
  `;
  
  await loadAnalyticsSummary();
}

async function loadAnalyticsSummary() {
  try {
    const response = await fetch('/.netlify/functions/adminAnalytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getAllEventsSummary', 
        token: Admin.token 
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      renderAnalyticsSummary(data.summary);
    } else {
      throw new Error(data.error || 'Failed to load analytics');
    }
  } catch (error) {
    console.error('Analytics error:', error);
    document.getElementById('analyticsContainer').innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--danger);">
        Failed to load analytics: ${error.message}
      </div>
    `;
  }
}

function renderAnalyticsSummary(summary) {
  const container = document.getElementById('analyticsContainer');
  
  // Calculate totals
  const totalSubmissions = summary.reduce((sum, e) => sum + e.totalSubmissions, 0);
  const totalHighRisk = summary.reduce((sum, e) => sum + e.highRisk, 0);
  const totalMediumRisk = summary.reduce((sum, e) => sum + e.mediumRisk, 0);
  const totalViolations = summary.reduce((sum, e) => sum + e.totalViolations, 0);
  
  let html = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin-bottom: 30px;">
      <div style="padding: 20px; background: rgba(138, 43, 226, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(138, 43, 226, 0.3);">
        <div style="font-size: 2rem; font-weight: 700; color: var(--accent);">${totalSubmissions}</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Total Submissions</div>
      </div>
      
      <div style="padding: 20px; background: rgba(244, 67, 54, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(244, 67, 54, 0.3);">
        <div style="font-size: 2rem; font-weight: 700; color: var(--danger);">${totalHighRisk}</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">High Risk</div>
      </div>
      
      <div style="padding: 20px; background: rgba(255, 152, 0, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(255, 152, 0, 0.3);">
        <div style="font-size: 2rem; font-weight: 700; color: #ff9800;">${totalMediumRisk}</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Medium Risk</div>
      </div>
      
      <div style="padding: 20px; background: rgba(33, 150, 243, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(33, 150, 243, 0.3);">
        <div style="font-size: 2rem; font-weight: 700; color: #2196f3;">${totalViolations}</div>
        <div style="font-size: 0.9rem; color: var(--muted-text);">Total Violations</div>
      </div>
    </div>
    
    <h4 style="margin-bottom: 20px;">Event-wise Analytics</h4>
  `;
  
  if (summary.length === 0) {
    html += `
      <div style="text-align: center; padding: 40px; color: var(--muted-text);">
        No events with submissions found
      </div>
    `;
  } else {
    html += `
      <div style="display: grid; gap: 15px;">
        ${summary.map(event => `
          <div style="padding: 20px; background: rgba(255, 255, 255, 0.02); border-radius: var(--radius-md); border: 1px solid rgba(255, 255, 255, 0.05); cursor: pointer; transition: all 0.2s;"
               onclick="viewEventAnalytics('${event.eventId}')"
               onmouseenter="this.style.borderColor='rgba(138, 43, 226, 0.3)'; this.style.background='rgba(138, 43, 226, 0.05)'"
               onmouseleave="this.style.borderColor='rgba(255, 255, 255, 0.05)'; this.style.background='rgba(255, 255, 255, 0.02)'">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 15px;">
              <div style="flex: 1;">
                <h4 style="margin: 0 0 10px 0;">${event.eventName}</h4>
                <div style="color: var(--muted-text); font-size: 0.9rem;">
                  ${event.isActive ? '🟢 Active' : '🔴 Inactive'} • 
                  ${event.totalSubmissions} submission(s)
                </div>
              </div>
              
              <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                ${event.highRisk > 0 ? `
                  <div style="padding: 8px 12px; background: rgba(244, 67, 54, 0.1); border-radius: var(--radius-sm); border: 1px solid rgba(244, 67, 54, 0.3);">
                    <div style="font-size: 1.2rem; font-weight: 700; color: var(--danger);">${event.highRisk}</div>
                    <div style="font-size: 0.75rem; color: var(--muted-text);">High Risk</div>
                  </div>
                ` : ''}
                
                ${event.mediumRisk > 0 ? `
                  <div style="padding: 8px 12px; background: rgba(255, 152, 0, 0.1); border-radius: var(--radius-sm); border: 1px solid rgba(255, 152, 0, 0.3);">
                    <div style="font-size: 1.2rem; font-weight: 700; color: #ff9800;">${event.mediumRisk}</div>
                    <div style="font-size: 0.75rem; color: var(--muted-text);">Medium Risk</div>
                  </div>
                ` : ''}
                
                <div style="padding: 8px 12px; background: rgba(33, 150, 243, 0.1); border-radius: var(--radius-sm); border: 1px solid rgba(33, 150, 243, 0.3);">
                  <div style="font-size: 1.2rem; font-weight: 700; color: #2196f3;">${event.totalViolations}</div>
                  <div style="font-size: 0.75rem; color: var(--muted-text);">Violations</div>
                </div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }
  
  container.innerHTML = html;
}

async function viewEventAnalytics(eventId) {
  document.getElementById('analyticsContainer').innerHTML = `
    <div style="text-align: center; padding: 60px 20px; color: var(--muted-text);">
      <div class="loading-spinner" style="margin: 0 auto 20px;"></div>
      Loading detailed analytics...
    </div>
  `;
  
  try {
    const response = await fetch('/.netlify/functions/adminAnalytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        action: 'getEventAnalytics', 
        token: Admin.token,
        eventId 
      })
    });
    
    const data = await response.json();
    
    if (response.ok && data.success) {
      renderEventAnalytics(data.analytics);
    } else {
      throw new Error(data.error || 'Failed to load analytics');
    }
  } catch (error) {
    console.error('Event analytics error:', error);
    document.getElementById('analyticsContainer').innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--danger);">
        Failed to load event analytics: ${error.message}
        <br><br>
        <button class="admin-btn admin-btn-secondary" onclick="loadAnalyticsSummary()">← Back</button>
      </div>
    `;
  }
}

function renderEventAnalytics(analytics) {
  const container = document.getElementById('analyticsContainer');
  
  let html = `
    <div style="margin-bottom: 20px;">
      <button class="admin-btn admin-btn-secondary" onclick="loadAnalyticsSummary()">← Back to Summary</button>
    </div>
    
    <!-- Risk Overview -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 15px; margin-bottom: 30px;">
      <div style="padding: 15px; background: rgba(244, 67, 54, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(244, 67, 54, 0.3);">
        <div style="font-size: 1.8rem; font-weight: 700; color: var(--danger);">${analytics.suspiciousActivity.highRisk.length}</div>
        <div style="font-size: 0.85rem; color: var(--muted-text);">High Risk (≥70)</div>
      </div>
      
      <div style="padding: 15px; background: rgba(255, 152, 0, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(255, 152, 0, 0.3);">
        <div style="font-size: 1.8rem; font-weight: 700; color: #ff9800;">${analytics.suspiciousActivity.mediumRisk.length}</div>
        <div style="font-size: 0.85rem; color: var(--muted-text);">Medium Risk (40-69)</div>
      </div>
      
      <div style="padding: 15px; background: rgba(76, 175, 80, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(76, 175, 80, 0.3);">
        <div style="font-size: 1.8rem; font-weight: 700; color: var(--success);">${analytics.suspiciousActivity.lowRisk.length}</div>
        <div style="font-size: 0.85rem; color: var(--muted-text);">Low Risk (20-39)</div>
      </div>
      
      <div style="padding: 15px; background: rgba(138, 43, 226, 0.1); border-radius: var(--radius-md); border: 1px solid rgba(138, 43, 226, 0.3);">
        <div style="font-size: 1.8rem; font-weight: 700; color: var(--accent);">${analytics.totalSubmissions}</div>
        <div style="font-size: 0.85rem; color: var(--muted-text);">Total Submissions</div>
      </div>
    </div>
    
    <!-- High Risk Participants -->
    ${analytics.suspiciousActivity.highRisk.length > 0 ? `
      <div style="margin-bottom: 30px; padding: 20px; background: rgba(244, 67, 54, 0.05); border-radius: var(--radius-md); border: 1px solid rgba(244, 67, 54, 0.2);">
        <h4 style="margin-top: 0; color: var(--danger);">🚨 High Risk Participants</h4>
        <div style="display: grid; gap: 10px;">
          ${analytics.suspiciousActivity.highRisk.map(p => `
            <div style="padding: 15px; background: rgba(255, 255, 255, 0.02); border-radius: var(--radius-sm);">
              <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 10px;">
                <div>
                  <div style="font-weight: 600; font-family: monospace;">Token: ${p.token.substring(0, 12)}...</div>
                  <div style="font-size: 0.9rem; color: var(--muted-text); margin-top: 5px;">
                    Risk Score: <strong style="color: var(--danger);">${p.riskScore}/100</strong>
                  </div>
                </div>
                
                <div style="text-align: right;">
                  <div style="font-size: 0.85rem; color: var(--muted-text);">
                    Tab Switches: ${p.violations.tabSwitches} • 
                    Fullscreen Exits: ${p.violations.fullscreenExits}<br>
                    Copy Attempts: ${p.violations.copyAttempts} • 
                    Refreshes: ${p.violations.refreshes}
                  </div>
                </div>
              </div>
              
              ${p.patterns.length > 0 ? `
                <div style="margin-top: 10px; padding: 10px; background: rgba(244, 67, 54, 0.1); border-radius: var(--radius-sm);">
                  <div style="font-size: 0.85rem; color: var(--danger); margin-bottom: 5px;">Suspicious Patterns:</div>
                  ${p.patterns.slice(0, 3).map(pattern => `
                    <div style="font-size: 0.8rem; color: var(--muted-text);">
                      • ${pattern.type.replace(/_/g, ' ').toUpperCase()} at ${new Date(pattern.timestamp).toLocaleTimeString()}
                    </div>
                  `).join('')}
                  ${p.patterns.length > 3 ? `<div style="font-size: 0.8rem; color: var(--muted-text);">... and ${p.patterns.length - 3} more</div>` : ''}
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}
    
    <!-- Answer Similarity -->
    ${analytics.answerSimilarity.length > 0 ? `
      <div style="margin-bottom: 30px; padding: 20px; background: rgba(255, 152, 0, 0.05); border-radius: var(--radius-md); border: 1px solid rgba(255, 152, 0, 0.2);">
        <h4 style="margin-top: 0; color: #ff9800;">🔗 High Answer Similarity (Possible Collaboration)</h4>
        <div style="display: grid; gap: 10px;">
          ${analytics.answerSimilarity.slice(0, 10).map(pair => `
            <div style="padding: 12px; background: rgba(255, 255, 255, 0.02); border-radius: var(--radius-sm);">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <div style="font-family: monospace; font-size: 0.9rem;">
                  ${pair.participant1.substring(0, 10)}... ⟷ ${pair.participant2.substring(0, 10)}...
                </div>
                <div>
                  <span style="font-size: 1.2rem; font-weight: 700; color: ${pair.similarity > 90 ? 'var(--danger)' : '#ff9800'}">
                    ${pair.similarity.toFixed(1)}%
                  </span>
                  <span style="font-size: 0.85rem; color: var(--muted-text);"> similar</span>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}
    
    <!-- Suspicious Devices -->
    ${analytics.suspiciousDevices && analytics.suspiciousDevices.length > 0 ? `
      <div style="margin-bottom: 30px; padding: 20px; background: rgba(33, 150, 243, 0.05); border-radius: var(--radius-md); border: 1px solid rgba(33, 150, 243, 0.2);">
        <h4 style="margin-top: 0; color: #2196f3;">💻 Same Device Detection</h4>
        <div style="display: grid; gap: 10px;">
          ${analytics.suspiciousDevices.map(device => `
            <div style="padding: 12px; background: rgba(255, 255, 255, 0.02); border-radius: var(--radius-sm);">
              <div style="font-weight: 600; margin-bottom: 8px;">
                ${device.count} participants from same device
              </div>
              <div style="font-size: 0.85rem; color: var(--muted-text);">
                ${device.device.platform} • ${device.device.screenResolution}
              </div>
              <div style="font-size: 0.8rem; color: var(--muted-text); margin-top: 5px; font-family: monospace;">
                Tokens: ${device.participants.map(t => t.substring(0, 8)).join(', ')}...
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}
    
    <!-- All Participants Table -->
    <div style="margin-top: 30px;">
      <h4>All Participants</h4>
      <div style="overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; font-size: 0.9rem;">
          <thead>
            <tr style="background: rgba(255,255,255,0.05);">
              <th style="padding: 10px; text-align: left;">Token</th>
              <th style="padding: 10px; text-align: left;">Risk Score</th>
              <th style="padding: 10px; text-align: left;">Tab Switches</th>
              <th style="padding: 10px; text-align: left;">Fullscreen</th>
              <th style="padding: 10px; text-align: left;">Copy/Paste</th>
              <th style="padding: 10px; text-align: left;">Active Time</th>
            </tr>
          </thead>
          <tbody>
            ${analytics.participants.map(p => `
              <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                <td style="padding: 10px; font-family: monospace;">${p.token.substring(0, 12)}...</td>
                <td style="padding: 10px;">
                  <span style="padding: 4px 8px; border-radius: 12px; font-weight: 600;
                    background: ${p.riskScore >= 70 ? 'rgba(244, 67, 54, 0.2)' : p.riskScore >= 40 ? 'rgba(255, 152, 0, 0.2)' : 'rgba(76, 175, 80, 0.2)'};
                    color: ${p.riskScore >= 70 ? 'var(--danger)' : p.riskScore >= 40 ? '#ff9800' : 'var(--success)'};">
                    ${p.riskScore}
                  </span>
                </td>
                <td style="padding: 10px;">${p.violations.tabSwitches}</td>
                <td style="padding: 10px;">${p.violations.fullscreenExits}</td>
                <td style="padding: 10px;">${p.violations.copyAttempts + p.violations.pasteAttempts}</td>
                <td style="padding: 10px;">
                  ${p.activeTime > 0 ? Math.floor(p.activeTime / 60000) + 'm' : 'N/A'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
  
  container.innerHTML = html;
}