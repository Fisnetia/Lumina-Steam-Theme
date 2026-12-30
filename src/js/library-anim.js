/*
 * Library collection expand/collapse animations.
 *
 * The game list is virtualized: rows are reused, not added, so changes are
 * detected from the header's SingleLine class (present while collapsed).
 * Expand: rows below the header get .lm-row-in with --lm-i / --lm-n.
 * Collapse: the toggle is held while games fade (.lm-row-out), then replayed;
 * rows below then slide up from --lm-shift (.lm-row-up).
 * Durations come from the menu-* condition CSS; "Off" passes clicks through.
 * Also replays the game page's enter animation when switching games, and
 * brings in a collection, the collections overview and the library home row
 * by row.
 */
(() => {
    if (window.__lmLibAnim) return;
    window.__lmLibAnim = true;

    const COLLAPSE = "{{CollapseIconParent}}";
    const COLLAPSED = "{{SectionHeaderContent.SingleLine}}".slice(1);
    const DL_ITEMS = "{{DownloadsPage.ItemLists}}";
    const DL_LIST = "{{DownloadsPage.SectionList}}";
    const DL_WRAPPER = "{{DownloadsPage.SectionItemWrapper}}";
    const DL_ITEM = "{{DownloadsPage.SectionItem}}";
    const DL_DRAGGING = "{{DownloadsPage.Dragging}}".slice(1);
    const DL_DRAGOVER = "{{DownloadsPage.DragOver}}".slice(1);
    const DL_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
    const dlReduced = matchMedia("(prefers-reduced-motion: reduce)");
    let dragPtrX = 0, activeDrag = null, dropWatch = 0;

    const targetListWidth = (list) => {
        const sample = [...list.querySelectorAll(DL_WRAPPER)]
            .find(w => (!activeDrag || w !== activeDrag.wrapper) && w.offsetWidth > 0);
        if (sample) return sample.getBoundingClientRect().width;
        const cs = getComputedStyle(list);
        return Math.max(0, list.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0));
    };

    const syncDragWidth = () => {
        const d = activeDrag;
        if (!d || d.dropping) return;
        const over = document.querySelector(`${DL_ITEMS} ${DL_LIST}.${DL_DRAGOVER}`);
        const w = over && over !== d.originList ? targetListWidth(over) : d.baseW;
        const targetW = w > 0 ? w : d.baseW;
        if (Math.abs(targetW - d.targetW) < 1) return;
        d.targetW = targetW;
        const shiftX = -(targetW - d.baseW) * d.grabRatio;
        d.card.style.width = Math.round(targetW) + "px";
        d.card.style.translate = Math.round(shiftX) + "px 0";
    };

    const finishDrag = () => {
        cancelAnimationFrame(dropWatch);
        dropWatch = 0;
        const d = activeDrag;
        if (!d) return;
        activeDrag = null;
        const endW = d.card.isConnected ? d.card.getBoundingClientRect().width : d.targetW;
        d.card.classList.remove("lm-dl-drag-card");
        d.card.style.width = "";
        d.card.style.translate = "";
        if (!d.id || dlReduced.matches) return;
        requestAnimationFrame(() => {
            const next = document.querySelector(`${DL_ITEMS} ${DL_WRAPPER}[data-rfd-draggable-id="${CSS.escape(d.id)}"] > ${DL_ITEM}`);
            if (!next) return;
            const finalW = next.getBoundingClientRect().width;
            if (Math.abs(finalW - endW) > 16) {
                next.animate([{ width: Math.round(endW) + "px" }, { width: Math.round(finalW) + "px" }],
                    { duration: 220, easing: DL_EASE });
            }
        });
    };

    const startDrag = (wrapper) => {
        if (dlReduced.matches) return;
        const card = wrapper.querySelector(`:scope > ${DL_ITEM}`);
        if (!card) return;
        if (activeDrag) finishDrag();
        const r = wrapper.getBoundingClientRect();
        if (!r.width) return;
        const grabRatio = dragPtrX ? Math.max(0, Math.min(1, (dragPtrX - r.left) / r.width)) : 0.5;
        activeDrag = {
            id: wrapper.getAttribute("data-rfd-draggable-id"),
            wrapper,
            card,
            originList: wrapper.closest(DL_LIST),
            baseW: r.width,
            grabRatio,
            targetW: r.width,
            dropping: false,
        };
        card.style.width = Math.round(r.width) + "px";
        card.style.translate = "0px 0";
        card.classList.add("lm-dl-drag-card");
        void card.offsetWidth;
        syncDragWidth();
    };

    const watchDrop = () => {
        if (!activeDrag) return;
        if (!activeDrag.wrapper.isConnected || !activeDrag.wrapper.classList.contains(DL_DRAGGING)) {
            finishDrag();
            return;
        }
        dropWatch = requestAnimationFrame(watchDrop);
    };

    document.addEventListener("pointerdown", (e) => { dragPtrX = e.clientX; }, { capture: true, passive: true });
    document.addEventListener("pointermove", (e) => { if (activeDrag) dragPtrX = e.clientX; }, { capture: true, passive: true });
    document.addEventListener("pointerup", () => {
        if (!activeDrag || activeDrag.dropping) return;
        activeDrag.dropping = true;
        activeDrag.card.style.translate = "0px 0";
        cancelAnimationFrame(dropWatch);
        dropWatch = requestAnimationFrame(watchDrop);
    }, { capture: true, passive: true });
    document.addEventListener("pointercancel", finishDrag, { capture: true, passive: true });
    let replaying = false;
    let pending = null;   // the collapse currently held back (see the click handler)

    const px = (v) => parseFloat(v);
    const ms = (raw) => {
        raw = (raw || "").trim();
        const n = parseFloat(raw);
        if (!n || n < 0) return 0;
        return raw.endsWith("ms") ? n : n * 1000;
    };

    // Rendered rows below a header's row, top to bottom.
    const allBelow = (header) => {
        const panel = header.closest(".Panel");
        const list = panel && panel.parentElement;
        if (!list) return [];
        const top0 = px(panel.style.top);
        if (Number.isNaN(top0)) return [];
        return [...list.children]
            .filter(r => px(r.style.top) > top0)
            .sort((a, b) => px(a.style.top) - px(b.style.top));
    };

    // Rendered game rows of this collection: below it, up to the next header.
    const gameRows = (header) => {
        const rows = [];
        for (const r of allBelow(header)) {
            if (r.querySelector(COLLAPSE)) break;
            rows.push(r);
        }
        return rows;
    };

    const ROW_CLASSES = ["lm-row-in", "lm-row-out", "lm-row-up"];

    // restart `cls`, dropping the other row classes first
    const restart = (rows, cls) => {
        rows.forEach(r => r.classList.remove(...ROW_CLASSES));
        if (rows.length) void rows[0].offsetWidth;   // let the removal apply first
        rows.forEach(r => r.classList.add(cls));
    };

    const clearAll = (list) => {
        if (list) [...list.children].forEach(r => r.classList.remove(...ROW_CLASSES));
    };

    /* ---- expand: games drop in ---- */

    const playExpand = (header) => {
        const rows = gameRows(header);
        rows.forEach((r, i) => {
            r.style.setProperty("--lm-i", String(i));
            r.style.setProperty("--lm-n", String(rows.length));
        });
        restart(rows, "lm-row-in");
    };

    /* ---- collapse, part 2: rows below slide up into place ---- */

    const playCollapse = (header) => {
        const panel = header.closest(".Panel");
        clearAll(panel && panel.parentElement);   // rows now show other content
        if (pending && pending.header === header) { clearTimeout(pending.timer); pending = null; }
        const grid = header.closest(".ReactVirtualized__Grid");
        if (!panel || !grid) return;
        // "(11)", or "(10/11)" (shown / total) while the list is filtered
        const m = header.textContent.match(/\((\d+)(?:\/\d+)?\)\s*$/);
        const count = m ? parseInt(m[1], 10) : 0;
        if (!count) return;
        // rows start from where they were, at most from the list's bottom edge
        const rowH = panel.getBoundingClientRect().height;
        const room = grid.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom;
        const shift = Math.max(0, Math.min(count * rowH, room));
        if (!shift) return;
        const rows = allBelow(header);
        rows.forEach(r => r.style.setProperty("--lm-shift", shift + "px"));
        restart(rows, "lm-row-up");
    };

    new MutationObserver(records => {
        let dragOverChanged = false;
        for (const rec of records) {
            const el = rec.target;
            if (!el.classList) continue;
            const old = rec.oldValue || "";
            const hasDrag = el.classList.contains(DL_DRAGGING);
            const hadDrag = old.includes(DL_DRAGGING);
            if (hasDrag !== hadDrag && el.matches && el.matches(DL_WRAPPER)) {
                if (hasDrag) startDrag(el);
                else if (activeDrag && activeDrag.wrapper === el) finishDrag();
            }
            if (activeDrag && el.classList.contains(DL_DRAGOVER) !== old.includes(DL_DRAGOVER)) {
                dragOverChanged = true;
            }
            const now = el.classList.contains(COLLAPSED);
            if (old.includes(COLLAPSED) === now) continue;
            if (!el.matches || !el.matches(COLLAPSE)) continue;
            const was = old.split(/\s+/).includes(COLLAPSED);
            if (was && !now) playExpand(el);
            else if (!was && now) playCollapse(el);
        }
        if (dragOverChanged) syncDragWidth();
    }).observe(document.documentElement, {
        subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["class"],
    });

    /* ---- collapse: hold the toggle, fade, replay ---- */

    /* Toggles: a click on the icon, or a double click on the header. Every icon
     * click counts; the icon's dblclick is swallowed (natively it would add a
     * third toggle). One collapse is held at a time: toggling it again cancels
     * it, toggling another header completes it first. Clicks are replayed on
     * the header's current icon, since Steam swaps the icon element. */

    const swallow = (e) => { e.stopImmediatePropagation(); e.preventDefault(); };

    const isIcon = (el, header) => {
        const svg = el.closest && el.closest("svg");
        return !!svg && header.querySelector("svg") === svg;
    };

    const replay = (p) => {
        let target = null;
        if (p.header.isConnected) {
            target = p.type === "click" ? p.header.querySelector("svg")
                : (p.target.isConnected ? p.target : p.header);
        }
        if (!target) { p.rows.forEach(r => r.classList.remove("lm-row-out")); return; }
        replaying = true;
        try { target.dispatchEvent(new MouseEvent(p.type, p.init)); }
        finally { replaying = false; }
        // safety net if Steam doesn't collapse
        setTimeout(() => {
            if (!p.header.classList.contains(COLLAPSED)) {
                p.rows.forEach(r => r.classList.remove("lm-row-out"));
            }
        }, 400);
    };

    const flush = () => {
        if (!pending) return;
        const p = pending;
        pending = null;
        clearTimeout(p.timer);
        replay(p);
    };

    const onToggle = (e, header) => {
        if (pending && pending.header === header) {
            swallow(e);   // toggled again while fading: cancel
            clearTimeout(pending.timer);
            const rows = pending.rows.filter(r => r.isConnected);
            pending = null;
            rows.forEach(r => r.style.setProperty("--lm-i", "0"));
            restart(rows, "lm-row-in");
            return;
        }
        if (pending) { flush(); return; }   // this event goes to Steam as is

        if (header.classList.contains(COLLAPSED)) return;   // expanding: Steam handles it
        const dur = ms(getComputedStyle(header).getPropertyValue("--lm-row-out-dur"));
        const rows = gameRows(header);
        if (!dur || !rows.length) return;

        swallow(e);
        restart(rows, "lm-row-out");
        const p = {
            header, rows, type: e.type, target: e.target,
            init: { bubbles: true, cancelable: true, view: window, button: 0, detail: e.detail,
                    clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY },
        };
        p.timer = setTimeout(() => { if (pending === p) { pending = null; replay(p); } }, dur);
        pending = p;
    };

    document.addEventListener("click", (e) => {
        if (replaying) return;
        const header = e.target.closest && e.target.closest(COLLAPSE);
        if (!header || !isIcon(e.target, header)) return;   // only the icon toggles on click
        onToggle(e, header);   // every click, whatever its click count (e.detail)
    }, true);

    document.addEventListener("dblclick", (e) => {
        if (replaying) return;
        const header = e.target.closest && e.target.closest(COLLAPSE);
        if (!header) return;
        if (isIcon(e.target, header)) { swallow(e); return; }   // its clicks already toggled
        onToggle(e, header);
    }, true);

    /* ---- game page: replay its enter animation on every switch ---- */

    /* The page's CSS animations (menu-* conditions) play on mount, but a game
     * that was opened before reuses the same elements. So they are restarted
     * whenever the route's appid changes, once the new game has rendered. */

    // the hero needs no replay: its animation starts with HeaderLoaded, re-added on every switch
    const PAGE_PARTS = [
        "{{LeftListSizableContainer.AppDetailsMain}} > {{AppDetailsOverviewPanel.Container}}",
        "{{SpotlightLeftColumn.Container}} {{SpotlightLeftColumn.ColumnContainer}}",
        "{{PlayBarGameName.InPage}} {{PlayBarGameName.ActionSection}}",
        "{{PlayBarGameName.InPage}} {{PlayBarGameName.StatusAndStats}}",
        "{{PlayBarGameName.InPage}} {{PlayBarGameName.SharedLibrary}}",
        "{{LinksSection.LinksSection}}",
    ].join(",");

    const hasAnim = (el) => getComputedStyle(el).animationName !== "none";

    // restart by name: finished animations aren't listed by getAnimations()
    const replayPage = () => {
        const els = [...document.querySelectorAll(PAGE_PARTS)].filter(hasAnim);
        if (!els.length) return;
        els.forEach(e => { e.style.animationName = "none"; });
        void els[0].offsetWidth;   // apply "none" before restoring
        els.forEach(e => { e.style.animationName = ""; });
    };

    /* Steam renders the new game in long tasks, sometimes a frame or more after
     * the route change, which would eat the start of the animation. The page is
     * hidden (.lm-page-wait, also covers a remounted page) until its content
     * changes and two frames run on time, then played from the start. */
    let waiting = null;
    const MAIN = "{{LeftListSizableContainer.AppDetailsMain}}";

    const playWhenSettled = (main, play) => {
        if (document.hidden) return;
        if (waiting) waiting.stop();
        main.classList.add("lm-page-wait");
        const t0 = performance.now();
        let changed = false, last = t0, calm = 0, raf = 0;
        const mo = new MutationObserver(() => { changed = true; });
        mo.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
        const stop = () => { mo.disconnect(); cancelAnimationFrame(raf); main.classList.remove("lm-page-wait"); waiting = null; };
        const step = (now) => {
            calm = changed && now - last < 34 ? calm + 1 : 0;
            last = now;
            if (calm >= 2 || now - t0 > 700) { stop(); play(); return; }
            raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        waiting = { stop };
    };

    const onAppChange = () => {
        const main = document.querySelector(MAIN);
        const page = main && main.querySelector(PAGE_PARTS);
        if (!page || !hasAnim(page)) return;
        playWhenSettled(main, replayPage);
    };

    /* ---- collection page: games come in row by row ----
     * The header and sort bar first, then each visible row of the grid, numbered
     * by position (--lm-i, .lm-cap-in from the menu-* conditions). Rows that
     * scroll into view later are not animated. */

    const playCollection = () => {
        const main = document.querySelector(MAIN);
        const grid = main && main.querySelector("{{GridWithControls}} {{CSSGrid}}");
        if (!grid) return;
        const view = main.getBoundingClientRect();
        const controls = grid.closest("{{GridWithControls}}");
        const head = [controls.parentElement.querySelector(":scope > .Header"),
            controls.querySelector(":scope > {{GridWithControls.CollectionOptions}}")].filter(Boolean);
        const cards = [...grid.querySelectorAll("{{FeaturedCapsule.LibraryItemBox}}")].map(b => [b.parentElement, b.getBoundingClientRect()])
            .filter(([, r]) => r.bottom > view.top && r.top < view.bottom);
        const tops = [...new Set(cards.map(([, r]) => Math.round(r.top)))].sort((a, b) => a - b);
        const items = [...head.map((el, i) => [el, i]),
                       ...cards.map(([el, r]) => [el, head.length + tops.indexOf(Math.round(r.top))])];
        items.forEach(([el, i]) => { el.classList.remove("lm-cap-in"); el.style.setProperty("--lm-i", String(i)); });
        void grid.offsetWidth;   // restart cards that are still animating
        items.forEach(([el]) => el.classList.add("lm-cap-in"));
    };

    /* ---- library home: the same, by position ----
     * The block above the shelves (What's New), each shelf's header and each
     * visible row of capsules, numbered from the top. */

    const HOME = "{{LibraryHome.LibraryHome}}";
    const playHome = () => {
        const main = document.querySelector(MAIN);
        const home = main && main.querySelector(HOME);
        if (!home) return;
        const view = main.getBoundingClientRect();
        const shown = (el) => {
            const r = el.getBoundingClientRect();
            return r.height > 0 && r.bottom > view.top && r.top < view.bottom ? r : null;
        };
        const els = [...[...home.parentElement.children].filter(c => c !== home),
                     ...home.querySelectorAll("{{ShowcaseHeader}}"),
                     ...[...home.querySelectorAll("{{FeaturedCapsule.LibraryItemBox}}")].map(b => b.parentElement)];
        const items = els.map(el => [el, shown(el)]).filter(([, r]) => r);
        const tops = [...new Set(items.map(([, r]) => Math.round(r.top)))].sort((a, b) => a - b);
        items.forEach(([el, r]) => { el.classList.remove("lm-cap-in"); el.style.setProperty("--lm-i", String(tops.indexOf(Math.round(r.top)))); });
        void home.offsetWidth;   // restart items that are still animating
        items.forEach(([el]) => el.classList.add("lm-cap-in"));
    };

    // collections overview: its header, then each row of collection tiles
    const playCollections = () => {
        const main = document.querySelector(MAIN);
        const page = main && main.querySelector("{{BigPlus.ScrollContainer}}");
        if (!page) return;
        const view = main.getBoundingClientRect();
        const els = [...page.querySelectorAll("{{BigPlus.Header}}, {{BigPlus.Collection}}")];
        const items = els.map(el => [el, el.getBoundingClientRect()])
            .filter(([, r]) => r.height > 0 && r.bottom > view.top && r.top < view.bottom);
        const tops = [...new Set(items.map(([, r]) => Math.round(r.top)))].sort((a, b) => a - b);
        items.forEach(([el, r]) => { el.classList.remove("lm-cap-in"); el.style.setProperty("--lm-i", String(tops.indexOf(Math.round(r.top)))); });
        void page.offsetWidth;
        items.forEach(([el]) => el.classList.add("lm-cap-in"));
    };

    const onHome = () => {
        const main = document.querySelector(MAIN);
        if (!main || !getComputedStyle(document.documentElement).getPropertyValue("--lm-cap-step").trim()) return;
        playWhenSettled(main, playHome);
    };

    const onCollections = () => {
        const main = document.querySelector(MAIN);
        if (!main || !getComputedStyle(document.documentElement).getPropertyValue("--lm-cap-step").trim()) return;
        playWhenSettled(main, playCollections);
    };

    const onCollection = () => {
        const main = document.querySelector(MAIN);
        // --lm-cap-step comes with the Cascade and Fade conditions; Off has none
        if (!main || !getComputedStyle(document.documentElement).getPropertyValue("--lm-cap-step").trim()) return;
        playWhenSettled(main, playCollection);
    };

    const findHistory = () => {
        const el = document.querySelector("{{SuperNav.SuperNavMenu}}");
        const key = el && Object.keys(el).find(k => k.startsWith("__reactFiber"));
        for (let f = key && el[key], i = 0; f && i < 300; f = f.return, i++) {
            const p = f.memoizedProps;
            if (p && p.history && typeof p.history.listen === "function") return p.history;
        }
        return null;
    };

    const appOf = (path) => { const m = /^\/library\/app\/(\d+)/.exec(path || ""); return m ? m[1] : null; };
    const isCollection = (path) => /^\/library\/collection\//.test(path || "");
    const isHome = (path) => /^\/library\/home\/?$/.test(path || "");
    const isCollections = (path) => /^\/library\/collections\/?$/.test(path || "");

    let tries = 0;
    const hookHistory = () => {
        const h = findHistory();
        if (!h) { if (++tries < 30) setTimeout(hookHistory, 1000); return; }
        let path = h.location.pathname, app = appOf(path);
        h.listen((loc) => {
            const now = (loc && loc.pathname) || h.location.pathname;
            const next = appOf(now);
            if (next && app && next !== app) onAppChange();
            else if (isCollection(now) && now !== path) onCollection();
            else if (isHome(now) && now !== path) onHome();
            else if (isCollections(now) && now !== path) onCollections();
            app = next;
            path = now;
        });
    };
    hookHistory();

    // rows are reused: drop the classes once played
    document.addEventListener("animationend", (e) => {
        const cl = e.target.classList;
        if (!cl) return;
        if (cl.contains("lm-row-in") && e.animationName === "lm-row-in") cl.remove("lm-row-in");
        if (cl.contains("lm-row-up") && e.animationName === "lm-row-up") cl.remove("lm-row-up");
        if (cl.contains("lm-cap-in") && e.animationName === "lm-cap-in") cl.remove("lm-cap-in");
    }, true);

    // Review dialog: move the game title beside "Review" with its app icon
    const REVIEW_SEL = "{{WriteReviewContainer.WriteReviewContainer}}";
    const REVIEW_CLS = REVIEW_SEL.slice(1);
    const REVIEW_HEADER_SEL = "{{WriteReviewContainer.Header}}";
    const SEL_GAME_ICON = "{{GameListEntryContainer.Selected}} img{{GameListEntryContainer.GameIcon}}";

    const reviewIconUrl = (wrap, title) => {
        const store = window.opener && window.opener.appStore;
        let app = null;
        const key = Object.keys(wrap).find(k => k.startsWith("__reactFiber"));
        for (let f = key && wrap[key], i = 0; f && i < 20; f = f.return, i++) {
            const info = f.stateNode && f.stateNode.m_appinfo;
            const id = (info && info.appid) || (f.memoizedProps && f.memoizedProps.appid);
            if (id && store && typeof store.GetAppOverviewByAppID === "function") {
                app = store.GetAppOverviewByAppID(id);
                if (app) break;
            }
        }
        if (!app && store && store.m_mapApps && title) {
            for (const a of store.m_mapApps.values()) {
                if (a && a.display_name === title) { app = a; break; }
            }
        }
        if (app) {
            if (app.icon_hash) return `https://steamloopback.host/assets/${app.appid}/${app.icon_hash}.jpg`;
            if (typeof store.GetIconURLForApp === "function") return store.GetIconURLForApp(app) || "";
        }
        const img = document.querySelector(SEL_GAME_ICON);
        return (img && img.src) || "";
    };

    const decorateReview = (wrap) => {
        if (!wrap || wrap.dataset.lmReviewDone) return;
        const dlg = wrap.closest(".DialogContent");
        const header = dlg && dlg.querySelector(".DialogHeader");
        const gameEl = wrap.querySelector(REVIEW_HEADER_SEL);
        if (!dlg || !header || !gameEl) return;
        const title = (gameEl.textContent || "").trim();
        if (!title) return;
        wrap.dataset.lmReviewDone = "1";
        dlg.classList.add("lm-review-decorated");
        if (header.querySelector(".lm-review-game")) return;

        const chip = document.createElement("span");
        chip.className = "lm-review-game";
        const src = reviewIconUrl(wrap, title);
        if (src) {
            const img = document.createElement("img");
            img.className = "lm-review-game-icon";
            img.alt = "";
            img.src = src;
            img.addEventListener("error", () => img.remove(), { once: true });
            chip.appendChild(img);
        }
        const span = document.createElement("span");
        span.className = "lm-review-game-name";
        span.textContent = title;
        chip.appendChild(span);
        header.appendChild(chip);
    };

    const isModalNode = (el) =>
        el.classList.contains(REVIEW_CLS) ||
        el.classList.contains("FullModalOverlay") ||
        el.classList.contains("ModalOverlayContent") ||
        el.classList.contains("ModalPosition") ||
        el.classList.contains("DialogContent");

    const scanReviews = (root) => {
        if (!root || root.nodeType !== 1) return;
        if (root.classList.contains(REVIEW_CLS)) decorateReview(root);
        else {
            const w = root.querySelector(REVIEW_SEL);
            if (w) decorateReview(w);
        }
    };

    if (document.body && !window.__lmReviewHeader) {
        window.__lmReviewHeader = true;
        scanReviews(document.body);
        new MutationObserver((list) => {
            for (const m of list) {
                const inModal = m.target && m.target.nodeType === 1 && m.target.closest(".FullModalOverlay");
                for (const n of m.addedNodes) {
                    if (n.nodeType === 1 && (inModal || isModalNode(n))) scanReviews(n);
                }
            }
        }).observe(document.body, { childList: true, subtree: true });
    }
})();
