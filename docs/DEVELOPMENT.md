# 开发说明

面向修改 Lumina 的人：构建方式、调试工具、各功能的实现细节和踩过的坑。用户说明见 [README](../README.zh-CN.md)。

## 构建

Steam 的界面类名都是哈希值（比如 `._3mz8wQ6Q44B8P7pzPP4Iyw`），而且会随 Steam 更新变化。所以 `src/` 里的 CSS 和 JS 只写可读的名字，交给构建脚本替换：

```css
{{GameListEntryContainer.Selected}}   /* 同时定义了 GameListEntryContainer 的模块里的 Selected 类 */
{{TopBar}}                            /* 定义了 TopBar 的模块里的 TopBar 类 */
```

构建脚本读取本机 Steam 的 `steamui` 文件，提取当前版本的类名对照表，把占位符换成真实类名，输出到 `dist/`。某个名字在当前 Steam 里找不到时，构建直接报错，不会悄悄失效。

```powershell
python tools/build.py                  # 构建到 dist/ 并安装进 Millennium 的 themes 目录
python tools/build.py --plugin         # 同时安装插件；旧名 lumina-we 的安装目录会被删除
python tools/build.py --offline        # 复用 tools/classmap.json，不重新解析 Steam
python tools/package.py                # 打包成 release/Lumina-<版本>.zip（主题 + 插件 + 安装说明）和 .sha256，两个都要传到 Release
python tools/classmap.py find PlayBar          # 按可读名搜索类名
python tools/classmap.py hash _3mz8wQ6Q44B8P   # 反查哈希类名
```

**Steam 更新后主题坏了**：重新跑一次 `python tools/build.py`。报错列出的就是被 Steam 改名或删掉的类名，用 `classmap.py find` 找到新名字替换即可。

## 调试

用 `-dev` 或 `-cef-enable-debugging` 参数启动 Steam，会在本机 8080 端口开放调试接口（正常启动不开）。

```powershell
python tools/cdp.py shot shots/now.png         # 截主窗口
python tools/cdp.py eval "<js>"                # 在主窗口执行 JS；--title 指定其他窗口
python tools/opaque.py                         # 列出遮住玻璃效果的不透明层（带可读类名）
python tools/menutest.py 社区 3                 # 悬停打开顶部导航菜单 3 次，检查动画
```

- CSS 可以热重载：给主题的 `<link>` 的 href 加上 `?v=时间戳`。JS 改动要重启 Steam。
- `Page.captureScreenshot` 带 `clip: { x, y, width, height, scale }` 可以按倍数重新渲染某块区域，用来截高清特写。窗口隐藏时截图会卡住。
- 调试接口注入的鼠标事件不经过 Windows 的窗口命中测试，拖动区域、独立弹窗窗口挡鼠标这类问题要用真实鼠标复现。

各功能的测试脚本（都会先备份当前壁纸，测完还原）：

| 脚本 | 测试内容 |
|---|---|
| `wallpapertest.py [--video]` | 存储和换背景（图片、视频） |
| `scenetest.py <壁纸文件夹>` | 用 `DOM.setFileInputFiles` 交给页面 `scene.pkg`，检查渲染帧率 |
| `plugintest.py [--use <id>] [--gpu]` | 插件的 `Status` / `List`、文件服务；`--gpu` 量 Steam 的 GPU 占用 |
| `closetest.py`、`firstopen.py`、`inpagemenu.py` | 菜单收回动画、首次打开、主窗口内菜单 |
| `expandtest.py`、`collapsetest.py`、`dblclicktest.py` | 库分类展开、折叠、双击 |
| `scrolltest.py`、`perftest.py` | 平滑滚动、性能对比 |
| `morphtest.py` | 变形导航菜单（商店页和游戏库各一遍） |

## 文件结构

