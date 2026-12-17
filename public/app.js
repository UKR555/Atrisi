const state = {
  profile: null,
  applications: [],
  actionQueue: [],
  liveJobs: [],
  statusFilter: 'All',
  searchQuery: '',
  activeFollowUpAppId: null,
  activeDetailAppId: null,
  aiConfig: {
    provider: localStorage.getItem('nextstep_ai_provider') || 'builtin',
    apiKey: localStorage.getItem('nextstep_ai_key') || ''
  }
};

function updateAiModeButton() {
  const btn = document.getElementById('openAiSettingsBtn');
  if (!btn) return;
  const label = state.aiConfig.provider === 'gemini' && state.aiConfig.apiKey
    ? 'AI Mode: Gemini'
    : state.aiConfig.provider === 'openai' && state.aiConfig.apiKey
      ? 'AI Mode: OpenAI'
      : 'AI Mode: Built-in';
  btn.textContent = label;
}

const SAMPLE_JDS = {
  frontend: {
    company: 'Stripe',
    role: 'Frontend Software Engineer Intern',
    platform: 'Company Portal',
    status: 'Saved',
    jdText: `Stripe is hiring a Frontend Software Engineer Intern to craft delightful, accessible payment dashboards.
Requirements:
- Strong proficiency in JavaScript, TypeScript, React, and HTML/CSS
- Experience building Responsive Design interfaces and consuming REST APIs
- Familiarity with Testing (Jest or Playwright), Accessibility, and Git
- Bonus: Next.js or Redux experience`
  },
  ml: {
    company: 'Perplexity',
    role: 'AI / Data Engineering Intern',
    platform: 'LinkedIn',
    status: 'Saved',
    jdText: `Join our applied AI team as an AI / Data Engineering Intern.
Requirements:
- Strong Python programming and SQL data analysis skills
- Hands-on experience with LLM / Generative AI, NLP, and Pandas
- Experience building backend services with FastAPI or Node.js and Docker
- Bonus: PyTorch, Scikit-learn, and evaluation metrics`
  },
  backend: {
    company: 'Postman',
    role: 'Backend Engineering Intern',
    platform: 'Company Portal',
    status: 'Saved',
    jdText: `Postman is seeking a Backend Engineering Intern to build reliable developer APIs.
Requirements:
- Strong skills in Node.js, JavaScript or TypeScript, and REST APIs
- Experience with PostgreSQL or MongoDB, Redis, and Docker
- Understanding of Data Structures, Algorithms, CI/CD, and Testing`
  }
};

const STATUSES = ['Saved', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 2600);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function scoreToneClass(score) {
  if (score >= 75) return 'tone-success';
  if (score >= 50) return 'tone-warning';
  return 'tone-danger';
}

function scorePillClass(score) {
  if (score >= 75) return 'pill-success';
  if (score >= 50) return 'pill-warning';
  return 'pill-danger';
}

function renderKPIs() {
  const apps = state.applications;
  const total = apps.length;
  const avgMatch = total > 0
    ? Math.round(apps.reduce((sum, a) => sum + (a.analysis?.matchScore || 0), 0) / total)
    : 0;
  const activeCount = apps.filter((a) => ['Applied', 'Assessment', 'Interview'].includes(a.status)).length;

  document.getElementById('kpiTotal').textContent = String(total);
  document.getElementById('kpiAvgMatch').textContent = `${avgMatch}%`;
  document.getElementById('kpiActions').textContent = String(state.actionQueue.length);
  document.getElementById('kpiActive').textContent = String(activeCount);
  document.getElementById('kpiProfileNote').textContent = state.profile?.candidateName
    ? `Profile: ${state.profile.candidateName}`
    : 'Across all platforms';
}

