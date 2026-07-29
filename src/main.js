import { analyzePassword } from './modules/passwordAnalyzer.js';
import { checkBreach, exposureLabel } from './modules/breachChecker.js';
import { DEFAULT_CUSTOM_POLICY, validateCustomPolicy, validatePolicy } from './modules/policyValidator.js';
import { generatePassword, transformIncludedWord } from './modules/passwordGenerator.js';
import { generatePassphrase } from './modules/passphraseGenerator.js';
import { addHistoryRecord, clearHistory, deleteHistoryRecord, getHistory } from './modules/historyManager.js';
import {
  authConfiguration,
  getSession,
  processAuthCallback,
  resetPasswordForEmail,
  signIn,
  signOut,
  signUp,
  updatePassword
} from './modules/authManager.js';
import { exportAnalysisJSON, exportAnalysisPDF, exportHistoryJSON } from './modules/exportManager.js';
import { scanCredentialFiles } from './modules/fileScanner.js';
import { applyTheme, getThemePreference } from './modules/themeManager.js';
import { COMMON_PASSWORD_SOURCE } from './data/commonPasswords.js';
import { initVaultUI } from './vaultUI.js';
import { assertIdentityExcluded, containsPersonalName, validateIdentityContext } from './modules/identityPolicy.js';
import { initCredentialHandoffReceiver, initCredentialHandoffUI } from './handoffUI.js';

const $ = (selector) => document.querySelector(selector);
const elements = {
  form: $('#analysis-form'), password: $('#password-input'), togglePassword: $('#toggle-password'),
  policySelect: $('#policy-select'), customPolicy: $('#custom-policy'), aduPolicy: $('#adu-policy-context'), customError: $('#custom-error'),
  inputError: $('#input-error'), capsWarning: $('#caps-warning'), autoClear: $('#auto-clear'),
  status: $('#analysis-status'), loading: $('#loading-banner'), results: $('#results'),
  score: $('#score-value'), progress: $('#strength-progress'), strength: $('#strength-label'),
  length: $('#length-value'), entropy: $('#entropy-value'), guess: $('#guess-value'),
  scorePolicy: $('#score-policy-value'), positiveList: $('#positive-list'), reductionList: $('#reduction-list'),
  pool: $('#pool-value'), unique: $('#unique-value'), strengthBadge: $('#strength-badge'),
  policyBadge: $('#policy-badge'), policyTitle: $('#policy-title'), policyList: $('#policy-list'),
  policyWarning: $('#policy-warning'), breachBadge: $('#breach-badge'), breachCount: $('#breach-count'),
  breachMessage: $('#breach-message'), recommendations: $('#recommendation-list'),
  historyStatus: $('#history-status'), historyBody: $('#history-body'),
  historyEmpty: $('#history-empty'), historyFilter: $('#history-filter'), confirmDialog: $('#confirm-dialog'),
  batchForm: $('#batch-scan-form'), batchFiles: $('#batch-files'), batchDropzone: $('#batch-dropzone'),
  batchFileList: $('#batch-file-list'), batchPolicy: $('#batch-policy'), batchStatus: $('#batch-status'),
  batchError: $('#batch-error'), batchSubmit: $('#batch-submit'), batchResults: $('#batch-results'),
  batchResultsBody: $('#batch-results-body'),
  toast: $('#toast'), theme: $('#theme-select')
};
const authElements = {
  view: $('#auth-view'), app: $('#app-shell'), loginForm: $('#login-panel'), signupForm: $('#signup-panel'),
  resetForm: $('#reset-password-panel'), updateForm: $('#update-password-panel'), tabs: $('#auth-tabs'),
  loginError: $('#login-error'), signupError: $('#signup-error'), resetError: $('#reset-error'),
  updateError: $('#update-password-error'), status: $('#auth-status'), configurationNotice: $('#auth-config-notice'),
  accountName: $('#account-name'), accountEmail: $('#account-email'), accountAvatar: $('#account-avatar'),
  signOut: $('#sign-out'), handoffNotice: $('#handoff-auth-notice')
};

const CUSTOM_POLICY_KEY = 'securepass-custom-policy-v1';
let currentResult = null;
let activeBreachController = null;
let autoClearTimer = null;
let toastTimer = null;
let historyRecords = [];
let selectedBatchFiles = [];
let pendingHandoffVaultEntry = null;

function activateWorkspace(panelName, scroll = true) {
  document.querySelectorAll('[data-workspace-panel]').forEach((panel) => {
    const active = panel.dataset.workspacePanel === panelName;
    panel.hidden = !active;
    panel.classList.toggle('active', active);
  });
  document.querySelectorAll('.top-tab').forEach((tab) => {
    const active = tab.dataset.panel === panelName;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-pressed', String(active));
  });
  if (scroll) {
    const target = document.querySelector(`[data-workspace-panel="${panelName}"]`);
    const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  }
}

