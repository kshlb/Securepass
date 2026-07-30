import {
  createCredentialHandoff,
  createWhatsAppShareUrl,
  decryptCredentialHandoff,
  getHandoffToken,
  hasHandoffToken
} from './modules/credentialHandoff.js';

const $ = (selector) => document.querySelector(selector);

function setText(element, value) {
  if (element) element.textContent = String(value);
}

async function copyText(value, successMessage, showToast) {
  try {
    await navigator.clipboard.writeText(value);
    showToast(successMessage);
    return true;
  } catch {
    showToast('Clipboard access is unavailable. Select and copy the value manually.');
    return false;
  }
}

function handoffErrorMessage(error) {
  const code = error?.message || '';
  if (code === 'handoff-service-invalid') return 'Enter a service or system name.';
  if (code === 'handoff-username-invalid') return 'The student ID or username is too long.';
  if (code === 'handoff-password-invalid') return 'Generate a password before creating a handoff.';
  if (code === 'handoff-receiver-invalid') return 'Enter the published HTTPS address for this SecurePass project.';
  if (code === 'handoff-expired') return 'This handoff has expired. Ask the helpdesk to create a new one.';
  if (code === 'handoff-code-incorrect' || code === 'handoff-code-invalid') return 'The handoff code is incorrect.';
  if (code === 'web-crypto-unavailable') return 'This browser cannot perform the encryption required for a secure handoff.';
  return 'The encrypted handoff could not be completed.';
}

function suggestedReceiverUrl() {
  try {
    const url = new URL(globalThis.location.href);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/gu, '');
    const localPreview = url.protocol === 'http:'
      && (host === 'localhost' || host === '127.0.0.1' || host === '::1');
    if (url.protocol !== 'https:' && !localPreview) return '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return '';
  }
}

