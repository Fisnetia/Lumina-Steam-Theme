/*
 * Friends list quick filters (All / In-Game / Online / Offline) and Ctrl+F.
 *
 * The bar sits under the search box; a filter shows only the matching Steam
 * groups (css/friends.css, data-lm-filter), expanding collapsed ones and
 * collapsing them again when All is chosen. Counts come from the group
 * headers. The bar is hidden while signed out. The friends list is mounted
 * once it appears and again whenever Steam re-creates it.
 */
(() => {
    if (window.__lmFriendsUi) return;
    window.__lmFriendsUi = true;

    const root = document.documentElement;
    if (!root.classList.contains("friendsui-container")) return;

    const COPY = /^zh/i.test(root.lang || navigator.language || "")
        ? {
            search: "搜索好友…", all: "全部", ingame: "游戏中", online: "在线", offline: "离线",
            empty: { ingame: "暂无好友在游戏中", online: "暂无在线好友", offline: "暂无离线好友" },
        }
        : {
            search: "Search friends...", all: "All", ingame: "In-Game", online: "Online", offline: "Offline",
            empty: { ingame: "No friends in-game", online: "No friends online", offline: "No offline friends" },
        };
    const TABS = ["all", "ingame", "online", "offline"];
    const GROUPS = { ingame: ".friendGroup.gameGroup", online: ".friendGroup.onlineFriends", offline: ".friendGroup.offlineFriends" };
    const HEADER = ":scope > .groupName, :scope > .groupHeaderContainer > .groupName";

    let mounted = null;   // the .friendlist element in use
    let activeFilter = "all";
    let barEl = null, indicatorEl = null;
    const tabButtons = new Map(), countEls = new Map();
    let observedList = null, listObserver = null, structureObserver = null, resizeObserver = null;
    let syncTimer = 0, dirtyWhenHidden = false;
    const autoExpanded = new Set();   // groups a filter expanded

    const groupCount = (group) => {
        if (!group) return 0;
        const badge = group.querySelector(":scope > .groupName .groupCount, :scope > .groupHeaderContainer .groupCount");
        const m = badge && (badge.textContent || "").match(/\d+/);
        return m ? parseInt(m[0], 10) : group.querySelectorAll(".friend").length;
    };
    const matchingGroups = (list, filter) => GROUPS[filter] ? [...list.querySelectorAll(GROUPS[filter])] : [];
    const isCollapsed = (group) => {
        const header = group && group.querySelector(HEADER);
        return !!(header && header.classList.contains("Collapsed"));
    };
    const toggleGroup = (group) => {
        const header = group && group.querySelector(HEADER);
        if (header) header.click();
    };

    const updateIndicator = (instant) => {
        if (!barEl || barEl.hidden || !indicatorEl) return;
        const btn = tabButtons.get(activeFilter);
        if (!btn || btn.offsetWidth <= 0) return;
        if (instant) indicatorEl.style.transition = "none";
        indicatorEl.style.width = `${btn.offsetWidth}px`;
        indicatorEl.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
        indicatorEl.dataset.tone = activeFilter;
        if (instant) {
            indicatorEl.getBoundingClientRect();   // apply before restoring the transition
            indicatorEl.style.transition = "";
        }
    };

    const updateEmptyState = (list) => {
        const box = list.querySelector(".friendlistListContainer");
        if (!box) return;
        const groups = matchingGroups(list, activeFilter);
        const empty = activeFilter !== "all" && list.dataset.lmSearching !== "1" &&
            groups.reduce((n, g) => n + groupCount(g), 0) === 0;
        if (empty) {
            list.dataset.lmEmpty = "1";
            box.setAttribute("data-lm-empty-text", COPY.empty[activeFilter]);
        } else {
            delete list.dataset.lmEmpty;
            box.removeAttribute("data-lm-empty-text");
        }
    };

    const setBadgeNum = (badge) => {
        const m = (badge.textContent || "").match(/\d+/);
        if (m && badge.getAttribute("data-lm-n") !== m[0]) badge.setAttribute("data-lm-n", m[0]);
    };

    const syncBadgesFromMutations = (mutations) => {
        for (const mut of mutations) {
            if (mut.type === "characterData") {
                const p = mut.target.parentElement;
                const badge = p && p.closest(".friendGroup .groupCount");
                if (badge) setBadgeNum(badge);
                continue;
            }
            for (const node of mut.addedNodes) {
                if (node.nodeType !== 1) continue;
                if (node.matches(".friendGroup .groupCount")) setBadgeNum(node);
                else node.querySelectorAll(".friendGroup .groupCount").forEach(setBadgeNum);
            }
        }
    };

    const syncCounts = (list) => {
        const searchBtn = list.querySelector(".searchIconButton");
        if (searchBtn && searchBtn.getAttribute("data-lm-placeholder") !== COPY.search) {
            searchBtn.setAttribute("data-lm-placeholder", COPY.search);
        }
        const input = list.querySelector("#friendSearchInputID, .friendSearchInput");
        if (input && input.value.trim()) list.dataset.lmSearching = "1";
        else delete list.dataset.lmSearching;

        // the bare number, for badges drawn without parentheses
        list.querySelectorAll(".friendGroup .groupCount").forEach(setBadgeNum);

        let countChanged = false;
        for (const [key, el] of countEls) {
            const n = matchingGroups(list, key).reduce((s, g) => s + groupCount(g), 0);
            if (el.textContent !== String(n)) { el.textContent = String(n); countChanged = true; }
            el.parentElement.classList.toggle("lm-zero", n === 0);
        }
        if (countChanged) updateIndicator(true);
        updateEmptyState(list);
    };

    const markActive = (filter) => tabButtons.forEach((btn, id) => {
        btn.classList.toggle("lm-active", id === filter);
        btn.setAttribute("aria-pressed", id === filter ? "true" : "false");
    });

    const applyFilter = (list, next) => {
        const changed = activeFilter !== next;
        activeFilter = next;
        list.dataset.lmFilter = next;
        markActive(next);
        updateIndicator(false);
        if (next === "all") {
            autoExpanded.forEach((g) => { if (g.isConnected && !isCollapsed(g)) toggleGroup(g); });
            autoExpanded.clear();
        } else {
            for (const g of matchingGroups(list, next)) {
                if (isCollapsed(g)) { autoExpanded.add(g); toggleGroup(g); }
            }
        }
        updateEmptyState(list);
        if (changed) {
            const scroller = list.querySelector(".friendlistListContainer");
            if (scroller) scroller.scrollTop = 0;
        }
    };

    const buildBar = (list) => {
        const bar = document.createElement("div");
        bar.className = "lm-fl-filters no-drag";
        bar.setAttribute("role", "tablist");
        const track = document.createElement("div");
        track.className = "lm-fl-track";
        indicatorEl = document.createElement("div");
        indicatorEl.className = "lm-fl-indicator";
        indicatorEl.dataset.tone = activeFilter;
        track.appendChild(indicatorEl);
        tabButtons.clear();
        countEls.clear();
        for (const id of TABS) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "lm-fl-tab";
            btn.dataset.filter = id;
            btn.setAttribute("role", "tab");
            const label = document.createElement("span");
            label.className = "lm-fl-label";
            label.textContent = COPY[id];
            btn.appendChild(label);
            if (id !== "all") {
                const count = document.createElement("span");
                count.className = `lm-fl-count lm-count-${id}`;
                count.textContent = "0";
                btn.appendChild(count);
                countEls.set(id, count);
            }
            // a second click on a filter goes back to All
            btn.addEventListener("click", () => applyFilter(list, id !== "all" && activeFilter === id ? "all" : id));
            tabButtons.set(id, btn);
            track.appendChild(btn);
        }
        markActive(activeFilter);
        bar.appendChild(track);
        return bar;
    };

    const scheduleSync = (list, delay) => {
        if (document.hidden) { dirtyWhenHidden = true; return; }
        if (syncTimer) return;
        syncTimer = setTimeout(() => {
            syncTimer = 0;
            if (list.isConnected) reconcile(list);
        }, delay || 140);
    };

    // signed out or offline the header has no search box: hide the bar and
    // reset; signed in, put it back under the search box
    const reconcile = (list) => {
        const header = list.querySelector(".friendListHeaderContainer");
        const searchWrap = header && header.querySelector(".socialTabSearchContainer");
        const box = list.querySelector(".friendlistListContainer");
        if (!header || !searchWrap || !box) {
            if (barEl) barEl.hidden = true;
            if (activeFilter !== "all") { activeFilter = "all"; markActive("all"); }
            delete list.dataset.lmFilter;
            delete list.dataset.lmEmpty;
            delete list.dataset.lmSearching;
            autoExpanded.clear();
            if (listObserver) { listObserver.disconnect(); observedList = null; }
            return;
        }
        if (!barEl || !barEl.isConnected) {
            header.querySelectorAll(".lm-fl-filters").forEach((el) => el.remove());
            barEl = buildBar(list);
            searchWrap.after(barEl);
            if (resizeObserver) resizeObserver.disconnect();
            resizeObserver = new ResizeObserver(() => updateIndicator(true));
            resizeObserver.observe(barEl);
        } else if (searchWrap.nextElementSibling !== barEl) {
            searchWrap.after(barEl);
        }
        const wasHidden = barEl.hidden;
        barEl.hidden = false;
        list.dataset.lmFilter = activeFilter;
        if (observedList !== box) {
            if (listObserver) listObserver.disconnect();
            observedList = box;
            // update data-lm-n before the browser paints so "(n)" never flashes
            listObserver = new MutationObserver((mutations) => {
                syncBadgesFromMutations(mutations);
                scheduleSync(list, 180);
            });
            listObserver.observe(box, { childList: true, subtree: true, characterData: true });
        }
        syncCounts(list);
        if (wasHidden || !indicatorEl.style.width) requestAnimationFrame(() => updateIndicator(true));
    };

    const mount = (list) => {
        if (!list.querySelector(".friendListHeaderContainer")) return false;
        mounted = list;
        activeFilter = "all";
        autoExpanded.clear();
        barEl = null;
        reconcile(list);
        if (structureObserver) structureObserver.disconnect();
        structureObserver = new MutationObserver(() => scheduleSync(list, 40));
        structureObserver.observe(list.querySelector(".friendListHeaderContainer"), { childList: true });
        const content = list.querySelector(".FriendsListContent");
        if (content) structureObserver.observe(content, { childList: true });
        // a group the user toggles is theirs again
        list.addEventListener("click", (e) => {
            if (!e.isTrusted || !e.target.closest) return;
            const group = e.target.closest(".friendGroup");
            if (group && e.target.closest(".groupName")) autoExpanded.delete(group);
            if (e.target.closest(".friendSearchClear")) scheduleSync(list, 40);
        }, true);
        list.addEventListener("input", (e) => {
            if (e.target && (e.target.id === "friendSearchInputID" || e.target.classList.contains("friendSearchInput"))) {
                scheduleSync(list, 30);
            }
        });
        return true;
    };

    document.addEventListener("keydown", (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "f") return;
        const list = document.querySelector(".friendlist");
        if (!list) return;
        const input = list.querySelector("#friendSearchInputID");
        if (input) { e.preventDefault(); input.focus(); input.select(); return; }
        const btn = list.querySelector(".searchIconButton");
        if (!btn) return;
        e.preventDefault();
        btn.click();
        setTimeout(() => {
            const opened = list.querySelector("#friendSearchInputID");
            if (opened) opened.focus();
        }, 60);
    });

    // mounted as soon as the list appears; later the list may be re-created
    const scan = () => {
        const list = document.querySelector(".friendlist");
        if (list && list !== mounted) mount(list);
        return !!mounted && mounted.isConnected;
    };
    if (!scan()) {
        const boot = new MutationObserver(() => { if (scan()) boot.disconnect(); });
        boot.observe(document.body || root, { childList: true, subtree: true });
    }
    setInterval(() => { if (!document.hidden) scan(); }, 2000);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden && dirtyWhenHidden) {
            dirtyWhenHidden = false;
            if (mounted && mounted.isConnected) scheduleSync(mounted, 40);
        }
    });

    window.addEventListener("pagehide", () => {
        if (listObserver) listObserver.disconnect();
        if (structureObserver) structureObserver.disconnect();
        if (resizeObserver) resizeObserver.disconnect();
        clearTimeout(syncTimer);
    });
})();
