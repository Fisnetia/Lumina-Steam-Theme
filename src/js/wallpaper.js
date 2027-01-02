/*
 * Wallpaper behind the glass, and its settings card.
 *
 * Kinds: picture, video, scene (Wallpaper Engine, rendered by vendor/webwallgl),
 * web (Wallpaper Engine, needs the lumina-extended plugin; else its preview is used).
 *
 * Without the plugin, chosen files are copied into IndexedDB, which all Steam
 * windows share. With it, Wallpaper Engine items stay on disk and are loaded
 * from the plugin's local file server; only the item id is stored.
 *
 * --lm-wallpaper holds the still image (picture, poster, or a frame of a
 * scene). Video and scene layers are placed in the backdrop above it. Scenes
 * and web wallpapers run in the main window only; other windows show the
 * frame. Moving layers pause while their window is hidden.
 */
(() => {
    if (window.__lmWallpaper) return;
    window.__lmWallpaper = true;

    const html = document.documentElement;
    if (html.matches("{{contextMenu.ContextMenuPopup}}, .HoverPopup")) return;
    if (/^OverlayTimeline_/.test(window.name)) return;

    const DB = "lumina", STORE = "kv";
    const MAX_SIDE = 2560, QUALITY = 0.88, POSTER_SIDE = 1280;
    const MAX_FILE_MB = 600;
    // Wallpaper FPS setting (10-60); empty while stylesheets reload, so the last value holds
    let sceneFps = 30;
    const readFps = () => {
        const n = parseFloat(getComputedStyle(html).getPropertyValue("--lm-wall-fps"));
        if (!Number.isNaN(n)) sceneFps = Math.min(Math.max(Math.round(n), 10), 60);
        return sceneFps;
    };
    const FRAME_SIDE = 1280, FRAME_DELAY = 2500;
    const CONDITION = "Backdrop";
    const PLUGIN = "lumina-extended";
    const FRAME = "{{ForceOpaqueBackground.OuterFrame}}";
    const INGAME_SEL = "{{TitleBarControls.AccountMenu}}.ingame, {{TitleBarControls.AccountMenu}} .avatarHolder.ingame";
    const isMain = html.classList.contains("MillenniumWindow_MainSteamWindow");
    const isFriends = html.classList.contains("friendsui-container");
    const canVideo = isMain || isFriends;
    const shouldPause = () => document.hidden || (isMain && !document.hasFocus() && !!document.querySelector(INGAME_SEL));
    const channel = "BroadcastChannel" in window ? new BroadcastChannel("lumina") : null;

    const themeFile = (document.currentScript && document.currentScript.src) ||
        (document.querySelector("script[src*='lumina']") || {}).src ||
        (document.querySelector("link[href*='lumina']") || {}).href || "";
    const BASE = (themeFile.match(/^(.*\/lumina\/)/) || [])[1] || "";
    const DEFAULT_URL = BASE + "images/wallpaper.jpg";
    const ENGINE_URL = BASE + "vendor/webwallgl/webwallgl.global.min.bin";

    /* ---- strings ---- */

    const ZH = /^zh/i.test(html.lang || navigator.language || "");
    const STRINGS = {
        en: {
            label: "Wallpaper",
            desc: "Picture, video, or a Wallpaper Engine scene or video.",
            chooseFile: "Choose file…", engine: "Wallpaper Engine…", engineTip: "Choose from Wallpaper Engine",
            reset: "Reset to default", close: "Close", all: "All", prev: "Prev", next: "Next",
            refresh: "Refresh library", openFolder: "Open folder",
            mature: "Hide mature", hideMature: "Hide Mature / Questionable items",
            retry: "Retry",
            pluginStatus: (ver, hasLib) => hasLib
                ? `Lumina Extended v${ver} · Library ready`
                : `Lumina Extended v${ver} · No WE library`,
            pluginMissing: "Lumina Extended not installed",
            search: "Search wallpapers…", clearSearch: "Clear search", noMatch: "No matching wallpapers",
            libraryTitle: "Wallpaper Engine library", pickOne: "Choose a wallpaper",
            kinds: { scene: "Scene", video: "Video", web: "Web", picture: "Picture", application: "App", "": "Other" },
            default: "Default",
            failed: "Live wallpaper failed to load. Showing preview. Try selecting it again or choosing another wallpaper.",
            pluginOff: "Companion plugin not running. Showing default.",
            noLibrary: "Companion plugin found no Wallpaper Engine library. Choose its folder instead.",
            chooseEngineFolder: "Companion plugin not installed. Choose a Wallpaper Engine wallpaper or library folder (the browser prompt says \"upload\", but files stay local).",
            chooseEngineAt: (dir) => `Companion plugin not installed. Choose the library folder: ${dir} (copied; paste it into the dialog's address bar; files stay local)`,
            serverDown: "Companion plugin's file server did not start. Choose a folder instead.",
            tooBig: (mb) => `File exceeds the ${mb} MB limit.`,
            readingVideo: "Reading video…", savingScene: "Saving scene…", savingVideo: "Saving video…",
            noPkg: "Missing scene.pkg.", noVideo: "Video file not found.",
            noPreview: "Missing preview image.",
            webNeedsPlugin: "Web wallpapers require the companion plugin. Using preview.",
            previewOnly: "Only the preview is supported for this type.",
            badFile: "Unsupported file.",
            readingLibrary: "Reading library…", emptyLibrary: "Library is empty.",
            listFailed: "Failed to read the Wallpaper Engine library.",
            appUnsupported: "Application wallpapers are not supported.",
            readingFolder: "Reading folder…", noItems: "No Wallpaper Engine wallpapers in this folder.",
        },
        zh: {
            label: "壁纸",
            desc: "图片、视频，或 Wallpaper Engine 的 Scene 与视频壁纸",
            chooseFile: "选择文件…", engine: "WE 壁纸库…", engineTip: "从 Wallpaper Engine 选择",
            reset: "恢复默认", close: "关闭", all: "全部", prev: "上一页", next: "下一页",
            refresh: "刷新壁纸库", openFolder: "打开所在文件夹",
            mature: "隐藏限制级", hideMature: "隐藏限制级内容（默认全部显示）",
            retry: "重试",
            pluginStatus: (ver, hasLib) => hasLib
                ? `Lumina Extended v${ver} · 壁纸库已就绪`
                : `Lumina Extended v${ver} · 未检测到 WE 壁纸库`,
            pluginMissing: "未安装 Lumina Extended",
            search: "搜索壁纸…", clearSearch: "清空搜索", noMatch: "未找到匹配的壁纸",
            libraryTitle: "Wallpaper Engine 壁纸库", pickOne: "选择壁纸",
            kinds: { scene: "Scene", video: "视频", web: "网页", picture: "图片", application: "应用程序", "": "其他" },
            default: "默认",
            failed: "动态壁纸加载失败，已显示预览图。可尝试重新选择或更换其他壁纸",
            pluginOff: "配套插件未运行，已使用默认壁纸",
            noLibrary: "配套插件未找到 Wallpaper Engine 壁纸库，请手动选择文件夹",
            chooseEngineFolder: "未安装配套插件，请选择 Wallpaper Engine 的壁纸或壁纸库文件夹（浏览器会提示“上传文件”，实际仅本地读取）",
            chooseEngineAt: (dir) => `未安装配套插件，请选择壁纸库文件夹：${dir}（路径已复制，可粘贴到对话框地址栏；提示“上传文件”时实际仅本地读取）`,
            serverDown: "配套插件的文件服务未能启动，请手动选择文件夹",
            tooBig: (mb) => `文件超过 ${mb} MB 上限`,
            readingVideo: "正在读取视频…", savingScene: "正在保存 Scene…", savingVideo: "正在保存视频…",
            noPkg: "缺少 scene.pkg", noVideo: "未找到视频文件",
            noPreview: "缺少预览图",
            webNeedsPlugin: "网页壁纸需安装配套插件，已使用预览图",
            previewOnly: "此类壁纸仅支持预览图",
            badFile: "无法使用此文件",
            readingLibrary: "正在读取壁纸库…", emptyLibrary: "壁纸库为空",
            listFailed: "读取壁纸库失败，请重试",
            appUnsupported: "不支持应用程序类壁纸",
            readingFolder: "正在读取文件夹…", noItems: "此文件夹中没有 Wallpaper Engine 壁纸",
        },
    };
    const T = STRINGS[ZH ? "zh" : "en"];
    const kindLabel = (k) => T.kinds[k] ?? k;
    // Matches Wallpaper Engine's locale/ui_zh-chs.json (ui_workshop_tags_*)
    const TAG_ZH = {
        abstract: "抽象",
        animal: "动物",
        anime: "动漫",
        cartoon: "卡通",
        cgi: "CGI",
        cyberpunk: "网络朋克",
        fantasy: "幻想",
        game: "游戏",
        girls: "女性",
        guys: "男性",
        landscape: "风景",
        medieval: "中世纪",
        memes: "网红事物",
        mmd: "MMD（Miku-Miku Dance）",
        "mmd (miku-miku dance)": "MMD（Miku-Miku Dance）",
        music: "音乐",
        nature: "自然",
        "pixel art": "像素艺术",
        relaxing: "放松",
        retro: "复古",
        "sci-fi": "科幻",
        sports: "运动",
        technology: "科技",
        television: "电视节目",
        vehicle: "汽车",
        unspecified: "未指定样式",
        "unspecified genre": "未指定样式",
        "audio responsive": "音频响应",
        customizable: "可自定义的",
        interactive: "互动",
        space: "空间",
        clock: "时钟",
        weather: "天气",
    };
    const tagLabel = (raw) => {
        const t = String(raw || "").trim();
        return ZH ? (TAG_ZH[t.toLowerCase()] || t) : t;
    };

    /* ---- storage: meta, wallpaper (Blob), poster (Blob) ---- */

    const openDb = (name) => new Promise((resolve, reject) => {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    const open = () => openDb(DB);

    const read = async (...keys) => {
        try {
            const db = await open();
            return await new Promise((resolve, reject) => {
                const t = db.transaction(STORE, "readonly"), s = t.objectStore(STORE);
                const reqs = keys.map(k => s.get(k));
                t.oncomplete = () => { db.close(); resolve(reqs.map(r => r.result || null)); };
                t.onerror = () => { db.close(); reject(t.error); };
            });
        } catch { return keys.map(() => null); }
    };

    // null deletes a key
    const write = async (entries) => {
        const db = await open();
        await new Promise((resolve, reject) => {
            const t = db.transaction(STORE, "readwrite"), s = t.objectStore(STORE);
            for (const [k, v] of Object.entries(entries)) v ? s.put(v, k) : s.delete(k);
            t.oncomplete = () => { db.close(); resolve(); };
            t.onerror = () => { db.close(); reject(t.error); };
        });
    };

    // frame: a still of the live scene, captured later by the main window
    const store = (meta, wallpaper = null, poster = null) => write({ meta, wallpaper, poster, frame: null });

    /* ---- plugin ---- */

    let plugin = null;   // { base } while the plugin's server runs
    let pluginIssue = "";   // why findPlugin failed while the plugin is enabled

    // Millennium's IPC lives in SharedJSContext, which opened this window.
    const callPlugin = async (method, args = {}) => {
        let M = window.Millennium;
        try { M = M || (window.opener && window.opener.Millennium); } catch {}
        if (!M || typeof M.callServerMethod !== "function") throw new Error("no Millennium IPC");
        const out = await M.callServerMethod(PLUGIN, method, args);
        return typeof out === "string" ? JSON.parse(out) : out;
    };

    // Retries while the server is still starting.
    const findPlugin = async (retry = false, refresh = false) => {
        plugin = null;
        pluginIssue = "";
        for (let i = 0; i < 12; i++) {
            let s;
            const args = i === 0 ? (retry ? { retry: true } : refresh ? { refresh: true } : {}) : {};
            try { s = await callPlugin("Status", args); } catch { return null; }   // not enabled
            if (s && s.base) return (plugin = s);
            if (!s || !s.starting) {
                pluginIssue = s && /library/i.test(s.error || "") ? T.noLibrary : T.serverDown;
                return null;
            }
            await new Promise(r => setTimeout(r, 500));
        }
        pluginIssue = T.serverDown;
        return null;
    };

    const encodePath = (p) => String(p || "").split(/[\\/]/).map(encodeURIComponent).join("/");
    const itemBase = (id) => plugin ? `${plugin.base}${encodePath(id)}/` : null;

    /* ---- display ---- */

    let urls = [];
    let state = { kind: null, title: "", still: null, error: "" };
    let layer = null;    // <video> or scene container
    let scene = null;    // webwallgl instance
    let sceneMo = null;  // waits for webwallgl to mount its canvas
    let videoRetryTimer = 0;
    let videoRetryPending = false;
    let engine = null;

    let backdropMode = "";
    const readBackdropMode = () => {   // empty while stylesheets reload: keep the last value
        const v = getComputedStyle(html).getPropertyValue("--lm-backdrop-mode").trim();
        if (v) backdropMode = v;
        return backdropMode;
    };
    const wallpaperMode = () => readBackdropMode() === "wallpaper";
    const host = () => isFriends ? document.body : document.querySelector(FRAME);
    const blurPx = () => parseFloat(getComputedStyle(html).getPropertyValue("--lm-blur-px")) || 0;
    const sceneDpr = () => { const b = blurPx(); return b >= 16 ? 0.5 : b >= 6 ? 0.75 : 1; };

    const loadEngine = () => engine || (engine = (async () => {
        if (window.WebWallGL) return window.WebWallGL;
        const res = await fetch(ENGINE_URL);
        if (!res.ok) throw new Error("engine failed to load");
        const url = URL.createObjectURL(new Blob([await res.text()], { type: "text/javascript" }));
        try {
            await new Promise((resolve, reject) => {
                const s = document.createElement("script");
                s.src = url;
                s.onload = () => { s.remove(); resolve(); };
                s.onerror = () => { s.remove(); reject(new Error("engine failed to load")); };
                document.head.appendChild(s);
            });
        } finally {
            URL.revokeObjectURL(url);
        }
        if (!window.WebWallGL) throw new Error("engine missing");
        return window.WebWallGL;
    })().catch((e) => { engine = null; throw e; }));

    const clearLayer = () => {
        if (sceneMo) { sceneMo.disconnect(); sceneMo = null; }
        clearTimeout(videoRetryTimer); videoRetryTimer = 0; videoRetryPending = false;
        if (scene) { try { scene.destroy({ releasePkgCache: true }); } catch {} scene = null; }
        if (layer) {
            if (layer.tagName === "VIDEO") {
                try { layer.pause(); layer.removeAttribute("src"); layer.load(); } catch {}
            }
            layer.remove();
            layer = null;
        }
    };

    // A video removed from the document is paused, so it is resumed after
    // being moved into a re-rendered frame.
    const placeLayer = () => {
        const where = layer && wallpaperMode() ? host() : null;
        if (layer && where && layer.parentNode !== where) where.prepend(layer);
        if (layer && layer.tagName === "VIDEO" && layer.isConnected && layer.paused &&
            !shouldPause()) layer.play().catch(() => {});
    };

    // A GPU process restart (after a driver error) takes the decoder with it
    // and leaves the video failed: load it again from the same moment, a few
    // times at most until it plays again.
    const reviveOnError = (video) => {
        let tries = 0;
        video.addEventListener("playing", () => { tries = 0; videoRetryPending = false; });
        video.addEventListener("error", () => {
            if (layer !== video || tries >= 5) return;
            const at = video.currentTime;
            tries++;
            clearTimeout(videoRetryTimer);
            videoRetryTimer = setTimeout(() => {
                videoRetryTimer = 0;
                if (layer !== video) return;
                if (shouldPause()) { videoRetryPending = true; return; }
                video.autoplay = true;
                video.load();
                video.currentTime = at;
                video.play().catch(() => {});
            }, 1000 * tries);
        });
    };

    // Plugin videos come from another origin; CORS keeps them readable for frame capture.
    const showVideo = (src) => {
        if (!canVideo) return;
        layer = document.createElement("video");
        layer.className = "lm-video-layer";
        if (/^https?:/.test(src)) layer.crossOrigin = "anonymous";
        Object.assign(layer, { muted: true, loop: true, autoplay: !shouldPause(), playsInline: true, preload: "auto", src });
        layer.setAttribute("aria-hidden", "true");
        layer.disablePictureInPicture = true;
        reviveOnError(layer);
        placeLayer();
        if (layer.isConnected && !shouldPause()) layer.play().catch(() => {});
    };

    const showScene = async (makeSource) => {
        layer = document.createElement("div");
        layer.className = "lm-scene-layer";
        layer.setAttribute("aria-hidden", "true");
        placeLayer();
        const el = layer;
        const W = await loadEngine();
        if (layer !== el) return null;
        let inst;
        try {
            inst = await W.mount(el, {
                source: makeSource(W), fit: "cover", fps: readFps(), renderDpr: sceneDpr(),
                volume: 0, autoplay: !shouldPause(), scriptTrust: "isolated",
            });
        } catch (err) {
            if (err && err.instance) {
                try { err.instance.destroy({ releasePkgCache: true }); } catch {}
            }
            if (layer !== el) return null;
            throw err;
        }
        if (layer !== el) { inst.destroy({ releasePkgCache: true }); return null; }
        scene = inst;
        inst.on("error", (err) => fail(err));
        // the window may have been shown or hidden while mounting, before scene was set
        if (shouldPause()) { if (!inst.paused) inst.pause(); }
        else if (inst.paused) inst.resume();
        return inst;
    };

    /* ---- stills of moving wallpapers ----
     * Scenes run in the main window only; elsewhere, and under the scene layer,
     * the backdrop is a still: a frame of the running scene, or until one is
     * captured the first frame of the preview (often an animated GIF).
     * Wallpaper Engine videos get a frame the same way: their preview is a
     * small thumbnail. */

    const frameKey = (meta) => JSON.stringify([meta.source, meta.kind, meta.id || meta.title || ""]);

    const firstFrame = async (src) => {
        const blob = typeof src === "string" ? await (await fetch(src)).blob() : src;
        const bmp = await createImageBitmap(blob);   // a GIF decodes to its first frame
        try { return await toJpeg(bmp, bmp.width, bmp.height, FRAME_SIDE, QUALITY); }
        finally { bmp.close(); }
    };

    // Stores a captured frame and shows it as the still, here and in the other windows.
    const keepFrame = async (blob, key, current) => {
        const [meta] = await read("meta");
        if (!current() || !blob || !meta || frameKey(meta) !== key) return;
        await write({ frame: { key, blob } });
        const u = URL.createObjectURL(blob);
        urls.push(u);
        setStill(u);
        if (channel) channel.postMessage("wallpaper");
    };

    // Once per wallpaper, a few seconds into playback.
    const captureVideoFrame = (video, key) => {
        video.addEventListener("playing", () => setTimeout(async () => {
            if (layer !== video || !video.videoWidth) return;
            try {
                const blob = await toJpeg(video, video.videoWidth, video.videoHeight, FRAME_SIDE, QUALITY);
                await keepFrame(blob, key, () => layer === video);
            } catch (err) { console.warn("[Lumina] video frame:", err); }
        }, FRAME_DELAY), { once: true });
    };

    // Once per wallpaper, after the scene has had time to settle. webwallgl's
    // canvas keeps its drawing buffer, so it can be copied at any time.
    const captureFrame = (inst, key, tries = 3) => setTimeout(async () => {
        const src = scene === inst && layer && layer.querySelector("canvas");
        if (!src || !src.width) return;
        try {
            const c = document.createElement("canvas");
            c.width = FRAME_SIDE;
            c.height = Math.max(1, Math.round(FRAME_SIDE * src.height / src.width));
            const g = c.getContext("2d");
            g.drawImage(src, 0, 0, c.width, c.height);
            const px = g.getImageData(0, 0, c.width, c.height).data;
            let lit = false;
            for (let i = 0; i < px.length && !lit; i += 4 * 997) lit = px[i] + px[i + 1] + px[i + 2] > 0;
            if (!lit) { if (tries > 1) captureFrame(inst, key, tries - 1); return; }   // nothing drawn yet
            const blob = await new Promise(r => c.toBlob(r, "image/jpeg", QUALITY));
            await keepFrame(blob, key, () => scene === inst);
        } catch (err) { console.warn("[Lumina] scene frame:", err); }
    }, FRAME_DELAY);

    let currentStill = DEFAULT_URL;
    const publishWallSource = (src) => {
        if (!isMain) return;
        window.__lmWallSource = src;
        window.dispatchEvent(new Event("lm-wall-change"));
    };

    // A scene is handed to js/backdrop-gl.js once its canvas exists, which can
    // be a moment after the mount resolves.
    const publishScene = (el) => {
        if (sceneMo) { sceneMo.disconnect(); sceneMo = null; }
        if (el.querySelector("canvas")) { publishWallSource({ kind: "scene", el }); return; }
        sceneMo = new MutationObserver(() => {
            if (layer !== el) { sceneMo.disconnect(); sceneMo = null; return; }
            if (el.querySelector("canvas")) { sceneMo.disconnect(); sceneMo = null; publishWallSource({ kind: "scene", el }); }
        });
        sceneMo.observe(el, { childList: true, subtree: true });
    };

    // A live wallpaper that fails is tried again a few times: right after
    // the computer starts, the GPU and the plugin's server may not be ready.
    // Detailed errors stay in the console; the card shows a short message.
    const RETRY = [3000, 10000, 30000];
    let retries = 0, retryTimer = 0, retryPending = false, pendingScene = false;
    function fail(err) {
        console.warn("[Lumina] wallpaper failed:", err);
        clearLayer();
        state.error = T.failed;
        publishWallSource({ kind: "picture", url: currentStill });
        refreshCard();
        clearTimeout(retryTimer);
        retryTimer = 0;
        if (retries < RETRY.length && wallpaperMode()) {
            if (shouldPause()) {
                retryPending = true;
            } else {
                retryPending = false;
                retryTimer = setTimeout(() => {
                    retryTimer = 0;
                    if (shouldPause()) { retryPending = true; return; }
                    retries++;
                    apply();
                }, RETRY[retries]);
            }
        }
    }

    const syncPlayback = () => {
        const paused = shouldPause();
        if (!paused && (pendingScene || retryPending) && wallpaperMode()) {
            const wasRetry = retryPending;
            pendingScene = false;
            retryPending = false;
            if (wasRetry) retries++;
            apply();
            return;
        }
        const on = !paused;
        if (layer && layer.tagName === "VIDEO") {
            if (on) {
                if (videoRetryPending) {
                    videoRetryPending = false;
                    const at = layer.currentTime;
                    layer.autoplay = true;
                    layer.load();
                    layer.currentTime = at;
                    layer.play().catch(() => {});
                } else if (layer.isConnected && layer.paused) layer.play().catch(() => {});
            } else if (!layer.paused) layer.pause();
        }
        if (scene) {
            if (on) { if (scene.paused) scene.resume(); }
            else if (!scene.paused) scene.pause();
        }
    };

    document.addEventListener("visibilitychange", syncPlayback);
    if (isMain) {
        window.addEventListener("blur", syncPlayback);
        window.addEventListener("focus", syncPlayback);
        setInterval(() => { if (!document.hidden) syncPlayback(); }, 1000);
    }

    /* ---- mouse ----
     * Steam's UI covers the scene, so its canvas never sees the pointer. Moves
     * in the main window are forwarded to it, once per frame, for parallax and
     * cursor effects; clicks belong to the UI and are not. With the setting off
     * the scene gets one move to its center, as if the mouse were idle. */

    let mouseOn = true, pointer = null, pointerFrame = 0, centered = false;
    const mouseEnabled = () => {   // empty while stylesheets reload: keep the last value
        const v = getComputedStyle(html).getPropertyValue("--lm-wall-mouse").trim();
        if (v) mouseOn = v === "1";
        return mouseOn;
    };

    const forwardPointer = () => {
        pointerFrame = 0;
        const canvas = scene && layer && layer.querySelector("canvas");
        if (!canvas || !pointer) return;
        let { x, y } = pointer;
        if (mouseEnabled()) centered = false;
        else if (centered) return;
        else {
            const r = canvas.getBoundingClientRect();
            x = r.left + r.width / 2; y = r.top + r.height / 2;
            centered = true;
        }
        canvas.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y }));
    };

    if (isMain) {
        window.addEventListener("mousemove", (e) => {
            if (!e.isTrusted || !scene) return;   // skip our own forwarded events
            pointer = { x: e.clientX, y: e.clientY };
            if (!pointerFrame) pointerFrame = requestAnimationFrame(forwardPointer);
        }, { capture: true, passive: true });
    }

    function setStill(url) {
        currentStill = url || DEFAULT_URL;
        if (url) html.style.setProperty("--lm-wallpaper", `url("${url}")`);
        else html.style.removeProperty("--lm-wallpaper");
        shareStill(currentStill);
    }

    /* ---- web pages (Store, Community) ----
     * Other sites, without access to this database: the main window hands the
     * plugin a still of its backdrop, and web pages show it behind their
     * content (css/conditions/backdrop-wallpaper.css). Without the plugin web
     * pages keep Steam's own background instead of showing the default still. */

    const isWeb = /(^|\.)(steampowered|steamcommunity)\.com$/.test(location.hostname);
    let shared = null;

    // the plugin is enabled (it answers); its file server is not needed here
    let pluginOn = null;
    const pluginEnabled = () => pluginOn || (pluginOn = callPlugin("AcrylicState").then(() => true, () => false));

    const blobLuma = async (blob) => {
        try {
            const bmp = await createImageBitmap(blob);
            try {
                const c = document.createElement("canvas");
                c.width = 32;
                c.height = 32;
                const g = c.getContext("2d", { willReadFrequently: true });
                g.drawImage(bmp, 0, 0, 32, 32);
                const px = g.getImageData(0, 0, 32, 32).data;
                let sum = 0;
                for (let i = 0; i < px.length; i += 4) {
                    sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
                }
                return Math.max(0, Math.min(1, sum / (32 * 32 * 255)));
            } finally { bmp.close(); }
        } catch { return null; }
    };

    const webDim = (luma) => {
        if (typeof luma !== "number" || Number.isNaN(luma)) return "55%";
        const t = Math.max(0, Math.min(1, (luma - 0.35) / 0.4));
        return `${Math.round(55 + t * 23)}%`;
    };

    async function shareStill(src) {
        if (!isMain || src === shared) return;
        shared = src;
        if (!(await pluginEnabled()) || shared !== src) return;
        try {
            const jpeg = await firstFrame(src);
            const [data, luma] = await Promise.all([
                new Promise((resolve, reject) => {
                    const r = new FileReader();
                    r.onload = () => resolve(String(r.result).split(",")[1]);
                    r.onerror = () => reject(r.error);
                    r.readAsDataURL(jpeg);
                }),
                blobLuma(jpeg),
            ]);
            const payload = luma === null ? { data } : { data, luma: Number(luma.toFixed(3)) };
            if (shared === src) await callPlugin("SetStill", payload);
        } catch (err) { console.warn("[Lumina] sharing the backdrop:", err); }
    }

    if (isWeb) {
        // the still comes over IPC, sent again only when it changed; plugins
        // before Still serve it from their file server (Status().still)
        let version = null, url = null, waitTries = 0;
        const refresh = async () => {
            let ok = false;
            try {
                const s = await callPlugin("Still", { have: version });
                ok = true;
                if (s && s.version && s.version !== version && s.data) {
                    version = s.version;
                    url = `data:image/jpeg;base64,${s.data}`;
                }
                if (s && typeof s.luma === "number") {
                    const dim = webDim(s.luma);
                    if (html.style.getPropertyValue("--lm-web-dim") !== dim) html.style.setProperty("--lm-web-dim", dim);
                } else if (html.style.getPropertyValue("--lm-web-dim")) {
                    html.style.removeProperty("--lm-web-dim");
                }
            } catch {
                try {
                    const s = await callPlugin("Status");
                    if (s && s.still) { ok = true; url = s.still; }
                } catch {}
            }
            if (ok && url) {
                waitTries = 0;
                const value = `url("${url}")`;
                if (html.style.getPropertyValue("--lm-web-wallpaper") !== value) html.style.setProperty("--lm-web-wallpaper", value);
                html.classList.add("lm-web");
            } else {
                html.classList.remove("lm-web");
                html.style.removeProperty("--lm-web-wallpaper");
                html.style.removeProperty("--lm-web-dim");
                if (ok && waitTries < 4) {
                    waitTries++;
                    setTimeout(() => { if (document.visibilityState === "visible") refresh(); }, 1500);
                }
            }
        };
        refresh();
        document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
        setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 15000);
    }

    let applying = 0;
    let liveKind = false;   // the current wallpaper has a moving layer in wallpaper mode

    const apply = async () => {
        const run = ++applying;
        liveKind = false;
        pendingScene = false;
        retryPending = false;
        const [file, poster, meta0, frame0] = await read("wallpaper", "poster", "meta", "frame");
        const meta = meta0 || (file ? { kind: /^video\//.test(file.type) ? "video" : "picture", source: "local" } : null);
        if (meta && meta.source === "plugin" && !plugin) await findPlugin();
        const base = meta && meta.source === "plugin" ? itemBase(meta.id) : null;

        // Flat backdrop still: scenes and web wallpapers use the captured frame
        // or their preview's first frame, videos the captured frame once there
        // is one; an animated picture keeps moving
        // only in the main window, where it is the wallpaper itself.
        const key = meta && frameKey(meta);
        const frame = frame0 && frame0.key === key ? frame0.blob : null;
        const src = !meta ? null : base ? (meta.preview && base + encodePath(meta.preview))
            : meta.kind === "picture" ? file : poster;
        const gif = typeof src === "string" ? /\.gif$/i.test(src) : !!src && src.type === "image/gif";
        let flat = null;
        if (meta && (meta.kind === "scene" || meta.kind === "web")) {
            flat = frame || (src && await firstFrame(src).catch(() => null));
        } else if (meta && meta.kind === "video" && frame) {
            flat = frame;
        } else if (gif && !(isMain && meta.kind === "picture")) {
            flat = await firstFrame(src).catch(() => null);
        }
        if (run !== applying) return;

        clearLayer();
        const old = urls; urls = [];
        const blobUrl = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
        const live = (start, kind) => start().then(inst => {
            if (!inst) return;
            retries = 0;
            if (kind === "scene" && layer) publishScene(layer);
            if (!frame) captureFrame(inst, key);
        }).catch(fail);

        let still = null, error = "";
        if (meta && meta.source === "plugin") {
            if (!base) error = T.pluginOff;
            else still = meta.preview ? base + encodePath(meta.preview) : null;
            state = { kind: meta.kind, title: meta.title || "", still, error };
            setStill(flat ? blobUrl(flat) : still);
            liveKind = !!base && ((meta.kind === "video" && canVideo) || ((meta.kind === "scene" || meta.kind === "web") && isMain));
            if (base && wallpaperMode()) {
                if (meta.kind === "video" && canVideo) {
                    showVideo(base + encodePath(meta.file));
                    if (isMain && !frame) captureVideoFrame(layer, key);
                }
                else if ((meta.kind === "scene" || meta.kind === "web") && isMain) {
                    if (shouldPause()) pendingScene = true;
                    else live(() => showScene(W => W.httpSource(base)), meta.kind);
                }
            }
        } else if (meta) {
            still = meta.kind === "picture" ? (file && blobUrl(file)) : (poster && blobUrl(poster));
            state = { kind: meta.kind, title: meta.title || "", still, error };
            setStill(flat ? blobUrl(flat) : still);
            liveKind = !!file && ((meta.kind === "video" && canVideo) || (meta.kind === "scene" && isMain));
            if (file && wallpaperMode()) {
                if (meta.kind === "video" && canVideo) showVideo(blobUrl(file));
                else if (meta.kind === "scene" && isMain) {
                    if (shouldPause()) pendingScene = true;
                    else live(() => showScene(W => W.fileSource(file, meta.project)), "scene");
                }
            }
        } else {
            state = { kind: null, title: "", still: null, error: "" };
            setStill(null);
        }
        if (layer && layer.tagName === "VIDEO") {
            publishWallSource({ kind: "video", el: layer });
        } else if (liveKind || (gif && meta && meta.kind === "picture")) {
            publishWallSource({ kind: "none" });
        } else {
            publishWallSource({ kind: "picture", url: currentStill });
        }
        old.forEach(u => URL.revokeObjectURL(u));
        refreshCard();
    };

    const changed = async () => {
        retries = 0;
        clearTimeout(retryTimer);
        retryTimer = 0;
        retryPending = false;
        pendingScene = false;
        await apply();
        if (channel) channel.postMessage("wallpaper");
    };

    // One-time move from the database used under the old name, Frost Glass.
    const LEGACY_DB = "frost-glass";
    const migrate = async () => {
        if (!isMain || !indexedDB.databases) return false;
        if (!(await indexedDB.databases()).some(d => d.name === LEGACY_DB)) return false;
        const old = await openDb(LEGACY_DB);
        const entries = await new Promise((resolve, reject) => {
            const out = {};
            const t = old.transaction(STORE, "readonly");
            const req = t.objectStore(STORE).openCursor();
            req.onsuccess = () => { const c = req.result; if (c) { out[c.key] = c.value; c.continue(); } };
            t.oncomplete = () => resolve(out);
            t.onerror = () => reject(t.error);
        });
        old.close();
        const [meta, wallpaper] = await read("meta", "wallpaper");
        if (!meta && !wallpaper && Object.keys(entries).length) await write(entries);
        indexedDB.deleteDatabase(LEGACY_DB);
        return true;
    };

    if (channel) channel.onmessage = (e) => { if (e.data === "wallpaper") apply(); };
    migrate().catch(() => false).then(moved => moved ? changed() : apply());

    // for tools/scenetest.py and tools/plugintest.py
    window.__lmWallpaperState = () => ({
        kind: state.kind, title: state.title, error: state.error, plugin: !!plugin,
        layer: layer ? layer.className : null,
        scene: scene ? { paused: scene.paused, stats: { ...scene.stats }, info: scene.info } : null,
    });

    /* ---- preparing files ---- */

    class UserError extends Error {}

    const toJpeg = (source, w, h, side, quality) => {
        const scale = Math.min(1, side / Math.max(w, h));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
        return new Promise(r => canvas.toBlob(r, "image/jpeg", quality));
    };

    const shrinkPicture = async (file) => {
        const bmp = await createImageBitmap(file);
        try { return await toJpeg(bmp, bmp.width, bmp.height, MAX_SIDE, QUALITY); }
        finally { bmp.close(); }
    };

    // Also checks that the video decodes.
    const posterOf = (file) => new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const v = document.createElement("video");
        const done = (fn, arg) => { clearTimeout(timer); URL.revokeObjectURL(url); v.removeAttribute("src"); fn(arg); };
        const timer = setTimeout(() => done(reject, new Error("timed out")), 20000);
        v.muted = true;
        v.preload = "auto";
        v.onerror = () => done(reject, v.error || new Error("cannot decode"));
        v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 0) / 3); };
        v.onseeked = async () => {
            if (!v.videoWidth) return done(reject, new Error("no video track"));
            done(resolve, await toJpeg(v, v.videoWidth, v.videoHeight, POSTER_SIDE, 0.85));
        };
        v.src = url;
    });

    const tooBig = (file) => file.size > MAX_FILE_MB * 1024 * 1024;

    const useFile = async (file) => {
        if (/^video\//.test(file.type)) {
            if (tooBig(file)) throw new UserError(T.tooBig(MAX_FILE_MB));
            note(T.readingVideo);
            await store({ kind: "video", source: "local", title: file.name }, file, await posterOf(file));
        } else {
            await store({ kind: "picture", source: "local", title: file.name }, await shrinkPicture(file));
        }
        note("");
    };

    const normalizeTags = (raw) => {
        if (!Array.isArray(raw)) return [];
        const out = [], seen = new Set();
        for (const v of raw) {
            if (typeof v !== "string") continue;
            const t = v.trim(), key = t.toLowerCase();
            if (!t || seen.has(key)) continue;
            seen.add(key);
            out.push(t);
            if (out.length >= 12) break;
        }
        return out;
    };

    // A picked folder -> Wallpaper Engine items (folders holding a project.json).
    const itemsFromFolder = async (fileList) => {
        const groups = new Map();
        for (const pj of [...fileList].filter(f => /(^|\/)project\.json$/i.test(f.webkitRelativePath))) {
            const dir = pj.webkitRelativePath.slice(0, -"project.json".length);
            groups.set(dir, { dir, pj, files: new Map() });
        }
        for (const f of fileList) {
            const path = f.webkitRelativePath, slash = path.lastIndexOf("/");
            const g = groups.get(path.slice(0, slash + 1));
            if (g) g.files.set(path.slice(slash + 1).toLowerCase(), f);
        }
        const items = [];
        for (const g of groups.values()) {
            try {
                const project = JSON.parse(await g.pj.text());
                const id = g.dir.split("/").filter(Boolean).pop() || "item";
                const wid = (typeof project.workshopid === "string" || typeof project.workshopid === "number")
                    ? String(project.workshopid)
                    : (/^\d+$/.test(id) ? id : "");
                items.push({
                    id, project, files: g.files, title: project.title || id,
                    kind: String(project.type || "").toLowerCase(),
                    tags: normalizeTags(project.tags),
                    contentrating: typeof project.contentrating === "string" ? project.contentrating : "",
                    workshopid: wid,
                });
            } catch {}
        }
        return items;
    };

    const fileOf = (item, name) => name ? item.files.get(String(name).toLowerCase()) : null;

    const useLocalItem = async (item) => {
        const p = item.project, preview = fileOf(item, p.preview), title = item.title;
        if (item.kind === "scene") {
            const pkg = fileOf(item, "scene.pkg");
            if (!pkg) throw new UserError(T.noPkg);
            if (tooBig(pkg)) throw new UserError(T.tooBig(MAX_FILE_MB));
            note(T.savingScene);
            await store({ kind: "scene", source: "local", title, project: p }, pkg, preview);
            note("");
        } else if (item.kind === "video") {
            const v = fileOf(item, p.file);
            if (!v) throw new UserError(T.noVideo);
            if (tooBig(v)) throw new UserError(T.tooBig(MAX_FILE_MB));
            note(T.savingVideo);
            await store({ kind: "video", source: "local", title }, v, preview || await posterOf(v));
            note("");
        } else {
            if (!preview) throw new UserError(T.noPreview);
            await store({ kind: "picture", source: "local", title }, preview);
            note(item.kind === "web" ? T.webNeedsPlugin : T.previewOnly);
        }
    };

    /* ---- gallery ---- */

    // items: [{ id?, title, kind, tags?, contentrating?, workshopid?, preview (URL or Blob), pick() }]
    // opts: { onRefresh?, onOpenFolder?, initial? }
    let closeGallery = null;
    const isMatureItem = (it) => /^(mature|questionable)$/i.test(String(it.contentrating || ""));
    const gallery = (items, heading, opts = {}) => {
        if (closeGallery) closeGallery();
        // about 24 per page, in whole rows of the grid's current columns
        const PAGE_TARGET = 24;
        let pageSize = PAGE_TARGET;
        const indexed = items.map(it => {
            const tags = Array.isArray(it.tags)
                ? it.tags.filter(t => typeof t === "string" && t.trim()).map(t => t.trim())
                : [];
            const labels = ZH ? tags.map(tagLabel) : tags;
            return {
                it,
                tags,
                labels,
                mature: isMatureItem(it),
                tagSet: new Set(tags.map(t => t.toLowerCase())),
                hay: `${it.title || ""} ${it.id || ""} ${tags.join(" ")}${ZH ? ` ${labels.join(" ")}` : ""}`.toLowerCase(),
            };
        });
        const tagCounts = new Map();
        for (const { tags } of indexed) {
            for (const raw of tags) {
                const key = raw.toLowerCase();
                const prev = tagCounts.get(key);
                if (prev) prev.count++;
                else tagCounts.set(key, { key, label: tagLabel(raw), count: 1 });
            }
        }
        const tagList = [...tagCounts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, ZH ? "zh-CN" : "en"));
        const kinds = [...new Set(items.map(i => i.kind))].sort();
        const hasMature = indexed.some(e => e.mature);
        const initial = opts.initial || {};
        const root = document.createElement("div");
        root.className = "lm-gallery";
        const blobUrls = new Map();
        const previewUrl = (p) => {
            if (typeof p === "string") return p;
            if (!p) return null;
            if (!blobUrls.has(p)) blobUrls.set(p, URL.createObjectURL(p));
            return blobUrls.get(p);
        };

        const releaseImages = () => {
            grid.querySelectorAll("img").forEach(img => img.removeAttribute("src"));
        };

        let searchTimer = 0;
        const close = () => {
            if (closeGallery === close) closeGallery = null;
            clearTimeout(searchTimer);
            releaseImages();
            root.remove();
            blobUrls.forEach(u => URL.revokeObjectURL(u));
            blobUrls.clear();
            document.removeEventListener("keydown", onKey, true);
            fit.disconnect();
        };
        closeGallery = close;

        let activeKind = initial.activeKind != null && kinds.includes(initial.activeKind) ? initial.activeKind : null;
        let activeTag = initial.activeTag && tagCounts.has(initial.activeTag) ? initial.activeTag : null;
        let query = initial.query || "", hideMature = hasMature && !!initial.hideMature;
        let filtered = items, page = 0;
        const totalPages = () => Math.max(1, Math.ceil(filtered.length / pageSize));

        const panel = document.createElement("div");
        panel.className = "lm-gallery-panel";
        const head = document.createElement("div");
        head.className = "lm-gallery-head";
        const h = document.createElement("div");
        h.className = "lm-gallery-title";
        h.textContent = heading;
        const filters = document.createElement("div");
        filters.className = "lm-gallery-filters";

        let matureBtn = null;
        if (hasMature) {
            matureBtn = document.createElement("button");
            matureBtn.type = "button";
            matureBtn.className = `lm-gallery-mature${hideMature ? " active" : ""}`;
            matureBtn.title = T.hideMature;
            matureBtn.onclick = () => {
                hideMature = !hideMature;
                matureBtn.classList.toggle("active", hideMature);
                updateView();
            };
        }

        const searchWrap = document.createElement("div");
        searchWrap.className = "lm-gallery-search";
        const searchIcon = document.createElement("span");
        searchIcon.className = "lm-gallery-search-icon";
        searchIcon.innerHTML = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="7" cy="7" r="4.6"/><path d="M10.6 10.6L14 14"/></svg>`;
        const searchInput = document.createElement("input");
        searchInput.type = "text";
        searchInput.className = "lm-gallery-search-input";
        searchInput.placeholder = T.search;
        searchInput.spellcheck = false;
        searchInput.value = query;
        const searchClear = document.createElement("button");
        searchClear.type = "button";
        searchClear.className = "lm-gallery-search-clear";
        searchClear.textContent = "✕";
        searchClear.title = T.clearSearch;
        searchClear.style.display = query ? "" : "none";
        searchWrap.append(searchIcon, searchInput, searchClear);

        let refreshBtn = null;
        if (typeof opts.onRefresh === "function") {
            refreshBtn = document.createElement("button");
            refreshBtn.type = "button";
            refreshBtn.className = "lm-gallery-refresh";
            refreshBtn.textContent = "↻";
            refreshBtn.title = T.refresh;
            refreshBtn.onclick = async () => {
                if (refreshBtn.disabled) return;
                refreshBtn.disabled = true;
                refreshBtn.classList.add("spinning");
                try {
                    const next = await opts.onRefresh();
                    if (closeGallery !== close) return;
                    if (Array.isArray(next)) {
                        gallery(next, heading, { ...opts, initial: { query, activeKind, activeTag, hideMature } });
                    }
                } catch (err) {
                    if (closeGallery === close) report(err);
                } finally {
                    if (refreshBtn.isConnected) {
                        refreshBtn.disabled = false;
                        refreshBtn.classList.remove("spinning");
                    }
                }
            };
        }

        const x = document.createElement("button");
        x.className = "lm-gallery-close";
        x.textContent = "✕";
        x.title = T.close;
        x.onclick = close;
        head.append(h, filters);
        if (matureBtn) head.append(matureBtn);
        head.append(searchWrap);
        if (refreshBtn) head.append(refreshBtn);
        head.append(x);

        const onKey = (e) => {
            const typing = document.activeElement === searchInput;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
                e.preventDefault();
                e.stopPropagation();
                searchInput.focus();
                searchInput.select();
                return;
            }
            if (e.key === "Escape") {
                e.stopPropagation();
                if (typing && searchInput.value) {
                    searchInput.value = "";
                    applySearch(true);
                } else {
                    close();
                }
                return;
            }
            if (typing) return;
            if (e.key === "ArrowLeft" && page > 0) { e.preventDefault(); showPage(page - 1); }
            else if (e.key === "ArrowRight" && page < totalPages() - 1) { e.preventDefault(); showPage(page + 1); }
        };
        document.addEventListener("keydown", onKey, true);
        root.addEventListener("click", (e) => { if (e.target === root) close(); });

        const grid = document.createElement("div");
        grid.className = "lm-gallery-grid";
        const foot = document.createElement("div");
        foot.className = "lm-gallery-foot";

        const pageNumbers = (cur, total) => {
            if (total <= 7) return Array.from({ length: total }, (_, i) => i);
            const set = new Set([0, total - 1, cur - 1, cur, cur + 1]);
            const nums = [...set].filter(n => n >= 0 && n < total).sort((a, b) => a - b);
            const out = [];
            for (const n of nums) {
                if (out.length && n - out[out.length - 1] > 1) out.push(-1);
                out.push(n);
            }
            return out;
        };

        const renderPager = () => {
            const pages = totalPages();
            if (pages <= 1) { foot.style.display = "none"; foot.replaceChildren(); return; }
            foot.style.display = "";
            const nodes = [];
            const nav = (label, target, disabled) => {
                const b = document.createElement("button");
                b.type = "button";
                b.textContent = label;
                b.disabled = disabled;
                b.onclick = () => showPage(target);
                return b;
            };
            nodes.push(nav(T.prev, page - 1, page === 0));
            for (const n of pageNumbers(page, pages)) {
                if (n === -1) {
                    const d = document.createElement("span");
                    d.className = "lm-gallery-dots";
                    d.textContent = "…";
                    nodes.push(d);
                } else {
                    const b = nav(String(n + 1), n, false);
                    if (n === page) b.className = "active";
                    nodes.push(b);
                }
            }
            nodes.push(nav(T.next, page + 1, page >= pages - 1));
            foot.replaceChildren(...nodes);
        };

        const showPage = (next) => {
            const pages = totalPages();
            page = Math.max(0, Math.min(next, pages - 1));
            releaseImages();
            if (!filtered.length) {
                const empty = document.createElement("div");
                empty.className = "lm-gallery-empty";
                empty.textContent = T.noMatch;
                grid.replaceChildren(empty);
                grid.scrollTop = 0;
                renderPager();
                return;
            }
            const slice = filtered.slice(page * pageSize, (page + 1) * pageSize);
            const openFolder = typeof opts.onOpenFolder === "function" ? opts.onOpenFolder : null;
            grid.replaceChildren(...slice.map(it => {
                const cardEl = document.createElement("div");
                cardEl.className = "lm-gallery-card";
                cardEl.setAttribute("role", "button");
                cardEl.tabIndex = 0;
                const rawTags = Array.isArray(it.tags) ? it.tags.filter(t => typeof t === "string" && t.trim()).map(tagLabel) : [];
                cardEl.title = rawTags.length
                    ? `${it.title}\n${rawTags.join(" · ")}`
                    : it.title;
                const img = document.createElement("img");
                img.decoding = "async";
                const src = previewUrl(it.preview);
                if (src) img.src = src;
                const badgeEl = document.createElement("span");
                badgeEl.className = "lm-gallery-badge";
                badgeEl.textContent = kindLabel(it.kind);
                const name = document.createElement("span");
                name.className = "lm-gallery-name";
                name.textContent = it.title;
                cardEl.append(img, badgeEl);
                if (openFolder && it.id) {
                    const folderBtn = document.createElement("button");
                    folderBtn.type = "button";
                    folderBtn.className = "lm-gallery-folder";
                    folderBtn.title = T.openFolder;
                    folderBtn.innerHTML = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M2 4.2A1.2 1.2 0 0 1 3.2 3h3l1.3 1.5h5.3A1.2 1.2 0 0 1 14 5.7v6.1a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 11.8z"/></svg>`;
                    folderBtn.onclick = (e) => {
                        e.stopPropagation();
                        openFolder(it.id);
                    };
                    cardEl.append(folderBtn);
                }
                cardEl.append(name);
                const pick = async () => {
                    close();
                    try { await it.pick(); await changed(); } catch (err) { report(err); }
                };
                cardEl.onclick = pick;
                cardEl.onkeydown = (e) => {
                    if (e.target === cardEl && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        pick();
                    }
                };
                return cardEl;
            }));
            grid.scrollTop = 0;
            renderPager();
        };

        const tagBtns = [];
        let tagBar = null;
        if (tagList.length) {
            tagBar = document.createElement("div");
            tagBar.className = "lm-gallery-tags";
            tagBar.addEventListener("wheel", (e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && tagBar.scrollWidth > tagBar.clientWidth) {
                    e.preventDefault();
                    tagBar.scrollLeft += e.deltaY;
                }
            }, { passive: false });
            for (const { key, label } of tagList) {
                const b = document.createElement("button");
                b.type = "button";
                b.className = key === activeTag ? "active" : "";
                b.onclick = () => {
                    activeTag = activeTag === key ? null : key;
                    tagBtns.forEach(({ key: k, btn }) => btn.classList.toggle("active", k === activeTag));
                    updateView();
                };
                tagBtns.push({ key, label, btn: b });
                tagBar.appendChild(b);
            }
        }

        const filterBtns = [];
        const updateView = () => {
            const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
            const searched = terms.length
                ? indexed.filter(e => terms.every(w => e.hay.includes(w)))
                : indexed;
            if (matureBtn) {
                const matureCount = searched.filter(e => e.mature).length;
                matureBtn.textContent = `${T.mature} ${matureCount}`;
                matureBtn.style.display = matureCount > 0 || hideMature ? "" : "none";
            }
            const matureFiltered = hideMature ? searched.filter(e => !e.mature) : searched;
            const kindBase = activeTag ? matureFiltered.filter(e => e.tagSet.has(activeTag)) : matureFiltered;
            for (const { kind: k, btn } of filterBtns) {
                const count = k === null ? kindBase.length : kindBase.filter(e => e.it.kind === k).length;
                btn.textContent = `${k === null ? T.all : kindLabel(k)} ${count}`;
            }
            const kindFiltered = activeKind === null ? matureFiltered : matureFiltered.filter(e => e.it.kind === activeKind);
            if (tagBtns.length) {
                const counts = new Map();
                for (const e of kindFiltered) {
                    for (const k of e.tagSet) counts.set(k, (counts.get(k) || 0) + 1);
                }
                for (const { key, label, btn } of tagBtns) {
                    const c = counts.get(key) || 0;
                    btn.textContent = `${label} ${c}`;
                    btn.style.display = c > 0 || key === activeTag ? "" : "none";
                }
            }
            filtered = (activeTag ? kindFiltered.filter(e => e.tagSet.has(activeTag)) : kindFiltered).map(e => e.it);
            showPage(0);
        };

        const applySearch = (immediate = false) => {
            query = searchInput.value;
            searchClear.style.display = query ? "" : "none";
            clearTimeout(searchTimer);
            if (immediate) {
                updateView();
            } else {
                searchTimer = setTimeout(updateView, 80);
            }
        };

        searchInput.addEventListener("input", () => applySearch(false));
        searchClear.onclick = () => {
            searchInput.value = "";
            applySearch(true);
            searchInput.focus();
        };

        [null, ...kinds].forEach((k) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = k === activeKind ? "active" : "";
            b.onclick = () => {
                activeKind = k;
                filterBtns.forEach(({ btn }) => btn.className = "");
                b.className = "active";
                updateView();
            };
            filterBtns.push({ kind: k, btn: b });
            filters.appendChild(b);
        });
        panel.append(head);
        if (tagBar) panel.append(tagBar);
        panel.append(grid, foot);
        root.appendChild(panel);
        document.body.appendChild(root);

        // the column count follows the window; the first card shown stays on the page
        const columns = () => getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
        const fitPage = () => {
            const cols = columns();
            const size = Math.max(1, Math.round(PAGE_TARGET / cols)) * cols;
            if (size === pageSize) return false;
            const first = page * pageSize;
            pageSize = size;
            page = Math.floor(first / size);
            return true;
        };
        const fit = new ResizeObserver(() => { if (fitPage()) showPage(page); });
        fit.observe(grid);
        fitPage();
        updateView();
    };

    /* ---- actions ---- */

    function report(err) {
        console.warn("[Lumina] wallpaper:", err);
        note(err instanceof UserError ? err.message : T.badFile);
    }

    const pickFile = () => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*,video/mp4,video/webm";
        input.onchange = async () => {
            const file = input.files && input.files[0];
            if (!file) return;
            try { await useFile(file); await changed(); } catch (err) { report(err); }
        };
        input.click();
    };

    // Wallpaper Engine's workshop folder, in the Steam library it is installed in
    const engineLibrary = async () => {
        try {
            const folders = await (window.opener || window).SteamClient.InstallFolder.GetInstallFolders();
            const lib = folders.find(f => (f.vecApps || []).some(a => a.nAppID === 431960));
            return lib ? lib.strFolderPath.replace(/[\\/]+$/, "") + "\\steamapps\\workshop\\content\\431960" : null;
        } catch { return null; }
    };

    const mapPluginItems = (list) => list.map(it => ({
        id: it.id, title: it.title, kind: it.type,
        tags: it.tags, contentrating: it.contentrating, workshopid: it.workshopid,
        preview: it.preview ? itemBase(it.id) + encodePath(it.preview) : null,
        pick: async () => {
            if (it.type === "application") throw new UserError(T.appUnsupported);
            const kind = ["scene", "web", "video"].includes(it.type) ? it.type : "picture";
            await store({ kind, source: "plugin", id: it.id, title: it.title, file: it.file, preview: it.preview });
        },
    }));

    const LIST_TIMEOUT_MS = 15000;
    const fetchPluginList = async (p, refresh = false) => {
        if (p && p.base) {
            const ac = new AbortController();
            const timer = setTimeout(() => ac.abort(), LIST_TIMEOUT_MS);
            try {
                const res = await fetch(`${p.base}_list${refresh ? "?refresh=1" : ""}`, { signal: ac.signal, cache: "no-store" });
                if (res.ok) {
                    const data = await res.json();
                    return Array.isArray(data) ? data : [];
                }
                if (res.status !== 404) throw new Error(`HTTP ${res.status}`);
            } catch (err) {
                if (ac.signal.aborted) throw new UserError(T.listFailed);
                // Older plugin versions without /_list return 404 or reject; fall back to IPC
            } finally {
                clearTimeout(timer);
            }
        }
        let timer = 0;
        try {
            const got = await Promise.race([
                callPlugin("List", refresh ? { refresh: true } : {}),
                new Promise((_, reject) => { timer = setTimeout(() => reject(new UserError(T.listFailed)), LIST_TIMEOUT_MS); }),
            ]);
            return Array.isArray(got) ? got : [];
        } finally {
            clearTimeout(timer);
        }
    };

    let pickingEngine = false;
    const pickEngine = async (retry = false) => {
        if (pickingEngine) return;
        pickingEngine = true;
        let p = null;
        try {
            p = await findPlugin(retry === true);
            if (p && p.hasLibrary !== false) {
                note(T.readingLibrary);
                try {
                    const list = await fetchPluginList(p, false);
                    note("");
                    if (!list.length) throw new UserError(T.emptyLibrary);
                    gallery(mapPluginItems(list), T.libraryTitle, {
                        onRefresh: async () => {
                            const cur = await findPlugin(false, true);
                            if (!cur) return [];
                            const refreshed = await fetchPluginList(cur, true);
                            return mapPluginItems(refreshed);
                        },
                        onOpenFolder: (id) => {
                            callPlugin("OpenFolder", { id }).catch(err => console.warn("[Lumina] open folder:", err));
                        },
                    });
                } catch (err) {
                    console.warn("[Lumina] wallpaper:", err);
                    const isEmpty = err instanceof UserError && err.message === T.emptyLibrary;
                    note(err instanceof UserError ? err.message : T.listFailed, !isEmpty);
                }
                return;
            }
        } finally {
            pickingEngine = false;
        }
        if (p && p.hasLibrary === false) pluginIssue = T.noLibrary;
        // No plugin or no WE library: pick one item folder, or the whole library folder.
        // Steam's CEF exposes showDirectoryPicker but opens a broken file-style dialog
        // for it, so keep webkitdirectory as the reliable fallback.
        if (pluginIssue) note(pluginIssue, pluginIssue === T.serverDown);
        else {
            const dir = await engineLibrary();
            if (dir) {
                navigator.clipboard.writeText(dir).catch(() => {});
                note(T.chooseEngineAt(dir));
            } else note(T.chooseEngineFolder);
        }
        const input = document.createElement("input");
        input.type = "file";
        input.webkitdirectory = true;
        input.oncancel = () => note("");
        input.onchange = async () => {
            if (!input.files || !input.files.length) { note(""); return; }
            note(T.readingFolder);
            try {
                const items = await itemsFromFolder(input.files);
                note("");
                if (!items.length) throw new UserError(T.noItems);
                if (items.length === 1) { await useLocalItem(items[0]); await changed(); return; }
                gallery(items.map(it => ({
                    id: it.id, title: it.title, kind: it.kind,
                    tags: it.tags, contentrating: it.contentrating, workshopid: it.workshopid,
                    preview: fileOf(it, it.project.preview),
                    pick: () => useLocalItem(it),
                })), T.pickOne);
            } catch (err) { report(err); }
        };
        input.click();
    };

    const reset = async () => { await write({ meta: null, wallpaper: null, poster: null, frame: null }); note(""); await changed(); };

    /* ---- settings card ---- */

    let card = null, preview = null, badge = null, title = null, resetBtn = null;
    let noteEl = null, noteTextEl = null, retryBtn = null, statusEl = null;
    let noteText = "", noteRetry = false, statusText = "", diagLoaded = false;

    function note(text, retry = false) {
        noteText = text || "";
        noteRetry = !!(text && retry);
        refreshCard();
    }

    const loadPluginDiag = () => {
        if (diagLoaded) return;
        diagLoaded = true;
        callPlugin("AcrylicState").then((s) => {
            if (!s) return;
            pluginOn = Promise.resolve(true);
            const ver = s.version || "";
            const hasLib = typeof s.hasLibrary === "boolean" ? s.hasLibrary : (s.rootCount || 0) > 0;
            statusText = ver ? T.pluginStatus(ver, hasLib) : "";
            refreshCard();
        }).catch(() => {
            statusText = T.pluginMissing;
            refreshCard();
        });
    };

    function refreshCard() {
        if (!card || !card.isConnected) return;
        preview.style.backgroundImage = `url("${state.still || DEFAULT_URL}")`;
        badge.textContent = state.kind ? kindLabel(state.kind) : T.default;
        title.textContent = state.title || "";
        resetBtn.disabled = !state.kind;
        resetBtn.style.opacity = state.kind ? "" : "0.45";
        const msg = noteText || state.error || "";
        noteTextEl.textContent = msg;
        retryBtn.style.display = noteRetry && !!noteText ? "" : "none";
        noteEl.style.display = msg ? "" : "none";
        const showStatus = statusText && !(statusText === T.pluginMissing && /^(未安装|Companion plugin not installed|Lumina Extended not installed)/.test(msg));
        statusEl.textContent = showStatus ? statusText : "";
        statusEl.style.display = showStatus ? "" : "none";
    }

    const button = (label, onClick, tip) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "DialogButton _DialogLayout Secondary lm-wp-button";
        b.textContent = label;
        if (tip) b.title = tip;
        b.addEventListener("click", onClick);
        return b;
    };

    // Cloned from a slider row (its control sits below the text), so it
    // matches Steam's Field styling.
    const buildCard = (template) => {
        const r = template.cloneNode(true);
        const label = r.querySelector(".FieldLabel");
        const desc = r.querySelector(".FieldDescription");
        const slot = r.querySelector(".FieldChildrenInner");
        if (!label || !slot) return null;
        r.removeAttribute("data-condition");
        r.setAttribute("data-lm-wallpaper", "");
        label.textContent = T.label;
        if (desc) desc.textContent = T.desc;

        const box = document.createElement("div");
        box.className = "lm-wp-card";
        preview = document.createElement("div");
        preview.className = "lm-wp-preview";
        badge = document.createElement("span");
        badge.className = "lm-wp-badge";
        title = document.createElement("span");
        title.className = "lm-wp-title";
        preview.append(badge, title);
        const row = document.createElement("div");
        row.className = "lm-wp-buttons";
        resetBtn = button("↺", reset, T.reset);
        resetBtn.classList.add("lm-wp-icon");
        row.append(button(T.chooseFile, pickFile), button(T.engine, () => pickEngine(false), T.engineTip), resetBtn);
        noteEl = document.createElement("div");
        noteEl.className = "lm-wp-note";
        noteTextEl = document.createElement("span");
        retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "lm-wp-retry";
        retryBtn.textContent = T.retry;
        retryBtn.style.display = "none";
        retryBtn.addEventListener("click", () => pickEngine(true));
        noteEl.append(noteTextEl, retryBtn);
        statusEl = document.createElement("div");
        statusEl.className = "lm-wp-status";
        statusEl.style.display = "none";
        box.append(preview, row, noteEl, statusEl);
        slot.replaceChildren(box);
        return r;
    };

    // A dropdown row's value as its config key: English text as shown, or the
    // key js/i18n.js keeps in data-lm-value when it shows a translation
    const rowValue = (row) => {
        const shown = row && row.querySelector(".DialogDropDown_CurrentDisplay");
        if (!shown) return "";
        const text = shown.textContent.trim();
        return /^[ -~]*$/.test(text) ? text : (shown.dataset.lmValue || "");
    };

    const BACKDROPS = { Wallpaper: "wallpaper", Aurora: "aurora", Acrylic: "acrylic" };
    const selectedBackdrop = (anchor) => BACKDROPS[rowValue(anchor)] || readBackdropMode() || "wallpaper";

    const setHidden = (el, hidden) => {
        if (!el) return;
        const val = hidden ? "1" : "0";
        if (el.dataset.lmHidden !== val) el.dataset.lmHidden = val;
    };

    let lastSettingsBlur = "";
    const syncSettings = () => {
        const backdropAnchor = document.querySelector(`[data-condition="${CONDITION}"]`);
        if (backdropAnchor) {
            const mode = selectedBackdrop(backdropAnchor);
            setHidden(document.querySelector('[data-condition="Blur"]'), mode === "acrylic");
            setHidden(document.querySelector('[data-condition="Wallpaper opacity"]'), mode !== "wallpaper");
            setHidden(document.querySelector('[data-condition="Wallpaper mouse"]'), mode !== "wallpaper");
            setHidden(document.querySelector('[data-condition="Wallpaper FPS"]'), mode !== "wallpaper");
            const desktopBlurRow = document.querySelector('[data-condition="Desktop blur"]');
            setHidden(desktopBlurRow, mode !== "acrylic");
            if (desktopBlurRow && mode === "acrylic") {
                const target = { Strong: "acrylic", Soft: "blur" }[rowValue(desktopBlurRow)] || "";
                if (target && target !== lastSettingsBlur) {
                    const prev = lastSettingsBlur;
                    lastSettingsBlur = target;
                    if (prev) {
                        const spec = { enabled: true, mode: target };
                        const tint = target === "acrylic" ? readTint() : "";
                        if (tint) spec.color = tint;
                        callPlugin("PatchAcrylic", { spec: JSON.stringify(spec) }).catch(() => {});
                    }
                }
            }
            if (card && card.isConnected) {
                setHidden(card, mode !== "wallpaper");
            } else if (!document.querySelector("[data-lm-wallpaper]")) {
                const slider = document.querySelector("[data-condition] .MillenniumThemeSliderValue");
                const c = buildCard((slider && slider.closest("[data-condition]")) || backdropAnchor);
                if (c) {
                    card = c;
                    setHidden(card, mode !== "wallpaper");
                    backdropAnchor.after(card);
                    refreshCard();
                    loadPluginDiag();
                }
            }
        } else {
            lastSettingsBlur = "";
            diagLoaded = false;
            if (card && card.isConnected) {
                card.remove();
                card = null;
            }
        }

        const glassAnchor = document.querySelector('[data-condition="Game list"]');
        if (glassAnchor) {
            const value = rowValue(glassAnchor);
            const isAcrylic = value === "Acrylic", isLiquid = value === "Liquid glass";
            if (isAcrylic || isLiquid) {
                setHidden(document.querySelector('[data-condition="Liquid opacity"]'), isAcrylic);
                setHidden(document.querySelector('[data-condition="Refraction"]'), isAcrylic);
                setHidden(document.querySelector('[data-condition="Liquid blur"]'), isAcrylic);
                setHidden(document.querySelector('[data-condition="Acrylic blur"]'), isLiquid);
            }
        }
    };

    // Follows the backdrop mode: the moving layer is added on entering
    // wallpaper mode and removed on leaving it, and DWM desktop acrylic is
    // synced through the companion plugin. While stylesheets reload the
    // mode reads empty for a moment, so leaving is confirmed after a delay.
    let leaving = 0;
    let lastAcrylicKey = "";
    const readAcrylicMode = () => {
        const v = getComputedStyle(html).getPropertyValue("--lm-acrylic-mode").trim();
        return v === "acrylic" ? "acrylic" : "blur";
    };
    const readTint = () => getComputedStyle(html).getPropertyValue("--lm-tint").trim();
    const syncAcrylic = () => {
        if (!isMain) return;
        const mode = readBackdropMode();
        if (!mode) return;
        const on = mode === "acrylic";
        const blurMode = on ? readAcrylicMode() : "blur";
        const tint = on && blurMode === "acrylic" ? readTint() : "";
        const key = on ? `${blurMode}:${tint}` : "off";
        if (key === lastAcrylicKey) return;
        lastAcrylicKey = key;
        try { window.__lmExtendedSetAcrylic?.(on); } catch {}
        try { window.opener?.__lmExtendedSetAcrylic?.(on); } catch {}
        const spec = { enabled: on, mode: blurMode };
        if (tint) spec.color = tint;
        callPlugin("PatchAcrylic", { spec: JSON.stringify(spec) })
            .catch(() => { if (lastAcrylicKey === key) lastAcrylicKey = ""; });
    };
    const syncLayer = () => {
        syncAcrylic();
        syncPlayback();
        const fps = sceneFps;
        if (readFps() !== fps && scene && typeof scene.setFps === "function") scene.setFps(sceneFps);
        if (wallpaperMode()) {
            clearTimeout(leaving); leaving = 0;
            if (!layer && liveKind && !state.error && !shouldPause()) { liveKind = false; pendingScene = false; apply(); }
            else placeLayer();
        } else if (layer && !leaving) {
            leaving = setTimeout(() => {
                leaving = 0;
                if (!wallpaperMode()) { pendingScene = false; retryPending = false; clearLayer(); publishWallSource({ kind: "none" }); }
            }, 1000);
        }
    };

    // The settings page and the backdrop frame are re-rendered by React;
    // stylesheet links change in head. While the settings page is shown,
    // syncSettings runs before paint, so switching tabs or options updates
    // dependent rows at once; elsewhere it runs once per frame, so heavy
    // commits (switching games) are not scanned batch by batch.
    let pending = 0, settingsRaf = 0;
    const scheduleLayer = () => {
        if (pending) return;
        pending = setTimeout(() => { pending = 0; syncSettings(); syncLayer(); }, 250);
    };
    const scheduleSettings = () => {
        if (settingsRaf) return;
        settingsRaf = requestAnimationFrame(() => { settingsRaf = 0; syncSettings(); });
    };
    const SKIP_SEL = ".lm-gallery, {{LeftListSizableContainer.AchievementsOverlayContainer}}";
    const isIgnoredTarget = (t) => {
        const el = t && (t.nodeType === 1 ? t : t.parentElement);
        return !!(el && el.closest(SKIP_SEL));
    };
    let settingsAnchor = null;
    const mo = new MutationObserver((records) => {
        if (records.every(r => isIgnoredTarget(r.target))) return;
        const hasChildChange = records.some(r => r.addedNodes.length || r.removedNodes.length);
        if (settingsAnchor && settingsAnchor.isConnected) {
            cancelAnimationFrame(settingsRaf); settingsRaf = 0;
            syncSettings();
            mo.takeRecords();   // drop our own card / attribute mutations
        } else if (hasChildChange) {
            settingsAnchor = document.querySelector("[data-condition]");
            if (settingsAnchor) {
                cancelAnimationFrame(settingsRaf); settingsRaf = 0;
                syncSettings();
                mo.takeRecords();
            } else if (card && card.isConnected) {
                scheduleSettings();
            }
        }
        if (hasChildChange) scheduleLayer();
    });
    mo.observe(html, { childList: true, subtree: true, characterData: true });
    document.addEventListener("load", (e) => { if (e.target.tagName === "LINK") scheduleLayer(); }, true);
    window.addEventListener("pagehide", () => {
        if (closeGallery) closeGallery();
        clearLayer();
        urls.forEach(u => URL.revokeObjectURL(u));
        urls = [];
    });
    syncSettings();
    syncAcrylic();
})();
