# Min/max/restore the Trader Journal Chrome --app window via user32.
$ErrorActionPreference = 'Continue'

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;

public static class JournalWinCtl {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  const int SW_MAXIMIZE = 3;
  const int SW_MINIMIZE = 6;
  const int SW_RESTORE = 9;
  const uint SWP_NOZORDER = 0x0004;
  const uint SWP_SHOWWINDOW = 0x0040;

  public static IntPtr Find(int[] pids, string titleHint) {
    IntPtr best = IntPtr.Zero;
    IntPtr titleMatch = IntPtr.Zero;
    IntPtr anyVisible = IntPtr.Zero;
    IntPtr foregroundMatch = IntPtr.Zero;
    IntPtr fg = GetForegroundWindow();
    string hint = titleHint ?? "";

    EnumProc proc = (hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      uint pid;
      GetWindowThreadProcessId(hWnd, out pid);
      bool ours = false;
      if (pids != null) {
        for (int i = 0; i < pids.Length; i++) {
          if (pids[i] == (int)pid) { ours = true; break; }
        }
      }
      if (!ours) return true;

      if (anyVisible == IntPtr.Zero) anyVisible = hWnd;

      StringBuilder sb = new StringBuilder(512);
      GetWindowText(hWnd, sb, 512);
      string title = sb.ToString();
      if (string.IsNullOrEmpty(title)) return true;

      if (best == IntPtr.Zero) best = hWnd;
      if (hWnd == fg) foregroundMatch = hWnd;
      string lower = title.ToLowerInvariant();
      bool hintHit = hint.Length > 0 && title.IndexOf(hint, StringComparison.OrdinalIgnoreCase) >= 0;
      bool softHit =
        lower.Contains("trader") ||
        lower.Contains("journal") ||
        lower.IndexOf("торгов") >= 0 ||
        lower.Contains("localhost") ||
        lower.Contains("5173");
      if (hintHit || softHit) {
        if (titleMatch == IntPtr.Zero || hWnd == fg) titleMatch = hWnd;
      }
      return true;
    };
    EnumWindows(proc, IntPtr.Zero);
    GC.KeepAlive(proc);

    if (titleMatch != IntPtr.Zero) return titleMatch;
    if (foregroundMatch != IntPtr.Zero) return foregroundMatch;
    if (best != IntPtr.Zero) return best;
    return anyVisible;
  }

  public static bool Apply(IntPtr hWnd, string action) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return false;
    if (string.Equals(action, "minimize", StringComparison.OrdinalIgnoreCase)) {
      return ShowWindow(hWnd, SW_MINIMIZE);
    }
    if (string.Equals(action, "maximize", StringComparison.OrdinalIgnoreCase)) {
      if (IsZoomed(hWnd)) return ShowWindow(hWnd, SW_RESTORE);
      return ShowWindow(hWnd, SW_MAXIMIZE);
    }
    return false;
  }

  public static bool RestoreBounds(IntPtr hWnd, int x, int y, int w, int h, bool maximized) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return false;
    if (maximized) {
      return ShowWindow(hWnd, SW_MAXIMIZE);
    }
    ShowWindow(hWnd, SW_RESTORE);
    if (w < 900) w = 900;
    if (h < 600) h = 600;
    // Не даём окну уехать слишком вниз (битый Y из JS).
    if (y < 0) y = 0;
    if (y > 2000) y = 80;
    if (x < -100) x = 40;
    return SetWindowPos(hWnd, IntPtr.Zero, x, y, w, h, SWP_NOZORDER | SWP_SHOWWINDOW);
  }

  public static string CaptureBoundsJson(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return null;
    RECT r;
    if (!GetWindowRect(hWnd, out r)) return null;
    int w = r.Right - r.Left;
    int h = r.Bottom - r.Top;
    bool maximized = IsZoomed(hWnd);
    return string.Format(
      "{{\"width\":{0},\"height\":{1},\"x\":{2},\"y\":{3},\"maximized\":{4}}}",
      w, h, r.Left, r.Top, maximized ? "true" : "false"
    );
  }
}
"@

function Get-FlatIntArray {
  param([object]$Raw)
  $list = New-Object System.Collections.Generic.List[int]
  function Add-One([object]$x) {
    if ($null -eq $x) { return }
    if ($x -is [string]) { return }
    if ($x -is [System.Collections.IEnumerable] -and -not ($x -is [string])) {
      foreach ($i in $x) { Add-One $i }
      return
    }
    try { [void]$list.Add([int]$x) } catch { }
  }
  Add-One $Raw
  return ,$list.ToArray()
}