function setText(element, value) {
  if (element) element.textContent = String(value);
}

function setBadge(element, text, tone = 'neutral') {
  setText(element, text);
  element.className = `status-pill ${tone}`;
}

function createListItem(text, className = '') {
  const item = document.createElement('li');
  item.textContent = text;
  if (className) item.className = className;
  return item;
}

function showToast(message) {
  clearTimeout(toastTimer);
  setText(elements.toast, message);
  elements.toast.hidden = false;
  toastTimer = setTimeout(() => { elements.toast.hidden = true; }, 2600);
}

const vaultUI = initVaultUI({ showToast });
const handoffUI = initCredentialHandoffUI({
  showToast,
  getGeneratedPassword: () => $('#generated-password').value
});
const handoffReceiver = initCredentialHandoffReceiver({ onSaveRequested: beginHandoffVaultSave });

function analysisIdentity() {
  return { firstName: $('#adu-first-name').value, lastName: $('#adu-last-name').value };
}

function generationIdentity() {
  if ($('#generator-policy').value !== 'adu') return null;
  const identity = { firstName: $('#generator-first-name').value, lastName: $('#generator-last-name').value };
  const validation = validateIdentityContext(identity);
  if (!validation.valid) throw new Error(validation.errors[0]);
  return identity;
}

function authErrorMessage(error) {
  const code = String(error?.message || '').toLowerCase();
  if (code === 'auth-not-configured') return 'Online accounts are not configured.';
  if (code.includes('invalid login credentials') || code.includes('invalid_credentials')) return 'Incorrect email or password.';
  if (code.includes('email not confirmed') || code === 'email-not-verified') return 'Verify your email before logging in.';
  if (code === 'email-verification-disabled') return 'Enable email confirmation in Supabase.';
  if (code.includes('user already') || code.includes('already registered')) return 'This email is already registered.';
  if (code === 'password-too-short' || code.includes('weak_password')) return 'Use at least 12 characters.';
  if (code.includes('over_email_send_rate_limit')) return 'Wait before requesting another email.';
  if (code.includes('storage-unavailable')) return 'Browser storage is unavailable.';
  if (code === 'password-recovery-session-missing') return 'Open the latest reset link again.';
  return 'Account request failed. Try again.';
}

function setAuthMode(mode) {
  const forms = {
    login: authElements.loginForm,
    signup: authElements.signupForm,
    reset: authElements.resetForm,
    update: authElements.updateForm
  };
  Object.entries(forms).forEach(([name, form]) => { form.hidden = name !== mode; });
  authElements.tabs.hidden = !['login', 'signup'].includes(mode);
  document.querySelectorAll('[data-auth-mode]').forEach((tab) => {
    const active = tab.dataset.authMode === mode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  setText(authElements.loginError, '');
  setText(authElements.signupError, '');
  setText(authElements.resetError, '');
  setText(authElements.updateError, '');
}

async function refreshHistory() {
  setBadge(elements.historyStatus, 'Loading locally…', 'warning');
  try {
    historyRecords = await getHistory();
    renderHistory();
    setBadge(elements.historyStatus, 'Saved locally', 'success');
  } catch {
    historyRecords = [];
    renderHistory();
    setBadge(elements.historyStatus, 'Local storage unavailable', 'warning');
  }
}

async function applySession(session) {
  const authenticated = Boolean(session?.user);
  authElements.view.hidden = authenticated;
  authElements.app.hidden = !authenticated;
  if (!authenticated) {
    historyRecords = [];
    renderHistory();
    resetBatchWorkspace();
    handoffUI.clear();
    await vaultUI.applySession(null);
    return;
  }

  const user = session.user;
  const displayName = user.user_metadata?.display_name?.trim() || user.email?.split('@')[0] || 'Account';
  setText(authElements.accountName, displayName);
  setText(authElements.accountEmail, user.email || '');
  setText(authElements.accountAvatar, displayName.slice(0, 1).toUpperCase());
  await Promise.all([refreshHistory(), vaultUI.applySession(session)]);
  if (pendingHandoffVaultEntry) {
    const credential = pendingHandoffVaultEntry;
    authElements.handoffNotice.hidden = true;
    activateWorkspace('vault', false);
    try {
      await vaultUI.importCredential(credential);
      pendingHandoffVaultEntry = null;
    } catch {
      pendingHandoffVaultEntry = credential;
      showToast('The received password is still in memory, but the vault save flow could not be opened.');
    }
  }
}

async function beginHandoffVaultSave(credential) {
  pendingHandoffVaultEntry = Object.freeze({
    service: String(credential.service || 'Account'),
    username: String(credential.username || ''),
    website: '',
    password: String(credential.password || ''),
    notes: 'Received through an encrypted SecurePass handoff.'
  });
  $('#handoff-receiver').hidden = true;
  const session = await getSession();
  if (session?.user) {
    await applySession(session);
    return;
  }
  authElements.app.hidden = true;
  authElements.view.hidden = false;
  authElements.handoffNotice.hidden = false;
  setAuthMode('signup');
  $('#signup-name').focus();
}

async function initializeAuth() {
  if (!authConfiguration.configured) {
    authElements.configurationNotice.hidden = false;
    await applySession(null);
    setText(authElements.loginError, 'Add the Supabase URL and public key.');
    authElements.loginForm.querySelector('[type="submit"]').disabled = true;
    authElements.signupForm.querySelector('[type="submit"]').disabled = true;
    return;
  }
  authElements.configurationNotice.hidden = true;
  try {
    const callback = await processAuthCallback();
    if (callback?.event === 'PASSWORD_RECOVERY') {
      authElements.view.hidden = false;
      authElements.app.hidden = true;
      setAuthMode('update');
      $('#new-password').focus();
      return;
    }
    await applySession(callback?.session || await getSession());
    if (callback?.event === 'SIGNED_IN') showToast('Email verified.');
  } catch (error) {
    await applySession(null);
    setText(authElements.loginError, authErrorMessage(error));
  }
}

document.querySelectorAll('[data-auth-mode]').forEach((tab) => tab.addEventListener('click', () => {
  setAuthMode(tab.dataset.authMode);
}));

authElements.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setText(authElements.loginError, '');
  if (!authElements.loginForm.reportValidity()) return;
  const submit = authElements.loginForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const data = await signIn({ email: $('#login-email').value, password: $('#login-password').value });
    $('#login-password').value = '';
    setText(authElements.status, '');
    await applySession(data.session);
  } catch (error) {
    setText(authElements.loginError, authErrorMessage(error));
  } finally {
    submit.disabled = false;
  }
});

