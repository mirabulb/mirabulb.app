// Asks whether visits may be counted and, only after a yes, counts page views and clicks on App Store
// links with GoatCounter. Before a yes, and after a no, it sends nothing and reads nothing about the visitor. The answer
// is the one thing the site stores in the browser. The build adds this and the question to a page only once
// website/_data/counter.json names the counter's host (docs/marketing/website.md, Ask before counting).
(() => {
    const host = document.currentScript.dataset.host;
    // A link to a trial version (versions.js) isn't a visit: it neither asks nor counts.
    if (new URLSearchParams(location.search).has("version")) {
        return;
    }
    const storageKey = "visit-counting";
    const yearInMilliseconds = 365 * 24 * 60 * 60 * 1000;
    // Holds the answer for this page alone when the browser refuses to store it.
    let unstoredAnswer = null;

    const currentAnswer = () => {
        if (unstoredAnswer) {
            return unstoredAnswer;
        }
        try {
            const saved = JSON.parse(localStorage.getItem(storageKey));
            const age = Date.now() - Date.parse(saved?.date);
            if (["yes", "no"].includes(saved?.answer) && age < yearInMilliseconds) {
                return saved.answer;
            }
            localStorage.removeItem(storageKey);
        } catch {
            // Storage is off or holds something else: ask.
        }
        return "ask";
    };

    const saveAnswer = answer => {
        try {
            localStorage.setItem(storageKey, JSON.stringify({ answer, date: new Date().toISOString().slice(0, 10) }));
            unstoredAnswer = null;
        } catch {
            unstoredAnswer = answer;
        }
    };

    // Previews and local copies ask too, but aren't visits.
    const isLiveSite = location.hostname === "mirabulb.app";
    // The canonical address leaves out whatever a link added after the ?.
    const page = new URL(document.querySelector('link[rel="canonical"]').href).pathname;

    const send = fields => {
        if (isLiveSite && currentAnswer() === "yes") {
            navigator.sendBeacon(`https://${host}/count?${new URLSearchParams(fields)}`);
        }
    };

    // GoatCounter's own groups: phone, tablet, computer, large display. The exact width would help tell visitors apart, so
    // only the group's top width is sent, and 1921 for anything larger.
    const screenGroup = () => [600, 1000, 1920].find(width => screen.width <= width) ?? 1921;

    // While the color test runs, which color set the page wore (colors.js). Named as app-page-evolution's evolve.py reads it.
    const colorTest = document.documentElement.dataset.colorTest;
    const countedInTest = new Set();
    const countInTest = what => {
        if (colorTest && currentAnswer() === "yes" && !countedInTest.has(what)) {
            countedInTest.add(what);
            send({ p: `try ${page} ${colorTest} ${what}`, e: "true" });
        }
    };

    let isViewCounted = false;
    // Browsers load some pages before anyone looks at them.
    const countViewOnce = () => {
        if (isViewCounted || currentAnswer() !== "yes" || document.visibilityState !== "visible") {
            return;
        }
        isViewCounted = true;
        const from = document.referrer ? new URL(document.referrer).hostname : "";
        send({ p: page, r: from === location.hostname ? "" : from, s: screenGroup() });
        countInTest("view");
    };

    // site.css shows the question, or the Privacy page's current answer, from this attribute.
    const showAnswer = () => {
        const answer = currentAnswer();
        document.documentElement.dataset.visits = answer;
        for (const button of document.querySelectorAll(".visit-choice [data-answer]")) {
            button.setAttribute("aria-pressed", button.dataset.answer === answer);
        }
    };

    const answerQuestion = button => {
        saveAnswer(button.dataset.answer);
        showAnswer();
        countViewOnce();
        const question = button.closest(".visit-question");
        if (question) {
            question.dataset.answered = button.dataset.answer;
            // The pressed button is gone, so the keyboard and VoiceOver move to the reply in its place.
            question.querySelector(`[data-reply="${button.dataset.answer}"]`).focus();
        }
    };

    const events = { "apps.apple.com": "app-store" };
    const countClick = event => {
        const link = event.target.closest("a[href]");
        const name = link && events[link.hostname];
        if (name) {
            send({ p: name, r: page, e: "true" });
            countInTest(name);
        }
    };

    // Runs before the page's body is drawn, so the question never pushes the page down after it appears.
    showAnswer();
    countViewOnce();
    document.addEventListener("DOMContentLoaded", showAnswer);
    document.addEventListener("visibilitychange", countViewOnce);
    // The answer can change in another tab, or while this page waits behind the Back button.
    window.addEventListener("storage", showAnswer);
    window.addEventListener("pageshow", showAnswer);
    document.addEventListener("click", event => {
        const button = event.target.closest("[data-answer]");
        if (button) {
            answerQuestion(button);
        }
        countClick(event);
    });
    // A middle click, which opens a new tab, isn't a click event.
    document.addEventListener("auxclick", event => {
        if (event.button === 1) {
            countClick(event);
        }
    });
})();