```
src/skin.json                    主题清单：窗口补丁 + 设置项
src/css/root-colors.css          取色器（强调色、玻璃着色）
src/css/base.css                 所有窗口共用：变量、滚动条、菜单、变形菜单面板
src/css/library.css              主窗口：标题栏、库、游戏详情页
src/css/friends.css              好友列表和聊天窗口
src/css/conditions/              各设置项对应的 CSS（背景、玻璃材质、菜单动画等）
src/js/menu-anim.js              菜单动画补丁：补播首次打开的动画、延迟隐藏弹窗播收回动画
src/js/library-anim.js           库分类展开、折叠动画，切换游戏和打开分类页时的进场动画
src/js/chat-anim.js              聊天动画：自己的消息从输入框飞出，好友的渐变浮现，旧消息平滑让位；输入框高度平滑变化
src/js/smooth-scroll.js          库游戏列表的鼠标滚轮平滑滚动
src/js/morph-nav.js              变形菜单：导航、标题栏菜单、账户菜单
src/js/url-bar.js                URL 栏胶囊换地址时的宽度动画
src/js/nav-fit.js                导航胶囊按「导航位置」摆放：居中时放不下先在空隙里挪、再收紧，最后才换行；靠左 / 靠右放在第二行，与 URL 栏同一行
src/js/bottom-bar.js             网页显示时底栏胶囊融合成通宽的矮底栏（FLIP 动画）
src/js/liquid-glass.js           液态玻璃的折射滤镜（游戏栏、菜单面板、底栏和顶栏胶囊）
src/js/wallpaper.js              壁纸设置卡片、WE 预览图墙，各窗口的图片 / 视频 / Scene / 网页壁纸；设置行显隐；同步桌面亚克力
src/js/i18n.js                   中文界面下的设置页文字
src/js/root-has.js               把 Steam 的 :root:has() 颜色规则改成静态的 :root 规则（性能）
src/js/backdrop-gl.js            WebGL 背景：极光（各窗口）、主窗口的 WebGL 壁纸和两块库面板的液态玻璃
src/vendor/webwallgl/            Wallpaper Engine 场景渲染引擎（MIT，fork 自 oneincase/webwallgl，维护在 Fisnetia/webwallgl 的 lumina 分支，见"壁纸"）
plugin/lumina-extended/          可选配套插件：壁纸库列表、本机文件服务、共享背景静态图、桌面亚克力
tools/                           构建、打包、调试和测试脚本
```

## 设置

- Millennium 的主题设置只支持下拉、开关、滑块（`"slider": { cssVariable, min, max, step, unit }`，值直接写成 `:root` 上的 CSS 变量）和取色器。键名和选项值是英文（也是配置键），中文由 `i18n.js` 在中文界面下改写显示文字。改键名会重置用户的设置。
- 主题设置页画在主窗口里（Millennium 的设置路由），每个设置项是 Steam 的 Field 组件，带 `data-condition="设置项名"`。`i18n.js`、`wallpaper.js` 的设置部分在所有窗口里运行；下拉菜单可能是 `contextMenu`，也可能是 `DialogDropDownMenu`，两种都要处理。Steam 自己的设置窗口（`html.MillenniumWindow_Settings`）只有玻璃样式。
- 标签页：背景 / 界面 / 动效。界面标签页的"玻璃材质"（键名 `Game list`）有液态玻璃和亚克力两个值，原来的"经典"已删除。
- Millennium 没有按条件显示设置项的功能。`wallpaper.js` 在设置窗口里读当前下拉值，给相关的行设 `data-lm-hidden`：亚克力背景隐藏"模糊"，非壁纸背景隐藏"壁纸鼠标响应"和壁纸卡片，"桌面模糊"只在亚克力背景下显示，亚克力材质隐藏液态玻璃的两个滑块。条件 CSS 里有同样的隐藏规则（`:not([data-lm-hidden="0"])`），在脚本处理之前生效；下拉值刚改、样式表还没重载时以脚本为准。
- 翻译和行的显隐都在 MutationObserver 回调里同步完成（绘制之前），回调末尾 `takeRecords()` 丢掉自己改动产生的记录，避免循环。
- 下拉项通过条件 CSS 生效，脚本读条件 CSS 里的变量（如 `--lm-morph-nav`、`--lm-liquid`、`--lm-wall-mouse`、`--lm-acrylic-mode`）。主题样式表重载期间变量会短暂读不到，这时沿用上一次的值。
- 同一个英文选项在不同设置里的中文不同（`Soft`：平滑滚动为"柔和"，桌面模糊为"轻模糊"；`Acrylic`：背景为"桌面亚克力"，玻璃材质为"亚克力"）。当前值按行查 `ROW_VALUES`，展开的菜单按整组选项匹配。 `i18n.js` 翻译当前值时把原来的键存进 `data-lm-value`，`wallpaper.js` 判断设置值时读它（显示的是英文时直接用文字），两边不再各维护一份中英对照。
- 面板不透明度：液态玻璃材质下面板、菜单、胶囊用"液态玻璃不透明度"；亚克力材质下用"不透明度"，标题栏胶囊加 8%，底栏胶囊加 10%，菜单面板和网页底栏加 16%。

