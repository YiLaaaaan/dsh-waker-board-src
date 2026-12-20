# ============================================================
# 高危操作确认书（必读）
# ------------------------------------------------------------
# 本脚本会创建/覆盖 2 个 Windows 计划任务（修改系统调度配置）：
#   1) DSH-WakerExporter          —— 登录 + 开机触发，经 wscript 隐藏启动 run-daemon.cmd（常驻）
#   2) DSH-WakerExporter-Watchdog —— 每 5 分钟一次性触发，看门狗检活并拉起（watchdog.cmd）
#
# ⚠ 必须由用户当面确认后、由用户本人在【提权 PowerShell】中执行。
# ⚠ 禁止无人值守自动运行；B 机 DSH 只负责转交本脚本，不得代为执行。
#
# 变更（2026-12-18）：
#   - 两个任务统一为普通权限（RunLevel Limited）+ 当前用户 + Interactive（仅用户登录时运行）
#   - 任务2 看门狗改用 schtasks /SC MINUTE /MO 5 注册（原 Register-ScheduledTask +
#     RepetitionDuration=MaxValue 会注册后任务消失）；不再加 /RL HIGHEST
#   - 任务1 自带 Logon + Boot 双触发（不再需要包装脚本）
#   - 自检改为：任务存在 + State Ready、NextRun 非空（看门狗）、LastTaskResult=0 才打印 OK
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
    # ---------- 任务 1：登录 + 开机触发（常驻，普通权限） ----------
    $t1 = New-ScheduledTaskTrigger -AtLogOn -User $user
    $tBoot = New-ScheduledTaskTrigger -AtStartup
    $s1 = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew `
        -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
        -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    # 普通权限（Limited）：不能继续用 Highest——看门狗要能结束并重启 daemon，两者必须同档
    $p1 = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    # 隐藏启动器：node 独占隐藏控制台，避免父控制台关闭时把导出器连带杀死
    # （2026-12-10 实测：任务动作为 cmd.exe 时，控制台被关 → 0xC000013A，进程消失）
    $vbsPath = Join-Path $root 'start-hidden.vbs'
    if (-not (Test-Path $vbsPath)) {
        throw ('缺少隐藏启动器：' + $vbsPath + '（应与本脚本同目录）')
    }
    $a1 = New-ScheduledTaskAction -Execute 'C:\Windows\System32\wscript.exe' `
        -Argument ('"' + $vbsPath + '"') `
        -WorkingDirectory $root
    Register-ScheduledTask -TaskName 'DSH-WakerExporter' -Action $a1 -Trigger @($t1, $tBoot) `
        -Settings $s1 -Principal $p1 -Force `
        -Description 'DSH 派单看板 B 机 status.json 导出器常驻（登录+开机触发；普通权限；wscript 隐藏启动）' | Out-Null
    W '任务1 DSH-WakerExporter 已注册（登录+开机触发，普通权限）'

    # ---------- 任务 2：每 5 分钟检活（schtasks 注册，普通权限） ----------
    $wd = Join-Path $root 'watchdog.cmd'
    $wdVbs = Join-Path $root 'start-watchdog-hidden.vbs'
    if (-not (Test-Path $wd)) {
        throw ('缺少看门狗脚本：' + $wd)
    }
    if (-not (Test-Path $wdVbs)) {
        throw ('缺少看门狗隐藏启动器：' + $wdVbs)
    }
    # 经 wscript 隐藏启动：任务动作为 cmd 会在交互会话弹出 Windows Terminal 窗口（每 5 分钟闪一次）
    $tr = 'wscript.exe ' + $wdVbs
    & schtasks.exe /Delete /TN 'DSH-WakerExporter-Watchdog' /F 2>$null | Out-Null
    & schtasks.exe /Create /F /TN 'DSH-WakerExporter-Watchdog' /TR $tr /SC MINUTE /MO 5 | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw ('schtasks 创建看门狗失败 exit=' + $LASTEXITCODE)
    }
    W '任务2 DSH-WakerExporter-Watchdog 已注册（schtasks 每5分钟，普通权限）'

    # ---------- 启动并核验 ----------
    Start-ScheduledTask -TaskName 'DSH-WakerExporter'
    & schtasks.exe /Run /TN 'DSH-WakerExporter-Watchdog' | Out-Null
    Start-Sleep -Seconds 5

    $fail = $false
    foreach ($n in @('DSH-WakerExporter', 'DSH-WakerExporter-Watchdog')) {
        $t = Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue
        if (-not $t) {
            W ('自检失败：任务不存在 ' + $n)
            $fail = $true
            continue
        }
        $i = Get-ScheduledTaskInfo -TaskName $n
        W ($n + ' 状态=' + $t.State + ' RunLevel=' + $t.Principal.RunLevel + ' 登录方式=' + $t.Principal.LogonType + ' 上次结果=' + $i.LastTaskResult + ' 下次运行=' + $i.NextRunTime)
        if ($t.State -ne 'Ready' -and $t.State -ne 'Running') {
            W ('自检失败：状态异常 ' + $n + ' ' + $t.State)
            $fail = $true
        }
        if ($n -eq 'DSH-WakerExporter-Watchdog' -and -not $i.NextRunTime) {
            W '自检失败：看门狗 NextRunTime 为空'
            $fail = $true
        }
        if ($i.LastTaskResult -ne 0) {
            W ('自检失败：LastTaskResult≠0 ' + $n + ' = ' + $i.LastTaskResult)
            $fail = $true
        }
    }
    if ($fail) {
        throw '自检未通过（见上）'
    }
    W 'OK：双计划任务已就绪（普通权限，登录+开机触发 + 每5分钟看门狗）。'
    W '验证看门狗：结束导出器 node 进程，5 分钟内 exporter.log 应出现 [watchdog] 已拉起 记录（结果写 SMOKE.md）。'
} catch {
    W ('失败: ' + $_.Exception.Message)
    W ('位置: ' + $_.InvocationInfo.PositionMessage)
    exit 1
}
