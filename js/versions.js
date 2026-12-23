// versions.js: shows one version of a page per hour, the same for everyone, and counts views and goals.
// Nothing is stored and nobody is told apart: the clock picks the version. Before and after the round it's the parent.
// A link such as ?version=home-1-b opens one version at the page's own address, says so on top and counts nothing.
// Load it without defer, straight after the last changed part, so a version is in place before it's painted.
(() => {
    const { round, starts, ends, host, counter, note = "This is a trial version, not our current page.", back = "See the current page" } = document.currentScript.dataset;
    const templates = [...document.querySelectorAll("template[data-version]")];
    const versions = ["a", ...new Set(templates.map(template => template.dataset.version))].sort();

    // Shuffles each run of hours, so every version gets the same number of hours at mixed times of day.
    const versionFor = hour => {
        const turn = Math.floor(hour / versions.length);
        let state = [...`${round} ${turn}`].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261);
        const order = [...versions];
        for (let i = order.length - 1; i > 0; i--) {
            state = Math.imul(state ^ (state >>> 15), 2246822519) + 0x9e3779b9 | 0;
            const j = ((state ^ (state >>> 13)) >>> 0) % (i + 1);
            [order[i], order[j]] = [order[j], order[i]];
        }
        return order[hour % versions.length];
    };

    const now = Date.now(), running = now >= Date.parse(starts) && now < Date.parse(ends);
    // The round is part of the link, so an old link opens the page as every visitor sees it, never a chosen version of a later round.
    const link = new URLSearchParams(location.search).get("version"), asked = versions.find(version => link === `${round}-${version}`);
    const shown = asked ?? (running ? versionFor(Math.floor(now / 3600000)) : "a");
    for (const template of templates.filter(template => template.dataset.version === shown)) {
        document.querySelector(`[data-part="${template.dataset.for}"]`).replaceChildren(template.content.cloneNode(true));
    }
    if (asked && asked !== "a") {
        const label = document.createElement("p"), current = document.createElement("a");
        current.href = location.pathname;
        current.textContent = back;
        current.style.cssText = "color: inherit; display: inline-block; padding: 0.5rem 0";
        label.append(`${note} `, current);
        label.setAttribute("role", "note");
        label.style.cssText = "margin: 0; padding: 0.25rem 1rem; text-align: center; background: CanvasText; color: Canvas";
        document.body.prepend(label);
        document.title = `Trial: ${document.title}`;
    }
    if (!running || asked || location.hostname !== host) {
        return;
    }

    const page = new URL(document.querySelector('link[rel="canonical"]').href).pathname, counted = new Set();
    const count = what => {
        if (!counted.has(what)) {
            counted.add(what);
            navigator.sendBeacon(`https://${counter}/count?${new URLSearchParams({ p: `try ${page} ${round} ${shown} ${what}`, e: "true" })}`);
        }
    };
    const countView = () => document.visibilityState === "visible" && count("view");
    document.addEventListener("visibilitychange", countView);
    countView();
    const countGoal = event => {
        const goal = event.target.closest?.("[data-goal]");
        if (goal && (event.type === "submit") === (goal.tagName === "FORM") && (event.type !== "auxclick" || event.button === 1)) {
            count(goal.dataset.goal);
        }
    };
    ["click", "auxclick", "submit"].forEach(type => document.addEventListener(type, countGoal));
})();
