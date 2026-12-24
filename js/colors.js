// The site's color test: every page wears one color set per hour, the same for everyone, so no visitor is told apart and
// nothing is stored. Before and after the test, and in a browser without light-dark(), the site keeps its own colors.
// A link such as /?version=colors-1-b opens a page in one set, says so on top and counts nothing. colors.css holds the
// sets; count.js counts which one was on, only after Accept (docs/marketing/website.md, A color test by the clock).
// Loaded in <head> without defer, so the colors are in place before the page is drawn.
(() => {
    const { round, starts, ends } = document.currentScript.dataset;
    const sets = { a: "", b: "blue-hour", c: "harbor-teal", d: "plum-dusk" };
    if (!CSS.supports("color", "light-dark(#000, #fff)")) {
        return;
    }

    // Shuffles each run of hours, so every set gets as many hours, at mixed times of day. The same shuffle as versions.js.
    const setFor = hour => {
        const order = Object.keys(sets);
        const turn = Math.floor(hour / order.length);
        let state = [...`${round} ${turn}`].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261);
        for (let i = order.length - 1; i > 0; i--) {
            state = Math.imul(state ^ (state >>> 15), 2246822519) + 0x9e3779b9 | 0;
            const j = ((state ^ (state >>> 13)) >>> 0) % (i + 1);
            [order[i], order[j]] = [order[j], order[i]];
        }
        return order[hour % order.length];
    };

    const root = document.documentElement;
    const wear = set => {
        if (sets[set]) {
            root.dataset.colors = sets[set];
            // The browser's own bar, night in both appearances as it is without the test.
            const bar = document.querySelector('meta[name="theme-color"]');
            if (bar) {
                bar.content = getComputedStyle(root).getPropertyValue("--always-night").trim();
            }
        }
    };

    const link = new URLSearchParams(location.search).get("version");
    if (link) {
        // Any other trial link, or one from an old round, shows the page in the site's own colors.
        const asked = Object.keys(sets).find(set => link === `${round}-${set}`);
        if (asked && asked !== "a") {
            wear(asked);
            document.addEventListener("DOMContentLoaded", () => {
                const strip = document.createElement("p");
                const current = document.createElement("a");
                current.href = location.pathname;
                current.textContent = "See the current page";
                strip.className = "trial-strip";
                strip.setAttribute("role", "note");
                strip.append("These are trial colors, not our current page. ", current);
                document.body.prepend(strip);
                document.title = `Trial: ${document.title}`;
            });
        }
        return;
    }

    const now = Date.now();
    if (now >= Date.parse(starts) && now < Date.parse(ends)) {
        const set = setFor(Math.floor(now / 3600000));
        wear(set);
        // What count.js adds to the visit's count.
        root.dataset.colorTest = `${round} ${set}`;
    }
})();
