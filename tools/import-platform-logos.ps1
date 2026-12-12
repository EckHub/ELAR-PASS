#requires -Version 7
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore, WindowsBase

$root = Split-Path $PSScriptRoot
$design = Join-Path (Split-Path $root) '05-TASARIM'
$destination = Join-Path $root 'src/assets/platforms/catalog'
$catalog = Get-Content -Raw -LiteralPath (Join-Path $root 'src/data/platform-catalog.json') | ConvertFrom-Json -AsHashtable
$platforms = @{}
foreach ($category in $catalog.Values) {
    foreach ($row in $category) { $platforms[$row[0]] = $row[1] }
}

# Retain the seven original logos. The catalog already excludes their IDs.
# Retire stale, unrelated, generic or opt-in brand artwork identified during review.
$excluded = @('freepik', 'roblox', 'hulu', 'pegasus', 'tmall', 'nintendo', 'linkedin-learning', 'yandex-mail', 'e-devlet')
$svgNamespace = 'http://www.w3.org/2000/svg'
$safeElements = @('svg','title','g','path','ellipse','polygon','defs','linearGradient','stop')
$safeAttributes = @('xmlns','xmlns:xlink','role','version','viewBox','width','height','preserveAspectRatio','id','d','transform',
    'fill','fill-rule','stroke','stroke-width','points','cx','cy','rx','ry','x1','x2','y1','y2','offset','stop-color','stop-opacity')

function Read-VerifiedSvg($file, $id, $brand) {
    if ($file.Length -lt 100 -or $file.Length -gt 65536) { return }
    $settings = [Xml.XmlReaderSettings]::new()
    $settings.DtdProcessing = 'Prohibit'
    $settings.XmlResolver = $null
    $settings.MaxCharactersInDocument = 65536
    $doc = [Xml.XmlDocument]::new()
    $doc.XmlResolver = $null
    $reader = [Xml.XmlReader]::Create($file.FullName, $settings)
    try { $doc.Load($reader) } finally { $reader.Dispose() }
    $svg = $doc.DocumentElement
    if ($svg.Name -cne 'svg' -or $svg.NamespaceURI -cne $svgNamespace -or
        $doc.SelectNodes('//processing-instruction()').Count) { return }
    if ($brand -and $svg.SelectSingleNode('*[local-name()="title"]').InnerText -cne $brand) { return }
    foreach ($element in $doc.SelectNodes('//*')) {
        if ($element.NamespaceURI -cne $svgNamespace -or $element.Name -cnotin $safeElements) { return }
        foreach ($attr in $element.Attributes) {
            if ($attr.Name -cnotin $safeAttributes) { return }
            if ($attr.Name -in 'fill','stroke','stop-color' -and $attr.Value -cnotmatch '^(?:none|currentColor|[a-zA-Z]+|#[a-fA-F0-9]{3,8}|url\(#[a-zA-Z0-9_-]+\))$') { return }
        }
    }
    $bounds = $svg.GetAttribute('viewBox').Trim() -split '[ ,]+'
    if ($bounds.Count -ne 4 -or ($bounds | Where-Object { $_ -notmatch '^-?\d+(?:\.\d+)?$' })) { return }
    $width, $height = [double]$bounds[2], [double]$bounds[3]
    if ($width -lt 8 -or $height -lt 8 -or $width -gt 4096 -or $height -gt 4096) { return }
    $ink = $doc.SelectNodes('//*[local-name()="path" and @d] | //*[local-name()="polygon"]')
    if (!$ink.Count) { return }

    # The supplied horizontal lockups contain separate, unmodified square brand symbols.
    # Retain those shapes at their native proportions for compact catalog tiles.
    if ($id -eq 'microsoft') {
        $polygons = $doc.SelectNodes('//*[local-name()="polygon"]')
        if ($polygons.Count -ne 4) { return }
        $symbols = @($polygons | ForEach-Object { $_.CloneNode($true) })
        $svg.RemoveAll()
        $svg.SetAttribute('viewBox', '0 0 110 110')
        foreach ($symbol in $symbols) { $null = $svg.AppendChild($symbol) }
    } elseif ($id -eq 'chatgpt') {
        if ($ink.Count -ne 2) { return }
        $symbol = $ink[1].CloneNode($true)
        $bounds = ([Windows.Media.Geometry]::Parse($symbol.GetAttribute('d'))).Bounds
        if ($bounds.Width -lt 120 -or $bounds.Width -gt 126 -or $bounds.Height -lt 120 -or $bounds.Height -gt 127 -or [Math]::Abs($bounds.X) -gt 1) { return }
        $svg.RemoveAll()
        $svg.SetAttribute('viewBox', '0 0 126 126')
        $symbol.SetAttribute('fill', '#000000')
        $null = $svg.AppendChild($symbol)
    } elseif ([Math]::Max($width / $height, $height / $width) -gt 3.5) {
        return
    }
    $svg.SetAttribute('xmlns', $svgNamespace)
    $svg.OuterXml
}

