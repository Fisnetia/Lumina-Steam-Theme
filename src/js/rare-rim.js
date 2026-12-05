/*
 * Rare achievements: a light runs round unlocked cards' outlines. Each
 * unlocked rare row gets a masked border track with three staggered circular
 * orbs orbiting via CSS offset-path (composited, constant perimeter speed,
 * smooth bend around corners and short edges, auto-resizes with the card).
 * Styles are in library.css under .lm-rare-rim.
 */
(() => {
    if (window.__lmRareRim) return;
    window.__lmRareRim = true;
    if (!document.documentElement.classList.contains("MillenniumWindow_MainSteamWindow")) return;

    const OVERLAY = "{{LeftListSizableContainer.AchievementsOverlayContainer}}";
    const ROW = "{{AchievementsTable.AchievementRow}}{{AchievementsTable.GlobalProgressBarRare}}";
    const UNLOCKED = "{{RareAchievementIconGlowContainerRoot.RareAchievementIconGlowContainerRoot}}";

    const decorate = () => {
        const overlay = document.querySelector(OVERLAY);
        if (!overlay) return;
        for (const row of overlay.querySelectorAll(ROW)) {
            if (!row.querySelector(UNLOCKED) || row.querySelector(":scope > .lm-rare-rim")) continue;
            const rim = document.createElement("div");
            rim.className = "lm-rare-rim";
            rim.setAttribute("aria-hidden", "true");
            const track = document.createElement("span");
            track.className = "lm-rare-track";
            track.appendChild(document.createElement("i"));
            rim.appendChild(track);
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
