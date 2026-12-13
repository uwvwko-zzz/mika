const { ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', () => {
  const slider = document.getElementById('size');
  const percent = document.getElementById('percent');
  let sliding = false;
  let pending = null;
  let frame = 0;
  function flush() {
    frame = 0;
    if (pending !== null) {
      ipcRenderer.send('mika:size', pending, false);
      pending = null;
    }
  }
  slider.addEventListener('pointerdown', () => { sliding = true; });
  function endSlide() {
    if (!sliding) return;
    sliding = false;
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    pending = null;
    ipcRenderer.send('mika:size', slider.valueAsNumber, true);
  }
  window.addEventListener('pointerup', endSlide);
  window.addEventListener('pointercancel', endSlide);
  window.addEventListener('blur', endSlide);
  slider.addEventListener('input', () => {
    percent.value = slider.value + '%';
    if (!sliding) return;
    pending = slider.valueAsNumber;
    if (!frame) frame = requestAnimationFrame(flush);
  });
  slider.addEventListener('change', () => {
    if (sliding) return;
    ipcRenderer.send('mika:size', slider.valueAsNumber, true);
  });
  slider.focus();
});
