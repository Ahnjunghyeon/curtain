const { execFile } = require('node:child_process');
const path = require('node:path');
const { promisify } = require('node:util');

const run = promisify(execFile);
const setWallpaper = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class CurtainWallpaper {
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool SystemParametersInfoW(uint action, uint parameter, string path, uint flags);
}
'@
$source = Get-Item -LiteralPath $env:CURTAIN_WALL_SOURCE
$target = Get-Item -LiteralPath $env:CURTAIN_WALL_TARGET -ErrorAction SilentlyContinue
if (!$target -or $target.LastWriteTimeUtc -lt $source.LastWriteTimeUtc) {
  Add-Type -AssemblyName System.Drawing
  $image = [System.Drawing.Image]::FromFile($source.FullName)
  try {
    $image.Save($env:CURTAIN_WALL_TEMP, [System.Drawing.Imaging.ImageFormat]::Bmp)
  } finally {
    $image.Dispose()
  }
  Move-Item -LiteralPath $env:CURTAIN_WALL_TEMP -Destination $env:CURTAIN_WALL_TARGET -Force
}
if (-not [CurtainWallpaper]::SystemParametersInfoW(20, 0, $env:CURTAIN_WALL_TARGET, 3)) {
  throw "SystemParametersInfoW failed"
}
`;

async function applyWallpaper(source, directory) {
  if (process.platform !== 'win32') return;
  const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  await run(powershell, ['-NoProfile', '-NonInteractive', '-Command', setWallpaper], {
    windowsHide: true,
    timeout: 20000,
    env: {
      ...process.env,
      CURTAIN_WALL_SOURCE: source,
      CURTAIN_WALL_TEMP: path.join(directory, 'atrium.tmp.bmp'),
      CURTAIN_WALL_TARGET: path.join(directory, 'atrium.bmp'),
    },
  });
}

module.exports = { applyWallpaper };
