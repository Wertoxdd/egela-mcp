# configurar.ps1 - Configura y despliega egela-mcp: secretos, Auth, funciones y extractor.
# Los secretos se generan en este ordenador y van directos a Supabase: no pasan por ningun chat.
# Uso (desde la carpeta del repo):  powershell -ExecutionPolicy Bypass -File remote\configurar.ps1

$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
$principal = "zlseavlewrvfqamfjrpm"   # proyecto eGela MCP
$zentabsync = "rpqcmaywyyazlodpzdnq"  # proyecto Zen TabSync (aloja el extractor)

function Bytes([int]$n) {
  $b = New-Object byte[] $n
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  return ,$b
}
function UrlSafe([int]$n) {
  return ([Convert]::ToBase64String((Bytes $n))).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}
function Ejecutar([string]$desc, [scriptblock]$cmd) {
  Write-Host ""
  Write-Host ">> $desc" -ForegroundColor Cyan
  & $cmd
  if ($LASTEXITCODE -ne 0) { throw "Ha fallado: $desc" }
}

Write-Host "Configuracion de egela-mcp" -ForegroundColor Green
Write-Host "Se generan tres secretos en este ordenador. Ninguno se muestra ni se sube a GitHub."

$claveCifrado = [Convert]::ToBase64String((Bytes 32))
$passApp = UrlSafe 32
$secretoExtractor = UrlSafe 48

# --- Supabase CLI ------------------------------------------------------------
Ejecutar "Iniciar sesion en Supabase (se abre el navegador)" { npx --yes supabase@latest login }

Push-Location (Join-Path $raiz "extractor")
try {
  Ejecutar "Vincular el proyecto Zen TabSync (si pide la contrasena de la base de datos, pulsa Enter)" {
    npx --yes supabase@latest link --project-ref $zentabsync
  }
  Ejecutar "Guardar EXTRACTOR_SECRET en Zen TabSync" {
    npx --yes supabase@latest secrets set "EXTRACTOR_SECRET=$secretoExtractor"
  }
  Ejecutar "Desplegar el extractor en Zen TabSync" {
    npx --yes supabase@latest functions deploy extract --no-verify-jwt --use-api
  }
} finally { Pop-Location }

$envFile = Join-Path $env:TEMP ("egela-" + [guid]::NewGuid().ToString() + ".env")
Push-Location $raiz
try {
  Ejecutar "Vincular el proyecto eGela MCP (si pide la contrasena de la base de datos, pulsa Enter)" {
    npx --yes supabase@latest link --project-ref $principal
  }
  # El CLI guarda la direccion del pooler al vincular: se lee de ahi.
  $pooler = $null
  $poolerFile = Join-Path $raiz "supabase\.temp\pooler-url"
  if (Test-Path $poolerFile) {
    $contenido = Get-Content $poolerFile -Raw
    if ($contenido -match '@([a-z0-9.-]+\.pooler\.supabase\.com)') { $pooler = $Matches[1] }
  }
  if ($pooler) {
    Write-Host "Host del pooler detectado: $pooler"
  } else {
    Write-Host "No he podido detectar el host del pooler." -ForegroundColor Yellow
    Write-Host "En el panel pulsa 'Connect' (arriba), elige 'Transaction pooler' y copia la parte entre '@' y ':6543'."
    Start-Process "https://supabase.com/dashboard/project/${principal}?showConnect=true"
    do {
      $pooler = (Read-Host "Pega el host").Trim()
    } until ($pooler -match '^[a-z0-9.-]+\.pooler\.supabase\.com$')
  }
  $dbUrl = "postgresql://egela_app.${principal}:${passApp}@${pooler}:6543/postgres"

  $lineas = @(
    "EGELA_DB_URL=$dbUrl",
    "EGELA_ENC_KEYS={`"1`":`"$claveCifrado`"}",
    "EGELA_ENC_CURRENT=1",
    "EXTRACTOR_SECRET=$secretoExtractor",
    "EGELA_IDENTITY_CHECK=estricto"
  )
  [IO.File]::WriteAllLines($envFile, $lineas)
  Ejecutar "Guardar los secretos en eGela MCP" { npx --yes supabase@latest secrets set --env-file $envFile }
} finally {
  if (Test-Path $envFile) { Remove-Item $envFile -Force }
}
try {
  Ejecutar "Aplicar la configuracion de Auth (OAuth, registro solo EHU, URL de la web)" {
    npx --yes supabase@latest config push --yes
  }
  Ejecutar "Desplegar las funciones mcp, cuenta y prueba" {
    npx --yes supabase@latest functions deploy mcp cuenta prueba --use-api
  }
} finally { Pop-Location }

# --- Copia de seguridad local y contrasena del rol -----------------------------
$archivo = Join-Path $env:USERPROFILE "egela-secretos.txt"
@"
SECRETOS DE egela-mcp - NO LOS COMPARTAS NI LOS SUBAS A GITHUB.
Guardalos en un gestor de contrasenas y borra este archivo.

Clave de cifrado (si la pierdes, todos tendran que volver a vincular):
EGELA_ENC_KEYS={"1":"$claveCifrado"}

Contrasena del rol egela_app:
$passApp

Secreto del extractor:
$secretoExtractor
"@ | Set-Content -Path $archivo -Encoding UTF8

$sql = "alter role egela_app with password '$passApp';"
Set-Clipboard -Value $sql
Write-Host ""
Write-Host "Ultimo paso: contrasena del rol egela_app" -ForegroundColor Green
Write-Host "Se abre el SQL Editor de eGela MCP. La linea ya esta en tu portapapeles:"
Write-Host "pegala (Ctrl+V) y pulsa Run. Despues vuelve aqui y pulsa Enter."
Start-Process "https://supabase.com/dashboard/project/${principal}/sql/new"
Read-Host "Pulsa Enter cuando la hayas ejecutado"
Set-Clipboard -Value " "

Write-Host ""
Write-Host "Listo. Copia de seguridad de los secretos en: $archivo" -ForegroundColor Green
Write-Host "Guardala en un gestor de contrasenas y borra el archivo."
