/*
 * Rare achievements: unlocked cards get a glowing rim. Each unlocked rare row
 * gets the elements it is drawn in: a line, a band where it swells, and a
 * blurred copy of both as the glow. Styles are in library.css under
 * .lm-rare-rim.
 */
(() => {
    if (window.__lmRareRim) return;
    window.__lmRareRim = true;
    if (!document.documentElement.classList.contains("MillenniumWindow_MainSteamWindow")) return;

    const OVERLAY = "{{LeftListSizableContainer.AchievementsOverlayContainer}}";
    const ROW = "{{AchievementsTable.AchievementRow}}{{AchievementsTable.GlobalProgressBarRare}}";
    const UNLOCKED = "{{RareAchievementIconGlowContainerRoot.RareAchievementIconGlowContainerRoot}}";

    const layers = () => ["lm-rare-line", "lm-rare-band"].map(name => {
        const layer = document.createElement("span");
        layer.className = name;
        return layer;
    });

    const decorate = () => {
        const overlay = document.querySelector(OVERLAY);
        if (!overlay) return;
        for (const row of overlay.querySelectorAll(ROW)) {
            if (!row.querySelector(UNLOCKED) || row.querySelector(":scope > .lm-rare-rim")) continue;
            const rim = document.createElement("div");
            rim.className = "lm-rare-rim";
            rim.setAttribute("aria-hidden", "true");
            const glow = document.createElement("span");
            glow.className = "lm-rare-glow";
            glow.append(...layers());
            rim.append(glow, ...layers());
            row.prepend(rim);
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