authElements.signupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setText(authElements.signupError, '');
  if (!authElements.signupForm.reportValidity()) return;
  const submit = authElements.signupForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await signUp({
      name: $('#signup-name').value,
      email: $('#signup-email').value,
      password: $('#signup-password').value
    });
    $('#signup-password').value = '';
    $('#login-email').value = $('#signup-email').value.trim();
    setAuthMode('login');
    setText(authElements.status, 'Check your email to verify your account.');
  } catch (error) {
    setText(authElements.signupError, authErrorMessage(error));
  } finally {
    submit.disabled = false;
  }
});

$('#forgot-password').addEventListener('click', () => {
  $('#reset-email').value = $('#login-email').value.trim();
  setText(authElements.status, '');
  setAuthMode('reset');
  $('#reset-email').focus();
});

$('#reset-back').addEventListener('click', () => {
  setText(authElements.status, '');
  setAuthMode('login');
});

authElements.resetForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setText(authElements.resetError, '');
  if (!authElements.resetForm.reportValidity()) return;
  const submit = authElements.resetForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await resetPasswordForEmail($('#reset-email').value);
    setAuthMode('login');
    setText(authElements.status, 'If the account exists, check your email.');
  } catch (error) {
    setText(authElements.resetError, authErrorMessage(error));
  } finally {
    submit.disabled = false;
  }
});

authElements.updateForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setText(authElements.updateError, '');
  if (!authElements.updateForm.reportValidity()) return;
  if ($('#new-password').value !== $('#confirm-new-password').value) {
    setText(authElements.updateError, 'Passwords do not match.');
    return;
  }
  const submit = authElements.updateForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const session = await updatePassword($('#new-password').value);
    $('#new-password').value = '';
    $('#confirm-new-password').value = '';
    setText(authElements.status, '');
    await applySession(session);
    showToast('Password updated.');
  } catch (error) {
    setText(authElements.updateError, authErrorMessage(error));
  } finally {
    submit.disabled = false;
  }
});

authElements.signOut.addEventListener('click', async () => {
  authElements.signOut.disabled = true;
  try {
    await signOut();
    await applySession(null);
    setAuthMode('login');
  } catch {
    showToast('Sign out could not be completed. Please try again.');
  } finally {
    authElements.signOut.disabled = false;
  }
});

function pulseGeneratedField(field) {
  const wrapper = field.closest('.generated-field');
  wrapper?.classList.remove('just-generated');
  globalThis.requestAnimationFrame(() => wrapper?.classList.add('just-generated'));
  setTimeout(() => wrapper?.classList.remove('just-generated'), 700);
}

