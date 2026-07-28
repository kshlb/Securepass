import { analyzePassword } from './modules/passwordAnalyzer.js';
import { checkBreach } from './modules/breachChecker.js';
import { validatePolicy } from './modules/policyValidator.js';
import { generatePassword } from './modules/passwordGenerator.js';
import { applyTheme, getThemePreference } from './modules/themeManager.js';

const $ = (selector) => document.querySelector(selector);
let activeBreachController = null;
let toastTimer = null;

function setText(element, value) {
  if (element) element.textContent = String(value);
}

function showToast(message) {
  clearTimeout(toastTimer);
  setText($('#popup-toast'), message);
  $('#popup-toast').hidden = false;
  toastTimer = setTimeout(() => { $('#popup-toast').hidden = true; }, 2200);
}

function activatePanel(panelName) {
  document.querySelectorAll('[data-popup-panel]').forEach((tab) => {
    const active = tab.dataset.popupPanel === panelName;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll('.popup-panel').forEach((panel) => {
    const active = panel.id === `${panelName}-panel`;
    panel.classList.toggle('active', active);
    panel.hidden = !active;
  });
}

function openWorkspace() {
  const url = globalThis.chrome?.runtime?.getURL?.('index.html') || new URL('./index.html', location.href).href;
  if (globalThis.chrome?.tabs?.create) {
    void globalThis.chrome.tabs.create({ url });
  } else {
    globalThis.open(url, '_blank', 'noopener');
  }
}

function setMetric(element, text, tone = '') {
  setText(element, text);
  element.className = tone;
}

function breachSummary(breach) {
  if (breach.status === 'found') return `${breach.count.toLocaleString()} known matches`;
  if (breach.status === 'not-found') return 'No known match';
  return 'Check unavailable';
}

function renderAnalysis(analysis, policy, breach) {
  setText($('#quick-score'), analysis.score);
  $('#quick-score-dial').style.setProperty('--score', analysis.score);
  setText($('#quick-strength'), analysis.strength);
  setText($('#quick-policy'), `${policy.policyName}: ${policy.passed ? 'Pass' : 'Fail'}`);
  $('#quick-policy').className = `result-chip ${policy.passed ? 'pass' : 'fail'}`;
  setMetric($('#quick-length'), `${analysis.checks.length} characters`);
  setMetric($('#quick-common'), analysis.isCommon ? 'Found' : 'Not found', analysis.isCommon ? 'bad' : 'good');
  setMetric($('#quick-breach'), breachSummary(breach), breach.status === 'found' ? 'bad' : breach.status === 'not-found' ? 'good' : 'warn');
  setText($('#quick-tip'), analysis.recommendations[0] || 'Use a unique credential and enable multifactor authentication.');
  $('#quick-analysis-result').hidden = false;
}

document.querySelectorAll('[data-popup-panel]').forEach((tab) => tab.addEventListener('click', () => activatePanel(tab.dataset.popupPanel)));
document.querySelector('.popup-tabs').addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  const tabs = [...document.querySelectorAll('[data-popup-panel]')];
  const current = tabs.indexOf(document.activeElement);
  const direction = event.key === 'ArrowRight' ? 1 : -1;
  const next = tabs[(current + direction + tabs.length) % tabs.length];
  event.preventDefault();
  next.focus();
  activatePanel(next.dataset.popupPanel);
});

document.querySelectorAll('[data-open-workspace]').forEach((button) => button.addEventListener('click', openWorkspace));

$('#quick-toggle-password').addEventListener('click', () => {
  const reveal = $('#quick-password').type === 'password';
  $('#quick-password').type = reveal ? 'text' : 'password';
  setText($('#quick-toggle-password'), reveal ? 'Hide' : 'Show');
  $('#quick-toggle-password').setAttribute('aria-label', `${reveal ? 'Hide' : 'Show'} password`);
});

$('#quick-analysis-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  setText($('#quick-analysis-error'), '');
  const input = $('#quick-password');
  if (!input.value) {
    setText($('#quick-analysis-error'), 'Enter a password or passphrase.');
    input.focus();
    return;
  }

  let secret = input.value;
  const submit = $('#quick-analysis-submit');
  submit.disabled = true;
  $('#quick-analysis-result').hidden = true;
  $('#quick-analysis-loading').hidden = false;
  activeBreachController?.abort();
  activeBreachController = new AbortController();

  try {
    const breach = await checkBreach(secret, { signal: activeBreachController.signal });
    const analysis = analyzePassword(secret, breach);
    const policy = validatePolicy(secret, analysis, breach, 'corporate');
    renderAnalysis(analysis, policy, breach);
  } catch {
    setText($('#quick-analysis-error'), 'The password could not be checked.');
  } finally {
    secret = '';
    input.value = '';
    input.type = 'password';
    setText($('#quick-toggle-password'), 'Show');
    $('#quick-analysis-loading').hidden = true;
    submit.disabled = false;
  }
});

$('#quick-new-analysis').addEventListener('click', () => {
  $('#quick-analysis-result').hidden = true;
  $('#quick-password').focus();
});

$('#quick-length-range').addEventListener('input', (event) => setText($('#quick-length-output'), event.target.value));

$('#quick-generator-form').addEventListener('submit', (event) => {
  event.preventDefault();
  setText($('#quick-generator-error'), '');
  try {
    const generated = generatePassword({
      length: Number($('#quick-length-range').value),
      uppercase: true,
      lowercase: true,
      numbers: $('#quick-numbers').checked,
      special: $('#quick-special').checked,
      excludeAmbiguous: true,
      excludeSimilar: false,
      avoidRepeats: false,
      requireEach: true,
      includeWord: $('#quick-word').value
    });
    $('#quick-generated-password').value = generated;
    const analysis = analyzePassword(generated);
    setText($('#quick-generated-stats'), `${analysis.strength} · ${analysis.score}/100 · ${analysis.entropy} estimated bits`);
    $('#quick-generated-result').hidden = false;
  } catch (error) {
    $('#quick-generated-result').hidden = true;
    setText($('#quick-generator-error'), error.message || 'Password generation is unavailable.');
  }
});

$('#quick-copy-password').addEventListener('click', async () => {
  const value = $('#quick-generated-password').value;
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    showToast('Password copied. SecurePass does not save it.');
  } catch {
    showToast('Select the password and copy it manually.');
  }
});

applyTheme(getThemePreference());
globalThis.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
  if (getThemePreference() === 'system') applyTheme('system');
});

globalThis.addEventListener('pagehide', () => {
  activeBreachController?.abort();
  $('#quick-password').value = '';
  $('#quick-generated-password').value = '';
});

activatePanel('analyze');
