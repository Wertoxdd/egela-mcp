# prueba.ps1 - Prueba de viabilidad del servidor remoto (paso 8 de remote/README.md).
# Comprueba desde Supabase que eGela responde, que el extractor cabe en la CPU y que
# tu usuario de eGela coincide con tu correo. Tu contrasena solo se envia a eGela.
# Uso:  powershell -ExecutionPolicy Bypass -File remote\prueba.ps1

$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
$principal = "zlseavlewrvfqamfjrpm"

function UrlSafe([int]$n) {
  $b = New-Object byte[] $n
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  return ([Convert]::ToBase64String($b)).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

Write-Host "Prueba de viabilidad de egela-mcp" -ForegroundColor Green
$usuario = (Read-Host "Usuario de eGela (LDAP)").Trim()
$seguro = Read-Host "Contrasena de eGela" -AsSecureString
$correo = (Read-Host "Tu correo de la universidad (para comprobar la identidad)").Trim()

$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
try {
  $plano = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  $resp = Invoke-RestMethod -Method Post -Uri "https://egela.ehu.eus/login/token.php" `
    -Body @{ username = $usuario; password = $plano; service = "moodle_mobile_app" }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  $plano = $null
}
if (-not $resp.token) { throw "eGela no ha dado token: $($resp.error)" }
Write-Host "Token obtenido de eGela (no se muestra)."

$clave = UrlSafe 32
Push-Location $raiz
try {
  Write-Host ""
  Write-Host ">> Activando la clave de la prueba (responde Yes si pregunta)" -ForegroundColor Cyan
  npx --yes supabase@latest secrets set "PRUEBA_CLAVE=$clave" --project-ref $principal
  if ($LASTEXITCODE -ne 0) { throw "No se pudo guardar PRUEBA_CLAVE" }
  Start-Sleep -Seconds 8

  Write-Host ""
  Write-Host ">> Ejecutando la prueba desde Supabase..." -ForegroundColor Cyan
  $cuerpo = @{ token = $resp.token; email = $correo } | ConvertTo-Json
  $informe = Invoke-RestMethod -Method Post -Uri "https://$principal.supabase.co/functions/v1/prueba" `
    -Headers @{ "x-prueba-clave" = $clave } -ContentType "application/json" -Body $cuerpo -TimeoutSec 150
  Write-Host ""
  Write-Host "RESULTADO (copialo y pasaselo a Claude):" -ForegroundColor Green
  $informe | ConvertTo-Json -Depth 6
} finally {
  $resp = $null
  Write-Host ""
  Write-Host ">> Borrando la funcion de prueba y su clave (responde Yes si pregunta)" -ForegroundColor Cyan
  npx --yes supabase@latest functions delete prueba --project-ref $principal
  npx --yes supabase@latest secrets unset PRUEBA_CLAVE --project-ref $principal
  Pop-Location
}
