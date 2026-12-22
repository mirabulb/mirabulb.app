// The preview's loops play muted; under Reduce Motion they hold their first frame, and a tap plays or pauses one.
(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const video of document.querySelectorAll("video.loop")) {
        if (still) { video.removeAttribute("autoplay"); video.pause(); }
        video.addEventListener("click", () => (video.paused ? video.play() : video.pause()));
    }
})();
