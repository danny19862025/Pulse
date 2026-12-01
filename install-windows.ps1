#Requires -Version 5.1
param(
  [switch]$BuildInstaller,
  [switch]$NoDesktopShortcut
)

$ErrorActionPreference = 'Stop'

$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$IconPath = Join-Path $AppDir 'assets\pulse.ico'
$UnpackedExe = Join-Path $AppDir 'dist\win-unpacked\Pulse.exe'
$ElectronExe = Join-Path $AppDir 'node_modules\electron\dist\electron.exe'

if (-not (Test-Path $UnpackedExe) -and -not (Test-Path $ElectronExe)) {
  Write-Host 'Installing Node dependencies...' -ForegroundColor Cyan
  Push-Location $AppDir
  try {
    & npm.cmd install
    $ElectronInstallScript = Join-Path $AppDir 'node_modules\electron\install.js'
    if (-not (Test-Path $ElectronExe) -and (Test-Path $ElectronInstallScript)) {
      & node $ElectronInstallScript
    }
  } finally {
    Pop-Location
  }
}

if ($BuildInstaller) {
  Write-Host 'Building Windows installer and portable app...' -ForegroundColor Cyan
  Push-Location $AppDir
  try {
    & npm.cmd run build:win
  } finally {
    Pop-Location
  }
}

$TargetExe = if (Test-Path $UnpackedExe) { $UnpackedExe } else { $ElectronExe }
$TargetArgs = if (Test-Path $UnpackedExe) { '' } else { "`"$AppDir`"" }

if (-not (Test-Path $TargetExe)) {
  throw 'Could not locate Pulse.exe or electron.exe. Run "npm install" first.'
}

$Shell = New-Object -ComObject WScript.Shell
$StartMenuDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$StartMenuLink = Join-Path $StartMenuDir 'Pulse.lnk'

$Shortcut = $Shell.CreateShortcut($StartMenuLink)
$Shortcut.TargetPath = $TargetExe
$Shortcut.Arguments = $TargetArgs
$Shortcut.WorkingDirectory = $AppDir
$Shortcut.Description = 'Pulse — Multi-platform desktop music player'
if (Test-Path $IconPath) {
  $Shortcut.IconLocation = "$IconPath,0"
}
$Shortcut.Save()
Write-Host "Start Menu shortcut created: $StartMenuLink" -ForegroundColor Green

if (-not $NoDesktopShortcut) {
  $DesktopDir = [Environment]::GetFolderPath('Desktop')
  $DesktopLink = Join-Path $DesktopDir 'Pulse.lnk'
  $DeskShortcut = $Shell.CreateShortcut($DesktopLink)
  $DeskShortcut.TargetPath = $TargetExe
  $DeskShortcut.Arguments = $TargetArgs
  $DeskShortcut.WorkingDirectory = $AppDir
  $DeskShortcut.Description = 'Pulse — Multi-platform desktop music player'
  if (Test-Path $IconPath) {
    $DeskShortcut.IconLocation = "$IconPath,0"
  }
  $DeskShortcut.Save()
  Write-Host "Desktop shortcut created: $DesktopLink" -ForegroundColor Green
}

Write-Host 'Pulse is ready for Windows!' -ForegroundColor Cyan