## 玻璃材质

- 悬浮布局（左右两栏圆角卡片、8px 间距、底栏胶囊、网页模式下合成的通宽底栏、页面底部留白）写在 `library.css`，两种材质共用。`list-liquid.css` / `list-acrylic.css` 只写材质：底色、模糊、边缘光、阴影。
- 液态玻璃：低模糊加 SVG 折射滤镜（见下文"液态玻璃"），`--lm-liquid: 1`。
- 亚克力：`backdrop-filter` 重模糊（面板 24px、胶囊 20px）加一层 SVG `feTurbulence` 噪点（data URI，透明度 3.5%），不用滤镜也不需要插件，`--lm-liquid: 0`。右侧大面板两种材质都不加 `backdrop-filter`，只用着色，避免整块视口模糊的开销。

## 性能

- 卡顿基本在渲染进程主线程，不在 GPU：交互时 GPU 只有 5–8%，液态玻璃的折射和模糊合计约 1%。主线程上最大的开销是整页样式重算（一次约 25–65ms）。
- 整页重算的主要来源是 Steam 自己 `sp.css` 里的 70 条 `:root:has(<根容器> > div[data-accent-color=…])` 颜色规则：根容器下每插入或移除一个子元素（悬停提示、菜单、模态框），浏览器都要重新判断它们，把 `<html>` 连同整页样式标记为失效。`root-has.js` 去掉这些选择器里的 `:root:has()` 部分（`:root [data-…]` 部分保留），把当前成立的声明放进一条优先级相同的 `:root` 规则（`:root:not(.lm-x):not([data-lm-x]):not(lm-x)`），根容器子元素的颜色属性变化或有新样式表加载时重建。实测插入一个子元素后的重算从整页降到约 1ms，颜色变量不变。只在主窗口运行：其它窗口（隐藏的菜单弹窗等）和主窗口共用一个渲染进程，每个窗口改写一次都要重建一遍这份 2.7MB 样式表的规则集；曾在所有窗口里运行时，启动后主窗口黑屏。
- 指针、滚轮这类高频事件的处理里不读样式（`getComputedStyle`）：Steam 正在重新渲染时，读一次就会当场强制整页重算。设置变量在样式表加载时和每秒读一次，事件里只用缓存值（`morph-nav.js`、`smooth-scroll.js`）。
- 主题自己的 CSS 只让整页重算变慢约 15%（2100 个元素时 28ms 对 24ms）。
- 液态玻璃的代价在 SVG 滤镜本身：`backdrop-filter` 里只要有 `url(#…)`，不论滤镜里做什么（完整折射、单次位移、一个 feOffset 或 feGaussianBlur）都走慢路径；CSS 的 `blur()` 等走快路径。被遮住的区域一变化（如菜单面板伸缩），底下带 SVG 滤镜的面板就整块重算。实测菜单变形动画（菜单盖在游戏栏上，视频壁纸）：现状约 45 fps；去掉游戏栏的折射约 93 fps；所有面板去掉折射 165 fps（满刷新率）；去掉色散只到 51 fps。菜单打开时临时去掉游戏栏折射试过，切换时边缘变化太明显，没有采用。

## 对话框

- Steam 的对话框窗口（系统信息、产品代码、关于、添加非 Steam 游戏等）`<html>` 都带 `ModalDialogPopup`，Steam 设置窗口也是其中之一。它们和设置窗口一样在 `body::before` 画模糊背景，`.DialogContent._DialogLayout` 换成半透明面板。这些窗口不在插件改写的窗口标志之列（如系统信息是 18 = `Resizable | Hidden`，没有合成位），桌面亚克力透不出来，所以底色固定为深色，亚克力模式下就是深色底。
- 主窗口里的模态框（账户切换）用同一个布局类，改为真实模糊的玻璃面板。顶边那条 1px 渐变线（`ModalPosition_TopBar`）隐藏，外层 `ModalPosition_Content` 的阴影跟着改成圆角。
- 登录窗口不是对话框窗口（`<html>` 上没有 `ModalDialogPopup`），根元素是 `LoginStaticBackground`：在它的 `::before` 上画同样的模糊背景，它和表单 `EmbeddedRoot` 上 Steam 的深色渐变去掉。
- 按钮（`DialogButton`，`Primary` 用强调色）、输入框、列表面板（系统信息、添加非 Steam 游戏）统一换成主题样式；登录界面的输入框和登录按钮是另一个模块的类，单独列出。

