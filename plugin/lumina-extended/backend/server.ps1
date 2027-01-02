<#
  lumina-extended file server, started hidden by main.lua.
  GET http://localhost:<port>/<token>/<root index>/<path>
  Token required; paths must stay inside the roots; Range supported (open
  ranges answered in 32 MB chunks); CORS open; exits with its parent process.
#>
param(
    [int]$Port,
    [string]$Token,
    [string]$Roots,
    [int]$ParentPid,
    [string]$PortFile
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Web.Extensions

# port files of earlier servers: skip files written within 10s to avoid racing another startup
try {
    $cutoff = (Get-Date).ToUniversalTime().AddSeconds(-10)
    Get-ChildItem -LiteralPath ([IO.Path]::GetDirectoryName($PortFile)) -Filter 'lumina-extended-*.port' -File -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -ne $PortFile -and $_.LastWriteTimeUtc -lt $cutoff } |
        Remove-Item -Force -ErrorAction SilentlyContinue
} catch { }

$rootList = @($Roots -split '\|' | Where-Object { $_ } | ForEach-Object { [IO.Path]::GetFullPath($_).TrimEnd('\') + '\' })
$listCache = [System.Collections.Concurrent.ConcurrentDictionary[string, object]]::new([System.StringComparer]::OrdinalIgnoreCase)

$mime = @{
    '.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8'
    '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
    '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
    '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.gif' = 'image/gif'
    '.webp' = 'image/webp'; '.svg' = 'image/svg+xml'; '.bmp' = 'image/bmp'; '.ico' = 'image/x-icon'
    '.mp4' = 'video/mp4'; '.webm' = 'video/webm'; '.m4v' = 'video/mp4'; '.mov' = 'video/quicktime'
    '.mp3' = 'audio/mpeg'; '.ogg' = 'audio/ogg'; '.wav' = 'audio/wav'; '.m4a' = 'audio/mp4'
    '.woff' = 'font/woff'; '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'; '.otf' = 'font/otf'
    '.wasm' = 'application/wasm'; '.txt' = 'text/plain; charset=utf-8'
}

$listener = $null
for ($p = $Port; $p -lt $Port + 50; $p++) {
    try {
        $l = [System.Net.HttpListener]::new()
        $l.Prefixes.Add("http://localhost:$p/")
        $l.Start()
        $listener = $l
        break
    } catch { }
}
if (-not $listener) { exit 1 }
Set-Content -LiteralPath $PortFile -Value $p -Encoding ascii

$handler = {
    param($ctx, $token, $rootList, $mime, $listCache)
    $req = $ctx.Request
    $res = $ctx.Response
    $CHUNK = 32MB
    try {
        $res.AddHeader('Access-Control-Allow-Origin', '*')
        $res.AddHeader('Access-Control-Allow-Headers', 'Range')
        $res.AddHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges')
        if ($req.HttpMethod -eq 'OPTIONS') { $res.StatusCode = 204; return }
        if ($req.HttpMethod -ne 'GET' -and $req.HttpMethod -ne 'HEAD') { $res.StatusCode = 405; return }

        # /<token>/_list[?refresh=1] or /<token>/<root>/<path...>
        $parts = $req.Url.AbsolutePath.TrimStart('/').Split('/')
        if ($parts.Length -lt 2 -or $parts[0] -ne $token) { $res.StatusCode = 404; return }

        if ($parts.Length -eq 2 -and $parts[1] -eq '_list') {
            if ($req.QueryString['refresh'] -eq '1') { $listCache.Clear() }
            $utf8Strict = [System.Text.UTF8Encoding]::new($false, $true)
            $ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
            $ser.MaxJsonLength = [int]::MaxValue
            $items = New-Object System.Collections.Generic.List[object]
            $alive = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
            for ($ri = 0; $ri -lt $rootList.Count; $ri++) {
                $root = $rootList[$ri]
                if (-not [IO.Directory]::Exists($root)) { continue }
                $dirs = $null
                try { $dirs = [IO.Directory]::EnumerateDirectories($root) } catch { continue }
                foreach ($dir in $dirs) {
                    [void]$alive.Add($dir)
                    $name = [IO.Path]::GetFileName($dir)
                    $cached = $null
                    if (-not $listCache.TryGetValue($dir, [ref]$cached)) {
                        $pj = [IO.Path]::Combine($dir, 'project.json')
                        if (-not [IO.File]::Exists($pj)) { continue }
                        try {
                            $rawBytes = [IO.File]::ReadAllBytes($pj)
                            if ($rawBytes.Length -eq 0) { continue }
                            $text = $null
                            try {
                                $text = $utf8Strict.GetString($rawBytes)
                            } catch {
                                $text = [System.Text.Encoding]::Default.GetString($rawBytes)
                            }
                            if ($text.Length -gt 0 -and $text[0] -eq [char]0xFEFF) { $text = $text.Substring(1) }
                            $text = [regex]::Replace($text, '[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]', '')
                            $p = $ser.DeserializeObject($text)
                            if (-not ($p -is [System.Collections.Generic.IDictionary[string, object]])) { continue }
                            $tags = New-Object System.Collections.Generic.List[string]
                            $seenTags = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
                            if ($p.ContainsKey('tags') -and $null -ne $p['tags']) {
                                foreach ($tv in @($p['tags'])) {
                                    if ($tv -is [string]) {
                                        $t = $tv.Trim()
                                        if ($t.Length -gt 0 -and $seenTags.Add($t)) {
                                            $tags.Add($t)
                                            if ($tags.Count -ge 12) { break }
                                        }
                                    }
                                }
                            }
                            $wid = ''
                            if ($p.ContainsKey('workshopid') -and $null -ne $p['workshopid'] -and ($p['workshopid'] -is [string] -or $p['workshopid'] -is [ValueType])) {
                                $wid = [string]$p['workshopid']
                            } elseif ($name -match '^\d+$') {
                                $wid = $name
                            }
                            $rawTitle = if ($p.ContainsKey('title')) { $p['title'] } else { $null }
                            $rawType = if ($p.ContainsKey('type')) { $p['type'] } else { $null }
                            $rawFile = if ($p.ContainsKey('file')) { $p['file'] } else { $null }
                            $rawPrev = if ($p.ContainsKey('preview')) { $p['preview'] } else { $null }
                            $rawRating = if ($p.ContainsKey('contentrating')) { $p['contentrating'] } else { $null }
                            $cached = @{
                                title         = if ($rawTitle -is [string] -and $rawTitle.Length -gt 0) { $rawTitle } else { $null }
                                type          = if ($rawType -is [string]) { $rawType.ToLowerInvariant() } else { '' }
                                file          = if ($rawFile -is [string]) { $rawFile } else { '' }
                                preview       = if ($rawPrev -is [string]) { $rawPrev } else { '' }
                                tags          = $tags.ToArray()
                                contentrating = if ($rawRating -is [string]) { $rawRating } else { '' }
                                workshopid    = $wid
                            }
                            $listCache[$dir] = $cached
                        } catch { continue }
                    }
                    $items.Add(@{
                        id            = "$ri/$name"
                        title         = if ($cached.title) { $cached.title } else { $name }
                        type          = $cached.type
                        file          = $cached.file
                        preview       = $cached.preview
                        tags          = $cached.tags
                        contentrating = $cached.contentrating
                        workshopid    = $cached.workshopid
                    })
                }
            }
            $dummy = $null
            foreach ($k in $listCache.Keys) {
                if (-not $alive.Contains($k)) { [void]$listCache.TryRemove($k, [ref]$dummy) }
            }
            $json = $ser.Serialize($items)
            $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
            $res.ContentType = 'application/json; charset=utf-8'
            $res.AddHeader('Cache-Control', 'no-store')
            $res.ContentLength64 = $bytes.Length
            if ($req.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
            return
        }

        if ($parts.Length -lt 3) { $res.StatusCode = 404; return }
        $ri = 0
        if (-not [int]::TryParse($parts[1], [ref]$ri) -or $ri -lt 0 -or $ri -ge $rootList.Count) { $res.StatusCode = 404; return }
        $root = $rootList[$ri]
        $rel = (($parts[2..($parts.Length - 1)] | ForEach-Object { [Uri]::UnescapeDataString($_) }) -join '\')
        $full = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel))
        if (-not $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { $res.StatusCode = 403; return }
        if (-not [IO.File]::Exists($full)) { $res.StatusCode = 404; return }

        $ext = [IO.Path]::GetExtension($full).ToLowerInvariant()
        $res.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
        $res.AddHeader('Accept-Ranges', 'bytes')
        $res.AddHeader('Cache-Control', 'private, max-age=3600')

        # Web wallpapers run inside a blob: iframe (different origin from this
        # server), so local images loaded via new Image() without crossOrigin
        # taint 2D/WebGL canvases. Set crossOrigin="anonymous" only for URLs on
        # this local server's origin (external URLs stay untouched).
        if (($ext -eq '.html' -or $ext -eq '.htm') -and -not $req.Headers['Range']) {
            $fi = [IO.FileInfo]::new($full)
            if ($fi.Length -le 2MB) {
                $html = [IO.File]::ReadAllText($full, [Text.Encoding]::UTF8)
                $shim = '<script data-lm-cors="1">(function(){var o="";try{o=new URL(document.baseURI).origin;}catch(e){}if(!o||o==="null")return;function loc(u){try{return new URL(String(u),document.baseURI).origin===o;}catch(e){return false;}}function wrap(P){if(!P)return;var d=Object.getOwnPropertyDescriptor(P,"src");if(d&&d.set)Object.defineProperty(P,"src",{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){if(!this.crossOrigin&&loc(v))this.crossOrigin="anonymous";d.set.call(this,v);}});}wrap(HTMLImageElement.prototype);wrap(HTMLMediaElement.prototype);var sa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(k,v){if(String(k).toLowerCase()==="src"&&(this instanceof HTMLImageElement||this instanceof HTMLMediaElement)&&!this.crossOrigin&&loc(v))this.crossOrigin="anonymous";return sa.call(this,k,v);};})();</script>'
                if ($html -match '(?i)<head(?:\s[^>]*)?>') {
                    $html = [regex]::Replace($html, '(?i)(<head(?:\s[^>]*)?>)', "`$1$shim", 1)
                } else {
                    $html = $shim + $html
                }
                $bytes = [Text.Encoding]::UTF8.GetBytes($html)
                $res.ContentLength64 = $bytes.Length
                if ($req.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
                return
            }
        }

        $fs = [IO.File]::Open($full, 'Open', 'Read', 'ReadWrite')
        try {
            $size = $fs.Length
            $start = 0L; $end = $size - 1
            $range = $req.Headers['Range']
            if ($range -and $range -match '^bytes=(\d*)-(\d*)$') {
                if ($Matches[1] -eq '' -and $Matches[2] -ne '') {          # bytes=-N (suffix)
                    $start = [Math]::Max(0L, $size - [int64]$Matches[2])
                } else {
                    $start = [int64]$Matches[1]
                    if ($Matches[2] -ne '') { $end = [Math]::Min($size - 1, [int64]$Matches[2]) }
                    else { $end = [Math]::Min($size - 1, $start + $CHUNK - 1) }   # open-ended: one chunk
                }
                if ($start -ge $size -or $start -gt $end) {
                    $res.StatusCode = 416
                    $res.AddHeader('Content-Range', "bytes */$size")
                    return
                }
                $res.StatusCode = 206
                $res.AddHeader('Content-Range', "bytes $start-$end/$size")
            }
            $len = $end - $start + 1
            $res.ContentLength64 = $len
            if ($req.HttpMethod -eq 'HEAD' -or $len -le 0) { return }
            [void]$fs.Seek($start, 'Begin')
            $bufSize = [int][Math]::Min(1048576L, $len)
            $buf = New-Object byte[] $bufSize
            $out = $res.OutputStream
            while ($len -gt 0) {
                $n = $fs.Read($buf, 0, [int][Math]::Min([int64]$buf.Length, $len))
                if ($n -le 0) { break }
                $out.Write($buf, 0, $n)
                $len -= $n
            }
        } finally { $fs.Dispose() }
    } catch {
        try { $res.StatusCode = 500 } catch { }
    } finally {
        try { $res.Close() } catch { }
    }
}

$pool = [RunspaceFactory]::CreateRunspacePool(1, 6)
$pool.Open()
$jobs = New-Object System.Collections.ArrayList

$tidyJobs = {
    for ($i = $jobs.Count - 1; $i -ge 0; $i--) {
        if ($jobs[$i].handle.IsCompleted) {
            try { $jobs[$i].ps.EndInvoke($jobs[$i].handle) } catch { }
            $jobs[$i].ps.Dispose()
            $jobs.RemoveAt($i)
        }
    }
}

$parentProc = $null
try { $parentProc = [System.Diagnostics.Process]::GetProcessById($ParentPid) } catch { exit 0 }

try {
    while ($true) {
        $async = $listener.BeginGetContext($null, $null)
        while (-not $async.AsyncWaitHandle.WaitOne(1000)) {
            if ($parentProc.HasExited) { exit 0 }
            & $tidyJobs
        }
        $ctx = $listener.EndGetContext($async)
        $ps = [PowerShell]::Create()
        $ps.RunspacePool = $pool
        [void]$ps.AddScript($handler).AddArgument($ctx).AddArgument($Token).AddArgument($rootList).AddArgument($mime).AddArgument($listCache)
        [void]$jobs.Add(@{ ps = $ps; handle = $ps.BeginInvoke() })
        & $tidyJobs
    }
} finally {
    try { $listener.Stop() } catch { }
    try { Remove-Item -LiteralPath $PortFile -ErrorAction SilentlyContinue } catch { }
}