function getCustomPolicy() {
  return {
    ...DEFAULT_CUSTOM_POLICY,
    minLength: Number($('#custom-min').value), maxLength: Number($('#custom-max').value),
    minEntropy: Number($('#custom-entropy').value), spaceRule: $('#custom-spaces').value,
    requireUppercase: $('#custom-upper').checked, requireLowercase: $('#custom-lower').checked,
    requireNumbers: $('#custom-number').checked, requireSpecial: $('#custom-special').checked,
    blockCommon: $('#custom-common').checked, blockSequences: $('#custom-sequence').checked,
    blockKeyboard: $('#custom-keyboard').checked, blockBreached: $('#custom-breached').checked
  };
}

function writeCustomPolicy(policy) {
  $('#custom-min').value = policy.minLength;
  $('#custom-max').value = policy.maxLength;
  $('#custom-entropy').value = policy.minEntropy;
  $('#custom-spaces').value = policy.spaceRule;
  $('#custom-upper').checked = policy.requireUppercase;
  $('#custom-lower').checked = policy.requireLowercase;
  $('#custom-number').checked = policy.requireNumbers;
  $('#custom-special').checked = policy.requireSpecial;
  $('#custom-common').checked = policy.blockCommon;
  $('#custom-sequence').checked = policy.blockSequences;
  $('#custom-keyboard').checked = policy.blockKeyboard;
  $('#custom-breached').checked = policy.blockBreached;
}

function loadCustomPolicy() {
  try {
    const saved = JSON.parse(localStorage.getItem(CUSTOM_POLICY_KEY) || 'null');
    const candidate = saved ? { ...DEFAULT_CUSTOM_POLICY, ...saved } : DEFAULT_CUSTOM_POLICY;
    writeCustomPolicy(validateCustomPolicy(candidate).valid ? candidate : DEFAULT_CUSTOM_POLICY);
  } catch {
    writeCustomPolicy(DEFAULT_CUSTOM_POLICY);
  }
}

function persistCustomPolicy() {
  const policy = getCustomPolicy();
  const validation = validateCustomPolicy(policy);
  setText(elements.customError, validation.errors.join(' '));
  if (validation.valid) {
    try { localStorage.setItem(CUSTOM_POLICY_KEY, JSON.stringify(policy)); } catch { /* settings persistence is optional */ }
  }
  return validation.valid;
}

function resetResults() {
  currentResult = null;
  elements.results.hidden = true;
  elements.loading.hidden = true;
  setBadge(elements.status, 'Ready for input');
  setText(elements.score, '—');
  elements.progress.value = 0;
  setText(elements.strength, 'Awaiting analysis');
  setText(elements.length, '—');
  setText(elements.entropy, '— bits');
  setText(elements.guess, '—');
  setText(elements.scorePolicy, 'Not checked');
  elements.positiveList.replaceChildren();
  elements.reductionList.replaceChildren();
  elements.policyList.replaceChildren();
  elements.recommendations.replaceChildren();
  setText(elements.inputError, '');
  setText(elements.customError, '');
}

function breachSummary(breach) {
  if (breach.status === 'found') {
    return {
      badge: exposureLabel(breach.count), tone: 'failure', count: breach.count.toLocaleString(),
      message: `This password appears ${breach.count.toLocaleString()} times in known breach data. Replace it immediately anywhere it is used.`
    };
  }
  if (breach.status === 'not-found') {
    return {
      badge: 'No match found', tone: 'success', count: '0',
      message: 'No match was found in the known breach database. This does not guarantee that the password is secure.'
    };
  }
  return {
    badge: 'Status unavailable', tone: 'warning', count: '—',
    message: 'Breach status unavailable. The password has not been confirmed as unexposed.'
  };
}

function renderAnalysis(analysis, policy, breach) {
  elements.results.hidden = false;
  setText(elements.score, analysis.score);
  elements.progress.value = analysis.score;
  setText(elements.strength, analysis.strength);
  setText(elements.length, `${analysis.checks.length} characters`);
  setText(elements.entropy, `${analysis.entropy} bits`);
  setText(elements.guess, `${analysis.guessTime}*`);
  setText(elements.scorePolicy, policy.passed ? 'Pass' : 'Fail');
  setBadge(elements.status, 'Analysis complete', 'success');
  setBadge(elements.strengthBadge, analysis.strength, analysis.score >= 60 ? 'success' : analysis.score >= 40 ? 'warning' : 'failure');
  setText(elements.pool, analysis.poolSize);
  setText(elements.unique, analysis.checks.uniqueCharacters);

  const positives = analysis.positives.length ? analysis.positives : ['No positive scoring factors yet'];
  const reductions = analysis.reductions.length ? analysis.reductions : ['No major reductions detected'];
  elements.positiveList.replaceChildren(...positives.map((item) => createListItem(item)));
  elements.reductionList.replaceChildren(...reductions.map((item) => createListItem(item)));

  setText(elements.policyTitle, `${policy.policyName} policy`);
  setBadge(elements.policyBadge, policy.passed ? 'Pass' : 'Fail', policy.passed ? 'success' : 'failure');
  elements.policyWarning.hidden = !policy.breachUnavailable;
  elements.policyList.replaceChildren(...policy.rules.map((item) => createListItem(item.label, item.unavailable ? 'unavailable' : item.passed ? 'pass' : 'fail')));

  const summary = breachSummary(breach);
  setBadge(elements.breachBadge, summary.badge, summary.tone);
  setText(elements.breachCount, summary.count);
  setText(elements.breachMessage, summary.message);
  elements.recommendations.replaceChildren(...analysis.recommendations.map((item) => createListItem(item)));
}