## 壁纸

- 主题写不了自己的文件夹，所以不装插件时，壁纸存在 IndexedDB 里（所有 Steam 窗口同源），单个文件上限 600 MB，用 BroadcastChannel 通知各窗口刷新。`wallpaper.js` 复制一个滑块行（`InlineWrapShiftsChildrenBelow`）作为模板，在"背景"后面插入壁纸卡片。
- 视频壁纸是在背景层（主窗口的外框、好友窗口的 body）最前面插一个 `<video class="lm-video-layer">`，所以 JS 里也要用到 Steam 的类名，`build.py` 同样替换 JS 里的占位符。
- Scene 用 webwallgl 渲染，只在用到时加载，只在主窗口渲染；按模糊程度降低渲染分辨率（模糊 ≥16px 时一半），30 帧。
- 其他窗口显示静态画面：主窗口渲染约 2.5 秒后，从画布截一帧（webwallgl 的画布保留绘制缓冲，可以直接复制）存进 IndexedDB 的 `frame`（换壁纸时清空）并广播；截到之前用预览图的第一帧，所以 GIF 预览不会在背景里循环。动图只在主窗口里动。
- Steam 界面盖在画布上，画布收不到鼠标，所以主窗口的鼠标移动每帧转发一次给它；设置关闭时把指针放回中心；点击属于界面，不转发。
- 挂载过程中窗口可能从隐藏变为可见，所以挂载完成时如果窗口已经可见，要主动恢复播放。
- webwallgl 补丁（维护在 `Fisnetia/webwallgl` 的 `lumina` 分支，同步上游时先 `git rebase upstream/main` 再 `pnpm run build:lib`，把 `dist/lib/` 下的 `webwallgl.global.min.js`、`package.json`、`LICENSE` 拷回 `src/vendor/webwallgl/`）：
  - 网页壁纸只有一个铺满窗口的 canvas 时，webwallgl 会改成 `position: fixed` 铺满。若这个 canvas 撑着父元素的宽度（如 flex 居中的 `body` 里的头部区域），父元素会塌成 0 宽，背景随之消失。补丁在钉住后检查父元素宽度，缩到一半以下就还原 canvas（及新增的 `html`/`body` 高度）样式（`renderer/src/web-shim.js`）。
  - 网页壁纸的帧率上限只作用于 `requestAnimationFrame`，CSS 动画和过渡仍按显示器刷新率运行（如“Time lapse”的时钟）。壁纸 iframe 与主窗口共用合成器，主窗口因此按刷新率出帧，每帧重新合成所有毛玻璃。补丁在帧率低于 60 且未暂停时暂停壁纸里运行中的 CSS 动画，在壁纸自己的帧里（没有 rAF 循环时按帧率上限）设置 `currentTime` 推进；暂停或帧率上限为 60 时交还浏览器（`renderer/src/web-shim.js`）。
  - 旧版 `genericimage` 与未定义 `VERSION` combo（或 `VERSION < 2`）的 `genericimage2` 材质在 Wallpaper Engine 中只乘 `g_Brightness` / `g_UserAlpha`，不乘图层 `color`（`g_Color4`）。补丁标记此类图层并在渲染阶段忽略 `layer.color`，避免 `color` 为 `0 0 0` 的旧场景背景变黑（`renderer/src/scene/textures.ts`、`renderer/vendor/we-scene/render/renderer.js` 等）。
- 视频、Scene、网页壁纸在窗口最小化或隐藏时暂停。实测（3D 引擎占用，8 秒平均）：静态图片 0%，Scene 约 2%，视频约 2%（视频解码不算在内）。液态玻璃开启后多几个百分点。

## 极光

