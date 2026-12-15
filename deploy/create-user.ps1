# Cria um usuário do Kaixa em produção (ou redefine a senha de um existente), pelo PowerShell.
#   .\deploy\create-user.ps1
# Pergunta o usuário e a senha aqui (a senha não aparece na tela) e envia pela entrada do SSH:
# nada vai para a linha de comando nem para o histórico.
$HostName = if ($env:KAIXA_HOST) { $env:KAIXA_HOST } else { 'root@2.24.114.161' }

$usuario = (Read-Host 'Usuário').Trim()
$secure = Read-Host 'Senha (mín. 8 caracteres)' -AsSecureString
$senha = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
if (-not $usuario -or $senha.Length -lt 8) {
  Write-Error 'Usuário obrigatório e senha com pelo menos 8 caracteres.'
  exit 1
}

# Acentos chegam certos no servidor
$OutputEncoding = New-Object Text.UTF8Encoding $false
"$usuario`n$senha`n" | ssh $HostName 'cd /opt/kaixa && docker compose -p kaixa exec -T api node dist/cli/create-user.js'
exit $LASTEXITCODE
