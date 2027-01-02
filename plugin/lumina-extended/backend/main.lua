--[[
  lumina-extended: companion plugin for the Lumina theme.
  - Lists the Wallpaper Engine library and serves its files through server.ps1,
    started on the first Status() call (only the library needs it)
  - Shares a backdrop still and average luminance for Store / Community web pages
  - Applies Windows DWM desktop acrylic to Steam windows in Acrylic backdrop mode

  Status({ retry? }) -> { base, hasLibrary, version, roots, serverAlive } | { starting, ... } | { error, ... }
  List({ refresh? }) -> [ { id, title, type, file, preview, tags, contentrating, workshopid } ]
  OpenFolder({ id }) -> { ok } | { error }
  SetStill({ data, luma? }) -> { ok }
  Still({ have? }) -> { version, luma?, data? }
  PatchAcrylic({ enabled?, mode?, color?, flags?, inspect? }) -> { ok, enabled, patched, mode }
  AcrylicState() -> { enabled, version, hasLibrary, rootCount, serverAlive }
]]

local logger = require("logger")
local millennium = require("millennium")
local json = require("json")
local ffi = require("ffi")

ffi.cdef [[
typedef struct {
    uint32_t cb; void *lpReserved; void *lpDesktop; void *lpTitle;
    uint32_t dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
    uint16_t wShowWindow, cbReserved2; void *lpReserved2;
    void *hStdInput, *hStdOutput, *hStdError;
} LMWE_STARTUPINFOW;
typedef struct { void *hProcess, *hThread; uint32_t dwProcessId, dwThreadId; } LMWE_PROCESS_INFORMATION;
typedef struct {
    uint32_t dwSize;
    uint32_t cntUsage;
    uint32_t th32ProcessID;
    uintptr_t th32DefaultHeapID;
    uint32_t th32ModuleID;
    uint32_t cntThreads;
    uint32_t th32ParentProcessID;
    int32_t pcPriClassBase;
    uint32_t dwFlags;
    uint16_t szExeFile[260];
} LMWE_PROCESSENTRY32W;
typedef struct {
    int32_t nAccentState;
    int32_t nFlags;
    uint32_t nColor;
    int32_t nAnimationId;
} LMWE_ACCENTPOLICY;
typedef struct {
    int32_t nAttribute;
    void *pData;
    size_t ulDataSize;
} LMWE_WINDOWCOMPOSITIONATTRIBDATA;

typedef struct {
    int32_t cxLeftWidth;
    int32_t cxRightWidth;
    int32_t cyTopHeight;
    int32_t cyBottomHeight;
} LMWE_MARGINS;

int CreateProcessW(const uint16_t *app, uint16_t *cmd, void *pa, void *ta, int inherit, uint32_t flags,
                   void *env, const uint16_t *cwd, LMWE_STARTUPINFOW *si, LMWE_PROCESS_INFORMATION *pi);
int MultiByteToWideChar(uint32_t cp, uint32_t flags, const char *s, int n, uint16_t *w, int wn);
int WideCharToMultiByte(uint32_t cp, uint32_t flags, const uint16_t *w, int wn, char *s, int sn,
                        const char *def, int *used);
int TerminateProcess(void *h, uint32_t code);
int GetExitCodeProcess(void *h, uint32_t *code);
int CloseHandle(void *h);
int RemoveDirectoryW(const uint16_t *path);
int DeleteFileW(const uint16_t *path);
uint32_t GetFileAttributesW(const uint16_t *path);
uint32_t GetCurrentProcessId(void);
void *CreateToolhelp32Snapshot(uint32_t flags, uint32_t pid);
int Process32FirstW(void *snap, LMWE_PROCESSENTRY32W *entry);
int Process32NextW(void *snap, LMWE_PROCESSENTRY32W *entry);
void *FindWindowExW(void *parent, void *after, const uint16_t *cls, const uint16_t *title);
uint32_t GetWindowThreadProcessId(void *hwnd, uint32_t *pid);
int GetWindowTextW(void *hwnd, uint16_t *buf, int max);
int GetClassNameW(void *hwnd, uint16_t *buf, int max);
int IsWindowVisible(void *hwnd);
int32_t GetWindowLongW(void *hwnd, int index);
int SetWindowCompositionAttribute(void *hwnd, LMWE_WINDOWCOMPOSITIONATTRIBDATA *data);
int32_t DwmSetWindowAttribute(void *hwnd, uint32_t attr, const void *val, uint32_t size);
int32_t DwmExtendFrameIntoClientArea(void *hwnd, const LMWE_MARGINS *margins);
long BCryptGenRandom(void *alg, uint8_t *buf, uint32_t n, uint32_t flags);
]]
local kernel32 = ffi.load("kernel32")
local bcrypt = ffi.load("bcrypt")
local ok_u32, user32 = pcall(ffi.load, "user32")
local ok_dwm, dwmapi = pcall(ffi.load, "dwmapi")
if not ok_u32 then user32 = nil end
if not ok_dwm then dwmapi = nil end
local has_swca = user32 ~= nil and pcall(function() return user32.SetWindowCompositionAttribute end)
local has_dwma = dwmapi ~= nil and pcall(function() return dwmapi.DwmSetWindowAttribute end)
local has_dwm_ext = dwmapi ~= nil and pcall(function() return dwmapi.DwmExtendFrameIntoClientArea end)

