# ============================================================
# Gitee 通道 15 分钟冒烟：建仓 → PUT contents → GET 回读校验（循环约 15 分钟）
#
# 编码：UTF-8 with BOM（含中文的 .ps1 统一规范；PowerShell 5.1 才能正确解析中文）
# 执行者：B 机 DSH（手动执行本脚本，不注册计划任务、不无人值守）
# 凭据：环境变量 GITEE_TOKEN 注入（本文件不含任何令牌；GITEE_OWNER 可选，
#       不传则通过 /user 接口自动识别当前登录名）。
# 说明：Gitee v5 Contents API，与导出器 lib/channels.js 中 Gitee 适配器同源验证。
# 结果：逐轮写入同目录 smoke-gitee-result.txt；写盘前统一 redact access_token 参数（P3-4）；
#       有失败轮次退出码为 1。
# ============================================================
param(
    [string]$Owner = $env:GITEE_OWNER,
    [string]$RepoName = 'waker-status-smoke',
    [string]$Branch = 'master',
    [int]$DurationMinutes = 15,
    [int]$IntervalSeconds = 60
)

$ErrorActionPreference = 'Stop'
$api = 'https://gitee.com/api/v5'
$log = Join-Path $PSScriptRoot 'smoke-gitee-result.txt'

function W($m) {
    # P3-4：异常消息可能包含带 access_token 的 URI，写结果文件/控制台前统一脱敏
    $safe = ([string]$m) -replace 'access_token=[^&\s]+', 'access_token=<REDACTED>'
    $line = ('[' + (Get-Date -Format 'HH:mm:ss') + '] ' + $safe)
    Add-Content -Path $log -Value $line -Encoding UTF8
    Write-Host $line
}

$token = $env:GITEE_TOKEN
if (-not $token) {
    Write-Host '缺少环境变量 GITEE_TOKEN（由配置注入），退出'
    exit 2
}

W ('开始 Gitee 冒烟：时长=' + $DurationMinutes + ' 分钟，间隔=' + $IntervalSeconds + ' 秒，分支=' + $Branch)

# 1) owner 自动识别
if (-not $Owner) {
    try {
        $me = Invoke-RestMethod -Method Get -Uri ($api + '/user?access_token=' + $token) -TimeoutSec 20
        $Owner = $me.login
        W ('Owner 自动识别：' + $Owner)
    } catch {
        W ('无法获取当前用户：' + $_.Exception.Message)
        exit 2
    }
}

# 2) 确保仓库存在（不存在则创建私有仓 auto_init）
$repoUrl = $api + '/repos/' + $Owner + '/' + $RepoName
$exists = $false
try {
    $null = Invoke-RestMethod -Method Get -Uri ($repoUrl + '?access_token=' + $token) -TimeoutSec 20
    $exists = $true
} catch { $exists = $false }
if (-not $exists) {
    try {
        $body = @{ access_token = $token; name = $RepoName; private = $true; auto_init = $true } | ConvertTo-Json
        $null = Invoke-RestMethod -Method Post -Uri ($api + '/user/repos') -Body $body -ContentType 'application/json; charset=utf-8' -TimeoutSec 30
        W ('已创建私有仓：' + $Owner + '/' + $RepoName)
        Start-Sleep -Seconds 3
    } catch {
        W ('建仓失败：' + $_.Exception.Message)
        exit 1
    }
} else {
    W ('仓库已存在：' + $Owner + '/' + $RepoName)
}

# 3) 循环 PUT → GET 回读校验
$contentUrl = $repoUrl + '/contents/status.json'
$ok = 0
$fail = 0
$round = 0
$end = (Get-Date).AddMinutes($DurationMinutes)
do {
    $round++
    try {
        $payload = @{ round = $round; ts = (Get-Date).ToString('o'); msg = 'smoke' } | ConvertTo-Json -Compress
        $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($payload))
        $sha = $null
        try {
            $cur = Invoke-RestMethod -Method Get -Uri ($contentUrl + '?access_token=' + $token) -TimeoutSec 20
            if ($cur -and $cur.sha) { $sha = $cur.sha }
        } catch { }
        $body = @{
            access_token = $token
            content      = $b64
            message      = ('smoke r' + $round)
            branch       = $Branch
        }
        if ($sha) { $body.sha = $sha }
        $null = Invoke-RestMethod -Method Put -Uri $contentUrl -Body ($body | ConvertTo-Json) `
            -ContentType 'application/json; charset=utf-8' -TimeoutSec 20
        $back = Invoke-RestMethod -Method Get -Uri ($contentUrl + '?access_token=' + $token + '&ref=' + $Branch) -TimeoutSec 20
        $decoded = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($back.content -replace '\s', '')))
        if ($decoded -eq $payload) {
            $ok++
            W ('round ' + $round + ' PASS（PUT→GET 回读一致）')
        } else {
            $fail++
            W ('round ' + $round + ' FAIL（回读内容与写入不一致）')
        }
    } catch {
        $fail++
        W ('round ' + $round + ' FAIL ' + $_.Exception.Message)
    }
    if ((Get-Date) -lt $end) { Start-Sleep -Seconds $IntervalSeconds }
} while ((Get-Date) -lt $end)

W ('结束：PASS=' + $ok + ' FAIL=' + $fail + '（总时长约 ' + $DurationMinutes + ' 分钟）')
if ($fail -gt 0) { exit 1 } else { exit 0 }
