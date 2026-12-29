/* Welcome media is independent of login and document processing. */
(() => {
  const video = document.getElementById('welcome-video');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let resumeWhenVisible = false;
  async function play() { try { await video?.play(); } catch {} }
  async function start() {
    if (!video) return;
    video.volume = 0.65;
    video.muted = false;
    try {
      await video.play();
    } catch {
      video.muted = true;
      if (!reduced.matches) await play();
    }
  }
  function unlockSound() {
    if (!video || !document.body.classList.contains('welcome-open')) return;
    video.muted = false;
    play();
  }
  document.addEventListener('pointerdown', unlockSound, { capture: true });
  document.addEventListener('keydown', unlockSound, { capture: true });
  document.querySelectorAll('[data-welcome-enter]').forEach(button => button.addEventListener('click', () => {
    video?.pause();
    resumeWhenVisible = false;
    document.body.classList.remove('welcome-open');
    window.location.hash = 'login';
    window.scrollTo(0, 0);
    openLoginModal();
  }));
  document.addEventListener('visibilitychange', () => {
    if (!video) return;
    if (document.hidden) {
      resumeWhenVisible = !video.paused;
      video.pause();
    } else if (resumeWhenVisible && document.body.classList.contains('welcome-open')) {
      play();
    }
  });
  if (!reduced.matches) start();
})();
