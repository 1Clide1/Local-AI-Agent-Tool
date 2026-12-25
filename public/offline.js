// The page the installed app shows while the server is off. It opens the app by itself as soon as the server answers.
const LOOK_AGAIN_MS = 700;
const HELP_AFTER_MS = 15_000;
const start = document.getElementById('start');

document.documentElement.dataset.theme = localStorage.getItem('theme') === 'light' ? 'light' : 'dark';

start.addEventListener('click', () => {
  start.textContent = 'Starting…';
  start.classList.add('busy');
  document.getElementById('text').textContent = 'If the browser asks to open "Console Window Host", allow it. That starts the app without a terminal window.';
  setTimeout(() => {
    start.textContent = 'Try again';
    start.classList.remove('busy');
    document.getElementById('help').hidden = false;
  }, HELP_AFTER_MS);
});

setInterval(async () => {
  try {
    await fetch('/app.webmanifest', { cache: 'no-store' });
  } catch {
    return;
  }
  sessionStorage.removeItem('welcomed'); // a fresh start gets the welcome animation again
  location.replace('/');
}, LOOK_AGAIN_MS);
