// One labelled button on each video's poster in place of the browser's small one; the player's own controls take over
// once it plays. Without JavaScript the videos keep their controls.
(function () {
  "use strict";
  document.querySelectorAll(".tour-frame").forEach(function (frame) {
    const video = frame.querySelector(".tour"), button = frame.querySelector(".play");
    if (!video || !button) return;
    video.controls = false;
    button.hidden = false;
    button.addEventListener("click", function () {
      video.controls = true;
      video.focus();
      video.play();
    });
    // Not only on the click: a media key can start it too.
    video.addEventListener("play", function () { button.hidden = true; video.controls = true; });
  });
})();