export function initCredentialHandoffUI({ showToast, getGeneratedPassword }) {
  const elements = {
    panel: $('#credential-handoff'),
    status: $('#handoff-status'),
    service: $('#handoff-service'),
    username: $('#handoff-username'),
    receiverUrl: $('#handoff-receiver-url'),
    create: $('#create-handoff'),
    error: $('#handoff-error'),
    output: $('#handoff-output'),
    code: $('#handoff-code-value'),
    countdown: $('#handoff-countdown'),
    canvas: $('#handoff-qr'),
    copyCode: $('#copy-handoff-code'),
    preview: $('#preview-handoff'),
    whatsapp: $('#share-handoff-whatsapp'),
    copyLink: $('#copy-handoff-link'),
    clear: $('#clear-handoff')
  };
  let activeHandoff = null;
  let countdownTimer = null;

  elements.receiverUrl.value = suggestedReceiverUrl();

  function setStatus(text, tone = 'neutral') {
    setText(elements.status, text);
    elements.status.className = `status-pill ${tone}`;
  }

  function clearCanvas() {
    const context = elements.canvas.getContext('2d');
    context?.clearRect(0, 0, elements.canvas.width, elements.canvas.height);
    delete elements.canvas.dataset.ready;
  }

  function clearActiveHandoff({ expired = false } = {}) {
    clearInterval(countdownTimer);
    countdownTimer = null;
    activeHandoff = null;
    elements.output.hidden = true;
    setText(elements.code, '••••');
    setText(elements.countdown, '05:00');
    elements.preview.removeAttribute('href');
    elements.whatsapp.removeAttribute('href');
    clearCanvas();
    setStatus(expired ? 'Handoff expired' : 'Password ready', expired ? 'warning' : 'neutral');
  }

  function updateCountdown() {
    if (!activeHandoff) return;
    const remaining = Math.max(0, activeHandoff.expiresAt - Date.now());
    const totalSeconds = Math.ceil(remaining / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    setText(elements.countdown, `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`);
    if (remaining <= 0) {
      clearActiveHandoff({ expired: true });
      showToast('The credential handoff expired and was cleared.');
    }
  }

  async function renderQrCode(url) {
    const module = await import('qrcode');
    const QRCode = module.default || module;
    await QRCode.toCanvas(elements.canvas, url, {
      errorCorrectionLevel: 'M',
      width: 360,
      margin: 3,
      color: { dark: '#57091f', light: '#ffffff' }
    });
    elements.canvas.dataset.ready = 'true';
  }

  elements.create.addEventListener('click', async () => {
    setText(elements.error, '');
    elements.create.disabled = true;
    clearActiveHandoff();
    try {
      const handoff = await createCredentialHandoff({
        service: elements.service.value,
        username: elements.username.value,
        password: getGeneratedPassword(),
        receiverUrl: elements.receiverUrl.value
      });
      await renderQrCode(handoff.url);
      activeHandoff = handoff;
      setText(elements.code, handoff.code);
      elements.preview.href = handoff.url;
      elements.whatsapp.href = createWhatsAppShareUrl(handoff.url, handoff.code);
      elements.output.hidden = false;
      setStatus('Encrypted · Active', 'success');
      updateCountdown();
      countdownTimer = setInterval(updateCountdown, 1000);
      showToast('Encrypted QR handoff created.');
    } catch (error) {
      clearActiveHandoff();
      setText(elements.error, handoffErrorMessage(error));
    } finally {
      elements.create.disabled = false;
    }
  });

  elements.copyCode.addEventListener('click', () => {
    if (activeHandoff) void copyText(activeHandoff.code, 'Handoff code copied.', showToast);
  });

  elements.copyLink.addEventListener('click', () => {
    if (activeHandoff) void copyText(activeHandoff.url, 'Encrypted handoff link copied.', showToast);
  });

  elements.clear.addEventListener('click', () => {
    clearActiveHandoff();
    showToast('Credential handoff cleared.');
  });

  return Object.freeze({
    setCredentialAvailable(available) {
      clearActiveHandoff();
      elements.panel.hidden = !available;
      if (available) {
        const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        elements.panel.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
      }
    },
    clear() {
      clearActiveHandoff();
      elements.panel.hidden = true;
    }
  });
}

export function initCredentialHandoffReceiver({ onSaveRequested } = {}) {
  const elements = {
    view: $('#handoff-receiver'),
    form: $('#handoff-receiver-form'),
    code: $('#handoff-receiver-code'),
    error: $('#handoff-receiver-error'),
    result: $('#handoff-received'),
    service: $('#handoff-service-value'),
    username: $('#handoff-username-value'),
    password: $('#handoff-password-value'),
    reveal: $('#handoff-password-reveal'),
    copy: $('#handoff-copy-password'),
    save: $('#handoff-save-securepass'),
    share: $('#handoff-share-password'),
    clear: $('#handoff-clear-received'),
    status: $('#handoff-receiver-status'),
    expiry: $('#handoff-expiry-label'),
    cleared: $('#handoff-cleared')
  };
  let receivedCredential = null;
  let expiryTimer = null;
  let handoffToken = getHandoffToken(globalThis.location?.hash);

  function clearReceived(reason = 'Credential cleared from this page.') {
    clearTimeout(expiryTimer);
    expiryTimer = null;
    receivedCredential = null;
    elements.password.value = '';
    elements.password.type = 'password';
    setText(elements.reveal, 'Show');
    elements.code.value = '';
    elements.form.hidden = true;
    elements.result.hidden = true;
    elements.cleared.hidden = false;
    const copy = elements.cleared.querySelector('p');
    setText(copy, reason);
    globalThis.history?.replaceState?.(null, '', `${globalThis.location.pathname}${globalThis.location.search}`);
  }

  elements.code.addEventListener('input', () => {
    elements.code.value = elements.code.value.replace(/\D/gu, '').slice(0, 4);
  });

  elements.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setText(elements.error, '');
    if (!elements.form.reportValidity()) return;
    const submit = elements.form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      receivedCredential = await decryptCredentialHandoff(
        handoffToken,
        elements.code.value
      );
      handoffToken = '';
      setText(elements.service, receivedCredential.service);
      setText(elements.username, receivedCredential.username || 'Not provided');
      elements.password.value = receivedCredential.password;
      elements.password.type = 'password';
      setText(elements.reveal, 'Show');
      setText(elements.expiry, 'This decrypted view will clear automatically when the five-minute handoff expires.');
      elements.form.hidden = true;
      elements.cleared.hidden = true;
      elements.result.hidden = false;
      globalThis.history?.replaceState?.(null, '', `${globalThis.location.pathname}${globalThis.location.search}`);
      expiryTimer = setTimeout(
        () => clearReceived('The five-minute handoff expired and the decrypted credential was cleared.'),
        Math.max(0, receivedCredential.expiresAt - Date.now())
      );
    } catch (error) {
      setText(elements.error, handoffErrorMessage(error));
    } finally {
      submit.disabled = false;
    }
  });

  elements.reveal.addEventListener('click', () => {
    const visible = elements.password.type === 'text';
    elements.password.type = visible ? 'password' : 'text';
    setText(elements.reveal, visible ? 'Show' : 'Hide');
  });

  elements.copy.addEventListener('click', async () => {
    if (!receivedCredential) return;
    try {
      await navigator.clipboard.writeText(receivedCredential.password);
      setText(elements.status, 'Password copied. Open the correct service and save it with your phone’s password manager.');
    } catch {
      setText(elements.status, 'Clipboard access is unavailable. Reveal and copy the password manually.');
    }
  });

  elements.save.addEventListener('click', async () => {
    if (!receivedCredential || typeof onSaveRequested !== 'function') return;
    elements.save.disabled = true;
    setText(elements.status, 'Opening your local SecurePass profile…');
    try {
      await onSaveRequested(Object.freeze({
        service: receivedCredential.service,
        username: receivedCredential.username,
        password: receivedCredential.password
      }));
    } catch {
      setText(elements.status, 'SecurePass could not open the local save flow. The credential remains available on this page.');
      elements.save.disabled = false;
    }
  });

  elements.share.addEventListener('click', async () => {
    if (!receivedCredential) return;
    if (!navigator.share) {
      setText(elements.status, 'Device sharing is unavailable. Copy the password and save it in your password manager.');
      return;
    }
    try {
      await navigator.share({
        title: `${receivedCredential.service} credential`,
        text: `${receivedCredential.username ? `Username: ${receivedCredential.username}\n` : ''}Password: ${receivedCredential.password}`
      });
      setText(elements.status, 'Shared using the device’s selected app. Clear this page when finished.');
    } catch (error) {
      if (error?.name !== 'AbortError') setText(elements.status, 'The credential could not be shared on this device.');
    }
  });

  elements.clear.addEventListener('click', () => clearReceived());

  return Object.freeze({
    isRequested: Boolean(handoffToken) && hasHandoffToken(globalThis.location?.hash),
    open() {
      elements.view.hidden = false;
      elements.form.hidden = false;
      elements.result.hidden = true;
      elements.cleared.hidden = true;
      globalThis.history?.replaceState?.(null, '', `${globalThis.location.pathname}${globalThis.location.search}`);
      elements.code.focus();
    }
  });
}
