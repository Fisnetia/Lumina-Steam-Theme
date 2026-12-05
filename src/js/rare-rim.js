/*
 * Rare achievements: a light runs round the card's outline. It is drawn as
 * dashes on an SVG rectangle's stroke (pathLength 100, so lengths are shares
 * of the perimeter), which keeps an even pace along the edges and through the
 * rounded corners. Styles are in library.css under .lm-rare-rim.
 */
(() => {
    if (window.__lmRareRim) return;
    window.__lmRareRim = true;
    if (!document.documentElement.classList.contains("MillenniumWindow_MainSteamWindow")) return;

    const OVERLAY = "{{LeftListSizableContainer.AchievementsOverlayContainer}}";
    const ROW = "{{AchievementsTable.AchievementRow}}{{AchievementsTable.GlobalProgressBarRare}}";
    const NS = "http://www.w3.org/2000/svg";
    const LAYERS = 4;   // tail to head

    const ring = (extra) => {
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("class", "lm-rare-rim" + (extra ? " " + extra : ""));
        svg.setAttribute("aria-hidden", "true");
        for (let i = LAYERS - 1; i >= 0; i--) {
            const rect = document.createElementNS(NS, "rect");
            rect.setAttribute("class", "lm-rare-dash lm-rare-dash-" + i);
            rect.setAttribute("pathLength", "100");
            svg.appendChild(rect);
        }
        return svg;
    };

    const decorate = () => {
        const overlay = document.querySelector(OVERLAY);
        if (!overlay) return;
        for (const row of overlay.querySelectorAll(ROW)) {
            if (row.querySelector(":scope > .lm-rare-rim")) continue;
            row.prepend(ring("lm-rare-glow"), ring());
        }
    };

    let queued = false;
    new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; decorate(); });
    }).observe(document.body, { childList: true, subtree: true });
    decorate();
})();