function Get-JournalChromePids {
  $list = New-Object System.Collections.Generic.List[int]
  try {
    Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" -ErrorAction SilentlyContinue |
      Where-Object {
        $_.CommandLine -and
        $_.CommandLine -notlike '*--type=*' -and (
          $_.CommandLine -like '*TraderJournal*ChromeProfile*' -or
          ($_.CommandLine -like '*--app=*' -and (
            $_.CommandLine -like '*localhost:5173*' -or $_.CommandLine -like '*127.0.0.1:5173*'
          ))
        )
      } |
      ForEach-Object {
        try { [void]$list.Add([int]$_.ProcessId) } catch { }
      }
  } catch { }
  return ,(Get-FlatIntArray $list.ToArray())
}

function Decode-Title([string]$Raw, [string]$B64) {
  if ($B64) {
    try {
      return [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($B64))
    } catch {
      return $Raw
    }
  }
  return $Raw
}

function Get-BoundsFilePath {
  return (Join-Path $env:LOCALAPPDATA 'TraderJournal\window-bounds.json')
}

function Read-SavedBounds {
  $boundsFile = Get-BoundsFilePath
  if (-not (Test-Path $boundsFile)) { return $null }
  try {
    return (Get-Content -Path $boundsFile -Raw -Encoding UTF8 | ConvertFrom-Json)
  } catch {
    return $null
  }
}

function Invoke-JournalWindowAction([string]$Action, [string]$Title, $Bounds = $null) {
  $pids = Get-FlatIntArray (Get-JournalChromePids)
  if ($pids.Length -eq 0 -and $Title) {
    $pids = Get-FlatIntArray @(
      Get-Process chrome -ErrorAction SilentlyContinue |
        Where-Object {
          $_.MainWindowHandle -ne [IntPtr]::Zero -and
          $_.MainWindowTitle -and
          $_.MainWindowTitle.IndexOf($Title) -ge 0
        } |
        ForEach-Object { [int]$_.Id }
    )
  }
  # Fallback: любое видимое chrome-окно с заголовком журнала (PID-фильтр мог промахнуться).
  # Fallback: все chrome с главным окном — точный HWND выберет Find по заголовку.
  if ($pids.Length -eq 0) {
    $pids = Get-FlatIntArray @(
      Get-Process chrome -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } |
        ForEach-Object { [int]$_.Id }
    )
  }
  if ($pids.Length -eq 0) { return $false }
  $hwnd = [JournalWinCtl]::Find([int[]]$pids, $Title)
  if ($hwnd -eq [IntPtr]::Zero) { return $false }

  if ($Action -eq 'capture') {
    $json = [JournalWinCtl]::CaptureBoundsJson($hwnd)
    if (-not $json) { return $false }
    $boundsFile = Get-BoundsFilePath
    New-Item -ItemType Directory -Force -Path (Split-Path $boundsFile) | Out-Null
    $obj = $json | ConvertFrom-Json
    $payload = [ordered]@{
      width = [int]$obj.width
      height = [int]$obj.height
      x = [int]$obj.x
      y = [int]$obj.y
      maximized = [bool]$obj.maximized
      updatedAt = (Get-Date).ToUniversalTime().ToString('o')
    }
    ($payload | ConvertTo-Json) | Set-Content -Path $boundsFile -Encoding UTF8
    return $true
  }

  if ($Action -eq 'restore') {
    $b = $Bounds
    if (-not $b) { $b = Read-SavedBounds }
    if (-not $b) { return $false }
    $maximized = ($b.maximized -eq $true)
    $w = [int]$b.width
    $h = [int]$b.height
    $x = [int]$b.x
    $y = [int]$b.y
    if (-not $maximized -and ($w -lt 900 -or $h -lt 600)) { return $false }
    if (-not $maximized -and ($x -lt -800 -or $y -lt -200)) { return $false }
    return [JournalWinCtl]::RestoreBounds($hwnd, $x, $y, $w, $h, $maximized)
  }

  if ($Action -ne 'minimize' -and $Action -ne 'maximize') { return $false }
  return [JournalWinCtl]::Apply($hwnd, $Action)
}

if ($env:JOURNAL_WINDOW_HELPER -eq '1') {
  [Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
  [Console]::Out.WriteLine('READY')
  [Console]::Out.Flush()
  while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    if ($line -eq 'quit') { break }
    try {
      $cmd = $line | ConvertFrom-Json
      $action = [string]$cmd.action
      $title = Decode-Title ([string]$cmd.title) ([string]$cmd.titleB64)
      $ok = Invoke-JournalWindowAction $action $title $cmd
      if ($ok) {
        [Console]::Out.WriteLine('OK')
      } else {
        [Console]::Out.WriteLine('ERR')
      }
      [Console]::Out.Flush()
    } catch {
      [Console]::Out.WriteLine('ERR')
      [Console]::Out.Flush()
    }
  }
  exit 0
}

$action = $env:JOURNAL_WINDOW_ACTION
$title = Decode-Title $env:JOURNAL_WINDOW_TITLE $env:JOURNAL_WINDOW_TITLE_B64
[void](Invoke-JournalWindowAction $action $title)
