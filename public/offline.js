// The page the installed app shows while the server is off. It opens the app by itself as soon as the server answers.
/** Only the computer that runs the app can start it. Phones and other computers can only wait for it. */
const isHere = ['localhost', '127.0.0.1'].includes(location.hostname);
const LOOK_AGAIN_MS = isHere ? 700 : 4000;
const HELP_AFTER_MS = 15_000;
const start = document.getElementById('start');

document.documentElement.dataset.theme = localStorage.getItem('theme') === 'light' ? 'light' : 'dark';

if (isHere) {
  document.getElementById('title').textContent = 'Local AI Agent is off';
  document.getElementById('text').textContent = 'Start it to chat with your models. Your chats are safe on this computer.';
  start.hidden = false;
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
}

let isLooking = false;
async function look() {
  if (isLooking || document.hidden) return;
  isLooking = true;
  try {
    const answer = await fetch('/app.webmanifest', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (answer.ok) location.replace('/');
  } catch {
    // Still off.
  } finally {
    isLooking = false;
  }
}
setInterval(look, LOOK_AGAIN_MS);
document.addEventListener('visibilitychange', look);
