# Run as Administrator in PowerShell to keep QuanNguyenS Dashboard & Cloudflare Tunnel
# running automatically at Windows boot (even before login) and prevent AC sleep.

$ErrorActionPreference = 'Stop'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host '[ERROR] Hay mo PowerShell bang "Run as Administrator" roi chay lai script nay.' -ForegroundColor Red
  exit 1
}

Write-Host '[1/3] Tat che do Sleep & Hibernate khi cam sac (AC)...' -ForegroundColor Cyan
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0

Write-Host '[2/3] Tao Windows Scheduled Task tu khoi dong PM2 khi bat may (chay ngam duoi tai khoan ASUS)...' -ForegroundColor Cyan
$pm2Cmd = (Get-Command pm2.cmd -ErrorAction Stop).Source
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$pm2Cmd`" resurrect"
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType S4U -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName 'QNS-PM2-AtStartup' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null

Write-Host '[3/3] Kiem tra PM2 hien tai va luu danh sach process...' -ForegroundColor Cyan
Set-Location 'd:\Quản Lý QNS'
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

Write-Host '[DONE] Hoan tat! Website va Tunnel se tu bat ngay khi khoi dong Windows.' -ForegroundColor Green
