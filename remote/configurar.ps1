# configurar.ps1 - Configura y despliega egela-mcp: secretos, Auth, funciones y extractor.
# Los secretos se generan en este ordenador y van directos a Supabase: no pasan por ningun chat.
# Uso (desde la carpeta del repo):  powershell -ExecutionPolicy Bypass -File remote\configurar.ps1

$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
$principal = "zlseavlewrvfqamfjrpm"   # proyecto eGela MCP
$organizacion = "wktvgmveybwplljinivn" # organizacion de Supabase
$nombreExtractor = "eGela Extractor"    # proyecto aparte, solo para extraer texto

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

# --- Proyecto extractor (aislado: sin acceso a la clave ni a los tokens) ---------
function Proyectos { return (npx --yes supabase@latest projects list -o json | Out-String | ConvertFrom-Json) }
function RefDe($p) { if ($p.ref) { return $p.ref } else { return $p.id } }

$extractor = Proyectos | Where-Object { $_.name -eq $nombreExtractor } | Select-Object -First 1
if ($extractor) {
  $refExtractor = RefDe $extractor
  Write-Host ""
  Write-Host "El proyecto '$nombreExtractor' ya existe ($refExtractor): se reutiliza."
} else {
  $passExtractor = UrlSafe 32
  Ejecutar "Crear el proyecto '$nombreExtractor' (gratuito, region UE)" {
    npx --yes supabase@latest projects create $nombreExtractor --org-id $organizacion --region eu-west-1 --db-password $passExtractor
  }
  $extractor = Proyectos | Where-Object { $_.name -eq $nombreExtractor } | Select-Object -First 1
  if (-not $extractor) { throw "No encuentro el proyecto recien creado." }
  $refExtractor = RefDe $extractor
}

Write-Host ""
Write-Host ">> Esperando a que '$nombreExtractor' este listo (puede tardar unos minutos)" -ForegroundColor Cyan
for ($i = 0; $i -lt 60; $i++) {
  $estado = (Proyectos | Where-Object { (RefDe $_) -eq $refExtractor } | Select-Object -First 1).status
  if ($estado -eq "ACTIVE_HEALTHY") { break }
  Write-Host "   estado: $estado"
  Start-Sleep -Seconds 10
}
if ($estado -ne "ACTIVE_HEALTHY") { throw "El proyecto extractor no ha arrancado a tiempo. Vuelve a ejecutar el script en unos minutos." }
$urlExtractor = "https://$refExtractor.supabase.co/functions/v1/extract"

Push-Location (Join-Path $raiz "extractor")
try {
  Ejecutar "Vincular el proyecto extractor (si pide la contrasena de la base de datos, pulsa Enter)" {
    npx --yes supabase@latest link --project-ref $refExtractor
  }
  Ejecutar "Guardar EXTRACTOR_SECRET en el extractor" {
    npx --yes supabase@latest secrets set "EXTRACTOR_SECRET=$secretoExtractor"
  }
  Ejecutar "Desplegar el extractor" {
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
    "EXTRACTOR_URL=$urlExtractor",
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
