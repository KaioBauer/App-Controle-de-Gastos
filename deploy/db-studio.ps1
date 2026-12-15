# Abre o banco de produção do Kaixa no Prisma Studio (interface no navegador), pelo PowerShell.
#   .\deploy\db-studio.ps1 [-PortaLocal 15432] [-PortaStudio 5555]
# Cria um túnel SSH até o container do Postgres na VPS (o banco continua sem porta publicada)
# e roda o Prisma Studio localmente apontando para ele. Ctrl+C fecha o Studio e o túnel.
# ATENÇÃO: o Studio permite editar e apagar registros — são os dados reais.
param(
  [int]$PortaLocal = 15432,
  [int]$PortaStudio = 5555
)

$ErrorActionPreference = 'Stop'
$HostName = if ($env:KAIXA_HOST) { $env:KAIXA_HOST } else { 'root@2.24.114.161' }

# Descobre o IP do container do banco e as credenciais do .env de produção.
# O script remoto vai em base64 (sem \r): o PowerShell estraga aspas e quebras de linha ao chamar o ssh.
$remoto = @'
cd /opt/kaixa
id=$(docker compose -p kaixa ps -q db)
docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' "$id" | awk '{print $1}'
for k in POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB; do
  # printf '%s' "$(...)" tira a quebra de linha final, que senão iria junto no valor
  printf '%s' "$(grep "^$k=" .env | cut -d= -f2- | tr -d '\r' | sed -e 's/^["'\'']//' -e 's/["'\'']$//')" | base64 -w0
  echo
done
'@ -replace "`r", ''
$b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($remoto))
$saida = @(ssh $HostName "echo $b64 | base64 -d | sh")
if ($LASTEXITCODE -ne 0 -or $saida.Count -lt 4 -or -not $saida[0]) {
  Write-Error 'Não consegui ler o IP do banco ou as credenciais na VPS (o container "db" está rodando?).'
  exit 1
}
function ConvertFrom-B64([string]$s) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($s.Trim())) }
$ipBanco = $saida[0].Trim()
$usuario = ConvertFrom-B64 $saida[1]
$senha = ConvertFrom-B64 $saida[2]
$banco = ConvertFrom-B64 $saida[3]

Write-Host "Abrindo túnel: localhost:$PortaLocal -> ${ipBanco}:5432 (via $HostName)"
$tunel = Start-Process ssh -PassThru -NoNewWindow -ArgumentList @(
  '-N', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30',
  '-L', "127.0.0.1:${PortaLocal}:${ipBanco}:5432", $HostName
)

try {
  # Espera o túnel aceitar conexões (até ~20s)
  $pronto = $false
  for ($i = 0; $i -lt 40 -and -not $tunel.HasExited; $i++) {
    try {
      $tcp = New-Object Net.Sockets.TcpClient
      $tcp.Connect('127.0.0.1', $PortaLocal)
      $tcp.Close()
      $pronto = $true
      break
    } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $pronto) { throw "O túnel SSH não abriu (a porta $PortaLocal já está em uso?)." }

  $u = [Uri]::EscapeDataString($usuario)
  $p = [Uri]::EscapeDataString($senha)
  $env:DATABASE_URL = "postgresql://${u}:${p}@127.0.0.1:${PortaLocal}/${banco}"

  Write-Host "Prisma Studio em http://localhost:$PortaStudio  (Ctrl+C para sair)"
  Push-Location (Join-Path $PSScriptRoot '..')
  try {
    pnpm --filter '@financas/api' exec prisma studio --port $PortaStudio
  } finally {
    Pop-Location
  }
} finally {
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  if (-not $tunel.HasExited) { Stop-Process -Id $tunel.Id -Force -ErrorAction SilentlyContinue }
  Write-Host 'Túnel fechado.'
}