- `backdrop-gl.js` 用 WebGL 片元着色器画极光：深色夜空上几条光带，光带中线随低频噪声摆动，下沿亮、向上拖出竖直光丝并淡出，颜色从下沿过渡到紫色；主光带用强调色。
- 按窗口 1/4 的分辨率渲染再放大，最多 30 帧，窗口隐藏时暂停，系统要求减少动画时只画一帧。时间取系统时钟（`Date.now()`），各窗口显示同一时刻；着色器用 highp，时间值大了也不会量化。
- 挂载位置：主窗口在外框里，登录窗口在 `LoginStaticBackground` 里，好友和对话框窗口在 `body` 里（`position: fixed`）；菜单弹窗跳过。Steam 的窗口共用一个渲染进程和它的 WebGL 上下文上限，上下文丢失时移除画布，退回样式表里的静态渐变。
- 背景一动，液态玻璃面板的 SVG 折射就要每帧重算，开销与视频壁纸相近；亚克力材质下几乎没有额外开销。

## 配套插件 lumina-extended

- 后端是 Lua：读 Steam 的 `libraryfolders.vdf` 找到所有 `steamapps/workshop/content/431960`（以及 Wallpaper Engine 的 `projects/myprojects`），提供 `Status`、`List`、`SetStill`、`Still`、`PatchAcrylic`。`List` 按目录缓存解析过的 `project.json`，新增的目录在下次列出时解析。主题通过 `Millennium.callServerMethod` 调用（主窗口里它在 `window.opener`，也就是 SharedJSContext 上）。
- 文件由后端用 Windows API 隐藏启动的 `backend/server.ps1`（PowerShell `HttpListener`）提供，第一次调用 `Status` 时才启动（只有 WE 壁纸库用得到），没有壁纸库就不启动：只监听 `localhost`，网址必须带 128 位随机令牌，只允许访问壁纸库目录内的文件，支持 Range；插件进程退出时它也退出。
- 商店、社区是另一个网站，读不到客户端的 IndexedDB。主窗口每次换背景静态图时，通过 `SetStill` 把 base64 的 JPEG 交给插件，存在内存里；网页调用 `Still({ have })` 取图（版本没变时不重发数据），以 data URL 作为模糊加深的背景（至少 12px，只在壁纸模式下）。文件服务的令牌不会出现在网页里。旧版插件没有 `Still`，网页退回读 `Status().still`。

### 桌面亚克力

"背景"选"亚克力"时，Steam 窗口透出桌面，由 Windows DWM 模糊。原先依赖 dwmx 插件，现在由 `lumina-extended` 提供：

- 窗口要能透明：插件前端包住 `window.open`，亚克力背景下把 `createflags` 为 4114（对话框类，带 `ApplyBrowserScaleToDimensions`）或 2（隐藏弹窗）的窗口改成 274（`Composited | Resizable | Hidden`）；主窗口原生就是 274。是否亚克力由后端记录（`PatchAcrylic` 收到的开关），前端每 2 秒用 `AcrylicState` 取一次，`window.open` 里同步判断。其它背景下窗口保持原样，免去不必要的合成。
- 后端 `PatchAcrylic`：用 `FindWindowExW` 按类名 `SDL_app`（Steam 的 CEF 顶层窗口）遍历，进程号属于 `steamwebhelper.exe` 的才处理（进程号缓存，遇到没见过的进程号才拍一次 ToolHelp 快照），再排除工具窗口、不激活窗口和没有标题栏 / 可调边框的窗口（菜单等弹窗），调用 `SetWindowCompositionAttribute(WCA_ACCENT_POLICY)`。轻模糊用 `ACCENT_ENABLE_BLURBEHIND`（flags 0），强模糊用 `ACCENT_ENABLE_ACRYLICBLURBEHIND`（flags 2，颜色需要非零透明度，Windows 11 上透明度为 0 时不生效）。同时设暗色、圆角，并把 `DWMWA_SYSTEMBACKDROP_TYPE` 设为无。同时关掉窗口的最小化 / 还原动画（`DWMWA_TRANSITIONS_FORCEDISABLED`）：DWM 播放这两种动画用的是窗口快照，不带强调模糊，透明的页面会让桌面清晰地透出来；取消亚克力时恢复动画。已处理的窗口按句柄、参数和可见性记下，重复调用跳过：隐藏窗口处理一次，显示后的下一次调用再处理一次。单次调用约 2ms，传入开关和模式时不读配置，不到 1ms。
- 实测（Windows 11 26300，主窗口）：只调 SWCA 就能透出桌面，暗色、`DWMSBT_NONE`、`DwmExtendFrameIntoClientArea(0)` 加不加、先后顺序都不影响画面；不调 SWCA 时是黑底。
- 参数 `{ enabled, mode }`，缺省时读 Millennium 的 `config.json`（当前主题为 lumina 时的 `Backdrop` 和 `Desktop blur`）。传入的值优先：切换设置后 Millennium 写配置可能晚于样式表重载。
- 调用时机：插件前端加载后 0.5 / 2 / 5 秒各一次；新开窗口后 300ms 和 1500ms 各一次，连续打开的窗口合并计时（新窗口要等显示后才能处理）；主窗口 `wallpaper.js` 在背景模式或 `--lm-acrylic-mode` 变化时调用；设置窗口里改"桌面模糊"下拉时立即调用。离开亚克力背景时还原所有处理过的窗口，插件卸载时也会还原。
- 主题这边：`backdrop-acrylic.css` 把 `--lm-base-bg` 设为透明，主窗口外框、好友窗口、设置窗口的底色和背景层都去掉。

