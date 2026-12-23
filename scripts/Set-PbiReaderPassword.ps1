<#
.SYNOPSIS
  Stores the pbi-reader-password secret in an environment's Key Vault.

.DESCRIPTION
  Sets the password for the read-only pbi_reader SQL user (used by the Power BI reports in
  arc_lodging_reports). Run it once after the first deploy of an environment, and again to rotate.

  It assumes the tenant and infrastructure already exist. It:
    1. Checks you are signed in (az login) and on the expected subscription.
    2. Finds the environment's Key Vault in its resource group (kv-<prefix>-<suffix>).
    3. Asks for a password, or generates a strong one if you press Enter.
    4. Stores it as the pbi-reader-password secret. The value is passed through a temporary file, not the command line.

  After it runs, re-run the "Test and deploy" workflow so the pbi_reader SQL user is created or updated
  with the new password. Copy the same password into the Power BI data source (see -ShowPassword).

  Requires: Azure CLI (az), and Key Vault Secrets Officer on the vault (granted by KEYVAULT_OFFICER_IDS).

.PARAMETER Environment
  test or production. Used to build the default resource group name rg-lodging-ops-<environment>.

.PARAMETER ResourceGroup
  Overrides the resource group name.

.PARAMETER VaultName
  Overrides the Key Vault name when the resource group has more than one vault.

.PARAMETER ShowPassword
  Prints the password once, so you can paste it into the Power BI data source. Omit it to keep the password off the screen.

.PARAMETER Force
  Replaces an existing secret without asking.

.EXAMPLE
  ./scripts/Set-PbiReaderPassword.ps1 -Environment test

.EXAMPLE
  ./scripts/Set-PbiReaderPassword.ps1 -Environment production -ShowPassword
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)] [ValidateSet('test', 'production')] [string] $Environment,
  [string] $ResourceGroup,
  [string] $VaultName,
  [switch] $ShowPassword,
  [switch] $Force
)

$ErrorActionPreference = 'Stop'
$SecretName = 'pbi-reader-password'
$Allowed = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#%^*_+=.-'
$Classes = @('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789', '!@#%^*_+=.-')

function Invoke-Az {
  param([Parameter(Mandatory)] [string[]] $AzArgs)
  $out = & az @AzArgs --only-show-errors 2>&1
  if ($LASTEXITCODE -ne 0) { throw "az $($AzArgs -join ' ') failed: $out" }
  return (($out | Out-String).Trim())
}

# Random password that meets the pipeline's rule (16-128 chars from the allowed set, one of each class).
function New-PbiPassword {
  param([int] $Length = 32)
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  function Get-RandomChar([string] $set) {
    $bytes = New-Object byte[] 4
    $rng.GetBytes($bytes)
    return $set[[BitConverter]::ToUInt32($bytes, 0) % $set.Length]
  }
  $chars = New-Object System.Collections.Generic.List[char]
  foreach ($class in $Classes) { $chars.Add((Get-RandomChar $class)) }
  while ($chars.Count -lt $Length) { $chars.Add((Get-RandomChar $Allowed)) }
  # Shuffle so the guaranteed characters are not always at the start.
  for ($i = $chars.Count - 1; $i -gt 0; $i--) {
    $bytes = New-Object byte[] 4
    $rng.GetBytes($bytes)
    $j = [BitConverter]::ToUInt32($bytes, 0) % ($i + 1)
    $tmp = $chars[$i]; $chars[$i] = $chars[$j]; $chars[$j] = $tmp
  }
  $rng.Dispose()
  return -join $chars
}

# ---------------------------------------------------------------------------------------------
# Preflight: signed in, right subscription
# ---------------------------------------------------------------------------------------------
if (-not (Get-Command az -ErrorAction SilentlyContinue)) { throw 'Azure CLI (az) is not installed: winget install Microsoft.AzureCLI' }
$account = Invoke-Az @('account', 'show', '-o', 'json') | ConvertFrom-Json
Write-Host "Signed in to tenant $($account.tenantId), subscription '$($account.name)'." -ForegroundColor Cyan