local CREATE_NO_WINDOW = 0x08000000
local STILL_ACTIVE = 259
local TH32CS_SNAPPROCESS = 0x00000002
local INVALID_HANDLE = ffi.cast("void*", ffi.cast("intptr_t", -1))
local WCA_ACCENT_POLICY = 19
local ACCENT_DISABLED = 0
local ACCENT_ENABLE_BLURBEHIND = 3
local ACCENT_ENABLE_ACRYLICBLURBEHIND = 4
local ACCENT_FLAG_GRADIENT = 0x02   -- acrylic: use nColor as the tint
local DWMWA_TRANSITIONS_FORCEDISABLED = 3
local DWMWA_USE_IMMERSIVE_DARK_MODE = 20
local DWMWA_WINDOW_CORNER_PREFERENCE = 33
local DWMWA_SYSTEMBACKDROP_TYPE = 38
local DWMWCP_ROUND = 2
local DWMSBT_NONE = 1
local GWL_STYLE = -16
local GWL_EXSTYLE = -20
local WS_THICKFRAME = 0x00040000
local WS_CAPTION = 0x00C00000
local WS_EX_TOOLWINDOW = 0x00000080
local WS_EX_NOACTIVATE = 0x08000000
local DEFAULT_ACRYLIC_ALPHA = 0x55   -- ~33%; non-zero alpha required on Win11
local DEFAULT_ACRYLIC_COLOR = 0x55221712   -- ABGR: ~33% #121722
local bit = require("bit")
local WALLPAPER_ENGINE = "431960"

-- helpers

local function wide(s)
    local n = kernel32.MultiByteToWideChar(65001, 0, s, -1, nil, 0)
    local buf = ffi.new("uint16_t[?]", n)
    kernel32.MultiByteToWideChar(65001, 0, s, -1, buf, n)
    return buf
end

