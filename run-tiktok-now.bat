@echo off
rem Version-agnostic launcher — picks the highest semver TikTok-Now binary
rem next to this script so upgrades never rely on lexicographical sorting.
setlocal
set "EXE="
for /f "usebackq delims=" %%f in (`powershell -NoProfile -Command "Get-ChildItem -LiteralPath '%~dp0' -Filter 'TikTok-Now_v*_windows-x86_64.exe' | Where-Object { $_.Name -match '^TikTok-Now_v(\d+\.\d+\.\d+)_windows-x86_64\.exe$' } | Sort-Object { [version]($_.Name -replace '^TikTok-Now_v(\d+\.\d+\.\d+)_windows-x86_64\.exe$','$1') } -Descending | Select-Object -First 1 -ExpandProperty FullName"`) do set "EXE=%%f"
if defined EXE (
  start "" "%EXE%"
) else (
  echo TikTok-Now executable not found next to this launcher.
  pause
)