function scheduleInputClear() {
  clearTimeout(autoClearTimer);
  const seconds = Number(elements.autoClear.value);
  if (seconds > 0) {
    autoClearTimer = setTimeout(() => {
      elements.password.value = '';
      elements.password.type = 'password';
      setText(elements.togglePassword, 'Show');
      showToast('Password input cleared automatically.');
    }, seconds * 1000);
  }
}

elements.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setText(elements.inputError, '');
  if (elements.policySelect.value === 'custom' && !persistCustomPolicy()) return;
  if (elements.policySelect.value === 'adu') {
    const validation = validateIdentityContext(analysisIdentity());
    if (!validation.valid) {
      setText(elements.inputError, validation.errors[0]);
      elements.aduPolicy.querySelector('input')?.focus();
      return;
    }
  }
  let secret = elements.password.value;
  if (!secret) {
    setText(elements.inputError, 'Enter a password or passphrase before analyzing.');
    elements.password.focus();
    return;
  }
  activeBreachController?.abort();
  activeBreachController = new AbortController();
  const runController = activeBreachController;
  elements.loading.hidden = false;
  elements.results.hidden = true;
  elements.form.setAttribute('aria-busy', 'true');
  setBadge(elements.status, 'Analyzing…', 'warning');
  elements.form.querySelector('[type="submit"]').disabled = true;

  try {
    const breach = await checkBreach(secret, { signal: runController.signal });
    if (runController.signal.aborted) return;
    const analysis = analyzePassword(secret, breach);
    const custom = getCustomPolicy();
    const policy = validatePolicy(secret, analysis, breach, elements.policySelect.value, custom, analysisIdentity());
    currentResult = {
      analysisTimestamp: new Date().toISOString(), score: analysis.score, strength: analysis.strength,
      length: analysis.checks.length, entropyEstimate: analysis.entropy, policyName: policy.policyName,
      policyPassed: policy.passed, policyRules: policy.rules, breachStatus: breach.status,
      breachCount: breach.count, detectedPatternCategories: analysis.patterns.map((item) => item.category),
      recommendations: analysis.recommendations
    };
    renderAnalysis(analysis, policy, breach);
    try {
      const record = await addHistoryRecord({
        timestamp: currentResult.analysisTimestamp, mode: analysis.mode, length: analysis.checks.length,
        score: analysis.score, strength: analysis.strength, policyName: policy.policyName,
        policyPassed: policy.passed, breachStatus: breach.status
      });
      historyRecords = [record, ...historyRecords.filter((item) => item.id !== record.id)].slice(0, 100);
      renderHistory();
    } catch {
      showToast('Analysis complete, but local history could not be saved.');
    }
    scheduleInputClear();
  } catch {
    setText(elements.inputError, 'Analysis could not be completed in this browser. No credential data was retained.');
    setBadge(elements.status, 'Analysis error', 'failure');
  } finally {
    secret = '';
    elements.loading.hidden = true;
    elements.form.removeAttribute('aria-busy');
    elements.form.querySelector('[type="submit"]').disabled = false;
  }
});

elements.form.addEventListener('reset', () => {
  activeBreachController?.abort();
  clearTimeout(autoClearTimer);
  setTimeout(() => {
    elements.password.type = 'password';
    setText(elements.togglePassword, 'Show');
    $('#generated-password').value = '';
    $('#generated-passphrase').value = '';
    setText($('#password-generated-stats'), 'No password generated.');
    setText($('#passphrase-generated-stats'), 'No passphrase generated.');
    elements.customPolicy.hidden = elements.policySelect.value !== 'custom';
    elements.aduPolicy.hidden = elements.policySelect.value !== 'adu';
    handoffUI.clear();
    resetResults();
  }, 0);
});

elements.togglePassword.addEventListener('click', () => {
  const reveal = elements.password.type === 'password';
  elements.password.type = reveal ? 'text' : 'password';
  setText(elements.togglePassword, reveal ? 'Hide' : 'Show');
  elements.togglePassword.setAttribute('aria-label', `${reveal ? 'Hide' : 'Show'} password`);
});

