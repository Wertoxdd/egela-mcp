# Despliega egela-mcp en Vercel desde tu PC. Ejecútalo en PowerShell desde la carpeta del repositorio:
#   powershell -ExecutionPolicy Bypass -File .\web\desplegar.ps1
# Los secretos se generan aquí, se suben a Vercel y no se muestran ni se guardan en ningún archivo.

# "Continue": en PowerShell 5.1, "Stop" convierte cualquier aviso de npx en error. Se comprueba $LASTEXITCODE.
$ErrorActionPreference = "Continue"
function Paso($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function Fallo($t) { Write-Host $t -ForegroundColor Red; exit 1 }
function Secreto([int]$n) {
  $b = New-Object byte[] $n
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  return $b
}
function Hex($b) { -join ($b | ForEach-Object { $_.ToString("x2") }) }

$raiz = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $raiz "web\package.json"))) { $raiz = (Get-Location).Path }
Set-Location $raiz
$vercel = "vercel@latest"

Paso "1/6 Traer los cambios y subirlos a GitHub"
if (Test-Path ".\egela-vercel.bundle") {
  git fetch .\egela-vercel.bundle main:refs/remotes/bundle/main
  if ($LASTEXITCODE -ne 0) { Fallo "No se pudo leer egela-vercel.bundle." }
  git merge --ff-only bundle/main
  if ($LASTEXITCODE -ne 0) { Fallo "No se pudieron aplicar los cambios (¿tienes cambios sin guardar?). Prueba: git stash" }
  Remove-Item .\egela-vercel.bundle
}
git push origin main
if ($LASTEXITCODE -ne 0) { Write-Host "Aviso: no se pudo hacer git push. Sigo con el despliegue." -ForegroundColor Yellow }

Set-Location (Join-Path $raiz "web")

Paso "2/6 Entrar en Vercel (se abre el navegador; entra con GitHub)"
npx --yes $vercel whoami 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  npx --yes $vercel login
  if ($LASTEXITCODE -ne 0) { Fallo "No se pudo entrar en Vercel." }
}

Paso "3/6 Crear o enlazar el proyecto egela-mcp"
npx --yes $vercel link --yes --project egela-mcp
if ($LASTEXITCODE -ne 0) { Fallo "No se pudo crear o enlazar el proyecto en Vercel." }

Paso "4/6 Base de datos Neon"
$tieneBd = (npx --yes $vercel env ls production 2>$null | Out-String) -match "DATABASE_URL"
if (-not $tieneBd) {
  npx --yes $vercel integration add neon
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Añádela a mano: vercel.com > proyecto egela-mcp > Storage > Create Database > Neon > región Frankfurt > Connect." -ForegroundColor Yellow
    Read-Host "Cuando esté conectada, pulsa Enter"
  }
}

Paso "5/6 Secretos (generados aquí, no se muestran)"
$existentes = npx --yes $vercel env ls production 2>$null | Out-String
function Subir($nombre, $valor, [switch]$Publico) {
  if ($existentes -match "\b$nombre\b") { Write-Host "  $nombre ya existe, no se cambia"; return }
  $tipo = if ($Publico) { "--no-sensitive" } else { "--sensitive" }
  npx --yes $vercel env add $nombre --environment production --value $valor $tipo --yes 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) { Fallo "No se pudo guardar $nombre en Vercel." }
  Write-Host "  $nombre guardado"
}
Subir "EGELA_ENC_KEY" ([Convert]::ToBase64String((Secreto 32)))
Subir "TRANSACTION_SECRET" (Hex (Secreto 32))
Subir "CRON_SECRET" (Hex (Secreto 24))
Subir "PUBLIC_BASE_URL" "https://egela-mcp.vercel.app" -Publico

Paso "6/6 Crear las tablas y publicar"
$tmp = ".env.migracion"
npx --yes $vercel env pull $tmp --environment=production --yes | Out-Null
try {
  if (-not (Test-Path node_modules)) { npm ci --silent }
  node --env-file=$tmp scripts/migrate.mjs
  if ($LASTEXITCODE -ne 0) { Fallo "Falló la migración de la base de datos." }
} finally {
  if (Test-Path $tmp) { Remove-Item $tmp -Force }
}
npx --yes $vercel deploy --prod --yes
if ($LASTEXITCODE -ne 0) { Fallo "Falló el despliegue." }

$r = Invoke-RestMethod "https://egela-mcp.vercel.app/.well-known/oauth-authorization-server" -ErrorAction SilentlyContinue
if ($r.issuer -eq "https://egela-mcp.vercel.app") {
  Write-Host "`nRESULTADO: egela-mcp funcionando en https://egela-mcp.vercel.app" -ForegroundColor Green
} else {
  Write-Host "`nRESULTADO: publicado, pero https://egela-mcp.vercel.app no responde como se esperaba. Copia esta ventana y pásamela." -ForegroundColor Yellow
}