## 标题栏导航位置

- 导航胶囊 `SuperNavBar` 在 `TopBar` 里，URL 栏在下面的 `BrowserWrapper` 里，自成一行。`ContentFrame` 是 `overflow: hidden`，URL 栏移不到上面去。
- 靠左 / 靠右（`html.lm-nav-row`）：第二行借用下面那一行，网页上是 URL 栏那一行，库等页面是 `LocalContentContainer` 顶部的占位 `URLBarReplacement`（原本 12px，加高到胶囊高度）。导航胶囊绝对定位到这一行的一端（`z-index` 高于后面的 `ContentFrame`，否则点不到），URL 栏靠另一端，最大宽度扣掉胶囊宽度 `--lm-nav-w`。
- URL 栏固定为胶囊高度（32px）；Extendium 的扩展按钮 31px，其中 7px 是透明内边距，裁掉 1px 看不出来。
- URL 栏常驻（`url-always.css`）：库等页面上网页视图并没有卸载，只是 `BrowserWrapper` 带内联 `display: none`，里面的原生 URL 栏还在，地址是一个内部追踪页 `data:text/html,…<!--tracking:<id>:/library/home-->`。常驻时把这个 `BrowserWrapper` 显示出来，只留 URL 栏（`order: -1` 放到库内容上面，`height: auto` 去掉 Steam 给的满高，网页视图和刷新按钮隐藏），并隐藏库的占位行 `URLBarReplacement`。`url-bar.js` 在绘制前把追踪地址改写成 `steam://` 加路径（它的 MutationObserver 建在宽度动画之前，先改写再量宽度）；点击地址时 Steam 照常复制并弹出"已复制！"，随后把剪贴板换成 `steam://` 路径。
- URL 栏末尾的笔按钮（`url-bar.js`）：点了把地址换成输入框，回车跳转，Esc 或失焦取消。网页地址用 `MainWindowInstance.m_Navigator.SteamWeb(url)` 在主窗口的网页视图里打开（没写协议时补 `https://`）；`steam://` 加库、下载、控制台等路由的路径走 `SteamUIStore.Navigate(路径)`；其它 `steam://` 链接交给 `SteamClient.URL.ExecuteSteamURL`。输入框的按键不往上冒泡，免得触发 Steam 的快捷键；按钮的 mousedown 取消默认行为，点它关闭时输入框不会先失焦。

## 菜单