if (-not $ResourceGroup) { $ResourceGroup = "rg-lodging-ops-$Environment" }
$rgExists = Invoke-Az @('group', 'exists', '--name', $ResourceGroup)
if ($rgExists -ne 'true') { throw "Resource group '$ResourceGroup' does not exist. Deploy the environment first, or pass -ResourceGroup." }

# ---------------------------------------------------------------------------------------------
# Find the Key Vault
# ---------------------------------------------------------------------------------------------
if (-not $VaultName) {
  $vaults = @(Invoke-Az @('keyvault', 'list', '--resource-group', $ResourceGroup, '--query', '[].name', '-o', 'json') | ConvertFrom-Json)
  if ($vaults.Count -eq 0) { throw "No Key Vault in '$ResourceGroup'. Deploy the environment first (the vault is created by infra/main.bicep)." }
  if ($vaults.Count -gt 1) { throw "More than one Key Vault in '$ResourceGroup' ($($vaults -join ', ')). Pass -VaultName." }
  $VaultName = $vaults[0]
}
Write-Host "Key Vault: $VaultName ($ResourceGroup)"

# ---------------------------------------------------------------------------------------------
# Choose the password
# ---------------------------------------------------------------------------------------------
Write-Host "`nPassword rules: 16-128 characters from A-Z a-z 0-9 ! @ # % ^ * _ + = . -" -ForegroundColor DarkGray
$typed = Read-Host 'Enter a password, or press Enter to generate one' -AsSecureString
$password = [System.Net.NetworkCredential]::new('', $typed).Password
if ([string]::IsNullOrEmpty($password)) {
  $password = New-PbiPassword
  $generated = $true
} else {
  $generated = $false
  if ($password.Length -lt 16 -or $password.Length -gt 128 -or $password -notmatch '^[A-Za-z0-9!@#%^*_+=.-]+$') {
    throw 'That password does not meet the rules (16-128 characters from A-Z a-z 0-9 ! @ # % ^ * _ + = . -).'
  }
}

# ---------------------------------------------------------------------------------------------
# Confirm replacement, then store
# ---------------------------------------------------------------------------------------------
$existing = & az keyvault secret show --vault-name $VaultName --name $SecretName --query id -o tsv --only-show-errors 2>$null
if ($LASTEXITCODE -eq 0 -and $existing -and -not $Force) {
  $answer = Read-Host "A '$SecretName' secret already exists in $VaultName. Replace it? (y/N)"
  if ($answer -notmatch '^(y|yes)$') { Write-Host 'Nothing changed.'; return }
}

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) "pbi-$([guid]::NewGuid().ToString('N')).txt"
try {
  # Write without a trailing newline so the stored value is exactly the password.
  [System.IO.File]::WriteAllText($tmp, $password, [System.Text.UTF8Encoding]::new($false))
  Invoke-Az @('keyvault', 'secret', 'set', '--vault-name', $VaultName, '--name', $SecretName, '--file', $tmp, '--output', 'none') | Out-Null
} catch {
  throw "Could not store the secret. You need Key Vault Secrets Officer on $VaultName (KEYVAULT_OFFICER_IDS). $($_.Exception.Message)"
} finally {
  Remove-Item $tmp -ErrorAction SilentlyContinue
}

Write-Host "`nStored '$SecretName' in $VaultName." -ForegroundColor Green
if ($generated -and $ShowPassword) {
  Write-Host "`nPassword for the Power BI data source (shown once):" -ForegroundColor Yellow
  Write-Host $password
}
if ($generated -and -not $ShowPassword) {
  Write-Host 'The password was generated and not shown. To read it later for Power BI:' -ForegroundColor DarkGray
  Write-Host "  az keyvault secret show --vault-name $VaultName --name $SecretName --query value -o tsv" -ForegroundColor DarkGray
}
Write-Host "`nNext: run the 'Test and deploy' workflow for $Environment so the pbi_reader SQL user is updated."
