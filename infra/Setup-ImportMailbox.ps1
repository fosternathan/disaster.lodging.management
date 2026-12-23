<#
.SYNOPSIS
  Creates (or reuses) an Exchange Online shared mailbox for the staff lodging request import and lets the API's managed
  identity read it over IMAP with no password.

.DESCRIPTION
  A shared mailbox under 50 GB needs no licence. Run once per environment (use a different mailbox for Test and Production).
  Needs: an Exchange administrator, and an account that can grant app roles in Entra ID (Application Administrator or
  higher). Requires the ExchangeOnlineManagement and Microsoft.Graph.Applications modules.

  Steps: (1) create the shared mailbox and turn IMAP on, (2) give the API's managed identity the IMAP.AccessAsApp role on
  Office 365 Exchange Online, (3) register the managed identity in Exchange and give it full access to the mailbox.
  Afterwards set the MailboxImport--Address secret with scripts/Set-AppSecrets.ps1 (the mailbox address).

.EXAMPLE
  ./Setup-ImportMailbox.ps1 -ResourceGroup lodging-ops-test-rg -ApiAppName lodgingtest-api `
    -MailboxName "Lodging Requests Test" -MailboxAlias lodging-test -Domain contoso.org
#>
param(
    [Parameter(Mandatory)] [string] $ResourceGroup,
    [Parameter(Mandatory)] [string] $ApiAppName,
    [Parameter(Mandatory)] [string] $MailboxName,
    [Parameter(Mandatory)] [string] $MailboxAlias,
    [Parameter(Mandatory)] [string] $Domain
)

$ErrorActionPreference = 'Stop'

foreach ($module in 'ExchangeOnlineManagement', 'Microsoft.Graph.Applications') {
    if (-not (Get-Module -ListAvailable -Name $module)) {
        throw "Missing PowerShell module '$module'. Install it with: Install-Module $module -Scope CurrentUser"
    }
}
if (-not (Get-Command az -ErrorAction SilentlyContinue)) { throw 'The Azure CLI (az) is required and you must be signed in (az login).' }

$mailbox = "$MailboxAlias@$Domain"

# The API's managed identity (its service principal object id and application id).
$principalId = az containerapp show --resource-group $ResourceGroup --name $ApiAppName --query identity.principalId -o tsv
if (-not $principalId) { throw "Could not find the managed identity of container app '$ApiAppName'." }

Connect-MgGraph -Scopes 'AppRoleAssignment.ReadWrite.All', 'Application.Read.All' -NoWelcome
Connect-ExchangeOnline -ShowBanner:$false

$sp = Get-MgServicePrincipal -ServicePrincipalId $principalId
Write-Host "Managed identity: $($sp.DisplayName) ($($sp.AppId))"

# 1. The shared mailbox, with IMAP enabled.
if (-not (Get-Mailbox -Identity $mailbox -ErrorAction SilentlyContinue)) {
    New-Mailbox -Shared -Name $MailboxName -DisplayName $MailboxName -Alias $MailboxAlias -PrimarySmtpAddress $mailbox | Out-Null
    Write-Host "Created shared mailbox $mailbox"
}
Set-CasMailbox -Identity $mailbox -ImapEnabled $true

# 2. IMAP.AccessAsApp on Office 365 Exchange Online (resource app id 00000002-0000-0ff1-ce00-000000000000).
$exchange = Get-MgServicePrincipal -Filter "appId eq '00000002-0000-0ff1-ce00-000000000000'"
$role = $exchange.AppRoles | Where-Object Value -eq 'IMAP.AccessAsApp'
if (-not (Get-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $sp.Id | Where-Object AppRoleId -eq $role.Id)) {
    New-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $sp.Id -PrincipalId $sp.Id -ResourceId $exchange.Id -AppRoleId $role.Id | Out-Null
    Write-Host 'Granted IMAP.AccessAsApp'
}

# 3. Register the identity in Exchange and let it read the mailbox.
if (-not (Get-ServicePrincipal -Identity $sp.Id -ErrorAction SilentlyContinue)) {
    New-ServicePrincipal -AppId $sp.AppId -ObjectId $sp.Id -DisplayName $sp.DisplayName | Out-Null
}
Add-MailboxPermission -Identity $mailbox -User $sp.Id -AccessRights FullAccess -AutoMapping:$false | Out-Null

Write-Host "Done. Set the MailboxImport--Address secret to $mailbox with scripts/Set-AppSecrets.ps1 (no redeploy needed)."
Write-Host 'Permissions can take up to 30 minutes to take effect.'
