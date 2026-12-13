const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');

const run = promisify(execFile);
const files = { day: 'onsen-day.jpg', hall: 'onsen-hall.jpg' };
const script = String.raw`
$ErrorActionPreference = 'Stop'
$journal = $env:CURTAIN_WALL_JOURNAL
$action = $env:CURTAIN_WALL_ACTION
$ownedPaths = @($env:CURTAIN_WALL_DAY, $env:CURTAIN_WALL_HALL)
if ($action -eq 'restore' -and !(Test-Path -LiteralPath $journal)) { return }

Add-Type -Path $env:CURTAIN_WALL_INTEROP
$desktop = [CurtainWallpaper]::Open()
$monitors = [CurtainWallpaper]::Monitors($desktop)
$backgroundType = (Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Wallpapers' -ErrorAction SilentlyContinue).BackgroundType
$status = [CurtainWallpaper]::Status($desktop)
$isDynamic = ($backgroundType -in 2,3) -or (($status -band 2) -ne 0)

if ($action -eq 'restore') {
  $previous = Get-Content -LiteralPath $journal -Raw | ConvertFrom-Json
  $targets = @()
  if (!$isDynamic) {
    foreach ($monitor in $monitors) {
      if ([CurtainWallpaper]::Image($desktop, $monitor) -in $ownedPaths) {
        $targets += $monitor
      }
    }
  }

  if ($targets.Count -gt 0) {
    if ($previous.solid) {
      if ($targets.Count -eq $monitors.Count) { [CurtainWallpaper]::SetEnabled($desktop, $false) }
    } else {
      foreach ($monitor in $targets) {
        $original = $previous.monitors | Where-Object { $_.id -eq $monitor } | Select-Object -First 1
        if (!$original) {
          $original = $previous.monitors | Select-Object -First 1
        }
        [CurtainWallpaper]::Apply($desktop, $monitor, $original.file)
      }
    }
  }
  Remove-Item -LiteralPath $journal
  return
}

if ($isDynamic) { throw 'CURTAIN_DYNAMIC_WALLPAPER' }
if (!(Test-Path -LiteralPath $journal)) {
  $originals = @()
  $solid = $backgroundType -eq 1
  foreach ($monitor in $monitors) {
    $picture = [CurtainWallpaper]::Image($desktop, $monitor)
    if (!$solid -and (!$picture -or !(Test-Path -LiteralPath $picture -PathType Leaf))) {
      throw 'CURTAIN_ORIGINAL_UNAVAILABLE'
    }
    $originals += @{ id = $monitor; file = $picture }
  }
  $temp = $journal + '.tmp'
  @{ solid = $solid; monitors = $originals } | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $temp -Encoding UTF8
  Move-Item -LiteralPath $temp -Destination $journal -Force
}
[CurtainWallpaper]::ApplyAll($desktop, $env:CURTAIN_WALL_IMAGE)
[CurtainWallpaper]::SetEnabled($desktop, $true)
`;

function createWallpaperSession(directory, publicDirectory, reportError) {
  const journal = path.join(directory, 'wallpaper-restore.json');
  const cached = Object.fromEntries(Object.entries(files).map(([key, file]) => [
    key, path.join(directory, file),
  ]));
  let queue = Promise.resolve();

  async function change(selection) {
    if (process.platform !== 'win32') return;
    if (selection === 'original') {
      try { await fs.access(journal); } catch (error) {
        if (error.code === 'ENOENT') return;
        throw error;
      }
    } else {
      await fs.copyFile(path.join(publicDirectory, files[selection]), cached[selection]);
    }
    const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    await run(powershell, ['-NoProfile', '-NonInteractive', '-STA', '-Command', script], {
      windowsHide: true,
      timeout: 15000,
      env: {
        ...process.env,
        CURTAIN_WALL_ACTION: selection === 'original' ? 'restore' : 'apply',
        CURTAIN_WALL_JOURNAL: journal,
        CURTAIN_WALL_INTEROP: path.join(__dirname, 'wallpaper.cs'),
        CURTAIN_WALL_IMAGE: cached[selection] || '',
        CURTAIN_WALL_DAY: cached.day,
        CURTAIN_WALL_HALL: cached.hall,
      },
    });
  }

  return (selection) => {
    queue = queue.then(() => change(selection)).catch(reportError);
    return queue;
  };
}

module.exports = { createWallpaperSession };
