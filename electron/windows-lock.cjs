const { execFile } = require('node:child_process');
const path = require('node:path');

const script = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class CurtainSession {
  [DllImport("user32.dll", SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool LockWorkStation();
}
'@
if (-not [CurtainSession]::LockWorkStation()) { exit 1 }
`;

function lockWindows(callback) {
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows',
    'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return execFile(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 4200,
  }, callback);
}

module.exports = { lockWindows };
