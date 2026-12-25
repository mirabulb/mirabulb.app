// Every video plays by itself, silent, while it's on screen, with a Pause of its own or one for its group. Reduce Motion
// starts them still. Without JavaScript each video keeps the browser's own controls.
(function () {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = matchMedia("(max-width: 700px)").matches;

  const saving = navigator.connection && navigator.connection.saveData;

  // The poster, as a layer that fades in once it's loaded and fades out over the film's first drawn frame. The browser's
  // own poster does neither. Used only on the frames whose design styles .still.
  function stillOver(video) {
    const still = new Image();
    let left = false;
    still.className = "still";
    still.alt = "";
    // A still that arrives after its film has started stays away, or it would cover the film for good.
    still.addEventListener("load", function () { if (!left) still.classList.add("in"); }, { once: true });
    video.parentNode.insertBefore(still, video.nextSibling);
    still.src = video.poster;
    video.removeAttribute("poster");

    function leave() {
      left = true;
      still.classList.remove("in");
    }
    video.addEventListener("playing", function () {
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(leave); else leave();
    }, { once: true });
    return { leave: leave };
  }

  // iPhone refuses to start any <video> before a tap in Low Power Mode, muted ones too, but still moves pictures, and
  // Safari shows an MP4 in an <img> as one. So a refused video hands over to a picture of the same file.
  function player(video, onRefused) {
    let picture = null, wanted = false, sound = false;
    const poster = video.poster, still = video.closest(".live") && poster ? stillOver(video) : null;
    const file = video.dataset.silent || video.getAttribute("src") || video.querySelector("source").getAttribute("src");

    function useVideo() {
      if (picture) picture.remove();
      picture = null;
      video.hidden = false;
    }
    function usePicture() {
      picture = new Image(video.width, video.height);
      picture.className = video.className;
      picture.alt = video.getAttribute("aria-label");
      // Shown until the first frame is in.
      picture.style.background = "url(" + JSON.stringify(poster) + ") center / cover";
      picture.addEventListener("error", function () { useVideo(); wanted = false; onRefused(); });
      if (still) picture.addEventListener("load", still.leave, { once: true });
      picture.src = file;
      video.hidden = true;
      video.after(picture);
    }
    return {
      element: video,
      // Fetches the film before it's needed, unless the visitor asked the browser to save data.
      prepare: function () {
        if (!saving && !reduced && !picture) video.preload = "auto";
      },
      play: function () {
        if (sound || wanted) return;
        wanted = true;
        if (picture) { picture.src = file; return; }
        video.play().catch(function (error) {
          if (wanted && !picture && error.name === "NotAllowedError") usePicture();
        });
      },
      pause: function () {
        if (sound || !wanted) return;
        wanted = false;
        if (picture) picture.src = poster; else video.pause();
      },
      // Only from a tap: that is what lets a video start with sound.
      playWithSound: function (source) {
        sound = true;
        useVideo();
        video.src = source;
        video.muted = false;
        video.loop = false;
        video.controls = true;
        video.focus();
        quietOthers(video);
        video.play();
      },
      // The same, but on the picture itself: the voice plays once from the start, then the film goes on silent.
      unmute: function (source) {
        useVideo();
        if (video.getAttribute("src") !== source) video.src = source; else video.currentTime = 0;
        video.muted = false;
        video.loop = false;
        wanted = true;
        quietOthers(video);
        video.play();
      },
      mute: function () {
        video.muted = true;
        video.loop = true;
      }
    };
  }

  // One voice at a time.
  function quietOthers(video) {
    document.querySelectorAll("video").forEach(function (other) {
      if (other === video || other.muted) return;
      if (other.controls) other.pause(); else other.muted = other.loop = true;
    });
  }

  function group(videos, button) {
    const onScreen = new Set();
    let held = reduced;

    function update() {
      button.textContent = held ? button.dataset.labelPlay : button.dataset.labelPause;
      button.title = button.textContent;
      button.classList.toggle("paused", held);
      players.forEach(function (p) { if (!held && onScreen.has(p.element.parentNode)) p.play(); else p.pause(); });
    }
    function setHeld(value) {
      held = value;
      update();
    }
    // A browser that shows neither the video nor the picture leaves it to the button, which then says Play.
    const players = videos.map(function (video) { return player(video, function () { setHeld(true); }); });

    videos.forEach(function (video) {
      video.controls = false;
      video.muted = true;
      video.loop = true;
    });
    button.hidden = false;
    button.addEventListener("click", function () { setHeld(!held); });
    document.addEventListener("lightschange", function () { setHeld(document.documentElement.classList.contains("lights-steady")); });
    update();

    // The frame around the video is watched, since the video itself is hidden while a picture stands in for it.
    const watcher = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) onScreen.add(entry.target); else onScreen.delete(entry.target);
        if (!entry.isIntersecting) players.forEach(function (p) { if (p.element.parentNode === entry.target && !p.element.controls) p.mute(); });
      });
      update();
    }, { threshold: 0.25 });
    videos.forEach(function (video) { watcher.observe(video.parentNode); });

    // A film loads when it's a screen and a half away, so it's ready on arrival and a short visit doesn't fetch
    // them all. The page itself comes first.
    const scout = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        scout.unobserve(entry.target);
        players.forEach(function (p) { if (p.element.parentNode === entry.target) p.prepare(); });
      });
    }, { rootMargin: "150% 0px" });
    function look() { videos.forEach(function (video) { scout.observe(video.parentNode); }); }
    if (document.readyState === "complete") look(); else addEventListener("load", look, { once: true });
    return { players: players, start: function () { setHeld(false); } };
  }

  // The speaker on the picture. The line on the voice shows while the voice plays.
  function speaker(film, video, button, voice, source) {
    function update() {
      button.textContent = video.muted ? button.dataset.labelSound : button.dataset.labelMute;
      button.title = button.textContent;
      button.classList.toggle("sounding", !video.muted);
      if (voice) voice.hidden = video.muted;
    }
    video.addEventListener("volumechange", update);
    video.addEventListener("ended", function () { film.players[0].mute(); video.play(); });
    button.addEventListener("click", function () {
      if (!video.muted) { film.players[0].mute(); return; }
      film.players[0].unmute(source);
      film.start();
    });
    button.hidden = false;
    update();
  }

  document.querySelectorAll("[data-plays]").forEach(function (box) {
    const videos = Array.from(box.querySelectorAll("video")), button = box.querySelector(".clips-pause");
    if (!videos.length || !button) return;
    // A phone gets the tall cut, which shows less of the desk and larger bulbs.
    if (narrow) videos.filter(function (video) { return video.dataset.tall; }).forEach(function (video) {
      video.src = video.dataset.tall;
      video.poster = video.dataset.tallPoster;
    });
    if (button.closest(".film-controls")) videos[0].parentNode.classList.add("live");
    const film = group(videos, button), soundButton = box.querySelector(".with-sound, .mute");
    if (soundButton) {
      const video = videos[0], full = video.getAttribute("src"), captions = video.textTracks[0], shown = captions && video.querySelector("track").default;
      if (video.dataset.silent) video.src = video.dataset.silent;
      // Without the sound, only a video with no words in its picture needs its captions, and its track says default.
      if (captions) captions.mode = shown ? "showing" : "disabled";
      if (soundButton.matches(".mute")) {
        speaker(film, video, soundButton, box.querySelector(".voice"), full);
        return;
      }
      soundButton.hidden = false;
      soundButton.addEventListener("click", function () {
        if (captions) captions.mode = "disabled";
        button.hidden = soundButton.hidden = true;
        film.players[0].playWithSound(full);
      });
    }
  });
})();
