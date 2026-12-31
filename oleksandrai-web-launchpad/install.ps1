$ErrorActionPreference = "Stop"

# Set your public GitHub repo (owner/repo) here
$GitHubRepo = if ($env:OLEKSANDRAI_GITHUB_REPO) { $env:OLEKSANDRAI_GITHUB_REPO } else { "hisensetelevizor647-art/oleksandrai-cli" }
$GitHubBranch = if ($env:OLEKSANDRAI_GITHUB_BRANCH) { $env:OLEKSANDRAI_GITHUB_BRANCH } else { "main" }

$InstallDir = Join-Path $env:USERPROFILE ".oleksandrai-cli-bin"
$BinDir = Join-Path $env:USERPROFILE "AppData\Local\Microsoft\WindowsApps"
$CliFile = Join-Path $InstallDir "oleksandrai.js"

New-Item -ItemType Directory -Force $InstallDir | Out-Null

$CandidateUrls = @(
  "https://github.com/$GitHubRepo/releases/latest/download/oleksandrai-cli.js",
  "https://raw.githubusercontent.com/$GitHubRepo/$GitHubBranch/oleksandrai-web-launchpad/releases/oleksandrai-cli.js",
  "https://oleksandraicli.netlify.app/releases/oleksandrai-cli.js"
)

$Downloaded = $false
foreach ($url in $CandidateUrls) {
  if ($url -like "*hisensetelevizor647-art/oleksandrai-cli*") { continue }
  try {
    Write-Host "Downloading from $url ..."
    Invoke-WebRequest -Uri $url -OutFile $CliFile -UseBasicParsing
    $Downloaded = $true
    break
  } catch {
    Write-Warning "Failed from $url, trying next source..."
  }
}

if (-not $Downloaded) {
  Invoke-WebRequest -Uri "https://oleksandraicli.netlify.app/releases/oleksandrai-cli.js" -OutFile $CliFile -UseBasicParsing
}

$PkgJson = Join-Path $InstallDir "package.json"
if (-not (Test-Path $PkgJson)) {
  '{"type":"module"}' | Set-Content -Path $PkgJson -NoNewline
}

$EnvFile = Join-Path $InstallDir ".env"
if (-not (Test-Path $EnvFile)) {
@"
# Add your personal API keys locally (never commit this file to GitHub)
OPENROUTER_API_KEY=
OPENROUTER_ENDPOINT=https://openrouter.ai/api/v1/chat/completions
GEMINI_API_KEY=
GEMINI_MODEL=gemini-helium
OLEKSANDRAI_MODEL_40_ULTRA=gemini-helium
OLEKSANDRAI_MODEL_40_PRO=recursive/flint-v1.1:free
OLEKSANDRAI_MODEL_40_FAST=prime-intellect/intellect-4:free
GROQ_API_KEY=
GROQ_CHAT_ENDPOINT=https://api.groq.com/openai/v1/chat/completions
OLEKSANDRAI_GITHUB_REPO=$GitHubRepo
OLEKSANDRAI_GITHUB_BRANCH=$GitHubBranch
"@ | Set-Content -Path $EnvFile -NoNewline
}

$wrapper = @"
@echo off
node "%USERPROFILE%\.oleksandrai-cli-bin\oleksandrai.js" %*
"@

$commands = @("oleksandrai", "oleksandr", "olek", "OleksandrAi")
foreach ($cmd in $commands) {
  Set-Content -Path (Join-Path $BinDir "$cmd.cmd") -Value $wrapper -NoNewline
}

Write-Host ""
Write-Host "Installed OleksandrAi CLI (v1.8.2)."
Write-Host "Set your API keys locally inside CLI:"
Write-Host "  /apikey set openrouter <YOUR_KEY>"
Write-Host "  /apikey set gemini <YOUR_KEY>"
Write-Host "Run in a new terminal:"
Write-Host "  oleksandrai"
