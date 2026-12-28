let toastTimer;

export function $(id) {
  return document.getElementById(id);
}

export function showToast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3200);
}

export function showModal(id) {
  $(id).hidden = false;
  document.body.style.overflow = 'hidden';
}

export function closeModal(id) {
  $(id).hidden = true;
  document.body.style.overflow = '';
}

export function wireModalChrome() {
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.onclick = () => closeModal(btn.dataset.close);
  });
  document.querySelectorAll('.modal-backdrop').forEach((modal) => {
    modal.onclick = (e) => {
      if (e.target === modal) closeModal(modal.id);
    };
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.modal-backdrop:not([hidden])').forEach((m) => closeModal(m.id));
  });
}