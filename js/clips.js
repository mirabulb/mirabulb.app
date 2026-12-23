// Plays the silent clips by themselves while they're on screen, with one button for all of them. They start still under
// Reduce Motion, and follow the hero's Pause. Without JavaScript each clip keeps the browser's own controls.
(function () {
  "use strict";
  const clips = document.querySelectorAll(".clip"), button = document.querySelector(".clips-pause");
  if (!clips.length || !button) return;
  const onScreen = new Set();
  let held = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function update() {
    button.textContent = held ? button.dataset.labelPlay : button.dataset.labelPause;
    button.title = button.textContent;
    button.classList.toggle("paused", held);
    clips.forEach(function (clip) {
      if (held || !onScreen.has(clip)) { clip.pause(); return; }
      clip.play().catch(function (error) {
        // Low Power Mode refuses to play before a tap, so the button offers Play. A pause while loading is no refusal.
        if (error.name === "NotAllowedError") setHeld(true);
      });
    });
  }
  function setHeld(value) {
    held = value;
    update();
  }

  clips.forEach(function (clip) { clip.controls = false; });
  button.hidden = false;
  button.addEventListener("click", function () { setHeld(!held); });
  document.addEventListener("lightschange", function () { setHeld(document.documentElement.classList.contains("lights-steady")); });
  update();

  const watcher = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) onScreen.add(entry.target); else onScreen.delete(entry.target);
    });
    update();
  }, { threshold: 0.25 });
  clips.forEach(function (clip) { watcher.observe(clip); });
})();
