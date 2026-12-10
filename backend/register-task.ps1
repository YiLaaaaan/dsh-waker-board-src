# ============================================================
# 高危操作确认书（必读）
# ------------------------------------------------------------
# 本脚本会创建/覆盖 2 个 Windows 计划任务（修改系统调度配置）：
#   1) DSH-WakerExporter          —— 用户登录触发，经 wscript 隐藏启动 run-daemon.cmd（常驻）
#   2) DSH-WakerExporter-Watchdog —— 每 5 分钟一次性触发，看门狗检活并拉起（watchdog.cmd）
#
# ⚠ 为什么用 wscript 而不是直接 cmd：
#   实测（2026-12-10）任务动作为 cmd.exe 时，node 与任务外壳共享控制台，
#   控制台一旦被关闭（关窗口/父进程退出），node 收到 0xC000013A 被连带杀死。
#   wscript 启动的 cmd 独占隐藏控制台，父进程退出不再连坐。
#   ⚠ start-hidden.vbs 必须与本脚本同目录。
#
# ⚠ 必须由用户当面确认后、由用户本人在【提权 PowerShell】中执行。
# ⚠ 禁止无人值守自动运行；B 机 DSH 只负责转交本脚本，不得代为执行。
#
# 卸载：
#   Unregister-ScheduledTask -TaskName DSH-WakerExporter -Confirm:$false
#   Unregister-ScheduledTask -TaskName DSH-WakerExporter-Watchdog -Confirm:$false
#
# 执行者：用户（当面确认后手动执行，需 UAC 提权）
# ============================================================
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$out = Join-Path $root 'task-register-result.txt'
function W($m) {
    $line = ('[' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '] ' + $m)
    Add-Content -Path $out -Value $line -Encoding UTF8
    Write-Host $line
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    W '需要管理员权限：请用提权 PowerShell 重新执行本脚本'
    exit 2
}

Set-Content -Path $out -Value ('开始 ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')) -Encoding UTF8
$user = "$env:USERDOMAIN\$env:USERNAME"

try {
    # ---------- 任务 1：登录触发（常驻） ----------
    $t1 = New-ScheduledTaskTrigger -AtLogOn -User $user
    $s1 = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew `
        -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
        -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    $p1 = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
    # 隐藏启动器：node 独占隐藏控制台，避免父控制台关闭时把导出器连带杀死
    # （2026-12-10 实测：任务动作为 cmd.exe 时，控制台被关 → 0xC000013A，进程消失）
    $vbsPath = Join-Path $root 'start-hidden.vbs'
    if (-not (Test-Path $vbsPath)) {
        throw ('缺少隐藏启动器：' + $vbsPath + '（应与本脚本同目录）')
    }
    $a1 = New-ScheduledTaskAction -Execute 'C:\Windows\System32\wscript.exe' `
        -Argument ('"' + $vbsPath + '"') `
        -WorkingDirectory $root
    Register-ScheduledTask -TaskName 'DSH-WakerExporter' -Action $a1 -Trigger $t1 `
        -Settings $s1 -Principal $p1 -Force `
        -Description 'DSH 派单看板 B 机 status.json 导出器常驻（登录触发；wscript 隐藏启动，避免控制台连坐）' | Out-Null
    W '任务1 DSH-WakerExporter 已注册（登录触发）'

    # ---------- 任务 2：每 5 分钟一次性触发（看门狗） ----------
    # 先尝试 PS 原生一次性触发+重复间隔；低版本兼容性差时降级 schtasks 分钟计划
    $ok2 = $false
    try {
        $t2 = New-ScheduledTaskTrigger -Once -At ((Get-Date).AddMinutes(1)) `
            -RepetitionInterval (New-TimeSpan -Minutes 5) `
            -RepetitionDuration ([TimeSpan]::MaxValue)
        $ok2 = $true
    } catch {
        try {
            $t2 = New-ScheduledTaskTrigger -Once -At ((Get-Date).AddMinutes(1)) `
                -RepetitionInterval (New-TimeSpan -Minutes 5)
            $ok2 = $true
        } catch { $ok2 = $false }
    }
    $s2 = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew `
        -ExecutionTimeLimit (New-TimeSpan -Minutes 4) `
        -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    $a2 = New-ScheduledTaskAction -Execute 'cmd.exe' `
        -Argument ('/c "' + (Join-Path $root 'watchdog.cmd') + '"') `
        -WorkingDirectory $root
    if ($ok2) {
        Register-ScheduledTask -TaskName 'DSH-WakerExporter-Watchdog' -Action $a2 -Trigger $t2 `
            -Settings $s2 -Principal $p1 -Force `
            -Description 'DSH 派单看板导出器看门狗（每 5 分钟检活，死则拉起）' | Out-Null
        W '任务2 DSH-WakerExporter-Watchdog 已注册（一次性触发+每5分钟重复）'
    } else {
        $tr = '/TR "\"' + (Join-Path $root 'watchdog.cmd') + '\""'
        $cmd = 'schtasks /Create /F /TN "DSH-WakerExporter-Watchdog" /SC MINUTE /MO 5 /RL HIGHEST ' + $tr
        Invoke-Expression $cmd | Out-Null
        W '任务2 DSH-WakerExporter-Watchdog 已注册（schtasks 分钟计划，每5分钟）'
    }

    # ---------- 启动并核验 ----------
    Start-ScheduledTask -TaskName 'DSH-WakerExporter'
    Start-ScheduledTask -TaskName 'DSH-WakerExporter-Watchdog'
    Start-Sleep -Seconds 3
    foreach ($n in @('DSH-WakerExporter', 'DSH-WakerExporter-Watchdog')) {
        $t = Get-ScheduledTask -TaskName $n
        $i = Get-ScheduledTaskInfo -TaskName $n
        W ($n + ' 状态=' + $t.State + ' 上次结果=' + $i.LastTaskResult)
    }
    W 'OK：双计划任务已就绪。'
    W '验证看门狗：结束导出器 node 进程，5 分钟内 exporter.log 应出现 [watchdog] 已拉起 记录（结果写 SMOKE.md）。'
} catch {
    W ('失败: ' + $_.Exception.Message)
    W ('位置: ' + $_.InvocationInfo.PositionMessage)
    exit 1
}
