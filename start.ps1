$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}
Push-Location frontend
try {
    Invoke-Checked 'npm.cmd' @('ci')
    Invoke-Checked 'npm.cmd' @('run', 'build')
} finally { Pop-Location }
Push-Location backend
try {
    $python = '.\.venv\Scripts\python.exe'
    if (!(Test-Path $python)) { Invoke-Checked 'py' @('-3.12', '-m', 'venv', '.venv') }
    Invoke-Checked $python @('-m', 'pip', 'install', '-r', 'requirements.txt')
    if (!$env:PUBLIC_URL) { $env:PUBLIC_URL = 'http://127.0.0.1:8000' }
    Write-Host "Relovio: http://127.0.0.1:8000"
    Invoke-Checked $python @('-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8000')
} finally { Pop-Location }
