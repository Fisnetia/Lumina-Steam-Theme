# Lumina

A theme for the Steam desktop client, built on [Millennium](https://steambrew.app). It offers liquid glass and acrylic materials, with aurora, image, video and Wallpaper Engine backdrops. Redesigned library, nav menus and friends list.

[中文](README.zh-CN.md)

## Installation

**Millennium Theme Library (recommended):** install Lumina directly from the Millennium theme library, then select it under Themes in Millennium's settings. Updates arrive through Millennium.

**One-click install / update (Windows):**

- Run in PowerShell:

```powershell
irm https://raw.githubusercontent.com/Fisnetia/Lumina-Steam-Theme/main/install.ps1 | iex
```

- Or download **`install.bat`** from the [latest installer release](https://github.com/Fisnetia/Lumina-Steam-Theme/releases/latest) and double-click it (requests UAC elevation automatically only if the Steam folder requires admin permission).

The script detects Steam, installs or updates Millennium, Lumina, and the optional `Lumina Extended` plugin from [Fisnetia/lumina](https://github.com/Fisnetia/lumina) (auto-probing local proxies or GitHub mirrors if needed), backs up `config.json`, enables the theme and plugin, and restarts Steam.

**Manual installation:** download the theme from [Fisnetia/lumina](https://github.com/Fisnetia/lumina/releases) into `Steam\millennium\themes\lumina`; the optional `lumina-extended` plugin is released separately under `plugin-v*` and goes in `Steam\millennium\plugins`.

## Settings

**Backdrop**

- **Backdrop**: what shows behind the glass. *Aurora* (default) is a live, code-drawn aurora in the accent color; *Wallpaper* takes a picture, a video or a Wallpaper Engine scene; *Acrylic* is Windows desktop blur and requires the Lumina Extended plugin.
- **Wallpaper**: a picture or video file, or an item from the Wallpaper Engine library. Scenes run live in Steam; other windows show a still of them.
- **Blur**: how much the backdrop is blurred (default 0 px).
- **Wallpaper mouse**: Wallpaper Engine scenes follow the mouse (parallax and cursor effects).
- **Wallpaper FPS**: frame rate cap of Scene and web wallpapers (10–60); lower uses less power.
- **Desktop blur** (Acrylic backdrop only): *Soft* (default) uses lighter Windows DWM blur that keeps desktop shapes clearer; *Strong* uses heavier frosted acrylic.

**Interface**

- **Game list**: *Liquid glass* (default) refracts the backdrop with colour dispersion along the edges (WebGL-accelerated for library panes); *Acrylic* uses frosted blur with fine grain. Both share the same floating cards, capsules and bottom bar.
- **Liquid opacity** and **Refraction** (Liquid glass only): the tint of the floating panes (default 30%), and how far in from the edges the backdrop bends (default 55%).
- **Blur** (Acrylic only): how much the panels and menus blur what's behind them (default 2 px); capsules blur a little less.
- **Opacity**: how dark the panels are; lower is clearer.
- **Corner radius**: rounding of panels, buttons and menus.
- **Nav position**: where the Store / Library / Community capsule sits. *Center* puts it in the title bar (on a second row when the window is too narrow); *Left* and *Right* put it on a second row, which on web pages it shares with the URL bar at the other end.
- **URL bar**: *Always* (default) keeps Steam's URL bar on library and other Steam pages too, showing the page's path (such as `steam://library/home`; clicking copies it), so the layout doesn't shift between pages; *Web pages* shows it on Store and Community pages only.
  A pencil button at the end of the URL bar turns the address into an input: type a web address or a `steam://` link and press Enter to go there.
- **Accent** and **Glass tint**: the selection color and the base color of the panels.

**Motion**

- **Menu animation**: *Cascade* unrolls menus item by item and unfolds collections row by row; *Fade* fades them in; *Off* disables the animations.
- **Nav menu**: *Morph* uses one panel that slides between Store, Library, Community and profile, shared with the title bar and account menus; *Native* keeps Steam's popups.
- **Smooth scrolling**: mouse-wheel smoothing in the library (game list and right pane).

The optional **Lumina Extended** plugin adds:

- **Direct Wallpaper Engine access**: browse your library in place with no copying and no repeated folder prompt (including web wallpapers), with one-click refresh and open-folder actions.
- **Store & Community backdrop**: shows your current wallpaper behind web pages and adapts dimness to wallpaper brightness for readability.
- **Windows desktop acrylic**: enables DWM desktop blur/acrylic (no separate dwmx plugin needed); in *Strong* mode the tint follows your Glass tint color.
- **Status & recovery**: shows the plugin version and library status on the Wallpaper card, with automatic recovery and a retry button if the local file server stops.

Enable it under Plugins in Millennium's settings.

---

Not affiliated with Valve, Steam or Wallpaper Engine. The default wallpaper is third-party artwork by [蝶天希](https://www.pixiv.net/users/13526406). Scenes are rendered with [webwallgl](https://github.com/oneincase/webwallgl) (MIT).
