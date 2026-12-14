const { ipcRenderer } = require('electron');
window.addEventListener('DOMContentLoaded', () => {
  document.querySelector('button').onclick = () => ipcRenderer.send('mika:continue');
});
let timer;
ipcRenderer.on('greeting', (_, text, voice, click) => {
  clearInterval(timer);
  document.body.getAnimations().forEach(animation => animation.cancel());
  document.body.animate([{opacity:1},{opacity:0}],{delay:click ? 4600 : 12000,duration:550,fill:'forwards'});
  const letters = Array.from(text);
  const content = document.querySelector('span');
  let index = 0;
  content.textContent = '';
  timer = setInterval(() => {
    content.textContent += letters[index++];
    if (index === letters.length) clearInterval(timer);
  }, 35);
  if (voice) {
    speechSynthesis.cancel();
    const local = speechSynthesis.getVoices().find(item => item.localService && /^zh/i.test(item.lang));
    if (local) {
      const line = new SpeechSynthesisUtterance(text);
      line.voice = local;
      speechSynthesis.speak(line);
    }
  }
});