['keydown', 'keyup'].forEach((eventName) => elements.password.addEventListener(eventName, (event) => {
  elements.capsWarning.hidden = !event.getModifierState?.('CapsLock');
}));

function syncAnalysisPolicyContext() {
  elements.customPolicy.hidden = elements.policySelect.value !== 'custom';
  elements.aduPolicy.hidden = elements.policySelect.value !== 'adu';
}

elements.policySelect.addEventListener('change', syncAnalysisPolicyContext);

elements.customPolicy.addEventListener('change', persistCustomPolicy);

document.querySelectorAll('[data-panel]').forEach((control) => control.addEventListener('click', () => {
  activateWorkspace(control.dataset.panel);
}));

document.querySelector('.top-tabs')?.addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  const tabs = [...document.querySelectorAll('.top-tab')];
  const current = tabs.indexOf(document.activeElement);
  const direction = event.key === 'ArrowRight' ? 1 : -1;
  const next = tabs[(current + direction + tabs.length) % tabs.length];
  event.preventDefault();
  next.focus();
  activateWorkspace(next.dataset.panel);
});

$('#password-length').addEventListener('input', (event) => setText($('#password-length-output'), event.target.value));

$('#generator-policy').addEventListener('change', (event) => {
  const adu = event.target.value === 'adu';
  $('#generator-identity-fields').hidden = !adu;
  if (adu) {
    if (!$('#generator-first-name').value) $('#generator-first-name').value = $('#adu-first-name').value;
    if (!$('#generator-last-name').value) $('#generator-last-name').value = $('#adu-last-name').value;
  }
  $('#generated-password').value = '';
  $('#generated-passphrase').value = '';
  setText($('#password-generated-stats'), 'No password generated.');
  setText($('#passphrase-generated-stats'), 'No passphrase generated.');
  handoffUI.clear();
});

$('#password-generator-form').addEventListener('submit', (event) => {
  event.preventDefault();
  setText($('#password-generator-error'), '');
  handoffUI.clear();
  try {
    const identity = generationIdentity();
    const settings = {
      length: Number($('#password-length').value), uppercase: $('#gen-upper').checked,
      lowercase: $('#gen-lower').checked, numbers: $('#gen-number').checked,
      special: $('#gen-special').checked, excludeAmbiguous: $('#gen-ambiguous').checked,
      excludeSimilar: $('#gen-similar').checked, avoidRepeats: $('#gen-repeats').checked,
      requireEach: $('#gen-each').checked, includeWord: $('#generator-word').value
    };
    if (identity && settings.includeWord) assertIdentityExcluded(settings.includeWord, identity);
    const transformedWord = transformIncludedWord(settings.includeWord, settings);
    let generated = '';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      generated = generatePassword(settings);
      if (!identity || !containsPersonalName(generated, identity)) break;
    }
    if (identity) assertIdentityExcluded(generated, identity);
    $('#generated-password').value = generated;
    pulseGeneratedField($('#generated-password'));
    const analysis = analyzePassword(generated, { status: 'unavailable', count: 0 });
    const includedDetail = transformedWord ? ` · Includes ${transformedWord}` : '';
    setText($('#password-generated-stats'), `${analysis.strength} · ${analysis.score}/100 · ${analysis.entropy} estimated bits${includedDetail}`);
    if (identity) $('#password-generated-stats').textContent += ' · ADU name exclusion checked';
    handoffUI.setCredentialAvailable(true);
  } catch (error) {
    $('#generated-password').value = '';
    setText($('#password-generator-error'), error.message || 'Password generation is unavailable.');
  }
});

$('#clear-generated-password').addEventListener('click', () => {
  $('#generated-password').value = '';
  $('#generator-word').value = '';
  setText($('#password-generated-stats'), 'No password generated.');
  setText($('#password-generator-error'), '');
  handoffUI.clear();
});

$('#phrase-separator').addEventListener('change', (event) => {
  $('#phrase-custom').disabled = event.target.value !== 'custom';
});

$('#passphrase-generator-form').addEventListener('submit', (event) => {
  event.preventDefault();
  setText($('#passphrase-generator-error'), '');
  try {
    const identity = generationIdentity();
    const settings = {
      words: Number($('#phrase-words').value), separator: $('#phrase-separator').value,
      customSeparator: $('#phrase-custom').value, capitalization: $('#phrase-case').value,
      addNumber: $('#phrase-number').checked, addSpecial: $('#phrase-special').checked,
      minLength: Number($('#phrase-min-length').value)
    };
    let result;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      result = generatePassphrase(settings);
      if (!identity || !containsPersonalName(result.value, identity)) break;
    }
    if (identity) assertIdentityExcluded(result.value, identity);
    $('#generated-passphrase').value = result.value;
    pulseGeneratedField($('#generated-passphrase'));
    const analysis = analyzePassword(result.value, { status: 'unavailable', count: 0 });
    setText($('#passphrase-generated-stats'), `${result.wordCount} words · ${result.characterCount} characters · ${result.entropy} estimated bits · ${analysis.strength}`);
    if (identity) $('#passphrase-generated-stats').textContent += ' · ADU name exclusion checked';
  } catch (error) {
    $('#generated-passphrase').value = '';
    setText($('#passphrase-generator-error'), error.message || 'Passphrase generation is unavailable.');
  }
});

