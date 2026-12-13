const { ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', () => {
  const slider = document.getElementById('size');
  const percent = document.getElementById('percent');
  let sliding = false;
  slider.addEventListener('pointerdown', () => { sliding = true; });
  function endSlide() {
    if (!sliding) return;
    sliding = false;
    ipcRenderer.send('mika:size', slider.valueAsNumber, true);
  }
  window.addEventListener('pointerup', endSlide);
  window.addEventListener('pointercancel', endSlide);
  window.addEventListener('blur', endSlide);
  slider.addEventListener('input', () => {
    percent.value = slider.value + '%';
    if (sliding) ipcRenderer.send('mika:size', slider.valueAsNumber, false);
  });
  slider.addEventListener('change', () => {
    if (sliding) return;
    ipcRenderer.send('mika:size', slider.valueAsNumber, true);
  });
  slider.focus();
});
