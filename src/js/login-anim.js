/*
 * Login loading screen enhancements:
 * - Mounts a Windows-style indeterminate SVG ring around the circular avatar.
 * - Replays an upward fade-in whenever the status text changes.
 */
(() => {
    if (window.__lmLoginAnim) return;
    window.__lmLoginAnim = true;

    const html = document.documentElement;
    if (/(^|\.)(steampowered|steamcommunity)\.com$/.test(location.hostname)) return;
    if (html.matches(".MillenniumWindow_MainSteamWindow, .friendsui-container, {{contextMenu.ContextMenuPopup}}, .HoverPopup, .MillenniumWindow_Settings, .ModalDialogPopup")) return;

    const CONTAINER = "{{LoginStatusContainer.LoginStatusContainer}}";
    const STATUS = "{{LoginStatusContainer.LoginStatus}}";
    const USER = "{{LoginStatusContainer.UserContainer}}";
    const AVATAR = "{{LoginStatusContainer.Avatar}}";
    const SVG_NS = "http://www.w3.org/2000/svg";

    let trackedStatus = null;
    let lastText = "";

    const makeRing = () => {
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("class", "lm-win-ring");
        svg.setAttribute("viewBox", "0 0 104 104");
        svg.setAttribute("aria-hidden", "true");

        const track = document.createElementNS(SVG_NS, "circle");
        track.setAttribute("class", "lm-win-ring-track");
        track.setAttribute("cx", "52");
        track.setAttribute("cy", "52");
        track.setAttribute("r", "49");

        const arc = document.createElementNS(SVG_NS, "circle");
        arc.setAttribute("class", "lm-win-ring-arc");
        arc.setAttribute("cx", "52");
        arc.setAttribute("cy", "52");
        arc.setAttribute("r", "49");

        svg.append(track, arc);
        return svg;
    };

    const replayText = (el) => {
        const text = (el.textContent || "").trim();
        if (!text || text === lastText) return;
        lastText = text;
        el.classList.remove("lm-login-text-in");
        void el.offsetWidth;
        el.classList.add("lm-login-text-in");
    };

    const sync = () => {
        const root = document.querySelector(CONTAINER);
        if (!root || !root.querySelector(USER)) {
            trackedStatus = null;
            lastText = "";
            return;
        }
        const avatar = root.querySelector(AVATAR);
        if (avatar && !avatar.querySelector(".lm-win-ring")) {
            avatar.appendChild(makeRing());
        }
        const status = root.querySelector(STATUS);
        if (status) {
            if (status !== trackedStatus) {
                trackedStatus = status;
                lastText = "";
            }
            replayText(status);
        }
    };

    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    sync();
})();
