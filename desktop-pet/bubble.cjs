const { ipcRenderer } = require('electron');
window.addEventListener('DOMContentLoaded', () => {
  document.querySelector('button').onclick = () => ipcRenderer.send('mika:continue');
});
ipcRenderer.once('greeting', (_, text, voice) => {
  const letters = Array.from(text);
  const content = document.querySelector('span');
  let index = 0;
  const timer = setInterval(() => {
    content.textContent += letters[index++];
    if (index === letters.length) clearInterval(timer);
  }, 35);
  if (voice) {
    const local = speechSynthesis.getVoices().find(item => item.localService && /^zh/i.test(item.lang));
    if (local) {
      const line = new SpeechSynthesisUtterance(text);
      line.voice = local;
      speechSynthesis.speak(line);
    }
  }
});
