/*
 * URL bar capsule: animates its width when the address changes; with the
 * Always URL bar setting it stays over library pages too (below).
 *
 * The capsule is width: fit-content (css/library.css), which CSS cannot
 * transition. On a text change the new natural width is measured and a Web
 * Animation runs from the previous width to it; when it ends the bar is back
 * to fit-content. A change mid-animation starts from the current width.
 */
(() => {
    if (window.__lmUrlBar) return;
    window.__lmUrlBar = true;

    const DURATION = 280;
    const EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

    const hook = (bar) => {
        bar.dataset.lmUrl = "";
        let last = bar.getBoundingClientRect().width;   // settled width; 0 while hidden
        let anim = null;

        new ResizeObserver(() => {
            if (!anim) last = bar.getBoundingClientRect().width;
        }).observe(bar);

        // runs before the next frame is painted
        new MutationObserver(() => {
            const from = anim ? bar.getBoundingClientRect().width : last;
            if (anim) anim.cancel();
            const to = bar.getBoundingClientRect().width;
            last = to;
            if (!from || !to || Math.abs(to - from) < 1) return;
            const a = bar.animate([{ width: from + "px" }, { width: to + "px" }], { duration: DURATION, easing: EASING });
            anim = a;
            a.onfinish = a.oncancel = () => { if (anim === a) anim = null; };
        }).observe(bar, { subtree: true, childList: true, characterData: true });
    };

    // Over library and other Steam pages the hidden web view shows a
    // tracking page, data:text/html,...<!--tracking:<id>:/library/home-->;
    // with the Always URL bar setting its bar is shown there
    // (css/conditions/url-always.css). Its address is rewritten to
    // steam://library/home before paint, ahead of the width animation, and a
    // click (Steam copies the real address and shows "Copied!") leaves the
    // Steam path on the clipboard instead.
    const TRACKING = /^data:text\/html.*?tracking:[^:]*:(\/.*?)-->/;
    // the route, for the blank page shown before the first tracked one
    const route = () => {
        try { return (window.opener || window).SteamUIStore.WindowStore.MainWindowInstance.m_history.location.pathname; }
        catch { return ""; }
    };
    const steamPath = (text) => {
        if (!text.startsWith("data:text/html")) return null;
        let decoded = text;
        try { decoded = decodeURIComponent(text); } catch {}
        const m = TRACKING.exec(decoded);
        const path = m ? m[1] : route();
        return "steam:/" + (path || "/");
    };
    // Closes Steam's tooltip on the status icons when they are hidden or the
    // pointer leaves the window: a leave is sent as the mouseout and
    // pointerout React listens to.
    const dismissTooltips = (bar) => {
        for (const el of bar.querySelectorAll("{{ForceOpaqueBackground.StatusIcon}}")) {
            el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
            el.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: document.body }));
        }
    };
    const rewrite = (bar) => {
        const url = bar.querySelector("{{ForceOpaqueBackground.URL}}");
        if (!url) return;
        const path = steamPath(url.textContent);
        if (path) {
            const entered = !bar.dataset.lmSteamPath;
            for (const node of url.childNodes) if (node.nodeType === 3) node.nodeValue = "";
            if (url.firstChild && url.firstChild.nodeType === 3) url.firstChild.nodeValue = path;
            else url.prepend(path);
            bar.dataset.lmSteamPath = path;
            if (entered) dismissTooltips(bar);
        } else if (!url.textContent.startsWith("steam://")) {
            delete bar.dataset.lmSteamPath;
        }
    };
    const watchAddress = (bar) => {
        // created before the width animation's observer, so it runs first
        new MutationObserver(() => rewrite(bar)).observe(bar, { subtree: true, childList: true, characterData: true });
        if (bar.parentElement) {
            const po = new MutationObserver(() => {
                if (!bar.isConnected) { po.disconnect(); return; }
                dismissTooltips(bar);
            });
            po.observe(bar.parentElement, {
                attributes: true,
                attributeFilter: ["style"],
            });
        }
        rewrite(bar);
        dismissTooltips(bar);
        bar.addEventListener("click", (e) => {
            const path = bar.dataset.lmSteamPath;
            if (path && e.target.closest("{{ForceOpaqueBackground.URLBarText}}")) {
                setTimeout(() => navigator.clipboard.writeText(path).catch(() => {}), 0);
            }
        });
    };

    // Pencil button: the address becomes an input; Enter goes there, Esc or
    // a click elsewhere cancels. Web addresses open in the main window's web
    // view; steam:// paths of Steam pages navigate there, other steam://
    // links run as Steam URLs.
    const shared = () => window.opener || window;
    const ROUTES = /^\/(library|downloads|console|media|settings|millennium|gameservers)(\/|$)/i;
    const go = (text) => {
        const v = text.trim();
        if (!v) return;
        const w = shared();
        try {
            const steam = /^steam:\/\/(.*)$/i.exec(v);
            if (steam) {
                const path = "/" + steam[1];
                if (ROUTES.test(path)) w.SteamUIStore.Navigate(path);
                else w.SteamClient.URL.ExecuteSteamURL(v);
                return;
            }
            const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : "https://" + v;
            w.SteamUIStore.WindowStore.MainWindowInstance.m_Navigator.SteamWeb(url);
        } catch {}
    };
    const PENCIL = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 2.5l3 3L5.5 13.5H2.5v-3z"/><path d="M9 4l3 3"/></svg>';
    const addEdit = (bar) => {
        const btn = document.createElement("div");
        btn.className = "lm-url-edit";
        btn.innerHTML = PENCIL;
        bar.append(btn);
        let input = null;
        const close = () => {
            if (!input) return;
            const el = input;
            input = null;
            el.remove();
            bar.classList.remove("lm-url-editing");
        };
        btn.addEventListener("mousedown", (e) => e.preventDefault());   // keeps the input focused
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (input) { close(); return; }
            const url = bar.querySelector("{{ForceOpaqueBackground.URL}}");
            input = document.createElement("input");
            input.className = "lm-url-input";
            input.spellcheck = false;
            input.value = url ? url.textContent : "";
            dismissTooltips(bar);
            bar.classList.add("lm-url-editing");
            btn.before(input);
            input.focus();
            input.select();
            input.addEventListener("keydown", (k) => {
                k.stopPropagation();
                if (k.key === "Enter") { const v = input.value; close(); go(v); }
                else if (k.key === "Escape") close();
            });
            input.addEventListener("blur", close);
        });
    };

    // Steam remounts the "Copied!" toast on every re-render and clears it on
    // animationend by comparing the animation name with its class map entry.
    // Millennium appends the readable name to that entry, so the check fails
    // and the toast replays on every route change (Millennium #1000). It is
    // cleared here with the name Steam expects: when its animation ends, or
    // one animation length after it first appears, since each remount
    // restarts it.
    const CONFIRM = "{{FloatingConfirmation.FloatingConfirmation}}";
    const CONFIRM_ANIM = "{{FloatingConfirmation.FloatingConfirmationAnimation}}".replace(/^\./, "");
    const toast = () => document.body && document.body.querySelector(`:scope > ${CONFIRM}`);
    const dismiss = () => {
        const el = toast();
        if (el) el.dispatchEvent(new AnimationEvent("animationend", {
            animationName: CONFIRM_ANIM + " FloatingConfirmationAnimation",
            bubbles: true,
        }));
    };
    document.addEventListener("animationend", (e) => {
        if (e.isTrusted && e.animationName === CONFIRM_ANIM && e.target.matches?.(CONFIRM)) setTimeout(dismiss, 0);
    }, true);
    let deadline = 0;
    if (document.body) new MutationObserver(() => {
        const el = toast();
        if (!el) { clearTimeout(deadline); deadline = 0; return; }
        if (deadline) return;
        const d = getComputedStyle(el).animationDuration;
        const ms = parseFloat(d) * (d.endsWith("ms") ? 1 : 1000) || 1000;
        deadline = setTimeout(() => { deadline = 0; dismiss(); }, ms + 150);
    }).observe(document.body, { childList: true });

    // web views mount their URL bar lazily
    const scan = () => document.querySelectorAll("{{ForceOpaqueBackground.URLBar}}:not([data-lm-url])").forEach((bar) => {
        watchAddress(bar);
        addEdit(bar);
        hook(bar);
    });
    scan();
    document.addEventListener("mouseleave", () => {
        document.querySelectorAll("{{ForceOpaqueBackground.URLBar}}").forEach(dismissTooltips);
    });
    setInterval(() => { if (!document.hidden) scan(); }, 1000);
})();
