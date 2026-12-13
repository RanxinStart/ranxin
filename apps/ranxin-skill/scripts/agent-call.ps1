$ErrorActionPreference = 'Stop'

$git = Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue |
    Select-Object -First 1
$roots = @(
    if ($git) { Split-Path -Parent (Split-Path -Parent $git.Source) }
    if ($env:ProgramFiles) { Join-Path $env:ProgramFiles 'Git' }
    if (${env:ProgramFiles(x86)}) { Join-Path ${env:ProgramFiles(x86)} 'Git' }
    if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'Programs/Git' }
)
$gitBash = $roots | ForEach-Object { Join-Path $_ 'bin/bash.exe' } |
    Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
    Select-Object -First 1
if (!$gitBash) {
    Write-Error '找不到 Git for Windows 的 Git Bash。请安装 Git for Windows，或将其 git.exe 加入 PATH。'
}

& $gitBash (Join-Path $PSScriptRoot 'agent-call.sh') @args
exit $LASTEXITCODE
