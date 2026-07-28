import { generatePassword } from './modules/passwordGenerator.js';
import {
  VAULT_AUTO_LOCK_MINUTES,
  activateVault,
  addVaultEntry,
  deactivateVault,
  deleteVaultEntry,
  getVaultEntries,
  getVaultStatus,
  lockVault,
  unlockVault,
  updateVaultEntry
} from './modules/vaultManager.js';

const $ = (selector) => document.querySelector(selector);
const elements = {
  status: $('#vault-status'),
  inactive: $('#vault-inactive'),
  activationToggle: $('#vault-activation-toggle'),
  activationForm: $('#vault-activation-form'),
  activationCancel: $('#vault-activation-cancel'),
  locked: $('#vault-locked'),
  unlockForm: $('#vault-unlock-form'),
  unlocked: $('#vault-unlocked'),
  lock: $('#vault-lock'),
  deactivate: $('#vault-deactivate'),
  entryForm: $('#vault-entry-form'),
  entryHeading: $('#vault-entry-heading'),
  entryId: $('#vault-entry-id'),
  service: $('#vault-service'),
  username: $('#vault-username'),
  website: $('#vault-website'),
  password: $('#vault-password'),
  notes: $('#vault-notes'),
  passwordToggle: $('#vault-password-toggle'),
  generate: $('#vault-generate-password'),
  save: $('#vault-save-entry'),
  cancelEdit: $('#vault-cancel-edit'),
  search: $('#vault-search'),
  count: $('#vault-entry-count'),
  list: $('#vault-entry-list'),
  empty: $('#vault-empty'),
  error: $('#vault-error'),
  importNotice: $('#vault-import-notice'),
  importCopy: $('#vault-import-copy'),
  confirmDialog: $('#vault-confirm-dialog'),
  confirmTitle: $('#vault-confirm-title'),
  confirmCopy: $('#vault-confirm-copy'),
  confirmAction: $('#vault-confirm-action')
};

let currentUserId = null;
let vaultEntries = [];
let vaultUnlocked = false;
let autoLockTimer = null;
let pendingConfirmation = null;
let pendingImportedEntry = null;
const revealTimers = new Set();

function setText(element, value) {
  if (element) element.textContent = String(value);
}

function setStatus(text, tone = 'neutral') {
  setText(elements.status, text);
  elements.status.className = `status-pill ${tone}`;
}

function options() {
  if (!currentUserId) throw new Error('not-authenticated');
  return { userId: currentUserId };
}

function vaultErrorMessage(error) {
  const code = error?.message || '';
  if (code === 'vault-password-too-short') return 'Use at least 12 characters for the vault password.';
  if (code === 'vault-password-incorrect') return 'The vault password is incorrect.';
  if (code === 'vault-service-invalid') return 'Enter a service name with no more than 100 characters.';
  if (code === 'vault-password-invalid') return 'Enter a password with no more than 512 characters.';
  if (code === 'vault-website-invalid') return 'Enter a valid HTTP or HTTPS website address.';
  if (code === 'vault-username-invalid') return 'The username is too long.';
  if (code === 'vault-notes-invalid') return 'Notes must contain no more than 1,000 characters.';
  if (code === 'vault-entry-limit') return 'This local vault has reached its 250-entry limit.';
  if (code === 'vault-storage-unavailable') return 'Browser storage is unavailable, so the vault cannot be used.';
  if (code === 'web-crypto-unavailable') return 'This browser does not provide the encryption required by the vault.';
  return 'The vault request could not be completed. Please try again.';
}

function scheduleAutoLock(showToast) {
  clearTimeout(autoLockTimer);
  if (!vaultUnlocked) return;
  autoLockTimer = setTimeout(async () => {
    lockVault();
    resetEntryForm();
    await refreshVault(showToast);
    showToast(`Vault locked after ${VAULT_AUTO_LOCK_MINUTES} minutes of inactivity.`);
  }, VAULT_AUTO_LOCK_MINUTES * 60 * 1000);
}

function resetEntryForm() {
  elements.entryForm.reset();
  elements.entryId.value = '';
  elements.password.type = 'password';
  setText(elements.passwordToggle, 'Show');
  setText(elements.entryHeading, 'Add a password');
  setText(elements.save, 'Save encrypted entry');
  elements.cancelEdit.hidden = true;
  setText(elements.error, '');
}