$('#clear-generated-passphrase').addEventListener('click', () => {
  $('#generated-passphrase').value = '';
  setText($('#passphrase-generated-stats'), 'No passphrase generated.');
});

document.querySelectorAll('[data-copy-target]').forEach((button) => button.addEventListener('click', async () => {
  const field = document.getElementById(button.dataset.copyTarget);
  if (!field?.value) {
    showToast('Generate a credential before copying.');
    return;
  }
  try {
    await navigator.clipboard.writeText(field.value);
    showToast('Copied. Clipboard contents are not stored by SecurePass.');
  } catch {
    showToast('Clipboard access is unavailable. Select and copy the value manually.');
  }
}));

function formatFileSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function setBatchFiles(files) {
  selectedBatchFiles = Array.from(files || []);
  const visibleFiles = selectedBatchFiles.slice(0, 20);
  const items = visibleFiles.map((file) => {
    const item = document.createElement('li');
    const name = document.createElement('span');
    const size = document.createElement('small');
    name.textContent = file.name;
    size.textContent = formatFileSize(file.size);
    item.append(name, size);
    return item;
  });
  if (selectedBatchFiles.length > visibleFiles.length) {
    const more = document.createElement('li');
    more.textContent = `+ ${selectedBatchFiles.length - visibleFiles.length} more files`;
    items.push(more);
  }
  if (!items.length) {
    const empty = document.createElement('li');
    empty.textContent = 'No files selected.';
    items.push(empty);
  }
  elements.batchFileList.replaceChildren(...items);
  setText(elements.batchError, '');
  setBadge(elements.batchStatus, selectedBatchFiles.length ? `${selectedBatchFiles.length} file${selectedBatchFiles.length === 1 ? '' : 's'} selected` : 'Ready for files', 'neutral');
}

function batchResultCell(value, className = '') {
  const cell = document.createElement('td');
  cell.textContent = String(value);
  if (className) cell.className = className;
  return cell;
}

function renderBatchResults(batch) {
  const visibleResults = batch.results.slice(0, 500);
  const rows = visibleResults.map((result) => {
    const row = document.createElement('tr');
    row.append(
      batchResultCell(`${result.fileName} · ${result.location}`),
      batchResultCell(result.length),
      batchResultCell(`${result.score}/100`),
      batchResultCell(result.strength),
      batchResultCell(result.isCommon ? 'Found' : 'Not found', result.isCommon ? 'result-fail' : 'result-neutral'),
      batchResultCell(result.policyPassed ? 'Pass' : 'Fail', result.policyPassed ? 'result-pass' : 'result-fail')
    );
    return row;
  });
  elements.batchResultsBody.replaceChildren(...rows);
  setText($('#batch-candidate-count'), batch.summary.candidates.toLocaleString());
  setText($('#batch-common-count'), batch.summary.common.toLocaleString());
  setText($('#batch-failure-count'), batch.summary.policyFailures.toLocaleString());
  setText($('#batch-file-count'), batch.summary.files.toLocaleString());

  const notes = ['Passwords and document contents are intentionally omitted.'];
  if (batch.results.length > visibleResults.length) notes.push(`Showing the first ${visibleResults.length.toLocaleString()} locations.`);
  if (batch.truncated) notes.push('The batch reached the 10,000-candidate safety limit.');
  setText($('#batch-results-note'), notes.join(' '));
  elements.batchResults.hidden = false;
}

function resetBatchWorkspace() {
  selectedBatchFiles = [];
  if (elements.batchFiles) elements.batchFiles.value = '';
  if (elements.batchFileList) setBatchFiles([]);
  elements.batchResultsBody?.replaceChildren();
  if (elements.batchResults) elements.batchResults.hidden = true;
  setText(elements.batchError, '');
}

