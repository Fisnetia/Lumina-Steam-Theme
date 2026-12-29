/*
 * Mitigates main-window Steam stylesheet rules that trigger full-page style
 * recalculations whenever a popup, menu, tooltip or modal is inserted into
 * the root container:
 * - :root:has(<root container> > div[data-accent-color=...]) rules are stripped
 *   of their :root:has() part and moved to a dedicated :root rule updated only
 *   when the root container's children change data-* attributes.
 * - Desktop-unused rules (QuickAccessNotifications bare-div adjacent sibling
 *   dividers and ContextMenuPopupBody:has(.ready)) are neutralized so menu
 *   insertions and .ready toggles do not invalidate the whole UI or walk :has()
 *   up to <html>.
 * Main window only: the other windows share its renderer, and each rewrite
 * rebuilds the stylesheet's rule set.
 */
(() => {
    if (window.__lmRootHas) return;
    window.__lmRootHas = true;
    if (!document.documentElement.classList.contains("MillenniumWindow_MainSteamWindow")) return;

    const PREFIX = ":root:has(";
    const SIBLING_DIV_RULE = />\s*div:not\(:(?:focus|hover)\)\s*\+\s*div:not\(:(?:focus|hover)\)::before/;
    const POPUP_READY_HAS = /ContextMenuPopupBody:has\(\.ready\)/;
    const rules = [];   // { test: selector inside :has(), css: declarations }
    const seen = new WeakSet();

    // split a selector list on top-level commas
    const split = (text) => {
        const out = [];
        let depth = 0, start = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "(") depth++;
            else if (c === ")") depth--;
            else if (c === "," && !depth) { out.push(text.slice(start, i).trim()); start = i + 1; }
        }
        out.push(text.slice(start).trim());
        return out;
    };

    const walk = (list) => {
        let found = false;
        for (const rule of list) {
            if (rule.cssRules) {
                if (walk(rule.cssRules)) found = true;
            }
            const sel = rule.selectorText;
            if (!sel) continue;
            if (SIBLING_DIV_RULE.test(sel) || POPUP_READY_HAS.test(sel)) {
                rule.selectorText = ".lm-unused";
                continue;
            }
            if (!sel.startsWith(PREFIX)) continue;
            const parts = split(sel);
            const has = parts.filter(p => p.startsWith(PREFIX) && p.endsWith(")"));
            const rest = parts.filter(p => !has.includes(p));
            if (!has.length || !rest.length) continue;   // keep rules that only exist for :root
            for (const p of has) rules.push({ test: p.slice(PREFIX.length, -1), css: rule.style.cssText });
            rule.selectorText = rest.join(", ");
            found = true;
        }
        return found;
    };

    const scan = () => {
        let found = false;
        for (const sheet of document.styleSheets) {
            if (seen.has(sheet)) continue;
            let list;
            try { list = sheet.cssRules; } catch { continue; }   // cross-origin
            seen.add(sheet);
            if (walk(list)) found = true;
        }
        return found;
    };

    // :root plus one class, one attribute and one type selector: the
    // specificity of :root:has(.container > div[data-...])
    const style = document.createElement("style");
    style.id = "lm-root-has";
    let last = "";
    const apply = () => {
        let css = "";
        for (const r of rules) {
            try { if (document.querySelector(r.test)) css += r.css; } catch {}
        }
        if (css === last) return;
        last = css;
        style.textContent = css ? `:root:not(.lm-x):not([data-lm-x]):not(lm-x) { ${css} }` : "";
        if (!style.isConnected) document.head.appendChild(style);
    };

    // the root container's children carry the color attributes
    const attrs = new MutationObserver(apply);
    let watched = null;
    const watch = () => {
        const tests = rules.map(r => r.test.split(">")[0].trim()).filter(Boolean);
        const container = tests.length ? document.querySelector(tests[0]) : null;
        if (!container || container === watched) return;
        watched = container;
        attrs.disconnect();
        attrs.observe(container, { childList: true, subtree: false });
        for (const child of container.children) {
            attrs.observe(child, { attributes: true, attributeFilter: ["data-accent-color", "data-dull-color", "data-body-text-color"] });
        }
    };

    const refresh = () => {
        scan();
        if (!rules.length) return;
        watch();
        apply();
    };
    refresh();
    document.addEventListener("load", (e) => { if (e.target.tagName === "LINK") refresh(); }, true);
    setInterval(() => { if (!document.hidden) refresh(); }, 2000);   // the container is re-created when the UI re-mounts
})();