function renderActionQueue() {
  const container = document.getElementById('actionQueueList');
  const pill = document.getElementById('queueCountPill');
  const queue = state.actionQueue;

  pill.textContent = `${queue.length} action${queue.length === 1 ? '' : 's'}`;

  if (queue.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        You are all caught up! Add a new job description on the right to generate your next steps.
      </div>`;
    return;
  }

  container.innerHTML = queue
    .map((item) => {
      const badgeTone = item.urgency === 'urgent'
        ? 'pill-danger'
        : item.urgency === 'high'
          ? 'pill-warning'
          : 'pill-indigo';

      const primaryBtn = item.ctaType === 'draft_followup'
        ? `<button class="btn btn-primary btn-sm" type="button" data-action="followup" data-id="${escapeHtml(item.applicationId)}">Draft Follow-Up</button>`
        : `<button class="btn btn-secondary btn-sm" type="button" data-action="inspect" data-id="${escapeHtml(item.applicationId)}">View Match &amp; Steps</button>`;

      return `
        <article class="queue-card urgency-${escapeHtml(item.urgency)}">
          <div class="queue-top">
            <div>
              <h3 class="queue-title">${escapeHtml(item.company)}</h3>
              <div class="queue-role">${escapeHtml(item.role)}</div>
            </div>
            <span class="pill ${badgeTone}">${escapeHtml(item.actionLabel)}</span>
          </div>
          <p class="queue-rec">${escapeHtml(item.recommendation)}</p>
          <div class="queue-actions">
            ${primaryBtn}
            <button class="btn btn-ghost btn-sm" type="button" data-action="inspect" data-id="${escapeHtml(item.applicationId)}">Details</button>
          </div>
        </article>`;
    })
    .join('');
}

function renderTracker() {
  const container = document.getElementById('trackerList');
  const query = state.searchQuery.trim().toLowerCase();

  const filtered = state.applications.filter((app) => {
    if (state.statusFilter !== 'All' && app.status !== state.statusFilter) return false;
    if (!query) return true;
    const skillText = [
      ...(app.analysis?.matchedSkills || []).map((s) => s.name),
      ...(app.analysis?.missingSkills || []).map((s) => s.name)
    ].join(' ').toLowerCase();
    return (
      app.company.toLowerCase().includes(query) ||
      app.role.toLowerCase().includes(query) ||
      app.platform.toLowerCase().includes(query) ||
      skillText.includes(query)
    );
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        No applications match this filter. Try switching tabs or adding a new job posting above.
      </div>`;
    return;
  }

  container.innerHTML = filtered
    .map((app) => {
      const score = app.analysis?.matchScore ?? 0;
      const missingTop = (app.analysis?.missingSkills || []).slice(0, 3).map((s) => s.name);
      const hintText = missingTop.length > 0
        ? `Missing: ${missingTop.join(', ')}`
        : 'All detected key skills covered';

      const dateMeta = app.deadline
        ? `Deadline: ${app.deadline}`
        : app.appliedDate
          ? `Applied: ${app.appliedDate}`
          : 'No date set';

      const statusOptions = STATUSES.map(
        (s) => `<option value="${s}" ${app.status === s ? 'selected' : ''}>${s}</option>`
      ).join('');

      return `
        <article class="app-row">
          <div>
            <div class="app-main-title">${escapeHtml(app.company)} — ${escapeHtml(app.role)}</div>
            <div class="app-sub">${escapeHtml(app.platform)} • ${escapeHtml(dateMeta)}</div>
          </div>

          <div>
            <span class="pill ${scorePillClass(score)}">${score}% Match</span>
          </div>

          <div>
            <select aria-label="Status for ${escapeHtml(app.company)}" data-action="status-change" data-id="${escapeHtml(app.id)}">
              ${statusOptions}
            </select>
          </div>

          <div class="app-hint">${escapeHtml(hintText)}</div>

          <div class="app-actions">
            <button class="btn btn-secondary btn-sm" type="button" data-action="inspect" data-id="${escapeHtml(app.id)}">Inspect</button>
            <button class="btn btn-ghost btn-sm" type="button" data-action="followup" data-id="${escapeHtml(app.id)}">Follow-Up</button>
            <button class="btn btn-danger-ghost btn-sm" type="button" data-action="delete" data-id="${escapeHtml(app.id)}">Delete</button>
          </div>
        </article>`;
    })
    .join('');
}

