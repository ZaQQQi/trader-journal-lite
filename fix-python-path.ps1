$ErrorActionPreference = "Stop"

$pyHome = Join-Path $env:LOCALAPPDATA "Programs\Python\Python313"
$pyScripts = Join-Path $pyHome "Scripts"
$pyLauncher = Join-Path $env:LOCALAPPDATA "Programs\Python\Launcher"

$front = @($pyHome, $pyScripts)
if (Test-Path (Join-Path $pyLauncher "py.exe")) {
    $front += $pyLauncher
}

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ([string]::IsNullOrEmpty($userPath)) {
    $userPath = ""
}

$existing = @()
if ($userPath.Trim()) {
    $existing = $userPath -split ";" | ForEach-Object { $_.Trim() } | Where-Object { $_ }
}

$frontSet = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($p in $front) { [void]$frontSet.Add($p) }

$rest = $existing | Where-Object { -not $frontSet.Contains($_) }
$newPath = ($front + $rest) -join ";"

[Environment]::SetEnvironmentVariable("Path", $newPath, "User")

Write-Host "[OK] User PATH now starts with:"
foreach ($p in $front) {
    Write-Host ("  " + $p)
}

$python = Join-Path $pyHome "python.exe"
& $python --version
