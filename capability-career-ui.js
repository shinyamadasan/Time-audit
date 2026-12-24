import {
  addCareerTarget,
  addEvidence,
  addPortfolioArtifact,
  addProject,
  addSkill,
  addTool,
  updateProjectPortfolioStatus
} from './capability-career-model.js';
import { createCapabilityCareerRepository } from './capability-career-repository.js';
import {
  buildCapabilityProfileFromImportDraft,
  importPreviewSummary,
  parseCapabilityCareerImportJson
} from './capability-career-import.js';
import { analyzeCapabilityCareer } from './capability-career-analytics.js';
import { createLocalLifeLedgerStore } from './life-ledger-runtime.js';
import { formatLedgerDate, ledgerEventDate } from './capability-career-date.js';

let repository = null;
let profile = null;
let profileOwner = null; // the room whose profile is in `profile` (Device-Local Account Isolation V1)
let available = true;
let initialized = false;
let busy = false;
let openPanel = '';
let selectedSkillId = '';
let selectedProjectId = '';
let selectedLedgerEventId = '';
let importPreview = null;
let importPreviewFingerprint = '';

function ensureRepository() {
  if (!repository) repository = createCapabilityCareerRepository();
  return repository;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setError(message) {
  const el = document.getElementById('cap-career-error');
  if (!el) return;
  el.hidden = !message;
  el.textContent = message || '';
  // The forms stand lower on the page than this message.
  if (message) el.scrollIntoView({ block: 'nearest' });
}

function runExclusive(fn) {
  if (busy) return;
  busy = true;
  try {
    fn();
  } finally {
    busy = false;
  }
}

function loadProfile() {
  try {
    const owner = ensureRepository().ownerRoomId();
    profile = ensureRepository().loadProfile();
    profileOwner = owner;
    available = true;
    setError('');
    return true;
  } catch (err) {
    available = false;
    setError(`Capability/Career storage could not be loaded: ${err.message}`);
    profile = null;
    return false;
  }
}

function saveProfile(nextProfile, failure = 'Could not save Capability/Career changes. Nothing was changed.') {
  try {
    // A profile edited for one account must never be saved into another account's slot.
    if (ensureRepository().ownerRoomId() !== profileOwner) throw new Error('The signed-in account changed. Nothing was saved.');
    profile = ensureRepository().saveProfile(nextProfile);
    available = true;
    setError('');
    renderCapabilityCareerState();
    return true;
  } catch (err) {
    setError(`${failure} ${err.message}`);
    renderCapabilityCareerState();
    return false;
  }
}

function isEmptyProfile(current) {
  return current
    && current.skills.length === 0
    && current.knowledgeAreas.length === 0
    && current.tools.length === 0
    && current.careerTargets.length === 0
    && current.projects.length === 0
    && current.artifacts.length === 0
    && current.evidence.length === 0;
}

function formValue(form, name) {
  return String(form.elements[name]?.value || '').trim();
}

function checkedValues(form, name) {
  return Array.from(form.querySelectorAll(`input[name="${name}"]:checked`)).map(input => input.value);
}

function activeSkills() {
  return (profile?.skills || []).filter(skill => skill.status !== 'archived' && skill.status !== 'paused');
}

function projectOptions() {
  return (profile?.projects || []).filter(project => project.status !== 'archived');
}

function findSkill(id) {
  return activeSkills().find(skill => skill.id === id) || activeSkills()[0] || null;
}

function findProject(id) {
  return projectOptions().find(project => project.id === id) || projectOptions()[0] || null;
}

function skillName(id) {
  return profile?.skills.find(skill => skill.id === id)?.name || 'Unknown skill';
}

function toolName(id) {
  return profile?.tools.find(tool => tool.id === id)?.name || 'Unknown tool';
}

function toIsoFromDateInput(value) {
  if (!value) return undefined;
  const parsed = Date.parse(`${value}T12:00:00.000Z`);
  if (!Number.isFinite(parsed)) return undefined;
  return new Date(parsed).toISOString();
}

function readLedgerEvents(options = {}) {
  try {
    const events = createLocalLifeLedgerStore().listEvents()
      .sort((a, b) => String(ledgerEventDate(b)).localeCompare(String(ledgerEventDate(a))));
    if (options.includeUnavailable) return events;
    return events.filter(event => !event.tombstone?.active).slice(0, 40);
  } catch {
    return [];
  }
}

function ledgerEventLabel(event) {
  const payload = event?.payload || {};
  return payload.activity || payload.stepLabel || event.type || 'Life Ledger event';
}

function ledgerEventContext(event) {
  const payload = event?.payload || {};
  const bits = [sentenceCase(String(event.type || '').replace(/_/g, ' ')), payload.source?.planTitle, payload.source?.lessonTitle].filter(Boolean);
  if (event.tombstone?.active) bits.push('deleted');
  return bits.join(' · ');
}

function importInput() {
  return String(document.getElementById('cap-career-import-text')?.value || '');
}

function importFingerprint(value = importInput()) {
  return value;
}

function clearImportPreview() {
  importPreview = null;
  importPreviewFingerprint = '';
  renderImportPreview();
}

function renderImportPreview() {
  const mount = document.getElementById('cap-career-import-preview');
  const button = document.querySelector('[data-cc-import-action="save"]');
  if (button) button.disabled = !importPreview || importFingerprint() !== importPreviewFingerprint;
  if (!mount) return;
  mount.replaceChildren();
  if (!importPreview) {
    mount.hidden = true;
    return;
  }
  mount.hidden = false;
  const title = document.createElement('div');
  title.className = 'cap-career-preview-title';
  title.textContent = importPreviewSummary(importPreview);
  mount.append(title);
  const list = document.createElement('div');
  list.className = 'cap-career-preview-list';
  [
    ['Skills', importPreview.draft.skills.map(item => item.name)],
    ['Targets', importPreview.draft.careerTargets.map(item => item.title)],
    ['Projects', importPreview.draft.projects.map(item => item.title)]
  ].forEach(([label, items]) => {
    const row = document.createElement('div');
    row.textContent = `${label}: ${items.length ? items.join(', ') : 'none'}`;
    list.append(row);
  });
  mount.append(list);
}

function renderUnavailable() {
  const dashboard = document.getElementById('cap-career-dashboard');
  const setup = document.getElementById('cap-career-setup');
  if (setup) setup.hidden = true;
  if (dashboard) {
    dashboard.innerHTML = `
      <section class="tb-empty">
        <p class="tb-empty-title">Capability/Career unavailable</p>
        <p>Your stored data was left unchanged.</p>
      </section>
    `;
  }
}

const DIMENSIONS = {
  knowledge: 'Knowledge',
  practice: 'Practice',
  execution: 'Execution',
  shipping: 'Shipping',
  portfolio: 'Portfolio'
};
const MOMENTUM_TEXT = { growing: 'Growing', active: 'Active', stale: 'Quiet lately', 'no-evidence': 'No evidence yet' };
const PORTFOLIO_TEXT = { none: 'not for the portfolio', candidate: 'portfolio candidate', ready: 'portfolio ready', published: 'published' };

function sentenceCase(word) {
  const text = String(word || '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function countLabel(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

function sectionHtml(title, body, action = '') {
  return `
    <section class="tb-section">
      <div class="tb-heading cap-career-heading"><h3 class="tb-h">${title}</h3>${action}</div>
      ${body}
    </section>
  `;
}

function openButton(panel, label, extraClass = '') {
  return `<button class="btn ${extraClass}" type="button" data-cc-action="open-panel" data-panel="${panel}" aria-expanded="${openPanel === panel}">${label}</button>`;
}

function renderNoTarget() {
  const empty = isEmptyProfile(profile);
  return `
    <section class="tb-empty">
      <h3 class="tb-empty-title">No active target yet</h3>
      <p>Set the role or direction you are aiming at. ChronaSense does not guess it from your activity.</p>
      <div class="cap-career-actions tb-actions">
        ${openButton('target', 'Add target', 'primary')}
        ${empty ? openButton('import', 'Import starter profile') : ''}
      </div>
    </section>
  `;
}

function renderTargetCard(target) {
  return sectionHtml('Career target', `
    <div class="tb-card tb-pad">
      <p class="cap-career-target">${escapeHtml(target.title)}</p>
      <p class="cap-career-quiet">${escapeHtml(target.objective || 'No objective notes yet.')}</p>
      <p class="cap-career-line">${target.skillIds.length ? `<span class="cap-career-quiet">Skills it needs:</span> ${target.skillIds.map(skillName).map(escapeHtml).join(', ')}` : 'No linked target skills yet'}</p>
    </div>
  `);
}

// The button does what the suggestion asks for, where this page has a form for it.
function nextActionButton(analysis) {
  const action = analysis.nextAction;
  if (action.kind === 'map-target-skills') return '';
  const project = action.kind === 'portfolio-proof' && analysis.stalls.find(stall => stall.type === 'portfolio-stall')?.projectId;
  return project
    ? `<button class="btn primary" type="button" data-cc-action="do-next" data-next-project="${escapeHtml(project)}">Add portfolio piece</button>`
    : '<button class="btn primary" type="button" data-cc-action="do-next">Add evidence</button>';
}

function renderNextAction(analysis) {
  const action = analysis.nextAction;
  return `
    <section class="cap-career-next tb-card" aria-labelledby="cap-career-next-title">
      <p class="cap-career-kicker">Suggested next step</p>
      <h3 id="cap-career-next-title">${escapeHtml(action.title)}</h3>
      <p class="cap-career-quiet">${escapeHtml(action.reason)} ${escapeHtml(sentenceCase(action.confidence))} confidence.</p>
      ${nextActionButton(analysis)}
    </section>
  `;
}

function renderExcludedEvidenceNotice(analysis) {
  if (!analysis.excludedEvidence?.length) return '';
  const ledgerCount = analysis.excludedEvidence.filter(item => item.reason === 'life-ledger-unavailable' || item.reason === 'life-ledger-tombstoned').length;
  const scheduleCount = analysis.excludedEvidence.filter(item => item.reason === 'life-ledger-schedule-assumption').length;
  const passiveCount = analysis.excludedEvidence.filter(item => item.reason === 'life-ledger-unverified-presence').length;
  const futureCount = analysis.excludedEvidence.filter(item => item.reason === 'future').length;
  const parts = [];
  if (ledgerCount) parts.push(`${ledgerCount} Life Ledger evidence link${ledgerCount === 1 ? '' : 's'} unavailable or deleted`);
  if (scheduleCount) parts.push(`${scheduleCount} scheduled Life Ledger item${scheduleCount === 1 ? '' : 's'} not counted as confirmed evidence`);
  if (passiveCount) parts.push(`${passiveCount} passively observed record${passiveCount === 1 ? '' : 's'} (browser/phone/PC-session) not counted as confirmed evidence`);
  if (futureCount) parts.push(`${futureCount} future evidence record${futureCount === 1 ? '' : 's'}`);
  return `
    <div class="cap-career-aside">
      <p><b>Historical evidence held aside</b></p>
      <p class="cap-career-quiet">${escapeHtml(parts.join('; '))}. These records stay stored, but they are not counted as current proof.</p>
    </div>
  `;
}

function renderEvidence(analysis) {
  return sectionHtml('Evidence', `
    <div class="tb-card tb-pad">
      <dl class="cap-career-dimensions">
        ${Object.entries(DIMENSIONS).map(([key, label]) => `<div class="cap-career-dimension"><dt>${label}</dt><dd>${analysis.dimensionTotals[key] || 0}</dd></div>`).join('')}
      </dl>
    </div>
    ${renderExcludedEvidenceNotice(analysis)}
  `, `<div class="cap-career-actions">${openButton('evidence', 'Add evidence', 'ghost')}</div>`);
}

function renderStalls(stalls) {
  if (!stalls.length) return sectionHtml('Needs attention', '<p class="tb-card tb-pad cap-career-quiet">No signs of a stall so far.</p>');
  return sectionHtml('Needs attention', `
    <ul class="tb-card tb-rows">
      ${stalls.slice(0, 6).map(stall => `<li class="cap-career-item"><p>${escapeHtml(stall.message)}</p><p class="cap-career-quiet">${escapeHtml(stall.reason)}</p></li>`).join('')}
    </ul>
  `);
}

function renderSkills(signals) {
  const skills = profile.skills.filter(skill => skill.status !== 'archived');
  if (!skills.length) return '<div class="tb-empty"><p>No skills yet. Add the skills your target needs.</p></div>';
  const byId = new Map(signals.map(signal => [signal.skillId, signal]));
  return `
    <ul class="tb-card tb-rows">
      ${skills.map(skill => {
        const signal = byId.get(skill.id);
        const counts = signal?.counts || {};
        const momentum = signal?.momentum || 'no-evidence';
        const evidence = Object.entries(DIMENSIONS).filter(([key]) => counts[key]).map(([key, label]) => `${label} ${counts[key]}`).join(' · ');
        return `
          <li class="cap-career-item cap-career-item-row">
            <div class="cap-career-item-body">
              <p class="cap-career-name">${escapeHtml(skill.name)}</p>
              <p class="cap-career-quiet">${escapeHtml(sentenceCase(skill.category || skill.status))}${momentum === 'no-evidence' ? '' : ` · <span class="cap-career-momentum" data-momentum="${escapeHtml(momentum)}">${escapeHtml(MOMENTUM_TEXT[momentum] || momentum)}</span>`}</p>
              <p class="cap-career-quiet">${escapeHtml(signal?.momentumReason || 'No evidence yet.')}</p>
              ${evidence ? `<p class="cap-career-line">${evidence}</p>` : ''}
            </div>
            <button class="btn" type="button" data-cc-action="open-evidence" data-skill-id="${escapeHtml(skill.id)}" aria-label="Add evidence for ${escapeHtml(skill.name)}">Add evidence</button>
          </li>
        `;
      }).join('')}
    </ul>
  `;
}

function renderProjects(projects) {
  const shown = profile.projects.filter(project => project.status !== 'archived');
  if (!shown.length) return '<div class="tb-empty"><p>No projects yet. A project shows what you can do.</p></div>';
  const byId = new Map(projects.map(project => [project.projectId, project]));
  return `
    <ul class="tb-card tb-rows">
      ${shown.map(project => {
        const signal = byId.get(project.id);
        return `
          <li class="cap-career-item">
            <p class="cap-career-name">${escapeHtml(project.title)}</p>
            <p class="cap-career-quiet">${escapeHtml(sentenceCase(project.status))} · ${escapeHtml(PORTFOLIO_TEXT[project.portfolioStatus] || project.portfolioStatus)} · ${countLabel(signal?.artifactCount || 0, 'portfolio piece', 'portfolio pieces')}</p>
            <p class="cap-career-line">${escapeHtml(project.summary || 'No summary yet.')}</p>
            <p class="cap-career-line"><span class="cap-career-quiet">Skills:</span> ${project.skillIds.map(skillName).map(escapeHtml).join(', ') || 'none linked'}</p>
            <p class="cap-career-line"><span class="cap-career-quiet">Tools:</span> ${project.toolIds.map(toolName).map(escapeHtml).join(', ') || 'none linked'}</p>
            <div class="tb-actions cap-career-item-actions">
              <button class="btn" type="button" data-cc-action="open-artifact" data-project-id="${escapeHtml(project.id)}" aria-label="Add portfolio piece to ${escapeHtml(project.title)}">Add portfolio piece</button>
              ${signal?.actionable && ['none', 'candidate'].includes(project.portfolioStatus)
                ? `<button class="btn ghost" type="button" data-cc-action="mark-portfolio-ready" data-project-id="${escapeHtml(project.id)}">Mark portfolio ready</button>`
                : ''}
            </div>
          </li>
        `;
      }).join('')}
    </ul>
  `;
}

function renderDashboard() {
  const dashboard = document.getElementById('cap-career-dashboard');
  if (!dashboard || !profile) return;
  if (isEmptyProfile(profile)) {
    // Nothing is recorded at all: one place to start, no wall of zeros.
    dashboard.innerHTML = renderNoTarget();
    return;
  }
  const analysis = analyzeCapabilityCareer(profile, { now: new Date().toISOString(), lifeLedgerEvents: readLedgerEvents({ includeUnavailable: true }) });
  dashboard.innerHTML = `
    ${analysis.target ? renderNextAction(analysis) + renderTargetCard(analysis.target) : renderNoTarget()}
    ${renderEvidence(analysis)}
    ${renderStalls(analysis.stalls)}
    ${sectionHtml('Skills', renderSkills(analysis.skills), openButton('skill', 'Add skill', 'ghost'))}
    ${sectionHtml('Projects and proof', renderProjects(analysis.projects), openButton('project', 'Add project', 'ghost'))}
  `;
}

function renderChoices(legend, items, name, labelFn, none) {
  return `
    <fieldset class="cap-career-choices">
      <legend>${legend}</legend>
      ${items.length ? items.map(item => `
        <label><input type="checkbox" name="${escapeHtml(name)}" value="${escapeHtml(item.id)}"> <span>${escapeHtml(labelFn(item))}</span></label>
      `).join('') : `<p class="cap-career-quiet">${none}</p>`}
    </fieldset>
  `;
}

function panelHtml(kind, title, body) {
  return `
    <section class="tb-section cap-career-panel" id="cap-career-${kind}-panel" aria-labelledby="cap-career-${kind}-title" ${openPanel === kind ? '' : 'hidden'}>
      <div class="tb-heading"><h3 class="tb-h" id="cap-career-${kind}-title">${title}</h3></div>
      <form class="tb-card tb-pad tb-form" data-cc-form="${kind}">${body}</form>
    </section>
  `;
}

function panelActions(submitLabel, enabled = true) {
  return `<div class="tb-actions"><button class="btn primary" type="submit" ${enabled ? '' : 'disabled'}>${submitLabel}</button>
    <button class="btn ghost" type="button" data-cc-action="close-panel">Cancel</button></div>`;
}

function renderSetupPanels() {
  const setup = document.getElementById('cap-career-setup');
  if (!setup || !profile) return;
  setup.hidden = false;
  const empty = isEmptyProfile(profile);
  const hasTarget = profile.careerTargets.length > 0;
  const currentSkill = findSkill(selectedSkillId);
  const currentProject = findProject(selectedProjectId);
  // The label of a field is tied to it by id: cc-<form>-<name>.
  const field = (form, name, label, control) => `<div class="tb-field"><label for="cc-${form}-${name}">${label}</label>${control(`id="cc-${form}-${name}" name="${name}"`)}</div>`;
  const text = (form, name, label, max, placeholder = '') => field(form, name, label, attrs => `<input ${attrs} maxlength="${max}" autocomplete="off"${placeholder ? ` placeholder="${placeholder}"` : ''}>`);
  const select = (form, name, label, options, extra = '') => field(form, name, label, attrs => `<select ${attrs} ${extra}>${options.map(([value, name]) => `<option value="${value}">${name}</option>`).join('')}</select>`);
  setup.innerHTML = `
    ${panelHtml('import', 'Import starter profile', `
        <p class="tb-note">${empty ? 'Fills this page in one go.' : '<b>Saving an import replaces everything on this page</b>, including your evidence.'} Paste the JSON, preview it, then save.</p>
        <div class="tb-field">
          <label for="cap-career-import-text">Paste JSON</label>
          <textarea id="cap-career-import-text" rows="8" spellcheck="false" placeholder='{"skills":[{"name":"JavaScript"}],"careerTargets":[{"title":"Automation developer","skills":["JavaScript"]}]}'></textarea>
        </div>
        <div id="cap-career-import-preview" class="cap-career-preview" role="region" aria-label="Capability import preview" hidden></div>
        <div class="tb-actions">
          <button class="btn" type="button" data-cc-import-action="preview">Preview</button>
          <button class="btn primary" type="submit" data-cc-import-action="save" disabled>Save import</button>
          <button class="btn ghost" type="button" data-cc-action="close-panel">Cancel</button>
        </div>`)}
    ${panelHtml('target', 'Career target', `
        ${text('target', 'title', 'Target role or direction', 160, 'e.g. Automation developer')}
        ${text('target', 'objective', 'Objective', 500, 'What you want to do there')}
        ${renderChoices('Skills it needs', activeSkills(), 'skillIds', item => item.name, 'No skills to choose yet. You can add them first.')}
        ${panelActions('Save target')}`)}
    ${panelHtml('skill', 'Add a skill', `
        ${text('skill', 'name', 'Name', 160, 'e.g. JavaScript')}
        ${text('skill', 'category', 'Category', 120, 'e.g. Engineering')}
        <div class="cap-career-two">${text('skill', 'currentLevel', 'Where you are now', 120)}${text('skill', 'targetLevel', 'Where you want to be', 120)}</div>
        ${panelActions('Add skill')}`)}
    ${panelHtml('tool', 'Add a tool', `
        ${text('tool', 'name', 'Name', 160, 'e.g. Google Sheets')}
        ${text('tool', 'category', 'Category', 120)}
        ${renderChoices('Related skills', activeSkills(), 'skillIds', item => item.name, 'No skills to choose yet.')}
        ${panelActions('Add tool')}`)}
    ${panelHtml('project', 'Add a project', `
        ${text('project', 'title', 'Title', 160)}
        ${text('project', 'summary', 'Summary', 500, 'What it does, in one sentence')}
        <div class="cap-career-two">
          ${select('project', 'status', 'Status', [['active', 'Active'], ['idea', 'Idea'], ['paused', 'Paused'], ['shipped', 'Shipped']])}
          ${select('project', 'portfolioStatus', 'Portfolio status', [['none', 'Not portfolio material'], ['candidate', 'Candidate'], ['ready', 'Ready'], ['published', 'Published']])}
        </div>
        ${renderChoices('Skills it shows', activeSkills(), 'skillIds', item => item.name, 'No skills to choose yet.')}
        ${renderChoices('Tools used', profile.tools, 'toolIds', item => item.name, 'No tools to choose yet.')}
        ${renderChoices('Career targets', profile.careerTargets, 'careerTargetIds', item => item.title, 'No targets to choose yet.')}
        ${panelActions('Add project')}`)}
    ${panelHtml('artifact', 'Add a portfolio piece', `
        <input type="hidden" name="projectId" value="${escapeHtml(currentProject?.id || '')}">
        <p class="cap-career-line"><span class="cap-career-quiet">Project:</span> ${escapeHtml(currentProject?.title || 'Add a project first')}</p>
        ${select('artifact', 'type', 'Type', [['link', 'Link'], ['repository', 'Repository'], ['deployment', 'Deployment'], ['screenshot', 'Screenshot'], ['document', 'Document'], ['case-study', 'Case study'], ['note', 'Note']])}
        ${text('artifact', 'label', 'Label', 160)}
        ${text('artifact', 'reference', 'Link or place', 1000, 'e.g. https://')}
        ${panelActions('Add portfolio piece', !!currentProject)}`)}
    ${panelHtml('evidence', 'Add evidence', `
        ${currentSkill ? '' : '<p class="cap-career-line">Add a skill first. Evidence belongs to a skill.</p>'}
        ${field('evidence', 'skillId', 'Skill', attrs => `<select ${attrs}>${activeSkills().map(skill => `<option value="${escapeHtml(skill.id)}" ${currentSkill?.id === skill.id ? 'selected' : ''}>${escapeHtml(skill.name)}</option>`).join('')}</select>`)}
        ${text('evidence', 'summary', 'What happened', 240, 'e.g. Built the monthly report')}
        <div class="cap-career-two">
          ${select('evidence', 'dimension', 'Kind of evidence', [['knowledge', 'Knowledge'], ['practice', 'Practice'], ['execution', 'Execution'], ['shipping', 'Shipping'], ['portfolio', 'Portfolio']])}
          ${select('evidence', 'source', 'Where it comes from', [['manual', 'My own note'], ['life-ledger', 'Recorded by ChronaSense'], ['project', 'A project']], 'data-cc-action="change-evidence-source"')}
        </div>
        ${field('evidence', 'observedDate', 'Date', attrs => `<input ${attrs} type="date">`)}
        <div id="cap-career-evidence-source-extra">${renderEvidenceSourceExtra('manual')}</div>
        ${panelActions('Save evidence', !!currentSkill)}`)}
    ${sectionHtml(empty ? 'Or start with' : 'Also add', `<div class="cap-career-actions tb-actions">
        ${hasTarget ? openButton('target', 'Target') : ''}
        ${empty ? openButton('skill', 'Skill') : ''}
        ${openButton('tool', 'Tool')}
        ${empty ? openButton('project', 'Project') : openButton('import', 'Import starter profile')}
      </div>`)}
  `;
  renderImportPreview();
}

function renderEvidenceSourceExtra(source) {
  if (source === 'life-ledger') {
    const events = readLedgerEvents();
    if (!events.length) return '<p class="cap-career-quiet">Nothing recorded on this device yet.</p>';
    return `
      <div class="cap-career-ledger-list" role="radiogroup" aria-label="Recorded by ChronaSense">
        ${events.map(event => `
          <label class="cap-career-ledger-item">
            <input type="radio" name="lifeLedgerEventId" value="${escapeHtml(event.eventId)}" data-ledger-key="${escapeHtml(`${event.sourceApp}:${event.sourceEntityId}:${event.type}`)}" ${selectedLedgerEventId === event.eventId ? 'checked' : ''}>
            <span>
              <strong>${escapeHtml(ledgerEventLabel(event))}</strong>
              <small>${escapeHtml(formatLedgerDate(ledgerEventDate(event)))} · ${escapeHtml(ledgerEventContext(event))}</small>
            </span>
          </label>
        `).join('')}
      </div>
    `;
  }
  if (source === 'project') {
    return `
      <div class="tb-field"><label for="cc-evidence-projectId">Project</label><select id="cc-evidence-projectId" name="projectId">${projectOptions().map(project => `<option value="${escapeHtml(project.id)}">${escapeHtml(project.title)}</option>`).join('')}</select></div>
    `;
  }
  return '<p class="cap-career-quiet">This is your own note. It does not prove anything by itself.</p>';
}

function renderCapabilityCareerState() {
  if (!available || !profile) {
    renderUnavailable();
    return;
  }
  renderDashboard();
  renderSetupPanels();
}

function handleImportPreview() {
  const result = parseCapabilityCareerImportJson(importInput());
  if (!result.ok) {
    clearImportPreview();
    setError(result.errors.join(' '));
    return;
  }
  importPreview = result;
  importPreviewFingerprint = importFingerprint();
  setError('');
  renderImportPreview();
}

function handleImportSubmit() {
  if (!profile || !isEmptyProfile(profile)) {
    setError('Import is only available before manual Capability/Career data exists. Existing data was left unchanged.');
    return;
  }
  if (!importPreview || importFingerprint() !== importPreviewFingerprint) {
    setError('Preview the current import before saving it.');
    clearImportPreview();
    return;
  }
  const result = parseCapabilityCareerImportJson(importInput());
  if (!result.ok) {
    setError(result.errors.join(' '));
    clearImportPreview();
    return;
  }
  const next = buildCapabilityProfileFromImportDraft(result.draft);
  if (saveProfile(next, 'Could not import Capability/Career profile. Nothing was saved.')) {
    openPanel = '';
    clearImportPreview();
  }
}

function handleForm(form) {
  if (!profile) return;
  const kind = form.dataset.ccForm;
  if (kind === 'import') {
    handleImportSubmit();
    return;
  }
  let next = profile;
  if (kind === 'skill') {
    next = addSkill(profile, {
      name: formValue(form, 'name'),
      category: formValue(form, 'category'),
      currentLevel: formValue(form, 'currentLevel'),
      targetLevel: formValue(form, 'targetLevel')
    });
  }
  if (kind === 'tool') {
    next = addTool(profile, {
      name: formValue(form, 'name'),
      category: formValue(form, 'category'),
      skillIds: checkedValues(form, 'skillIds')
    });
  }
  if (kind === 'target') {
    next = addCareerTarget(profile, {
      title: formValue(form, 'title'),
      objective: formValue(form, 'objective'),
      skillIds: checkedValues(form, 'skillIds'),
      priority: 'primary',
      status: 'active'
    });
  }
  if (kind === 'project') {
    next = addProject(profile, {
      title: formValue(form, 'title'),
      summary: formValue(form, 'summary'),
      status: formValue(form, 'status'),
      portfolioStatus: formValue(form, 'portfolioStatus'),
      skillIds: checkedValues(form, 'skillIds'),
      toolIds: checkedValues(form, 'toolIds'),
      careerTargetIds: checkedValues(form, 'careerTargetIds')
    });
  }
  if (kind === 'artifact') {
    next = addPortfolioArtifact(profile, {
      projectId: formValue(form, 'projectId'),
      type: formValue(form, 'type'),
      label: formValue(form, 'label'),
      reference: formValue(form, 'reference')
    });
  }
  if (kind === 'evidence') {
    const source = formValue(form, 'source');
    const ledger = form.querySelector('input[name="lifeLedgerEventId"]:checked');
    next = addEvidence(profile, {
      skillId: formValue(form, 'skillId'),
      dimension: formValue(form, 'dimension'),
      source,
      summary: formValue(form, 'summary'),
      observedAt: toIsoFromDateInput(formValue(form, 'observedDate')),
      lifeLedgerEventId: ledger?.value || undefined,
      lifeLedgerKey: ledger?.dataset.ledgerKey || undefined,
      projectId: formValue(form, 'projectId') || undefined
    });
  }
  // The new item shows higher on the page, so say here that it is saved.
  if (saveProfile(next) && typeof globalThis.showToast === 'function') globalThis.showToast('Saved ✓');
}

// A redraw replaces the button that was pressed: keep which one it was, to give the keyboard back.
let panelOpener = null;

function openPanelFrom(target, panel) {
  panelOpener = { action: target.dataset.ccAction, panel: target.dataset.panel || '', skillId: target.dataset.skillId || '', projectId: target.dataset.projectId || '' };
  openPanel = panel;
  renderCapabilityCareerState();
  const section = document.getElementById(`cap-career-${panel}-panel`);
  if (!section) return;
  section.querySelector('input:not([type="hidden"]), select, textarea')?.focus({ preventScroll: true });
  section.scrollIntoView({ block: 'start' });
}

function closePanel() {
  openPanel = '';
  renderCapabilityCareerState();
  const opener = panelOpener && Array.from(document.querySelectorAll('#view-career [data-cc-action]')).find(el =>
    el.dataset.ccAction === panelOpener.action && (el.dataset.panel || '') === panelOpener.panel
    && (el.dataset.skillId || '') === panelOpener.skillId && (el.dataset.projectId || '') === panelOpener.projectId);
  opener?.focus();
}

function handleClick(event) {
  const target = event.target.closest('[data-cc-action], [data-cc-import-action]');
  if (!target) return;
  const importAction = target.dataset.ccImportAction;
  if (importAction === 'preview') {
    handleImportPreview();
    return;
  }
  const action = target.dataset.ccAction;
  if (action === 'open-panel') {
    openPanelFrom(target, target.dataset.panel || '');
    return;
  }
  if (action === 'close-panel') {
    closePanel();
    return;
  }
  if (action === 'do-next') {
    if (target.dataset.nextProject) selectedProjectId = target.dataset.nextProject;
    openPanelFrom(target, target.dataset.nextProject ? 'artifact' : 'evidence');
    return;
  }
  if (action === 'open-evidence') {
    selectedSkillId = target.dataset.skillId || '';
    openPanelFrom(target, 'evidence');
    return;
  }
  if (action === 'open-artifact') {
    selectedProjectId = target.dataset.projectId || '';
    openPanelFrom(target, 'artifact');
    return;
  }
  if (action === 'mark-portfolio-ready') {
    const projectId = target.dataset.projectId || '';
    if (projectId && profile) saveProfile(updateProjectPortfolioStatus(profile, projectId, 'ready'));
  }
}

function handleChange(event) {
  const target = event.target.closest('[data-cc-action], input[name="lifeLedgerEventId"]');
  if (!target) return;
  if (target.name === 'lifeLedgerEventId') selectedLedgerEventId = target.value;
  if (target.dataset.ccAction === 'change-evidence-source') {
    const mount = document.getElementById('cap-career-evidence-source-extra');
    if (mount) mount.innerHTML = renderEvidenceSourceExtra(target.value);
  }
}

function handleInput(event) {
  if (event.target?.id === 'cap-career-import-text' && importPreview && importFingerprint() !== importPreviewFingerprint) {
    clearImportPreview();
  }
}

function handleSubmit(event) {
  const form = event.target.closest('form[data-cc-form]');
  if (!form) return;
  event.preventDefault();
  runExclusive(() => {
    try {
      handleForm(form);
    } catch (err) {
      setError(err.message || 'Capability/Career update failed. Nothing was changed.');
    }
  });
}

function initCapabilityCareer() {
  if (initialized) return;
  initialized = true;
  const view = document.getElementById('view-career');
  if (!view) return;
  view.addEventListener('click', handleClick);
  view.addEventListener('change', handleChange);
  view.addEventListener('input', handleInput);
  view.addEventListener('submit', handleSubmit);
}

export function renderCapabilityCareer() {
  initCapabilityCareer();
  if (!loadProfile()) {
    renderUnavailable();
    return;
  }
  renderCapabilityCareerState();
}

/** Device-Local Account Isolation V1 — the signed-in account changed (or signed out). Drops the
 *  previous account's profile, selections, open panel and import preview, then re-renders from the
 *  new owner's slot. Called synchronously by storage.js. */
function resetCapabilityCareerForAccount() {
  profile = null;
  profileOwner = null;
  openPanel = '';
  selectedSkillId = '';
  selectedProjectId = '';
  selectedLedgerEventId = '';
  panelOpener = null;
  importPreview = null;
  importPreviewFingerprint = '';
  renderCapabilityCareer();
}

window.renderCapabilityCareer = renderCapabilityCareer;
globalThis.resetCapabilityCareerForAccount = resetCapabilityCareerForAccount;
initCapabilityCareer();
