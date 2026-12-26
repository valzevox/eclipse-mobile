# scripts/watch-yt-login.ps1 — Live ADB logcat monitor for YouTube login & playlist import on MuMu
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$device = "127.0.0.1:7555"

& $adb connect $device | Out-Null
& $adb -s $device logcat -c
Write-Host "[watch-yt-login] Listening on $device ... (Ctrl+C to stop)" -ForegroundColor Cyan

& $adb -s $device logcat -v time | ForEach-Object {
  if ($_ -match "ytm-auth|intercept-cookie|account_menu|FEplaylist|playlist-import|fetchWithCookie|CapacitorCookies|eclipseQuick|addImportedTracks|Đã nhập|chưa có playlist|library source|switchAccount|Set-Cookie|LOGGED_IN|Báo cáo đồng bộ|Capacitor/Console.*(error|warn|playlist|account|sync)") {
    Write-Host $_
  }
}
