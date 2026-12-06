# Partage SoussDrive par Internet, le temps que cette fenêtre reste ouverte.
# Usage : pnpm share   (Ctrl+C pour tout arrêter)
#
# Deux tunnels Cloudflare gratuits, sans compte (cloudflared doit être installé) :
#   - l'un vers l'API (port 3000), dont l'app reçoit l'adresse par EXPO_PUBLIC_API_URL ;
#   - l'autre vers Metro (port 8081), qu'Expo annonce grâce à EXPO_PACKAGER_PROXY_URL.
# Les adresses changent à chaque lancement : renvoyez le nouveau lien à vos amis.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$logs = Join-Path $env:TEMP 'soussdrive-share'
New-Item -ItemType Directory -Force $logs | Out-Null

$started = @()

function Test-Port([int]$port) {
  [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

function Wait-Url([string]$url, [int]$seconds) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    try {
      Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5 | Out-Null
      return $true
    } catch {
      # Une réponse d'erreur HTTP prouve aussi que le serveur répond.
      if ($_.Exception.Response) { return $true }
      Start-Sleep -Seconds 1
    }
  }
  return $false
}

function Wait-PublicDns([string]$url, [int]$seconds) {
  $name = ([Uri]$url).Host
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (Resolve-DnsName $name -Server 1.1.1.1 -DnsOnly -ErrorAction SilentlyContinue) { return $true }
    Start-Sleep -Seconds 2
  }
  return $false
}

# Passe par le DNS de Cloudflare (DNS over HTTPS), jamais par celui de la box.
function Wait-TunnelHealth([string]$url, [int]$seconds) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    $code = curl.exe -s -o NUL -w '%{http_code}' --max-time 10 --doh-url https://1.1.1.1/dns-query $url
    if ($code -eq '200') { return $true }
    Start-Sleep -Seconds 2
  }
  return $false
}

function Start-Tunnel([int]$port, [string]$name) {
  $out = Join-Path $logs "tunnel-$name.log"
  $err = Join-Path $logs "tunnel-$name.err.log"
  Remove-Item $out, $err -ErrorAction SilentlyContinue
  $process = Start-Process cloudflared -PassThru -NoNewWindow `
    -ArgumentList @('tunnel', '--no-autoupdate', '--url', "http://127.0.0.1:$port") `
    -RedirectStandardOutput $out -RedirectStandardError $err
  $deadline = (Get-Date).AddSeconds(60)
  while ((Get-Date) -lt $deadline) {
    $found = Select-String -Path $out, $err -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue |
      Where-Object { $_.Matches[0].Value -ne 'https://api.trycloudflare.com' } |
      Select-Object -First 1
    if ($found) { return @{ Process = $process; Url = $found.Matches[0].Value } }
    if ($process.HasExited) { break }
    Start-Sleep -Milliseconds 500
  }
  throw "Le tunnel $name n'a pas démarré. Journal : $err"
}

try {
  if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
    throw "cloudflared est introuvable. Installez-le : winget install --id Cloudflare.cloudflared"
  }
  if (Test-Port 8081) {
    throw "Le port 8081 est déjà pris (un autre Expo tourne ?). Fermez-le, puis relancez pnpm share."
  }

  Write-Host '1/4  Base de données...'
  docker compose up -d db mail | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Docker ne répond pas : lancez Docker Desktop, puis relancez pnpm share.' }

  Write-Host '2/4  API...'
  if (Test-Port 3000) {
    Write-Host '     déjà lancée, elle est réutilisée.'
  } else {
    $api = Start-Process pnpm -PassThru -NoNewWindow -ArgumentList @('--filter', 'api', 'start:dev') `
      -RedirectStandardOutput (Join-Path $logs 'api.log') -RedirectStandardError (Join-Path $logs 'api.err.log')
    $started += $api
    if (-not (Wait-Url 'http://localhost:3000/health' 120)) { throw "L'API n'a pas démarré. Journal : $logs\api.log" }
  }

  Write-Host '3/4  Tunnels Cloudflare...'
  $apiTunnel = Start-Tunnel 3000 'api'
  $started += $apiTunnel.Process
  $metroTunnel = Start-Tunnel 8081 'metro'
  $started += $metroTunnel.Process
  # Le nom d'un tunnel met quelques secondes à être connu sur Internet. On attend que le DNS public
  # de Cloudflare le connaisse avant tout essai : interrogé trop tôt, le DNS de la box retiendrait
  # « ce nom n'existe pas » pendant plusieurs minutes, et l'app ne joindrait plus le serveur.
  foreach ($tunnel in $apiTunnel, $metroTunnel) {
    if (-not (Wait-PublicDns $tunnel.Url 90)) { throw "Le tunnel $($tunnel.Url) n'est pas connu sur Internet." }
  }
  if (-not (Wait-TunnelHealth "$($apiTunnel.Url)/health" 30)) { throw "L'API ne répond pas par le tunnel $($apiTunnel.Url)." }

  # exps:// : Expo Go charge l'app en HTTPS, par le tunnel (c'est aussi le lien du QR code d'Expo).
  $link = "exps://$(([Uri]$metroTunnel.Url).Host)"
  Write-Host ''
  Write-Host '=============================================================='
  Write-Host ' SoussDrive est accessible par Internet.'
  Write-Host " Lien à envoyer (à ouvrir dans Expo Go) : $link"
  Write-Host " API : $($apiTunnel.Url)"
  Write-Host ' Ctrl+C pour tout arrêter.'
  Write-Host '=============================================================='
  Write-Host ''

  Write-Host '4/4  Expo (premier chargement : environ une minute)...'
  $env:EXPO_PUBLIC_API_URL = $apiTunnel.Url
  $env:EXPO_PACKAGER_PROXY_URL = $metroTunnel.Url
  # -c : l'adresse de l'API est inscrite dans le code de l'app, il faut donc reconstruire le bundle.
  pnpm --filter mobile exec expo start --port 8081 -c
} finally {
  foreach ($p in $started) {
    if ($p -and -not $p.HasExited) { taskkill /PID $p.Id /T /F 2>$null | Out-Null }
  }
  Write-Host 'Partage arrêté : les tunnels sont fermés.'
}