function Write-VerifiedRaster($file, $path) {
    if ($file.Length -lt 32 -or $file.Length -gt 1MB) { return $false }
    $bytes = [IO.File]::ReadAllBytes($file.FullName)
    $magic = [Convert]::ToHexString($bytes[0..7])
    if (($file.Extension -eq '.png' -and $magic -ne '89504E470D0A1A0A') -or
        ($file.Extension -eq '.ico' -and $magic -notlike '00000100*')) { return $false }
    $decoder = [Windows.Media.Imaging.BitmapDecoder]::Create([Uri]$file.FullName,
        [Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat, [Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
    $frame = $decoder.Frames | Where-Object {
        $_.PixelWidth -ge 32 -and $_.PixelHeight -ge 32 -and $_.PixelWidth -le 512 -and $_.PixelHeight -le 512
    } | Sort-Object { $_.PixelWidth * $_.PixelHeight } -Descending | Select-Object -First 1
    if (!$frame) { return $false }
    $visual = [Windows.Media.DrawingVisual]::new()
    $draw = $visual.RenderOpen()
    $scale = 64 / [Math]::Max($frame.PixelWidth, $frame.PixelHeight)
    $width = $frame.PixelWidth * $scale
    $height = $frame.PixelHeight * $scale
    $draw.DrawImage($frame, [Windows.Rect]::new((64-$width)/2,(64-$height)/2,$width,$height))
    $draw.Close()
    $raster = [Windows.Media.Imaging.RenderTargetBitmap]::new(64,64,96,96,[Windows.Media.PixelFormats]::Pbgra32)
    $raster.Render($visual)
    $encoder = [Windows.Media.Imaging.PngBitmapEncoder]::new()
    $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($raster))
    $stream = [IO.File]::Create($path)
    try { $encoder.Save($stream) } finally { $stream.Dispose() }
    $true
}

$null = New-Item -ItemType Directory -Path $destination -Force
$accepted = [ordered]@{}
$examined = [Collections.Generic.HashSet[string]]::new()
$rejected = [Collections.Generic.List[string]]::new()
foreach ($version in 'V3','V6') {
    $folder = Join-Path $design "PLATFORM-LOGO-ADAYLARI-$version"
    $manifests = Get-ChildItem -LiteralPath $folder -File -Filter '*.json' | Sort-Object Name -Descending
    foreach ($manifest in $manifests) {
        foreach ($entry in (Get-Content -Raw -LiteralPath $manifest.FullName | ConvertFrom-Json)) {
            $id = $entry.id
            if ($id -cnotmatch '^[a-z0-9-]+$' -or $entry.file -cnotmatch ('^' + [Regex]::Escape($id) + '\.(svg|png|ico)$') -or
                !$examined.Add("$version/$($entry.file)")) { continue }
            if ($entry.status -ne 'candidate-review-required' -or $accepted.Contains($id) -or $id -in $excluded -or
                !$platforms.ContainsKey($id) -or $platforms[$id] -cne $entry.name -or
                $entry.source -notmatch '^https://' -or $entry.license.type -notin $null,'CC0-1.0','CC-BY-SA-4.0') {
                $rejected.Add($id)
                continue
            }
            $candidate = Get-Item -LiteralPath (Join-Path $folder $entry.file)
            if ($candidate.Attributes -band [IO.FileAttributes]::ReparsePoint) { $rejected.Add($id); continue }
            try {
                if ($version -eq 'V3' -and $candidate.Extension -eq '.svg' -and $entry.collection -in 'simple-icons','gilbarbara/logos') {
                    $fileName = "$id.svg"
                    $svg = Read-VerifiedSvg $candidate $id $entry.brand
                    if (!$svg) { $rejected.Add($id); continue }
                    [IO.File]::WriteAllText((Join-Path $destination $fileName), $svg)
                } elseif ($version -eq 'V6' -and $candidate.Extension -in '.ico','.png') {
                    $fileName = "$id.png"
                    if (!(Write-VerifiedRaster $candidate (Join-Path $destination $fileName))) { $rejected.Add($id); continue }
                } else {
                    $rejected.Add($id)
                    continue
                }
                $accepted[$id] = [ordered]@{ file = $fileName; candidate = "$version/$($entry.file)"; source = $entry.source }
                if ($entry.collection) { $accepted[$id].collection = $entry.collection }
                if ($entry.guidelines) { $accepted[$id].guidelines = $entry.guidelines }
                if ($entry.license) { $accepted[$id].license = $entry.license }
            } catch {
                $rejected.Add($id)
                Write-Warning "$($candidate.Name): $($_.Exception.Message)"
            }
        }
    }
}
$lines = foreach ($id in $accepted.Keys | Sort-Object) {
    '  ' + ($id | ConvertTo-Json -Compress) + ': ' + ($accepted[$id] | ConvertTo-Json -Depth 5 -Compress)
}
[IO.File]::WriteAllText((Join-Path $destination 'manifest.json'), "{`n" + ($lines -join ",`n") + "`n}`n")
[pscustomobject]@{ Candidates = $examined.Count; Integrated = $accepted.Count; Excluded = ($rejected -join ', ') }
