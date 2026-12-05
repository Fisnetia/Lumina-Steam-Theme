/*
 * Rare achievements: a light runs round the card's outline. It is drawn as
 * dashes on an SVG rectangle's stroke (pathLength 100, so lengths are shares
 * of the perimeter), which keeps an even pace along the edges and through the
 * rounded corners. The dashes all end at the same point and get shorter
 * towards the head, each a step further along the color ramp, so the streak
 * fades smoothly from tail to head. Styles are in library.css under .lm-rare-rim.
 */
(() => {
    if (window.__lmRareRim) return;
    window.__lmRareRim = true;
    if (!document.documentElement.classList.contains("MillenniumWindow_MainSteamWindow")) return;

    const OVERLAY = "{{LeftListSizableContainer.AchievementsOverlayContainer}}";
    const ROW = "{{AchievementsTable.AchievementRow}}{{AchievementsTable.GlobalProgressBarRare}}";
    const NS = "http://www.w3.org/2000/svg";
    const STEPS = 24;
    const LENGTH = 18;   // streak length, % of the outline
    // color ramp from tail (0) to head (1): [position, r, g, b, opacity]
    const RAMP = [
        [0, 107, 228, 255, 0.05],
        [0.35, 169, 139, 255, 0.45],
        [0.7, 255, 122, 214, 0.8],
        [0.9, 255, 211, 107, 1],
        [1, 255, 248, 225, 1],
    ];

    const color = (t) => {
        let i = 1;
        while (i < RAMP.length - 1 && RAMP[i][0] < t) i++;
        const [p0, ...a] = RAMP[i - 1], [p1, ...b] = RAMP[i];
        const f = (t - p0) / (p1 - p0);
        const v = a.map((x, k) => x + (b[k] - x) * f);
        return { stroke: `rgb(${v[0] | 0}, ${v[1] | 0}, ${v[2] | 0})`, opacity: v[3].toFixed(3) };
    };

    const ring = (extra) => {
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("class", "lm-rare-rim" + (extra ? " " + extra : ""));
        svg.setAttribute("aria-hidden", "true");
        // longest (tail) first, so each shorter one is painted over it
        for (let i = 0; i < STEPS; i++) {
            const len = LENGTH * (STEPS - i) / STEPS;
            const c = color(i / (STEPS - 1));
            const rect = document.createElementNS(NS, "rect");
            rect.setAttribute("class", "lm-rare-dash");
            rect.setAttribute("pathLength", "100");
            rect.setAttribute("stroke", c.stroke);
            rect.setAttribute("stroke-opacity", c.opacity);
            rect.setAttribute("stroke-dasharray", `0 ${(LENGTH - len).toFixed(3)} ${len.toFixed(3)} ${100 - LENGTH}`);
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
