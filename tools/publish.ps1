# Publishes CardMe (docs, tools, .github) to GitHub Pages (Ionut1440/CardMe, folder docs/).
# Only these folders are copied: "Poze referinta" and "Cardurile mele" never leave this computer.
# Usage:  powershell -File "D:\AGENTI\CLAUDE\Carduri de fidelitate\tools\publish.ps1" "what changed"
param([string]$Message = "CardMe update")
$ErrorActionPreference = "Stop"
$env:Path = "C:\Program Files\Git\cmd;C:\Program Files\GitHub CLI;" + $env:Path
$root = Split-Path $PSScriptRoot -Parent
$repo = Join-Path $root "github"

# new build id: the app on the phone notices the new version and updates itself when it is reopened
$build = Get-Date -Format "yyyyMMdd-HHmmss"
$appJs = Join-Path $root "docs\app.js"
$code = [System.IO.File]::ReadAllText($appJs, [System.Text.Encoding]::UTF8)
$code = [regex]::Replace($code, "const BUILD_ID = '[^']*';", "const BUILD_ID = '$build';")
[System.IO.File]::WriteAllText($appJs, $code, (New-Object System.Text.UTF8Encoding $false))

Set-Location $repo
git pull -q --rebase origin main
# the offers are collected every day on GitHub: the newer ones there are kept
robocopy "$root\docs" "$repo\docs" /E /XD "$root\docs\oferte" /NFL /NDL /NJH /NJS | Out-Null
robocopy "$root\tools" "$repo\tools" /E /XD __pycache__ /NFL /NDL /NJH /NJS | Out-Null
robocopy "$root\.github" "$repo\.github" /E /NFL /NDL /NJH /NJS | Out-Null
git add -A
if (-not (git status --porcelain)) { "Nothing changed."; exit 0 }
git commit -q -m "$Message`n`nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
git push -q origin main
"Pushed: " + (git log --oneline -1) + "  (build $build)"
exit 0
