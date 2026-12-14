<#
  Motherboard: Data Carrier Journal per scp auf den eigenen Foundry-Server kopieren (Entwicklung; Spieler installieren über die Manifest-URL).

  Aufruf aus dem Repo-Ordner:
    powershell -ExecutionPolicy Bypass -File tools\deploy.ps1

  Das Ziel steht in tools\ziel.txt (nicht im Git), z. B.
    meinserver:/pfad/zu/foundry/Data/modules/motherboard-data-carrier-journal
  Der letzte Ordnername muss die Modul-ID aus module.json sein.

  Ablauf: Tests → nur die Moduldateien in einen Zwischenordner →
  per scp in einen Ordner neben dem Ziel → alten Ordner austauschen →
  Besitzer wie der Ordner „modules“ setzen.

  Kompendien (seit 0.7.2): Foundry hält die Packs einer laufenden Welt offen. Ersetzt man dann ihre
  Dateien, gehen sie kaputt – beim Schließen schreibt Foundry den alten Stand über die neuen Dateien,
  und die Packs sind leer. Läuft eine Welt, bleiben die Packs auf dem Server deshalb, wie sie sind
  (der Ordner wird verschoben, nicht kopiert), und das Skript sagt es. Zum Aktualisieren: in Foundry
  „Return to Setup“, Skript noch einmal, Welt starten.
#>
param(
  [string]$Ziel,
  [int]$Port = 30000
)
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

$manifest = Get-Content module.json -Raw -Encoding UTF8 | ConvertFrom-Json
$modulId = $manifest.id
if (-not $Ziel) {
  $zielDatei = Join-Path $PSScriptRoot "ziel.txt"
  if (-not (Test-Path $zielDatei)) { throw "Kein Ziel. Lege tools\ziel.txt an (z. B. meinserver:/pfad/Data/modules/$modulId)." }
  $Ziel = (Get-Content $zielDatei -TotalCount 1).Trim()
}
if ($Ziel -notmatch ('^([^:]+):(/.+/modules/' + [regex]::Escape($modulId) + ')$')) { throw "Ziel muss so aussehen: host:/…/modules/$modulId – ist: $Ziel" }
$hostName = $Matches[1]
$pfad = $Matches[2]
$eltern = $pfad.Substring(0, $pfad.LastIndexOf('/'))   # Linux-Pfad, nicht Split-Path (das macht Backslashes)

Write-Host "Tests …"
node --test
if ($LASTEXITCODE -ne 0) { throw "Tests sind fehlgeschlagen – nichts kopiert." }

Write-Host "Kompendien …"
node tools/build-packs.mjs
if ($LASTEXITCODE -ne 0) { throw "Die Kompendien ließen sich nicht bauen – nichts kopiert." }

Write-Host "Läuft auf dem Server eine Welt …"
$weltLaeuft = $false
$weltName = ""
$status = ssh $hostName "curl -s --max-time 5 http://localhost:$Port/api/status"
if ($LASTEXITCODE -eq 0 -and $status) {
  try {
    $info = ($status -join "") | ConvertFrom-Json
    $weltLaeuft = [bool]$info.active
    $weltName = $info.world
  } catch { }
} else {
  Write-Host "  Foundry hat nicht geantwortet – ich tue so, als liefe eine Welt, damit die Kompendien heil bleiben." -ForegroundColor Yellow
  $weltLaeuft = $true
}

$version = $manifest.version
$zwischen = Join-Path ([System.IO.Path]::GetTempPath()) "$modulId-deploy"
if (Test-Path $zwischen) { Remove-Item $zwischen -Recurse -Force }
New-Item -ItemType Directory $zwischen | Out-Null
$teile = @("module.json", "scripts", "templates", "styles", "lang", "assets")
if (-not $weltLaeuft) { $teile += "packs" }
foreach ($teil in $teile) {
  if (Test-Path $teil) { Copy-Item $teil -Destination $zwischen -Recurse }
}
# Läuft eine Welt, ziehen die offenen Packs des Servers in den neuen Ordner um (dieselben Dateien, dieselben Handles).
$packsBehalten = if ($weltLaeuft) { "if [ -d '$pfad/packs' ]; then mv '$pfad/packs' '$pfad.neu/packs'; fi; " } else { "" }

Write-Host "Kopiere Version $version nach ${hostName}:$pfad …"
ssh $hostName "rm -rf '$pfad.neu' && mkdir -p '$pfad.neu'"
if ($LASTEXITCODE -ne 0) { throw "SSH fehlgeschlagen." }
foreach ($eintrag in Get-ChildItem $zwischen) {
  scp -r -q $eintrag.FullName "${hostName}:$pfad.neu/"
  if ($LASTEXITCODE -ne 0) { throw "scp fehlgeschlagen bei $($eintrag.Name)." }
}
ssh $hostName "set -e; cd '$eltern'; rm -rf '$pfad.alt'; $packsBehalten if [ -d '$pfad' ]; then mv '$pfad' '$pfad.alt'; fi; mv '$pfad.neu' '$pfad'; rm -rf '$pfad.alt'; chown -R --reference=. '$pfad'; chmod -R u=rwX,g=rX,o= '$pfad'"
if ($LASTEXITCODE -ne 0) { throw "Austausch auf dem Server fehlgeschlagen." }

Remove-Item $zwischen -Recurse -Force
Write-Host "Fertig: $($manifest.title) $version liegt auf dem Server."
if ($weltLaeuft) {
  Write-Host "Die Welt '$weltName' läuft – die Kompendien wurden NICHT aktualisiert." -ForegroundColor Yellow
  Write-Host "Zum Aktualisieren: in Foundry „Return to Setup“, dieses Skript noch einmal, dann die Welt starten." -ForegroundColor Yellow
}
Write-Host "Erstes Mal: Foundry neu starten (oder zurück ins Setup), dann das Modul in der Welt aktivieren."
Write-Host "Danach reicht meist F5 in der Welt."