function renderAnalysisPreview(analysis) {
  const wrap = document.getElementById('analysisPreview');
  wrap.classList.remove('hidden');

  const badge = document.getElementById('previewScoreBadge');
  badge.className = `score-badge ${scoreToneClass(analysis.matchScore)}`;
  document.getElementById('previewScore').textContent = `${analysis.matchScore}%`;
  document.getElementById('previewReadiness').textContent = analysis.readiness;
  document.getElementById('previewWorkMode').textContent = analysis.summary?.workMode || 'Not specified';

  const highlights = analysis.summary?.highlights || [];
  document.getElementById('previewSummaryText').textContent = highlights.length > 0
    ? highlights[0]
    : 'Review the matched and missing skills below before applying.';

  const matchedEl = document.getElementById('previewMatched');
  matchedEl.innerHTML = analysis.matchedSkills.length > 0
    ? analysis.matchedSkills.map((s) => `<span class="pill pill-success">${escapeHtml(s.name)}</span>`).join('')
    : '<span class="panel-subtitle">No direct catalog matches yet</span>';

  const missingEl = document.getElementById('previewMissing');
  missingEl.innerHTML = analysis.missingSkills.length > 0
    ? analysis.missingSkills.map((s) => `<span class="pill pill-danger">${escapeHtml(s.name)}</span>`).join('')
    : '<span class="pill pill-success">No major gaps detected!</span>';

  const stepsEl = document.getElementById('previewNextSteps');
  stepsEl.innerHTML = analysis.nextSteps
    .map((step) => `<li><strong>${escapeHtml(step.title)}:</strong> ${escapeHtml(step.detail)}</li>`)
    .join('');
}

function isAlreadyTracked(liveJob) {
  return state.applications.some(
    (a) =>
      a.company.toLowerCase() === liveJob.company.toLowerCase() &&
      a.role.toLowerCase() === liveJob.title.toLowerCase()
  );
}