- 下拉菜单、托盘菜单都是单独的透明小窗口。`ContextMenuPopup` 是这个窗口 `<html>` 上的类，不能给它或外层容器涂底色，否则整个方形窗口都会被涂实，圆角后面露出方角。只给 `.contextMenu` 这一层上色。独立窗口模糊不到背后，所以底色接近不透明。
- Steam 会复用菜单窗口和里面的元素，普通 CSS 动画只播第一次。每次打开时 Steam 给 `.contextMenu` 加上 `ready` 类，动画绑在它上面。
- 收回动画纯 CSS 做不了：去掉 `ready` 后约 30ms，Steam 就调用弹窗的 `SteamClient.Window.HideWindow`。`menu-anim.js` 包住这个调用：先加 `lm-closing` 播收回动画，等 `--lm-menu-close` 的时长过去再隐藏；途中再次打开就取消隐藏。"再次打开"要看 `ready` 是否在收回途中被重新加上，不能看 `ready` 和 `lm-closing` 是否同时存在：Steam 预创建隐藏菜单时，会对还带着 `ready` 的菜单调用 `HideWindow`，按后者判断会取消隐藏，窗口就留在屏幕上（默认位置在右下角）关不掉。
- 画在主窗口内部的菜单（库的筛选、游戏右键菜单）关闭时节点直接被删。`menu-anim.js` 在删除的那一刻（绘制之前）原位放回一个副本播收回动画。阴影很深，裁剪范围要比菜单框多出 60px。
- 菜单窗口在 Steam 启动时预先建好。第一次打开时，Chromium 偶尔只算出了动画样式却没启动动画，`menu-anim.js` 在显示后的第一帧检查并重新触发。
- Steam 测量弹出菜单尺寸的时机不固定，热重载 CSS 后窗口可能还是旧尺寸；改了菜单尺寸要重启 Steam 再看。

### 变形菜单（morph-nav.js）

用一个共用的玻璃面板替代 Steam 的导航弹窗，打开时选择绘制位置：

- Steam 自绘的页面（库、设置等）：面板是主窗口里的元素，用 `backdrop-filter` 真实模糊。
- 网页视图页面（商店、社区，判断依据是面板区域下有可见的 `.BrowserWrapper`）：网页视图盖在主窗口之上，所以面板画在 Store 导航弹窗里，用 `SteamClient.Window.MoveTo/ResizeTo` 移到导航栏下方，用接近不透明的底色。这个弹窗是真实窗口，显示着就会截走鼠标（即使内容透明），所以下一次打开改用主窗口面板时立即隐藏它，不等淡出。

导航项的悬停在 window 捕获阶段拦下（包括 relatedTarget 指向导航项的 mouseout），原生弹窗不会打开；菜单项从 SharedJSContext 的 `g_PopupManager` 里对应的隐藏弹窗读出，点击时转发给原生菜单项，由 Steam 完成跳转；读不到时退回原生弹窗。万一原生弹窗仍被打开（导航项上带 `MenuOpen`），鼠标移到别处时补发一个 mouseout 让 Steam 关掉它。位置和尺寸由一个 rAF 补间驱动，变量用 `--lm-m*`（`--x` / `--y` 在 Steam 里不生效）。

弹出菜单的方向：Steam 把锚点（鼠标或托盘图标的位置）放在菜单组件的 props 里（`clientY`），窗口底边贴着锚点就是向上展开（托盘菜单、靠近屏幕底部被翻到上方的菜单），`menu-anim.js` 给它加 `.lm-up`，展开、菜单项和关闭动画都改为从底边开始。Steam 没有给出方向的类名，`bPreferPopTop` 只是偏好。

Millennium 在 Steam 菜单里的两项（Millennium、Millennium Library Manager）是它的补丁在菜单渲染时插入的；Steam 若在补丁就位前预渲染了菜单，原生菜单又从不打开，这两项就一直不出现。菜单里没有时，`morph-nav.js` 在 Exit 前补上，点击分别调用 `SteamUIStore.Navigate("/millennium/settings")` 和 `steam://millennium/sidebar`，与 Millennium 自己的处理一致。

同一个面板也接管了标题栏菜单（Steam、视图、好友、游戏、帮助）和账户菜单，这些是点击打开：标题栏菜单打开后划过相邻菜单名会切换；点面板外、Esc 或窗口失焦时关闭。打开期间窗口的拖动区域临时失效，否则在标题栏空白处按下鼠标会被系统当成拖动窗口，网页收不到。Add a Game 的菜单是 Steam 每次点击时临时生成的，接管要等它生成才能读到内容，比原生慢一拍，所以保留原生菜单。这个菜单每次都新建一个标题为 "Menu" 的弹窗，左上角在鼠标处，主窗口拿回焦点（早于 mousedown）时关闭，随后的 click 又会把它打开。所以按下时弹窗仍可见，或主窗口从它那里拿回焦点不到 400ms，按钮上的这次按下整组拦下（`menu-anim.js`）。判断要看弹窗窗口本身：按下时菜单 DOM 已被清空。弹窗盖住的那部分按钮，点击直接进弹窗，由 Steam 自己处理。