elements.batchFiles.addEventListener('change', (event) => setBatchFiles(event.target.files));
elements.batchDropzone.addEventListener('keydown', (event) => {
  if (!['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  elements.batchFiles.click();
});

['dragenter', 'dragover'].forEach((eventName) => elements.batchDropzone.addEventListener(eventName, (event) => {
  event.preventDefault();
  elements.batchDropzone.classList.add('dragging');
}));

elements.batchDropzone.addEventListener('dragleave', (event) => {
  if (!elements.batchDropzone.contains(event.relatedTarget)) elements.batchDropzone.classList.remove('dragging');
});

elements.batchDropzone.addEventListener('drop', (event) => {
  event.preventDefault();
  elements.batchDropzone.classList.remove('dragging');
  setBatchFiles(event.dataTransfer?.files);
});

elements.batchForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setText(elements.batchError, '');
  elements.batchSubmit.disabled = true;
  elements.batchResults.hidden = true;
  setBadge(elements.batchStatus, 'Reading files locally…', 'warning');
  try {
    const batch = await scanCredentialFiles(selectedBatchFiles, elements.batchPolicy.value, (done, total) => {
      setBadge(elements.batchStatus, `Scanning ${done.toLocaleString()} of ${total.toLocaleString()}…`, 'warning');
    });
    renderBatchResults(batch);
    setBadge(elements.batchStatus, `${batch.summary.candidates.toLocaleString()} scanned locally`, 'success');
  } catch (error) {
    setText(elements.batchError, error.message || 'The selected files could not be scanned.');
    setBadge(elements.batchStatus, 'Scan stopped safely', 'failure');
  } finally {
    elements.batchSubmit.disabled = false;
  }
});

$('#batch-clear').addEventListener('click', resetBatchWorkspace);

$('#export-json').addEventListener('click', () => {
  try { exportAnalysisJSON(currentResult); showToast('Sanitized JSON exported.'); } catch { showToast('Export failed. Run an analysis first.'); }
});

$('#export-pdf').addEventListener('click', () => {
  try { exportAnalysisPDF(currentResult); showToast('Sanitized PDF exported.'); } catch { showToast('PDF generation failed. No credential data was exported.'); }
});

function filteredHistory() {
  const filter = elements.historyFilter.value;
  return historyRecords.filter((record) => filter === 'all' || (filter === 'pass' && record.policyPassed) || (filter === 'fail' && !record.policyPassed) || (filter === 'found' && record.breachStatus === 'found'));
}

function renderHistory() {
  const records = filteredHistory();
  elements.historyBody.replaceChildren(...records.map((record) => {
    const row = document.createElement('tr');
    const values = [new Date(record.timestamp).toLocaleString(), record.mode, `${record.score} · ${record.strength}`, `${record.policyName} · ${record.policyPassed ? 'Pass' : 'Fail'}`, record.breachStatus];
    values.forEach((value, index) => {
      const cell = document.createElement('td');
      if (index === 2) {
        const strong = document.createElement('strong');
        strong.textContent = value;
        cell.append(strong);
      } else cell.textContent = value;
      row.append(cell);
    });
    const actionCell = document.createElement('td');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'table-action';
    button.textContent = 'Delete';
    button.setAttribute('aria-label', `Delete history record from ${new Date(record.timestamp).toLocaleString()}`);
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await deleteHistoryRecord(record.id);
        historyRecords = historyRecords.filter((item) => item.id !== record.id);
        renderHistory();
        showToast('History record deleted.');
      } catch {
        button.disabled = false;
        showToast('The history record could not be deleted.');
      }
    });
    actionCell.append(button);
    row.append(actionCell);
    return row;
  }));
  elements.historyEmpty.hidden = records.length > 0;
}

elements.historyFilter.addEventListener('change', renderHistory);

$('#export-history').addEventListener('click', () => {
  const records = filteredHistory();
  if (!records.length) { showToast('There is no history to export.'); return; }
  try { exportHistoryJSON(records); showToast('Sanitized history exported.'); } catch { showToast('History export failed.'); }
});

$('#clear-history').addEventListener('click', () => elements.confirmDialog.showModal());
elements.confirmDialog.addEventListener('close', () => {
  if (elements.confirmDialog.returnValue === 'confirm') {
    void (async () => {
      try {
        await clearHistory();
        historyRecords = [];
        renderHistory();
        showToast('Local history cleared.');
      } catch {
        showToast('History could not be cleared.');
      }
    })();
  }
});

elements.theme.value = getThemePreference();
elements.theme.addEventListener('change', () => applyTheme(elements.theme.value));
globalThis.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
  if (getThemePreference() === 'system') applyTheme('system');
});

loadCustomPolicy();
syncAnalysisPolicyContext();
setText($('#wordlist-count'), COMMON_PASSWORD_SOURCE.entries.toLocaleString());
renderHistory();
resetResults();
activateWorkspace('analyze', false);
if (handoffReceiver.isRequested) {
  authElements.view.hidden = true;
  authElements.app.hidden = true;
  handoffReceiver.open();
} else {
  void initializeAuth();
}