function renderLiveJobs(meta = null) {
  const container = document.getElementById('liveJobsList');
  const metaEl = document.getElementById('liveSearchMeta');

  if (meta) {
    metaEl.classList.remove('hidden');
    const sourcesText = meta.activeSources.length > 0 ? meta.activeSources.join(', ') : 'None reachable';
    metaEl.innerHTML = `
      <span>Showing <strong>${state.liveJobs.length}</strong> ranked matches for <strong>"${escapeHtml(meta.queryUsed)}"</strong> (scanned ${meta.totalFetched} live jobs)</span>
      <span>Sources: ${escapeHtml(sourcesText)}</span>
    `;
  }

  if (state.liveJobs.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        No live jobs matched those filters. Try unchecking "Intern / Entry-Level" or searching a broader keyword like <strong>software</strong>, <strong>react</strong>, or <strong>python</strong>.
      </div>`;
    return;
  }

  container.innerHTML = state.liveJobs
    .map((job, idx) => {
      const score = job.analysis?.matchScore ?? 0;
      const matched = (job.analysis?.matchedSkills || []).slice(0, 3).map((s) => s.name);
      const missing = (job.analysis?.missingSkills || []).slice(0, 3).map((s) => s.name);
      const topStep = job.analysis?.nextSteps?.[0];
      const tracked = isAlreadyTracked(job);

      return `
        <article class="live-job-card">
          <div>
            <div class="live-job-top">
              <div>
                <div class="live-job-company">${escapeHtml(job.company)}</div>
                <h3 class="live-job-title">${escapeHtml(job.title)}</h3>
                <div class="live-job-meta">${escapeHtml(job.source)} • ${escapeHtml(job.location)}${job.publishedAt ? ` • ${escapeHtml(job.publishedAt)}` : ''}</div>
              </div>
              <span class="pill ${scorePillClass(score)}">${score}% Match</span>
            </div>

            <div class="tag-list" style="margin-top:8px;">
              ${matched.map((s) => `<span class="pill pill-success">${escapeHtml(s)}</span>`).join('')}
              ${missing.map((s) => `<span class="pill pill-danger">+ ${escapeHtml(s)}</span>`).join('')}
            </div>

            ${topStep ? `<div class="live-job-next" style="margin-top:10px;"><strong>Next step:</strong> ${escapeHtml(topStep.title)}</div>` : ''}
          </div>

          <div class="live-job-actions">
            <button class="btn ${tracked ? 'btn-ghost' : 'btn-primary'} btn-sm" type="button" data-live-track="${idx}" ${tracked ? 'disabled' : ''}>
              ${tracked ? 'Tracked ✓' : 'Track & Tailor'}
            </button>
            ${job.url ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer">Open Posting ↗</a>` : ''}
          </div>
        </article>`;
    })
    .join('');
}

async function runLiveJobSearch(overrideQuery = null) {
  const searchBtn = document.getElementById('liveSearchBtn');
  const autoBtn = document.getElementById('autoMatchBtn');
  const container = document.getElementById('liveJobsList');
  const q = overrideQuery !== null
    ? overrideQuery
    : document.getElementById('liveQueryInput').value.trim();
  const internOnly = document.getElementById('liveInternOnly').checked;
  const remoteOnly = document.getElementById('liveRemoteOnly').checked;

  searchBtn.disabled = true;
  autoBtn.disabled = true;
  container.innerHTML = '<div class="empty-state">Searching live job boards and scoring against your resume...</div>';

  try {
    const params = new URLSearchParams({
      q,
      internOnly: String(internOnly),
      remoteOnly: String(remoteOnly),
      limit: '12'
    });
    const result = await api(`/api/jobs/search?${params.toString()}`);
    state.liveJobs = result.jobs || [];
    renderLiveJobs(result);
  } catch (err) {
    container.innerHTML = `<div class="empty-state">Live search failed: ${escapeHtml(err.message)}</div>`;
  } finally {
    searchBtn.disabled = false;
    autoBtn.disabled = false;
  }
}

function renderAll() {
  renderKPIs();
  renderActionQueue();
  renderTracker();
  if (state.liveJobs.length > 0) {
    renderLiveJobs();
  }
}

async function loadWorkspace() {
  const data = await api('/api/workspace');
  state.profile = data.profile;
  state.applications = data.applications;
  state.actionQueue = data.actionQueue;
  renderAll();
}

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function openResumeModal() {
  document.getElementById('profileName').value = state.profile?.candidateName || '';
  document.getElementById('profileTarget').value = state.profile?.targetRole || '';
  document.getElementById('profileResumeText').value = state.profile?.resumeText || '';
  openModal('resumeModal');
}

function openDetailModal(appId) {
  const app = state.applications.find((a) => a.id === appId);
  if (!app) return;
  state.activeDetailAppId = appId;

  const analysis = app.analysis || {};
  document.getElementById('detailModalTitle').textContent = `${app.company} — ${app.role}`;
  document.getElementById('detailSubtitle').textContent =
    `${app.platform} • Status: ${app.status} • Match Score: ${analysis.matchScore ?? 0}% (${analysis.readiness || 'N/A'})`;

  const matched = (analysis.matchedSkills || [])
    .map((s) => `<span class="pill pill-success">${escapeHtml(s.name)}</span>`)
    .join('') || '<span class="panel-subtitle">None detected</span>';

  const missing = (analysis.missingSkills || [])
    .map((s) => `<span class="pill pill-danger">${escapeHtml(s.name)}</span>`)
    .join('') || '<span class="pill pill-success">No gaps detected</span>';

  const bullets = (analysis.bulletSuggestions || [])
    .map(
      (b) => `
      <div class="bullet-card">
        <strong>For ${escapeHtml(b.skill)}:</strong>
        <p style="margin:4px 0 8px;">${escapeHtml(b.suggestion)}</p>
        <button class="btn btn-ghost btn-sm" type="button" data-copy-text="${escapeHtml(b.suggestion)}">Copy Bullet</button>
      </div>`
    )
    .join('') || '<p class="panel-subtitle">Your resume already covers the main detected skills.</p>';

  const highlights = (analysis.summary?.highlights || [])
    .map((h) => `<li>${escapeHtml(h)}</li>`)
    .join('') || '<li>No requirement bullets extracted.</li>';

  const interviewTips = (analysis.interviewTopics || [])
    .map((t) => `<li>${escapeHtml(t)}</li>`)
    .join('');

  document.getElementById('detailBody').innerHTML = `
    <div class="detail-section">
      <h3>Skills Match Breakdown</h3>
      <div class="skills-split">
        <div>
          <p class="mini-heading">Matched Skills</p>
          <div class="tag-list">${matched}</div>
        </div>
        <div>
          <p class="mini-heading">Missing / Recommended</p>
          <div class="tag-list">${missing}</div>
        </div>
      </div>
    </div>

    <div class="detail-section">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <h3 style="margin:0;">Suggested Resume Bullets (Tailor Only What You Know)</h3>
        <button id="detailAiBulletsBtn" class="btn btn-secondary btn-sm" type="button">Generate AI Coach Bullets</button>
      </div>
      <div id="detailBulletsWrap">${bullets}</div>
    </div>

    <div class="detail-section">
      <h3>JD Key Requirements &amp; Interview Prep</h3>
      <ul class="step-bullets">${highlights}</ul>
      ${interviewTips ? `<p class="mini-heading" style="margin-top:10px;">Interview Focus</p><ul class="step-bullets">${interviewTips}</ul>` : ''}
    </div>

    <div class="detail-section">
      <h3>Application Notes</h3>
      <textarea id="detailNotesInput" rows="3" placeholder="Add recruiter name, referral notes, or interview dates...">${escapeHtml(app.notes || '')}</textarea>
      <div class="modal-footer">
        ${app.url ? `<a class="btn btn-ghost btn-sm" href="${escapeHtml(app.url)}" target="_blank" rel="noopener noreferrer">Open Job Link</a>` : ''}
        <button id="detailFollowUpBtn" class="btn btn-secondary btn-sm" type="button">Draft Follow-Up</button>
        <button id="saveNotesBtn" class="btn btn-primary btn-sm" type="button">Save Notes</button>
      </div>
    </div>
  `;

  openModal('detailModal');
}

async function openFollowUpModal(appId) {
  const app = state.applications.find((a) => a.id === appId);
  if (!app) return;
  state.activeFollowUpAppId = appId;

  const { draft } = await api(`/api/applications/${encodeURIComponent(appId)}/followup`);
  document.getElementById('followUpSubtitle').textContent = `${app.company} — ${app.role}`;
  document.getElementById('followUpSubject').value = draft.subject;
  document.getElementById('followUpBody').value = draft.body;
  openModal('followUpModal');
}

function bindEvents() {
  updateAiModeButton();
  document.getElementById('openResumeBtn').addEventListener('click', openResumeModal);
  document.getElementById('openPitchBtn').addEventListener('click', () => openModal('pitchModal'));
  document.getElementById('openAiSettingsBtn').addEventListener('click', () => {
    document.getElementById('aiProviderSelect').value = state.aiConfig.provider;
    document.getElementById('aiApiKeyInput').value = state.aiConfig.apiKey;
    openModal('aiSettingsModal');
  });

  document.getElementById('aiSettingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.aiConfig.provider = document.getElementById('aiProviderSelect').value;
    state.aiConfig.apiKey = document.getElementById('aiApiKeyInput').value.trim();
    localStorage.setItem('nextstep_ai_provider', state.aiConfig.provider);
    localStorage.setItem('nextstep_ai_key', state.aiConfig.apiKey);
    updateAiModeButton();
    closeModal('aiSettingsModal');
    showToast('AI Coach mode updated');
  });

  document.getElementById('resetDemoBtn').addEventListener('click', async () => {
    const data = await api('/api/reset-demo', { method: 'POST' });
    state.profile = data.profile;
    state.applications = data.applications;
    state.actionQueue = data.actionQueue;
    renderAll();
    showToast('Demo data restored');
  });

  // Sample JD chips
  document.querySelectorAll('.chip-btn[data-sample]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const sample = SAMPLE_JDS[btn.dataset.sample];
      if (!sample) return;
      document.getElementById('inputCompany').value = sample.company;
      document.getElementById('inputRole').value = sample.role;
      document.getElementById('inputPlatform').value = sample.platform;
      document.getElementById('inputStatus').value = sample.status;
      document.getElementById('inputJd').value = sample.jdText;

      const { analysis } = await api('/api/analyze', {
        method: 'POST',
        body: JSON.stringify({
          company: sample.company,
          role: sample.role,
          jdText: sample.jdText
        })
      });
      renderAnalysisPreview(analysis);
    });
  });

  // Analyze Match button
  document.getElementById('analyzeBtn').addEventListener('click', async () => {
    const company = document.getElementById('inputCompany').value.trim();
    const role = document.getElementById('inputRole').value.trim();
    const jdText = document.getElementById('inputJd').value.trim();

    if (!jdText) {
      showToast('Paste a job description first');
      return;
    }

    const { analysis } = await api('/api/analyze', {
      method: 'POST',
      body: JSON.stringify({ company, role, jdText })
    });
    renderAnalysisPreview(analysis);
  });

  // Save new application
  document.getElementById('analyzerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      company: document.getElementById('inputCompany').value.trim(),
      role: document.getElementById('inputRole').value.trim(),
      platform: document.getElementById('inputPlatform').value,
      status: document.getElementById('inputStatus').value,
      deadline: document.getElementById('inputDeadline').value,
      url: document.getElementById('inputUrl').value.trim(),
      jdText: document.getElementById('inputJd').value.trim()
    };

    try {
      const res = await api('/api/applications', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      state.applications.unshift(res.application);
      state.actionQueue = res.actionQueue;
      renderAll();
      renderAnalysisPreview(res.application.analysis);
      showToast(`Saved ${res.application.company} to tracker`);
      e.target.reset();
    } catch (err) {
      showToast(err.message);
    }
  });

  // Filter tabs
  document.getElementById('statusFilters').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    state.statusFilter = btn.dataset.status;
    document.querySelectorAll('#statusFilters .tab-btn').forEach((el) => el.classList.remove('active'));
    btn.classList.add('active');
    renderTracker();
  });

  // Search
  document.getElementById('searchInput').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderTracker();
  });

  // Live job search
  document.getElementById('liveJobSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    runLiveJobSearch();
  });

  document.getElementById('autoMatchBtn').addEventListener('click', () => {
    document.getElementById('liveQueryInput').value = '';
    runLiveJobSearch('');
  });

  document.getElementById('liveJobsList').addEventListener('click', async (e) => {
    const trackBtn = e.target.closest('[data-live-track]');
    if (!trackBtn) return;
    const job = state.liveJobs[Number(trackBtn.dataset.liveTrack)];
    if (!job) return;

    try {
      const res = await api('/api/applications', {
        method: 'POST',
        body: JSON.stringify({
          company: job.company,
          role: job.title,
          platform: job.source,
          status: 'Saved',
          url: job.url,
          notes: `Imported from ${job.source} live search (${job.location}).`,
          jdText: job.jdText
        })
      });
      state.applications.unshift(res.application);
      state.actionQueue = res.actionQueue;
      renderAll();
      showToast(`Added ${job.company} to tracker & next steps`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Queue & Tracker delegation
  document.body.addEventListener('click', async (e) => {
    const closeTarget = e.target.closest('[data-close]');
    if (closeTarget) {
      closeModal(closeTarget.dataset.close);
      return;
    }

    const copyBtn = e.target.closest('[data-copy-text]');
    if (copyBtn) {
      await navigator.clipboard.writeText(copyBtn.dataset.copyText);
      showToast('Copied bullet to clipboard');
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    const id = actionEl.dataset.id;

    if (action === 'inspect') {
      openDetailModal(id);
    } else if (action === 'followup') {
      await openFollowUpModal(id);
    } else if (action === 'delete') {
      const res = await api(`/api/applications/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.applications = state.applications.filter((a) => a.id !== id);
      state.actionQueue = res.actionQueue;
      renderAll();
      showToast('Application removed');
    }
  });

  document.getElementById('trackerList').addEventListener('change', async (e) => {
    const select = e.target.closest('[data-action="status-change"]');
    if (!select) return;
    const id = select.dataset.id;
    const res = await api(`/api/applications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: select.value })
    });
    const idx = state.applications.findIndex((a) => a.id === id);
    if (idx !== -1) state.applications[idx] = res.application;
    state.actionQueue = res.actionQueue;
    renderAll();
    showToast(`Updated status to ${select.value}`);
  });

  // Detail modal dynamic buttons
  document.getElementById('detailBody').addEventListener('click', async (e) => {
    if (e.target.id === 'saveNotesBtn' && state.activeDetailAppId) {
      const notes = document.getElementById('detailNotesInput').value;
      const res = await api(`/api/applications/${encodeURIComponent(state.activeDetailAppId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ notes })
      });
      const idx = state.applications.findIndex((a) => a.id === state.activeDetailAppId);
      if (idx !== -1) state.applications[idx] = res.application;
      showToast('Notes saved');
    } else if (e.target.id === 'detailFollowUpBtn' && state.activeDetailAppId) {
      closeModal('detailModal');
      await openFollowUpModal(state.activeDetailAppId);
    } else if (e.target.id === 'detailAiBulletsBtn' && state.activeDetailAppId) {
      const app = state.applications.find((a) => a.id === state.activeDetailAppId);
      if (!app) return;
      e.target.disabled = true;
      e.target.textContent = 'Generating...';
      try {
        const res = await api('/api/ai/coach', {
          method: 'POST',
          body: JSON.stringify({
            mode: 'bullets',
            company: app.company,
            role: app.role,
            jdText: app.jdText,
            provider: state.aiConfig.provider,
            apiKey: state.aiConfig.apiKey
          })
        });
        document.getElementById('detailBulletsWrap').innerHTML = `
          <div class="bullet-card">
            <strong>${escapeHtml(res.engine)} Suggestions:</strong>
            <pre style="white-space:pre-wrap;font-family:inherit;margin:6px 0 0;">${escapeHtml(res.content)}</pre>
          </div>`;
      } catch (err) {
        showToast(err.message);
      } finally {
        e.target.disabled = false;
        e.target.textContent = 'Generate AI Coach Bullets';
      }
    }
  });

  // Resume upload (.pdf / .txt / .md)
  document.getElementById('resumeFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const hint = document.getElementById('resumeFileHint');

    if (file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf') {
      hint.textContent = `Parsing PDF (${file.name})...`;
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        const pdfBase64 = btoa(binary);
        const res = await api('/api/resume/pdf', {
          method: 'POST',
          body: JSON.stringify({ pdfBase64, saveToProfile: false })
        });
        document.getElementById('profileResumeText').value = res.extractedText;
        hint.textContent = `Parsed PDF: ${file.name}`;
        showToast('PDF resume text extracted');
      } catch (err) {
        hint.textContent = `PDF parse failed: ${err.message}`;
        showToast(err.message);
      }
      return;
    }

    const text = await file.text();
    document.getElementById('profileResumeText').value = text;
    hint.textContent = `Loaded ${file.name}`;
  });

  // Save resume
  document.getElementById('resumeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await api('/api/resume', {
      method: 'PUT',
      body: JSON.stringify({
        candidateName: document.getElementById('profileName').value,
        targetRole: document.getElementById('profileTarget').value,
        resumeText: document.getElementById('profileResumeText').value
      })
    });
    state.profile = res.profile;
    state.applications = res.applications;
    state.actionQueue = res.actionQueue;
    renderAll();
    closeModal('resumeModal');
    showToast('Resume saved & match scores updated');
  });

  // Follow-up modal actions
  document.getElementById('aiEnhanceFollowUpBtn').addEventListener('click', async () => {
    if (!state.activeFollowUpAppId) return;
    const app = state.applications.find((a) => a.id === state.activeFollowUpAppId);
    if (!app) return;
    const btn = document.getElementById('aiEnhanceFollowUpBtn');
    btn.disabled = true;
    btn.textContent = 'Rewriting...';
    try {
      const res = await api('/api/ai/coach', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'followup',
          company: app.company,
          role: app.role,
          jdText: app.jdText,
          provider: state.aiConfig.provider,
          apiKey: state.aiConfig.apiKey
        })
      });
      document.getElementById('followUpBody').value = res.content;
      showToast(`Drafted with ${res.engine}`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Rewrite with AI Coach';
    }
  });

  document.getElementById('copyFollowUpBtn').addEventListener('click', async () => {
    const subject = document.getElementById('followUpSubject').value;
    const body = document.getElementById('followUpBody').value;
    await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
    showToast('Follow-up message copied');
  });

  document.getElementById('markFollowedUpBtn').addEventListener('click', async () => {
    if (!state.activeFollowUpAppId) return;
    const res = await api(`/api/applications/${encodeURIComponent(state.activeFollowUpAppId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ followedUp: true })
    });
    const idx = state.applications.findIndex((a) => a.id === state.activeFollowUpAppId);
    if (idx !== -1) state.applications[idx] = res.application;
    state.actionQueue = res.actionQueue;
    renderAll();
    closeModal('followUpModal');
    showToast('Marked as followed up');
  });
}

bindEvents();
loadWorkspace().catch((err) => {
  showToast(`Failed to load workspace: ${err.message}`);
});