## 液态玻璃（liquid-glass.js）

- 折射是 SVG `feDisplacementMap`，作为 `backdrop-filter: url(#id)` 使用，位移图按面板尺寸和圆角用 canvas 生成：边缘一圈（折射带）里的像素从更靠内的位置取样，越靠边越强。
- 位移必须小于折射带宽度的一半左右（平方衰减时边缘位移 ≤ 0.45 × 宽度），否则取样位置不再单调，画面会在折射带里对折，出现一条接缝。往外取样不可行：`backdrop-filter` 取不到元素外的画面，只会拉长边缘像素。
- 色散：红、绿、蓝三个通道分别位移（红色用满强度，绿、蓝各减 14%），再相加合成。相加时各通道的透明度设为 1，合成后再乘上红色那一份的透明度；如果带着各自的透明度相加，半透明背景（桌面亚克力）上透明度会变成三倍、颜色变成三分之一，面板发黑。背景已经模糊，单靠色散几乎看不出彩边，所以位移图的 B 通道另画一条贴边 4px 的细带，在带内把色散后的画面提高饱和度和亮度、略加蓝色，彩边的颜色仍取自背后的内容。
- 底栏（布局在 `library.css`，两种材质共用）：`BottomBarContainer` 绝对定位贴底，三个按钮各是一个胶囊，液态玻璃下各有一个滤镜，页面内容和左侧游戏栏都延伸到胶囊下面滚动；库首页和游戏详情页的滚动容器、游戏列表的 `innerScrollContainer` 加了底部留白（react-virtualized 不会把多出的滚动距离拉回去）。商店、社区是盖在主窗口上的网页视图，主窗口画不到它们上面，所以 `BrowserWrapper` 可见时内容区仍停在胶囊上方。`BrowserWrapper` 在库页也挂在 DOM 里，只是带内联 `display: none`，判断时要排除。
- 面板尺寸变化时，先在 ResizeObserver 回调里把现有位移图拉伸到新尺寸（只改几个属性），尺寸稳定 120ms 后再按新尺寸重画。每帧重画并解码位移图会掉帧：菜单变形时实测平均帧耗时 21～25ms，拉伸只要 14～18ms，接近只有模糊时的水平。另有每秒一次的检查，补上窗口隐藏期间错过的尺寸变化。
- 每秒的检查只读一次样式变量（开关、折射强度、圆角），只负责发现新挂载的元素和设置变化；已挂载面板的尺寸变化交给 ResizeObserver，窗口重新可见或样式表重新加载时整体重建一次。

## 库

- 游戏列表是 react-virtualized 虚拟列表：每行绝对定位，只渲染看得到的部分，行会复用。展开分类时 `library-anim.js` 监听分类标题去掉 `SingleLine` 类的那一刻，给下面的行加 `lm-row-in`。
- 折叠分两段：Steam 响应折叠图标上的 `click`，脚本先拦下点击让游戏淡出，再重放点击；折叠后下面的行从原位置（`--lm-shift`）滑上来。
- 双击：原生 Steam 双击图标会触发 click、click、dblclick，切换三次。主题只吞掉图标上的 `dblclick`；不能按点击计数（`detail` ≥ 2）去吞，鼠标不动时计数会一直累加。
- 平滑滚动：Steam 的鼠标滚轮一格直接跳 100px，`smooth-scroll.js` 接管游戏列表的滚轮，每帧把 `scrollTop` 往目标推一段；用 `wheelDelta` 是否为 120 的倍数区分滚轮和触控板。连续滚动时主线程耗时约为原生的 2 倍多（几乎都是 Steam 的样式重算），但掉帧更少。 阻塞式（非 passive）的滚轮监听挂在游戏列表元素上，而不是整个文档，其它地方的滚动不用等主线程；列表元素由文档上的 passive `mouseover` / `wheel` 监听在指针到达时找到并绑定（列表重建后第一格滚轮是原生滚动）。
- 切换游戏、打开分类页时，Steam 会在路由变化后的一帧或更久才渲染完，所以先把页面藏起来（`lm-page-wait`），等内容变化后连续两帧按时再播放进场动画。