function clearVaultEntriesView() {
  revealTimers.forEach((timer) => clearTimeout(timer));
  revealTimers.clear();
  elements.list.replaceChildren();
  setText(elements.count, '0 entries');
  elements.empty.hidden = false;
}

function filteredEntries() {
  const query = elements.search.value.trim().toLowerCase();
  if (!query) return vaultEntries;
  return vaultEntries.filter((entry) => (
    `${entry.service} ${entry.username} ${entry.website} ${entry.notes}`.toLowerCase().includes(query)
  ));
}

function actionButton(label, className = 'vault-action') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  return button;
}

async function copyValue(value, label, showToast) {
  try {
    await navigator.clipboard.writeText(value);
    showToast(`${label} copied.`);
  } catch {
    showToast('Clipboard access is unavailable. Select and copy the value manually.');
  }
}

function beginEdit(entry) {
  elements.entryId.value = entry.id;
  elements.service.value = entry.service;
  elements.username.value = entry.username;
  elements.website.value = entry.website;
  elements.password.value = entry.password;
  elements.notes.value = entry.notes;
  elements.password.type = 'password';
  setText(elements.passwordToggle, 'Show');
  setText(elements.entryHeading, 'Edit password');
  setText(elements.save, 'Update encrypted entry');
  elements.cancelEdit.hidden = false;
  elements.service.focus();
  elements.entryForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function requestConfirmation({ title, copy, actionLabel, action }) {
  setText(elements.confirmTitle, title);
  setText(elements.confirmCopy, copy);
  setText(elements.confirmAction, actionLabel);
  pendingConfirmation = action;
  elements.confirmDialog.showModal();
}

function renderVaultEntries(showToast) {
  revealTimers.forEach((timer) => clearTimeout(timer));
  revealTimers.clear();
  const entries = filteredEntries();
  setText(elements.count, `${vaultEntries.length} ${vaultEntries.length === 1 ? 'entry' : 'entries'}`);
  elements.empty.hidden = entries.length > 0;
  elements.list.replaceChildren(...entries.map((entry) => {
    const card = document.createElement('article');
    card.className = 'vault-entry-card';

    const heading = document.createElement('div');
    heading.className = 'vault-entry-heading';
    const mark = document.createElement('span');
    mark.className = 'vault-entry-mark';
    mark.textContent = entry.service.slice(0, 1).toUpperCase();
    const identity = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = entry.service;
    const subtitle = document.createElement('small');
    subtitle.textContent = entry.username || 'No username saved';
    identity.append(title, subtitle);
    heading.append(mark, identity);

    const passwordRow = document.createElement('div');
    passwordRow.className = 'vault-secret-row';
    const masked = document.createElement('code');
    masked.textContent = '••••••••••••';
    const reveal = actionButton('Reveal');
    let revealTimer = null;
    reveal.addEventListener('click', () => {
      clearTimeout(revealTimer);
      const visible = reveal.dataset.visible === 'true';
      reveal.dataset.visible = String(!visible);
      masked.textContent = visible ? '••••••••••••' : entry.password;
      reveal.textContent = visible ? 'Reveal' : 'Hide';
      if (!visible) {
        revealTimer = setTimeout(() => {
          revealTimers.delete(revealTimer);
          reveal.dataset.visible = 'false';
          masked.textContent = '••••••••••••';
          reveal.textContent = 'Reveal';
        }, 15_000);
        revealTimers.add(revealTimer);
      }
      scheduleAutoLock(showToast);
    });
    passwordRow.append(masked, reveal);

    const metadata = document.createElement('div');
    metadata.className = 'vault-entry-meta';
    if (entry.website) {
      const link = document.createElement('a');
      link.href = entry.website;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = new URL(entry.website).hostname;
      metadata.append(link);
    }
    if (entry.notes) {
      const notes = document.createElement('p');
      notes.textContent = entry.notes;
      metadata.append(notes);
    }

    const actions = document.createElement('div');
    actions.className = 'vault-entry-actions';
    const copyUsername = actionButton('Copy username');
    copyUsername.disabled = !entry.username;
    copyUsername.addEventListener('click', () => {
      void copyValue(entry.username, 'Username', showToast);
      scheduleAutoLock(showToast);
    });
    const copyPassword = actionButton('Copy password', 'vault-action primary');
    copyPassword.addEventListener('click', () => {
      void copyValue(entry.password, 'Password', showToast);
      scheduleAutoLock(showToast);
    });
    const edit = actionButton('Edit');
    edit.addEventListener('click', () => {
      beginEdit(entry);
      scheduleAutoLock(showToast);
    });
    const remove = actionButton('Delete', 'vault-action danger');
    remove.addEventListener('click', () => requestConfirmation({
      title: `Delete ${entry.service}?`,
      copy: 'This permanently removes the encrypted entry from this local vault.',
      actionLabel: 'Delete entry',
      action: async () => {
        await deleteVaultEntry(entry.id, options());
        await refreshVault(showToast);
        showToast('Vault entry deleted.');
      }
    }));
    actions.append(copyUsername, copyPassword, edit, remove);

    card.append(heading, passwordRow, metadata, actions);
    return card;
  }));
}

async function refreshVault(showToast) {
  if (!currentUserId) {
    vaultEntries = [];
    vaultUnlocked = false;
    clearTimeout(autoLockTimer);
    clearVaultEntriesView();
    return;
  }
  try {
    const status = await getVaultStatus(options());
    vaultUnlocked = status.unlocked;
    elements.inactive.hidden = status.activated;
    elements.locked.hidden = !status.activated || status.unlocked;
    elements.unlocked.hidden = !status.unlocked;
    if (!status.activated) {
      vaultEntries = [];
      clearVaultEntriesView();
      elements.activationForm.hidden = true;
      setStatus('Optional · Not activated');
    } else if (!status.unlocked) {
      vaultEntries = [];
      clearVaultEntriesView();
      setStatus('Encrypted · Locked', 'warning');
    } else {
      vaultEntries = await getVaultEntries(options());
      setStatus(`Encrypted · ${vaultEntries.length} ${vaultEntries.length === 1 ? 'entry' : 'entries'}`, 'success');
      renderVaultEntries(showToast);
      scheduleAutoLock(showToast);
    }
  } catch (error) {
    vaultEntries = [];
    vaultUnlocked = false;
    clearVaultEntriesView();
    elements.inactive.hidden = false;
    elements.locked.hidden = true;
    elements.unlocked.hidden = true;
    setStatus('Vault unavailable', 'failure');
    setText(elements.error, vaultErrorMessage(error));
  }
}

function showPendingImport(message) {
  elements.importNotice.hidden = !pendingImportedEntry;
  if (pendingImportedEntry) setText(elements.importCopy, message);
}

async function savePendingImport(showToast) {
  if (!pendingImportedEntry || !currentUserId) return false;
  const status = await getVaultStatus(options());
  if (!status.unlocked) return false;
  await addVaultEntry(pendingImportedEntry, options());
  pendingImportedEntry = null;
  showPendingImport('');
  await refreshVault(showToast);
  showToast('Received password saved in the encrypted vault. You can edit it at any time.');
  return true;
}

export function initVaultUI({ showToast }) {
  elements.activationToggle.addEventListener('click', () => {
    elements.activationForm.hidden = false;
    elements.activationToggle.hidden = true;
    $('#vault-new-password').focus();
  });

  elements.activationCancel.addEventListener('click', () => {
    elements.activationForm.reset();
    elements.activationForm.hidden = true;
    elements.activationToggle.hidden = false;
    setText($('#vault-activation-error'), '');
  });

  elements.activationForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = $('#vault-activation-error');
    setText(error, '');
    if (!elements.activationForm.reportValidity()) return;
    const password = $('#vault-new-password').value;
    if (password !== $('#vault-confirm-password').value) {
      setText(error, 'The vault passwords do not match.');
      return;
    }
    const submit = elements.activationForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await activateVault(password, options());
      elements.activationForm.reset();
      elements.activationToggle.hidden = false;
      const imported = await savePendingImport(showToast);
      if (!imported) {
        await refreshVault(showToast);
        showToast('Encrypted local vault activated.');
      }
    } catch (activationError) {
      setText(error, vaultErrorMessage(activationError));
    } finally {
      submit.disabled = false;
    }
  });

  elements.unlockForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = $('#vault-unlock-error');
    setText(error, '');
    if (!elements.unlockForm.reportValidity()) return;
    const submit = elements.unlockForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await unlockVault($('#vault-unlock-password').value, options());
      elements.unlockForm.reset();
      const imported = await savePendingImport(showToast);
      if (!imported) {
        await refreshVault(showToast);
        showToast('Vault unlocked locally.');
      }
    } catch (unlockError) {
      setText(error, vaultErrorMessage(unlockError));
    } finally {
      submit.disabled = false;
    }
  });

  elements.lock.addEventListener('click', async () => {
    lockVault();
    resetEntryForm();
    await refreshVault(showToast);
    showToast('Vault locked.');
  });

  elements.deactivate.addEventListener('click', () => requestConfirmation({
    title: 'Delete this local vault?',
    copy: 'All saved vault entries for this profile will be permanently removed. This cannot be undone.',
    actionLabel: 'Delete vault',
    action: async () => {
      await deactivateVault(options());
      resetEntryForm();
      await refreshVault(showToast);
      showToast('Local vault permanently deleted.');
    }
  }));

  elements.confirmDialog.addEventListener('close', async () => {
    const action = elements.confirmDialog.returnValue === 'confirm' ? pendingConfirmation : null;
    pendingConfirmation = null;
    if (!action) return;
    elements.confirmAction.disabled = true;
    try {
      await action();
    } catch (error) {
      setText(elements.error, vaultErrorMessage(error));
    } finally {
      elements.confirmAction.disabled = false;
    }
  });

  elements.entryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setText(elements.error, '');
    if (!elements.entryForm.reportValidity()) return;
    const entry = {
      service: elements.service.value,
      username: elements.username.value,
      website: elements.website.value,
      password: elements.password.value,
      notes: elements.notes.value
    };
    elements.save.disabled = true;
    try {
      if (elements.entryId.value) {
        await updateVaultEntry(elements.entryId.value, entry, options());
        showToast('Encrypted vault entry updated.');
      } else {
        await addVaultEntry(entry, options());
        showToast('Password added to the encrypted vault.');
      }
      resetEntryForm();
      await refreshVault(showToast);
    } catch (error) {
      setText(elements.error, vaultErrorMessage(error));
    } finally {
      elements.save.disabled = false;
    }
  });

  elements.cancelEdit.addEventListener('click', resetEntryForm);
  elements.passwordToggle.addEventListener('click', () => {
    const visible = elements.password.type === 'text';
    elements.password.type = visible ? 'password' : 'text';
    setText(elements.passwordToggle, visible ? 'Show' : 'Hide');
    scheduleAutoLock(showToast);
  });
  elements.generate.addEventListener('click', () => {
    elements.password.value = generatePassword({ length: 24 });
    elements.password.type = 'text';
    setText(elements.passwordToggle, 'Hide');
    showToast('A strong password was generated. Save the entry to encrypt it.');
    scheduleAutoLock(showToast);
  });
  elements.search.addEventListener('input', () => {
    renderVaultEntries(showToast);
    scheduleAutoLock(showToast);
  });
  elements.unlocked.addEventListener('pointerdown', () => scheduleAutoLock(showToast));
  elements.unlocked.addEventListener('keydown', () => scheduleAutoLock(showToast));

  return {
    async applySession(session) {
      clearTimeout(autoLockTimer);
      lockVault();
      currentUserId = session?.user?.id || null;
      if (!currentUserId) pendingImportedEntry = null;
      vaultEntries = [];
      vaultUnlocked = false;
      elements.search.value = '';
      resetEntryForm();
      showPendingImport('Activate or unlock the vault. The received credential will then be encrypted and saved automatically.');
      await refreshVault(showToast);
    },
    async importCredential(entry) {
      if (!currentUserId) throw new Error('not-authenticated');
      pendingImportedEntry = Object.freeze({
        service: String(entry?.service || 'Account'),
        username: String(entry?.username || ''),
        website: String(entry?.website || ''),
        password: String(entry?.password || ''),
        notes: String(entry?.notes || '')
      });
      await refreshVault(showToast);
      const status = await getVaultStatus(options());
      if (status.unlocked) {
        await savePendingImport(showToast);
        return;
      }
      if (!status.activated) {
        showPendingImport('Create a vault password below. The received credential will be encrypted and saved automatically.');
        elements.activationForm.hidden = false;
        elements.activationToggle.hidden = true;
        $('#vault-new-password').focus();
        return;
      }
      showPendingImport('Unlock your vault below. The received credential will be encrypted and saved automatically.');
      $('#vault-unlock-password').focus();
    }
  };
}
