# Lumina · 流光

基于 [Millennium](https://steambrew.app) 的 Steam 桌面客户端主题，提供液态玻璃与亚克力两种界面材质，背景支持极光、图片、视频及 Wallpaper Engine 壁纸。重新设计了游戏库、导航菜单与好友列表。

[English](README.md)

## 安装

**Millennium 主题库（推荐）：** 直接在 Millennium 主题库中安装 Lumina，然后在 Millennium 设置的“主题”中选择它，后续更新由 Millennium 推送。

**一键安装 / 更新（Windows）：**

- 在 PowerShell 中执行一行命令：

```powershell
irm https://raw.githubusercontent.com/Fisnetia/Lumina-Steam-Theme/main/install.ps1 | iex
```

- 或直接从 [最新脚本 Release](https://github.com/Fisnetia/Lumina-Steam-Theme/releases/latest) 下载 **`install.bat`** 双击运行（目录权限不足时会自动请求 UAC 提权）。

脚本会自动定位 Steam 目录，从 [Fisnetia/lumina](https://github.com/Fisnetia/lumina) 按需安装或更新 Millennium、Lumina 主题与 `Lumina Extended` 插件（支持自动探测本机代理与镜像源，使用第三方镜像前会先征得确认），备份 `config.json` 并启用主题与插件后重启 Steam。

**手动安装：** 安装 Millennium 后，从 [Fisnetia/lumina Releases](https://github.com/Fisnetia/lumina/releases) 获取主题放到 `Steam\millennium\themes\lumina`；可选插件 `lumina-extended` 在同仓库的 `plugin-v*` Release 独立下载，解压到 `Steam\millennium\plugins`。

## 设置项

**背景**

- **背景**：玻璃后面的内容。*极光*（默认）是代码绘制、跟随强调色的动态极光；*壁纸*可用图片、视频或 Wallpaper Engine 的 Scene；*桌面亚克力*是 Windows 系统桌面模糊，需要启用配套插件 Lumina Extended。
- **壁纸**：选择图片或视频，或从 Wallpaper Engine 壁纸库中挑选。Scene 在 Steam 里实时渲染，其他窗口显示它的静态画面。
- **模糊**：背景的模糊程度（默认 0 px）。
- **壁纸鼠标响应**：Wallpaper Engine 的 Scene 跟随鼠标（视差、光标特效）。
- **帧率**：Scene 与网页壁纸的帧率上限（10–60），越低越省电。
- **桌面模糊**（仅桌面亚克力背景）：*轻模糊*（默认）采用更轻的系统模糊，保留更多桌面轮廓；*强模糊*为更重的磨砂亚克力。

**界面**

- **玻璃材质**：*液态玻璃*（默认）在边缘折射背后画面并带彩色色散（库左右面板采用 WebGL 加速）；*亚克力*为磨砂模糊，带细微噪点。两种材质共用悬浮圆角卡片、顶栏胶囊与悬浮底栏布局。
- **液态玻璃不透明度**、**折射强度**（仅液态玻璃）：悬浮玻璃的着色深浅（默认 30%），以及背景从边缘向内弯折的范围（默认 55%）。
- **模糊**（仅亚克力）：面板和菜单对背后内容的模糊程度（默认 2px），胶囊略轻。
- **不透明度**：面板的深浅，数值越低越通透。
- **圆角**：面板、按钮和菜单的圆角大小。
- **导航位置**：商店、库、社区胶囊的位置。*居中*在标题栏里（窗口太窄时换到第二行）；*第二行靠左*、*第二行靠右*放在第二行，网页上 URL 栏在同一行的另一端。
- **URL 栏**：*常驻*（默认）在库等 Steam 页面也保留 Steam 的 URL 栏，显示页面路径（如 `steam://library/home`，点击即复制），切换页面时布局不跳动；*仅网页*只在商店、社区等网页上显示。
  URL 栏末尾有一个笔按钮，点了可以直接编辑地址：输入网址或 `steam://` 链接后回车跳转。
- **强调色**、**玻璃着色**：选中项的颜色和面板的底色。

**动效**

- **菜单动画**：*级联*使菜单逐项展开、分类逐行展开；*淡入*为淡入效果；*关闭*则不播放动画。
- **导航菜单**：*变形*由一个面板在商店、库、社区、个人资料之间滑动切换，标题栏菜单和账户菜单同样使用；*原生*保留 Steam 自带的弹窗。
- **平滑滚动**：游戏列表和右侧库页面的鼠标滚轮平滑。

可选插件 **Lumina Extended** 提供以下功能：

- **直连 Wallpaper Engine 壁纸库**：原地读取壁纸，免复制文件、免每次重选文件夹（支持网页壁纸），并支持刷新壁纸库与快捷打开所在文件夹。
- **商店 / 社区背景**：在网页视图后显示当前壁纸，并根据壁纸亮度自动调节遮罩深浅以保证文字可读。
- **Windows 桌面亚克力**：启用系统 DWM 模糊 / 亚克力（无需再安装 dwmx 插件），*强模糊*模式下底色跟随主题的玻璃着色。
- **状态与恢复**：在壁纸设置卡显示插件版本与壁纸库状态，文件服务异常停止时支持自动恢复与重试。

在 Millennium 设置的“插件”中启用。

---

与 Valve、Steam、Wallpaper Engine 无关联。默认壁纸为第三方插画 by [蝶天希](https://www.pixiv.net/users/13526406)。Scene 由 [webwallgl](https://github.com/oneincase/webwallgl)（MIT）渲染。
