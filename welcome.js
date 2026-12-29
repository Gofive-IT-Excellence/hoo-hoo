/* Welcome media is independent of login and document processing. */
(() => {
  const video = document.getElementById('welcome-video');
  const sound = document.querySelector('.welcome-sound');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let resumeWhenVisible = false;
  async function play() { try { await video?.play(); } catch {} }
  function syncSound() {
    if (!video || !sound) return;
    const enabled = !video.muted;
    sound.textContent = enabled ? 'ปิดเสียง' : 'เปิดเสียง';
    sound.setAttribute('aria-pressed', String(enabled));
  }
  if (video) {
    video.volume = 0.65;
    video.addEventListener('volumechange', syncSound);
  }
  sound?.addEventListener('click', async () => {
    if (!video) return;
    video.muted = !video.muted;
    syncSound();
    await play();
  });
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
  syncSound();
  if (!reduced.matches) play();
})();
