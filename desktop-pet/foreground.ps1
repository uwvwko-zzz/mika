param([int]$Owner)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class DesktopStatus {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr handle, out uint id);
    [DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);
}
"@
$parent = [Diagnostics.Process]::GetProcessById($Owner)
$previous = ''
while (!$parent.HasExited) {
    $state = 0
    $null = [DesktopStatus]::SHQueryUserNotificationState([ref]$state)
    $name = ''
    if ($env:MIKA_FOREGROUND -eq '1') {
        [uint32]$foregroundId = 0
        $null = [DesktopStatus]::GetWindowThreadProcessId([DesktopStatus]::GetForegroundWindow(), [ref]$foregroundId)
        if ($foregroundId -and $foregroundId -ne $Owner) {
            try {
                $foreground = [Diagnostics.Process]::GetProcessById($foregroundId)
                $name = $foreground.ProcessName
                $foreground.Dispose()
            } catch {}
        }
    }
    $line = "$state " + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($name))
    if ($line -ne $previous) {
        [Console]::WriteLine($line)
        $previous = $line
    }
    Start-Sleep -Milliseconds 1500
}