local function random_hex(bytes)
    local buf = ffi.new("uint8_t[?]", bytes)
    if bcrypt.BCryptGenRandom(nil, buf, bytes, 2) ~= 0 then   -- BCRYPT_USE_SYSTEM_PREFERRED_RNG
        error("BCryptGenRandom failed")
    end
    local out = {}
    for i = 0, bytes - 1 do out[#out + 1] = string.format("%02x", buf[i]) end
    return table.concat(out)
end

local function read_file(path)
    if type(path) ~= "string" or #path == 0 then return nil end
    local f = io.open(path, "rb")
    if not f then return nil end
    local data = f:read("*a")
    f:close()
    return data
end

local function is_dir(path)
    if type(path) ~= "string" or #path == 0 then return false end
    local attr = kernel32.GetFileAttributesW(wide(path))
    return attr ~= 0xFFFFFFFF and bit.band(attr, 0x10) ~= 0
end

local function is_valid_utf8(s)
    local i, len = 1, #s
    while i <= len do
        local b1 = s:byte(i)
        if b1 < 0x80 then
            i = i + 1
        elseif b1 >= 0xC2 and b1 <= 0xDF then
            local b2 = s:byte(i + 1)
            if not b2 or b2 < 0x80 or b2 > 0xBF then return false end
            i = i + 2
        elseif b1 >= 0xE0 and b1 <= 0xEF then
            local b2, b3 = s:byte(i + 1, i + 2)
            if not b2 or not b3 or b2 < 0x80 or b2 > 0xBF or b3 < 0x80 or b3 > 0xBF then return false end
            if b1 == 0xE0 and b2 < 0xA0 then return false end
            if b1 == 0xED and b2 >= 0xA0 then return false end   -- UTF-16 surrogates
            i = i + 3
        elseif b1 >= 0xF0 and b1 <= 0xF4 then
            local b2, b3, b4 = s:byte(i + 1, i + 3)
            if not b2 or not b3 or not b4 or b2 < 0x80 or b2 > 0xBF or b3 < 0x80 or b3 > 0xBF or b4 < 0x80 or b4 > 0xBF then return false end
            if b1 == 0xF0 and b2 < 0x90 then return false end
            if b1 == 0xF4 and b2 > 0x8F then return false end
            i = i + 4
        else
            return false
        end
    end
    return true
end

local function to_valid_utf8(s)
    if type(s) ~= "string" or #s == 0 then return "" end
    if is_valid_utf8(s) then return s end
    -- Windows ANSI (CP_ACP = 0) -> UTF-16 -> UTF-8
    local wn = kernel32.MultiByteToWideChar(0, 0, s, #s, nil, 0)
    if wn > 0 then
        local wbuf = ffi.new("uint16_t[?]", wn)
        if kernel32.MultiByteToWideChar(0, 0, s, #s, wbuf, wn) > 0 then
            local un = kernel32.WideCharToMultiByte(65001, 0, wbuf, wn, nil, 0, nil, nil)
            if un > 0 then
                local ubuf = ffi.new("char[?]", un)
                if kernel32.WideCharToMultiByte(65001, 0, wbuf, wn, ubuf, un, nil, nil) > 0 then
                    local out = ffi.string(ubuf, un)
                    if is_valid_utf8(out) then return out end
                end
            end
        end
    end
    return (s:gsub("[\128-\255]", "?"))
end

local function utf8_to_ansi(s)
    if type(s) ~= "string" or #s == 0 then return "" end
    local wn = kernel32.MultiByteToWideChar(65001, 0, s, #s, nil, 0)
    if wn <= 0 then return s end
    local wbuf = ffi.new("uint16_t[?]", wn)
    if kernel32.MultiByteToWideChar(65001, 0, s, #s, wbuf, wn) <= 0 then return s end
    local an = kernel32.WideCharToMultiByte(0, 0, wbuf, wn, nil, 0, nil, nil)
    if an <= 0 then return s end
    local abuf = ffi.new("char[?]", an)
    if kernel32.WideCharToMultiByte(0, 0, wbuf, wn, abuf, an, nil, nil) <= 0 then return s end
    return ffi.string(abuf, an)
end

local function read_file_u8(path)
    return read_file(path) or read_file(utf8_to_ansi(path))
end

local function temp_dir()
    return to_valid_utf8(os.getenv("TEMP") or "C:\\Windows\\Temp")
end

local function plugin_dir()
    local src = debug.getinfo(1, "S").source:gsub("^@", "")
    return to_valid_utf8((src:gsub("[/\\][^/\\]+$", "")))   -- .../lumina-extended/backend
end

local cached_version = nil
local function plugin_version()
    if cached_version then return cached_version end
    local raw = read_file_u8(plugin_dir() .. "\\..\\plugin.json")
    if raw then
        local ok, meta = pcall(json.decode, raw)
        if ok and type(meta) == "table" and type(meta.version) == "string" then
            cached_version = meta.version
        end
    end
    return cached_version or ""
end

local function parse_hex_abgr(hex, alpha)
    if type(hex) ~= "string" then return nil end
    local r, g, b = hex:match("^#?([0-9a-fA-F][0-9a-fA-F])([0-9a-fA-F][0-9a-fA-F])([0-9a-fA-F][0-9a-fA-F])$")
    if not r then return nil end
    local a = alpha or DEFAULT_ACRYLIC_ALPHA
    return bit.bor(bit.lshift(a, 24), bit.lshift(tonumber(b, 16), 16), bit.lshift(tonumber(g, 16), 8), tonumber(r, 16))
end

-- library roots: each Steam library's workshop/431960, plus WE's myprojects

local roots = {}

local function find_roots()
    roots = {}
    local steam = to_valid_utf8(millennium.steam_path())
    local libraries = { steam }
    local vdf = read_file_u8(steam .. "\\steamapps\\libraryfolders.vdf") or ""
    for path in vdf:gmatch('"path"%s+"([^"]+)"') do
        libraries[#libraries + 1] = (path:gsub("\\\\", "\\"))
    end
    local seen = {}
    for _, lib in ipairs(libraries) do
        local key = lib:lower():gsub("[/\\]+$", "")
        if not seen[key] then
            seen[key] = true
            for _, dir in ipairs({
                lib .. "\\steamapps\\workshop\\content\\" .. WALLPAPER_ENGINE,
                lib .. "\\steamapps\\common\\wallpaper_engine\\projects\\myprojects",
            }) do
                if is_dir(dir) then roots[#roots + 1] = dir end
            end
        end
    end
    logger:info("[lumina-extended] library roots: " .. table.concat(roots, " | "))
end

-- file server for the library, started when first asked for

local still = { version = nil, data = nil, luma = nil }
local function parse_flag(args, key)
    if args == true then return true end
    if type(args) == "table" then return args[key] == true end
    if type(args) == "string" and args:sub(1, 1) == "{" then
        local ok, parsed = pcall(json.decode, args)
        if ok and type(parsed) == "table" then return parsed[key] == true end
    end
    return false
end

local server = { process = nil, port_file = nil, token = nil, base = nil, roots_key = "", tried = false, auto_retried = false }
local exit_code_buf = ffi.new("uint32_t[1]")

local function server_alive()
    if server.process == nil then return false end
    if kernel32.GetExitCodeProcess(server.process, exit_code_buf) == 0 then return false end
    return tonumber(exit_code_buf[0]) == STILL_ACTIVE
end

local function stop_server()
    if server.process ~= nil then
        kernel32.TerminateProcess(server.process, 0)
        kernel32.CloseHandle(server.process)
        server.process = nil
    end
    if server.port_file then kernel32.DeleteFileW(wide(server.port_file)) end
    server.base = nil
    server.port_file = nil
    server.token = nil
    server.roots_key = ""
    server.tried = false
end

local function start_server()
    server.tried = true
    server.base = nil
    server.roots_key = table.concat(roots, "|")
    server.token = random_hex(16)
    server.port_file = temp_dir() .. "\\lumina-extended-" .. server.token .. ".port"
    local script = plugin_dir() .. "\\server.ps1"
    local port = 47000 + (tonumber(server.token:sub(1, 4), 16) % 2000)
    local cmd = string.format(
        'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "%s" ' ..
        '-Port %d -Token %s -Roots "%s" -ParentPid %d -PortFile "%s"',
        script, port, server.token, server.roots_key, kernel32.GetCurrentProcessId(), server.port_file)
    local si = ffi.new("LMWE_STARTUPINFOW")
    si.cb = ffi.sizeof(si)
    local pi = ffi.new("LMWE_PROCESS_INFORMATION")
    if kernel32.CreateProcessW(nil, wide(cmd), nil, nil, 0, CREATE_NO_WINDOW, nil, nil, si, pi) == 0 then
        logger:error("[lumina-extended] could not start the file server")
        return
    end
    kernel32.CloseHandle(pi.hThread)
    server.process = pi.hProcess
    logger:info("[lumina-extended] file server starting (pid " .. tostring(pi.dwProcessId) .. ")")
end

-- methods

function Status(args)
    local retry = parse_flag(args, "retry")
    local refresh = parse_flag(args, "refresh")
    local alive = server_alive()
    if retry or refresh or #roots == 0 then
        pcall(find_roots)
    end
    if #roots == 0 then
        if server.process ~= nil then stop_server() end
        return json.encode({
            error = "no Wallpaper Engine library",
            hasLibrary = false,
            version = plugin_version(),
            roots = roots,
            serverAlive = false,
        })
    end
    if retry then
        stop_server()
        server.auto_retried = false
    elseif refresh and server.tried and table.concat(roots, "|") ~= server.roots_key then
        stop_server()
        server.auto_retried = false
    elseif server.tried and not alive and not server.auto_retried then
        stop_server()
        server.auto_retried = true
    end
    if not server.tried then
        local ok, err = pcall(start_server)
        if not ok then logger:error("[lumina-extended] " .. tostring(err)) end
        alive = server_alive()
    end
    if not server.base and server.port_file then
        local port = read_file_u8(server.port_file)
        port = port and tonumber(port:match("%d+"))
        if port then server.base = string.format("http://localhost:%d/%s/", port, server.token) end
    end
    if server.base and alive then
        server.auto_retried = false
        return json.encode({
            base = server.base,
            hasLibrary = true,
            version = plugin_version(),
            roots = roots,
            serverAlive = true,
        })
    end
    if not alive then
        return json.encode({
            error = "file server failed to start",
            hasLibrary = true,
            version = plugin_version(),
            roots = roots,
            serverAlive = false,
        })
    end
    return json.encode({
        starting = true,
        hasLibrary = true,
        version = plugin_version(),
        roots = roots,
        serverAlive = true,
    })
end

function SetStill(raw_data, raw_luma)
    local data, luma = raw_data, raw_luma
    if type(raw_data) == "table" then
        data, luma = raw_data.data, raw_data.luma
    elseif type(raw_data) == "string" and raw_data:sub(1, 1) == "{" then
        local ok, parsed = pcall(json.decode, raw_data)
        if ok and type(parsed) == "table" then
            data, luma = parsed.data, parsed.luma
        end
    end
    if type(data) ~= "string" or #data == 0 or #data > 8 * 1024 * 1024 then
        return json.encode({ error = "no image" })
    end
    still.data = data
    local ln = tonumber(luma)
    if ln ~= nil and ln == ln then
        still.luma = math.max(0, math.min(1, ln))
    else
        still.luma = nil
    end
    still.version = tostring(os.time()) .. random_hex(2)
    return json.encode({ ok = true })
end

function Still(args)
    local have = type(args) == "table" and args.have or args   -- the value itself when passed alone
    if not still.version or have == still.version then
        return json.encode({ version = still.version, luma = still.luma })
    end
    return json.encode({ version = still.version, luma = still.luma, data = still.data })
end

-- parsed project.json per item folder; failed reads are not cached so newly
-- downloaded items appear on the next listing
local projects = {}

local function normalize_tags(raw)
    if type(raw) ~= "table" then return {} end
    local out, seen = {}, {}
    for _, v in ipairs(raw) do
        if type(v) == "string" then
            local t = to_valid_utf8(v):match("^%s*(.-)%s*$")
            local key = t:lower()
            if #t > 0 and not seen[key] then
                seen[key] = true
                out[#out + 1] = t
                if #out >= 12 then break end
            end
        end
    end
    return out
end

local function read_project(dir, folder_name)
    local cached = projects[dir]
    if cached ~= nil then return cached end
    local raw = read_file(dir .. "\\project.json")
    if not raw or #raw == 0 then return nil end
    if raw:sub(1, 3) == "\239\187\191" then raw = raw:sub(4) end
    raw = to_valid_utf8(raw)
    local ok, p = pcall(json.decode, raw)
    if not ok or type(p) ~= "table" then return nil end
    local wid = nil
    if type(p.workshopid) == "string" or type(p.workshopid) == "number" then
        wid = to_valid_utf8(tostring(p.workshopid))
    elseif folder_name and folder_name:match("^%d+$") then
        wid = folder_name
    end
    local item = {
        title = type(p.title) == "string" and to_valid_utf8(p.title) or nil,
        type = type(p.type) == "string" and to_valid_utf8(p.type):lower() or "",
        file = type(p.file) == "string" and to_valid_utf8(p.file) or "",
        preview = type(p.preview) == "string" and to_valid_utf8(p.preview) or "",
        tags = normalize_tags(p.tags),
        contentrating = type(p.contentrating) == "string" and to_valid_utf8(p.contentrating) or "",
        workshopid = wid or "",
    }
    projects[dir] = item
    return item
end

function List(args)
    local refresh = parse_flag(args, "refresh")
    if refresh then
        pcall(find_roots)
        projects = {}
        if server.tried and table.concat(roots, "|") ~= server.roots_key then
            stop_server()
            server.auto_retried = false
        end
    end
    local fs = require("fs")
    local items, alive_dirs = {}, {}
    for ri, root in ipairs(roots) do
        local ok, entries = pcall(fs.list, utf8_to_ansi(root))
        if ok and type(entries) == "table" then
            for _, e in ipairs(entries) do
                if e.is_directory then
                    alive_dirs[e.path] = true
                    local uname = to_valid_utf8(e.name)
                    local p = read_project(e.path, uname)
                    if p then
                        items[#items + 1] = {
                            id = tostring(ri - 1) .. "/" .. uname,
                            title = (p.title and #p.title > 0) and p.title or uname,
                            type = p.type,
                            file = p.file,
                            preview = p.preview,
                            tags = p.tags,
                            contentrating = p.contentrating,
                            workshopid = p.workshopid,
                        }
                    end
                end
            end
        end
    end
    for dir in pairs(projects) do
        if not alive_dirs[dir] then projects[dir] = nil end
    end
    return json.encode(items)
end

function OpenFolder(args)
    local id = type(args) == "table" and args.id or args
    if type(id) ~= "string" then return json.encode({ error = "invalid id" }) end
    local ri_s, folder = id:match("^(%d+)/([^/\\]+)$")
    local ri = ri_s and tonumber(ri_s) or nil
    if not ri or not folder or folder == "." or folder == ".." or not roots[ri + 1] then
        return json.encode({ error = "invalid id" })
    end
    local dir = roots[ri + 1] .. "\\" .. folder
    if not is_dir(dir) then return json.encode({ error = "folder not found" }) end
    local cmd = string.format('explorer.exe "%s"', dir)
    local si = ffi.new("LMWE_STARTUPINFOW")
    si.cb = ffi.sizeof(si)
    local pi = ffi.new("LMWE_PROCESS_INFORMATION")
    if kernel32.CreateProcessW(nil, wide(cmd), nil, nil, 0, 0, nil, nil, si, pi) == 0 then
        return json.encode({ error = "failed to open folder" })
    end
    kernel32.CloseHandle(pi.hThread)
    kernel32.CloseHandle(pi.hProcess)
    return json.encode({ ok = true })
end

-- Windows DWM desktop acrylic (64-bit safe FFI, callback-free window walk)

local proc_entry = ffi.new("LMWE_PROCESSENTRY32W")
local name_buf = ffi.new("char[260]")
local wide_buf = ffi.new("uint16_t[260]")
local pid_buf = ffi.new("uint32_t[1]")
local accent_policy = ffi.new("LMWE_ACCENTPOLICY")
local comp_data = ffi.new("LMWE_WINDOWCOMPOSITIONATTRIBDATA")
comp_data.nAttribute = WCA_ACCENT_POLICY
comp_data.pData = ffi.cast("void*", accent_policy)
comp_data.ulDataSize = ffi.sizeof(accent_policy)
local corner_pref = ffi.new("int32_t[1]", DWMWCP_ROUND)
local dark_mode = ffi.new("int32_t[1]", 1)
local transitions_off = ffi.new("int32_t[1]", 1)
local backdrop_type = ffi.new("int32_t[1]", DWMSBT_NONE)
local margins_zero = ffi.new("LMWE_MARGINS", 0, 0, 0, 0)

local acrylic_active = false
local acrylic_wanted = false   -- what the theme last asked for; read by the frontend
local acrylic_mode = ""
local patched_hwnds = {}   -- hwnd string -> "<mode>:<color>:<flags>:<v|h>" last applied

local function narrow(wstr)
    local n = kernel32.WideCharToMultiByte(65001, 0, wstr, -1, name_buf, 260, nil, nil)
    return n > 0 and ffi.string(name_buf) or ""
end

local function read_acrylic_config()
    local raw = read_file_u8(to_valid_utf8(millennium.steam_path()) .. "\\millennium\\config\\config.json")
    if not raw then return false, "blur", nil end
    local ok, cfg = pcall(json.decode, raw)
    if not ok or type(cfg) ~= "table" then return false, "blur", nil end
    local themes = cfg.themes
    if type(themes) ~= "table" or themes.activeTheme ~= "lumina" then return false, "blur", nil end
    local conds = type(themes.conditions) == "table" and themes.conditions.lumina
    if type(conds) ~= "table" then return false, "blur", nil end
    local enabled = conds.Backdrop == "Acrylic"
    local mode = conds["Desktop blur"] == "Strong" and "acrylic" or "blur"
    local colors = type(themes.themeColors) == "table" and themes.themeColors.lumina
    local tint = type(colors) == "table" and parse_hex_abgr(colors["--lm-tint"], DEFAULT_ACRYLIC_ALPHA) or nil
    return enabled, mode, tint
end

-- Steam's CEF top-level windows (main, friends, chat, settings) share this class
local SDL_CLASS = wide("SDL_app")
local webhelper_pids = {}   -- pid -> true | false

local function refresh_pids()
    webhelper_pids = {}
    local snap = kernel32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    if snap == INVALID_HANDLE then return end
    pcall(function()
        proc_entry.dwSize = ffi.sizeof(proc_entry)
        local more = kernel32.Process32FirstW(snap, proc_entry)
        while more ~= 0 do
            if narrow(proc_entry.szExeFile):lower() == "steamwebhelper.exe" then
                webhelper_pids[tonumber(proc_entry.th32ProcessID)] = true
            end
            more = kernel32.Process32NextW(snap, proc_entry)
        end
    end)
    kernel32.CloseHandle(snap)
end

-- unknown pids trigger at most one process snapshot per walk
local function is_webhelper(pid, walk)
    local known = webhelper_pids[pid]
    if known ~= nil then return known end
    if not walk.refreshed then
        walk.refreshed = true
        refresh_pids()
    end
    known = webhelper_pids[pid] == true
    webhelper_pids[pid] = known
    return known
end

local function patch_hwnd(hwnd, enabled, mode, color, flags)
    local hkey = tostring(hwnd)
    if not enabled then
        if not patched_hwnds[hkey] then return false, 0 end
        if has_dwma then
            backdrop_type[0] = DWMSBT_NONE
            dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, backdrop_type, 4)
            transitions_off[0] = 0
            dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_TRANSITIONS_FORCEDISABLED, transitions_off, 4)
        end
        if has_dwm_ext then dwmapi.DwmExtendFrameIntoClientArea(hwnd, margins_zero) end
        if has_swca then
            accent_policy.nAccentState = ACCENT_DISABLED
            accent_policy.nFlags = 0
            accent_policy.nColor = 0
            accent_policy.nAnimationId = 0
            user32.SetWindowCompositionAttribute(hwnd, comp_data)
        end
        patched_hwnds[hkey] = nil
        return true, 0
    end

    -- a hidden window is patched once, then again once it is shown
    local eff_color = mode == "blur" and 0 or (color or DEFAULT_ACRYLIC_COLOR)
    local vis = user32.IsWindowVisible(hwnd) ~= 0
    local skey = string.format("%s:%s:%s:%s", mode, tostring(eff_color), tostring(flags or ""), vis and "v" or "h")
    if patched_hwnds[hkey] == skey then
        return true, 0
    end

    if has_dwma then
        dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, dark_mode, 4)
        dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, corner_pref, 4)
        backdrop_type[0] = DWMSBT_NONE
        dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, backdrop_type, 4)
        -- DWM animates minimize and restore from a snapshot without the blur,
        -- so the transparent window would show the desktop unblurred
        transitions_off[0] = 1
        dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_TRANSITIONS_FORCEDISABLED, transitions_off, 4)
    end
    if has_dwm_ext then
        dwmapi.DwmExtendFrameIntoClientArea(hwnd, margins_zero)
    end
    if not has_swca then return false, -1 end
    accent_policy.nAccentState = mode == "blur" and ACCENT_ENABLE_BLURBEHIND or ACCENT_ENABLE_ACRYLICBLURBEHIND
    accent_policy.nFlags = flags or (mode == "blur" and 0 or ACCENT_FLAG_GRADIENT)
    accent_policy.nColor = eff_color
    accent_policy.nAnimationId = 0
    local ok = user32.SetWindowCompositionAttribute(hwnd, comp_data) ~= 0
    if ok then patched_hwnds[hkey] = skey end
    return ok, ok and 0 or -1
end

local function is_app_window(hwnd)
    local style = user32.GetWindowLongW(hwnd, GWL_STYLE)
    local ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
    if bit.band(ex, WS_EX_TOOLWINDOW) ~= 0 or bit.band(ex, WS_EX_NOACTIVATE) ~= 0 then
        return false
    end
    return bit.band(style, WS_THICKFRAME) ~= 0 or bit.band(style, WS_CAPTION) ~= 0
end

local function apply_acrylic(enabled, opts)
    if not user32 then return 0, nil, "user32 unavailable" end
    local walk = {}
    local mode = (opts and opts.mode) or "blur"
    local color = opts and opts.color or nil
    local flags = opts and opts.flags or nil
    local inspect = opts and opts.inspect or false
    local info = inspect and {} or nil
    local patched = 0
    local seen_hwnds = {}
    local hwnd = user32.FindWindowExW(nil, nil, SDL_CLASS, nil)
    local guard = 0
    while hwnd ~= nil and guard < 4096 do
        guard = guard + 1
        user32.GetWindowThreadProcessId(hwnd, pid_buf)
        if is_webhelper(tonumber(pid_buf[0]), walk) and (not enabled or is_app_window(hwnd)) then
            seen_hwnds[tostring(hwnd)] = true
            local ok, hr = patch_hwnd(hwnd, enabled, mode, color, flags)
            if ok then patched = patched + 1 end
            if inspect and user32.IsWindowVisible(hwnd) ~= 0 then
                local tn = user32.GetWindowTextW(hwnd, wide_buf, 260)
                local title = tn > 0 and narrow(wide_buf) or ""
                local cn = user32.GetClassNameW(hwnd, wide_buf, 260)
                local cls = cn > 0 and narrow(wide_buf) or ""
                info[#info + 1] = {
                    pid = tonumber(pid_buf[0]),
                    title = title,
                    cls = cls,
                    style = user32.GetWindowLongW(hwnd, GWL_STYLE),
                    ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE),
                    ok = ok,
                    hr = hr,
                }
            end
        end
        hwnd = user32.FindWindowExW(nil, hwnd, SDL_CLASS, nil)
    end
    local prev = acrylic_active
    local prev_mode = acrylic_mode
    if not enabled then
        patched_hwnds = {}
    else
        for hkey in pairs(patched_hwnds) do
            if not seen_hwnds[hkey] then patched_hwnds[hkey] = nil end
        end
    end
    acrylic_active = enabled and patched > 0
    acrylic_mode = acrylic_active and mode or ""
    if acrylic_active ~= prev or acrylic_mode ~= prev_mode then
        logger:info(string.format("[lumina-extended] desktop acrylic %s (%d windows, mode=%s)",
            acrylic_active and "enabled" or "disabled", patched, mode))
    end
    return patched, info, nil
end

function PatchAcrylic(spec)
    if type(spec) == "table" and type(spec.spec) == "string" then spec = spec.spec end
    local opts = {}
    if type(spec) == "string" and #spec > 0 then
        local ok, parsed = pcall(json.decode, spec)
        if ok and type(parsed) == "table" then opts = parsed end
    elseif type(spec) == "table" then
        opts = spec
    elseif type(spec) == "boolean" then
        opts.enabled = spec
    end
    -- passed values take precedence over config.json
    local enabled, mode, color = opts.enabled, opts.mode, opts.color
    if type(color) == "string" then
        color = parse_hex_abgr(color, DEFAULT_ACRYLIC_ALPHA)
    elseif type(color) ~= "number" then
        color = nil
    end
    if type(enabled) ~= "boolean" or type(mode) ~= "string" or color == nil then
        local cfg_enabled, cfg_mode, cfg_color = read_acrylic_config()
        if type(enabled) ~= "boolean" then enabled = cfg_enabled end
        if type(mode) ~= "string" then mode = cfg_mode end
        if color == nil then color = cfg_color end
    end
    opts.mode = mode
    opts.color = color
    acrylic_wanted = enabled
    if not enabled and not acrylic_active and not opts.inspect then
        return json.encode({ ok = true, enabled = false, patched = 0 })
    end
    local patched, info, err = apply_acrylic(enabled, opts)
    if err then
        return json.encode({ ok = false, enabled = enabled, error = err })
    end
    local out = { ok = true, enabled = enabled, patched = patched, mode = opts.mode }
    if info then out.windows = info end
    return json.encode(out)
end

function AcrylicState()
    return json.encode({
        enabled = acrylic_wanted,
        version = plugin_version(),
        hasLibrary = #roots > 0,
        rootCount = #roots,
        serverAlive = server_alive(),
    })
end

-- lifecycle

-- the folder that held the backdrop still before 1.2.0
local function remove_old_share()
    local dir = temp_dir() .. "\\lumina-extended-share"
    kernel32.DeleteFileW(wide(dir .. "\\still.jpg"))
    kernel32.DeleteFileW(wide(dir .. "\\still.tmp"))
    kernel32.RemoveDirectoryW(wide(dir))   -- only when empty
end

local function on_load()
    pcall(remove_old_share)
    local ok, err = pcall(find_roots)
    if not ok then logger:error("[lumina-extended] " .. tostring(err)) end
    millennium.ready()
end

local function on_unload()
    if acrylic_active then pcall(apply_acrylic, false) end
    stop_server()
end

return { on_load = on_load, on_unload = on_unload, on_frontend_loaded = function() end }
