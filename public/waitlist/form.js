(() => {
  const VALID_STATES = new Set(['form', 'check-email', 'confirmed', 'unsubscribed', 'unsub-error', 'expired', 'error']);
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  const views = Array.from(document.querySelectorAll('[data-view]'));
  const checkEmailMessage = document.getElementById('check-email-message');

  function showView(stateName, { focusHeading = false } = {}) {
    const target = VALID_STATES.has(stateName) ? stateName : 'form';
    for (const section of views) {
      const active = section.getAttribute('data-view') === target;
      section.hidden = !active;
      section.classList.toggle('is-active', active);
      if (active && focusHeading) {
        const heading = section.querySelector('h1');
        if (heading) {
          heading.setAttribute('tabindex', '-1');
          heading.focus();
        }
      }
    }
  }

  function readQueryParams() {
    const params = new URLSearchParams(window.location.search);
    return {
      state: params.get('state') || 'form',
      source: params.get('utm_source') || params.get('source') || '',
    };
  }

  function isValidEmailClient(raw) {
    const email = String(raw || '').trim().toLowerCase();
    if (email.length < 3 || email.length > 254) return false;
    if (email.includes('..')) return false;
    return EMAIL_RE.test(email);
  }

  function wireForm({ formId, emailId, honeypotId, errorId, buttonId, sendingLabel, idleLabel }) {
    const form = document.getElementById(formId);
    const emailInput = document.getElementById(emailId);
    const hpInput = document.getElementById(honeypotId);
    const errorEl = document.getElementById(errorId);
    const button = document.getElementById(buttonId);
    if (!form || !emailInput || !button) return;

    const labelSpan = button.querySelector('.btn-label');

    function setError(msg) {
      if (errorEl) errorEl.textContent = msg || '';
      emailInput.setAttribute('aria-invalid', msg ? 'true' : 'false');
    }

    emailInput.addEventListener('input', () => {
      if (errorEl && errorEl.textContent) setError('');
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      setError('');

      const email = emailInput.value.trim();
      if (!isValidEmailClient(email)) {
        setError('כדאי לבדוק את כתובת המייל ולנסות שוב.');
        emailInput.focus();
        return;
      }

      button.disabled = true;
      if (labelSpan) labelSpan.textContent = sendingLabel;

      const { source } = readQueryParams();
      const payload = {
        email,
        website: hpInput ? hpInput.value : '',
        locale: 'he',
      };
      if (source) payload.source = source.slice(0, 120);

      try {
        const res = await fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.message || 'לא הצלחנו להשלים את ההרשמה כרגע. נסו שוב בעוד כמה דקות.');
          button.disabled = false;
          if (labelSpan) labelSpan.textContent = idleLabel;
          return;
        }
        if (checkEmailMessage && data.message) {
          checkEmailMessage.textContent = data.message;
        }
        showView('check-email', { focusHeading: true });
        form.reset();
      } catch {
        setError('לא הצלחנו להתחבר כרגע. בדקו את החיבור ונסו שוב בעוד רגע.');
      } finally {
        button.disabled = false;
        if (labelSpan) labelSpan.textContent = idleLabel;
      }
    });
  }

  wireForm({
    formId: 'waitlist-form',
    emailId: 'email',
    honeypotId: 'website',
    errorId: 'form-error',
    buttonId: 'submit-btn',
    sendingLabel: 'שולחים קישור אישור…',
    idleLabel: 'שלחו לי קישור אישור',
  });

  wireForm({
    formId: 'resend-form',
    emailId: 'resend-email',
    honeypotId: 'resend-website',
    errorId: 'resend-error',
    buttonId: 'resend-btn',
    sendingLabel: 'שולחים קישור חדש…',
    idleLabel: 'שלחו לי קישור חדש',
  });

  const tryAnotherBtn = document.getElementById('try-another-btn');
  if (tryAnotherBtn) {
    tryAnotherBtn.addEventListener('click', () => {
      if (window.history?.replaceState) {
        window.history.replaceState(null, '', '/waitlist/');
      }
      showView('form');
      const emailEl = document.getElementById('email');
      if (emailEl) emailEl.focus();
    });
  }

  const initial = readQueryParams();
  showView(initial.state);
})();
