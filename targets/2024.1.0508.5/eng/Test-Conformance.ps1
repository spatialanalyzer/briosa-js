[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$ArtifactPath,

    [string]$LockPath = "conformance.lock.json",

    [string]$EvidencePath,

    [string]$FixturePath,

    [hashtable]$ClientPackage,

    [switch]$ExpectIncompatible,

    [ValidateRange(1, 1000)][int]$RequiredContractMajor = 4,
    [uint32]$MinimumContractRevision = 1,

    [string]$NodeExecutable = "node"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# A retained package can require a different major from this source tree.
if ($PSBoundParameters.ContainsKey('ClientPackage') -and
    (-not $PSBoundParameters.ContainsKey('RequiredContractMajor') -or
     -not $PSBoundParameters.ContainsKey('MinimumContractRevision'))) {
    throw 'Specify the contract major and minimum revision for the package under test.'
}

if (-not $IsWindows -or -not [Environment]::Is64BitProcess) {
    throw "The shared client conformance suite requires 64-bit Windows."
}

$repositoryRoot = Split-Path -Parent $PSScriptRoot
$resolvedArtifact = [IO.Path]::GetFullPath($ArtifactPath, $repositoryRoot)
$lock = Get-Content -LiteralPath ([IO.Path]::GetFullPath($LockPath, $repositoryRoot)) -Raw |
    ConvertFrom-Json
$temporaryBase = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$temporaryRoot = Join-Path $temporaryBase "briosa-js-conformance-$([Guid]::NewGuid().ToString('N'))"

if (-not (Test-Path -LiteralPath $resolvedArtifact -PathType Leaf)) {
    throw "The conformance artifact does not exist."
}
$artifactHash = (Get-FileHash -LiteralPath $resolvedArtifact -Algorithm SHA256).Hash.ToLowerInvariant()
if ($artifactHash -ne $lock.artifact.sha256) {
    throw "The conformance artifact SHA-256 does not match conformance.lock.json."
}
$externalChecksum = (Get-Content -LiteralPath "$resolvedArtifact.sha256" -Raw).Trim()
if ($externalChecksum -ne "$artifactHash  $([IO.Path]::GetFileName($resolvedArtifact))") {
    throw "The adjacent conformance artifact checksum is invalid."
}

[IO.Directory]::CreateDirectory($temporaryRoot) | Out-Null
# Portable conformance owns fake processes and must not launch a desktop monitor.
$previousDesktopMode = [Environment]::GetEnvironmentVariable("Briosa__Desktop__Mode")
$previousExpectation = [Environment]::GetEnvironmentVariable("BRIOSA_CONFORMANCE_EXPECT_INCOMPATIBLE")
$env:BRIOSA_CONFORMANCE_EXPECT_INCOMPATIBLE = $(if ($ExpectIncompatible) { '1' } else { '0' })
$selectedScenarios = $(if ($ExpectIncompatible) { @('control-plane-only') } else { @() })
$env:Briosa__Desktop__Mode = "Disabled"
try {
    Expand-Archive -LiteralPath $resolvedArtifact -DestinationPath $temporaryRoot
    $packageRoots = @(Get-ChildItem -LiteralPath $temporaryRoot -Directory)
    if ($packageRoots.Count -ne 1) {
        throw "The conformance artifact must contain exactly one root directory."
    }
    $packageRoot = $packageRoots[0].FullName
    $manifest = Get-Content -LiteralPath (Join-Path $packageRoot "manifest.json") -Raw |
        ConvertFrom-Json
    if ($manifest.artifactKind -ne "briosa_client_conformance" -or
        $manifest.artifactName -ne $lock.artifact.name -or
        $manifest.briosaVersion -ne $lock.artifact.briosa_version -or
        $manifest.sourceRevision -ne $lock.artifact.source_revision -or
        $manifest.spatialAnalyzerTarget -ne $lock.target.spatial_analyzer -or
        $manifest.scenarioContract -ne $lock.contract.id -or
        $manifest.scenarioContractSchemaVersion -ne $lock.contract.schema_version) {
        throw "The conformance artifact identity does not match conformance.lock.json."
    }

    $runner = Join-Path $packageRoot "runner\Invoke-BriosaClientConformance.ps1"
    $tsx = Join-Path $repositoryRoot "node_modules\tsx\dist\cli.mjs"
    $fixture = Join-Path $repositoryRoot "tools\conformance.ts"
    if ($FixturePath) { $fixture = [IO.Path]::GetFullPath($FixturePath, $repositoryRoot) }
    $scenarios = Get-Content (Join-Path $packageRoot "contract/scenarios.json") -Raw | ConvertFrom-Json
    # Optional scenarios run only on request. Ask for the ones this fixture
    # supports when the runner and its contract offer them; the frozen 0.9.2
    # runner offers none, and the rejection path runs control-plane-only alone.
    $offeredOptional = @(
        if ($scenarios.PSObject.Properties.Name -contains 'optional_scenarios') {
            $scenarios.optional_scenarios | ForEach-Object { [string]$_.id }
        })
    $requestedOptional = @(
        if (-not $ExpectIncompatible -and (Get-Command $runner).Parameters.ContainsKey('OptionalScenario')) {
            @('large-result') | Where-Object { $_ -in $offeredOptional }
        })
    $runnerArguments = @{
        Scenario = $selectedScenarios
        FixtureCommand = $NodeExecutable
        FixtureArguments = @($tsx, $fixture)
    }
    if ($requestedOptional.Count -gt 0) { $runnerArguments.OptionalScenario = $requestedOptional }
    # With the runner's 30 s worker start bound, Server 0.10.1 publishes a 160 s
    # startup allowance, so an omitted client budget waits 180 s. The runner's
    # fixture timeout starts before the client enters start(), so it must be
    # longer than that for a hang to end in the client's typed startup timeout.
    $fixtureTimeoutSeconds = $null
    if ((Get-Command $runner).Parameters.ContainsKey('FixtureTimeoutSeconds')) {
        $fixtureTimeoutSeconds = 240
        $runnerArguments.FixtureTimeoutSeconds = $fixtureTimeoutSeconds
    }
    & $runner @runnerArguments
    if (-not [string]::IsNullOrWhiteSpace($EvidencePath)) {
        $protocol = Get-Content (Join-Path $repositoryRoot "protocol.lock.json") -Raw | ConvertFrom-Json
        $clientRoot = (Split-Path (Split-Path $repositoryRoot -Parent) -Parent).Replace('\', '/')
        $clientRevision = [string](& git -c "safe.directory=$clientRoot" -C $clientRoot rev-parse HEAD)
        if ($LASTEXITCODE -ne 0) { throw "Cannot identify client source for evidence." }
        $dirty = @(& git -c "safe.directory=$clientRoot" -C $clientRoot status --porcelain).Count -ne 0
        if ($LASTEXITCODE -ne 0) { throw "Cannot identify client worktree state." }
        $report = [ordered]@{
            schemaVersion = 1
            generatedAt = [DateTimeOffset]::UtcNow.ToString("O")
            validationKind = $(if ($ExpectIncompatible) { "client-server-compatibility-rejection" } elseif ($ClientPackage) { "packaged-client-and-server-fake-sdk" } else { "packaged-server-fake-sdk" })
            expectedCompatibility = $(if ($ExpectIncompatible) { "rejected" } else { "accepted" })
            passed = $true
            licensedSpatialAnalyzer = $false
            client = @{
                repository = "https://github.com/spatialanalyzer/briosa-js"
                # The tested package's version, or the checkout's for a source run.
                version = $(if ($ClientPackage) { $ClientPackage.version } else { (Get-Content (Join-Path $repositoryRoot "package.json") -Raw | ConvertFrom-Json).version })
                sourceRevision = $(if ($ClientPackage) { $ClientPackage.sourceRevision } else { $clientRevision })
                uncommittedChanges = $(if (-not $ClientPackage) { $dirty } else { $null })
                fixtureSourceRevision = $clientRevision
                fixtureUncommittedChanges = $dirty
                package = $ClientPackage
                protocolArtifact = $(if (-not $ClientPackage) { $protocol.artifact } else { $null })
                fixtureProtocolArtifact = $protocol.artifact
                requiredContract = @{ major = $RequiredContractMajor; minimumRevision = $MinimumContractRevision }
            }
            server = $lock.artifact
            target = $lock.target
            scenarioContract = $lock.contract
            scenarios = $(if ($ExpectIncompatible) { @('installation-contract-rejected') } else { @($scenarios.scenarios.id) + $requestedOptional })
            optionalScenarios = $requestedOptional
            fixtureTimeoutSeconds = $fixtureTimeoutSeconds
        }
        $destination = [IO.Path]::GetFullPath($EvidencePath, $repositoryRoot)
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination)) | Out-Null
        $json = ($report | ConvertTo-Json -Depth 12) + [Environment]::NewLine
        $stream = [IO.File]::Open($destination, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        try { $bytes = [Text.UTF8Encoding]::new($false).GetBytes($json); $stream.Write($bytes) }
        finally { $stream.Dispose() }
    }
}
finally {
    [Environment]::SetEnvironmentVariable("BRIOSA_CONFORMANCE_EXPECT_INCOMPATIBLE", $previousExpectation)
    [Environment]::SetEnvironmentVariable("Briosa__Desktop__Mode", $previousDesktopMode)
    $resolvedTemporaryRoot = [IO.Path]::GetFullPath($temporaryRoot)
    if ($resolvedTemporaryRoot.StartsWith($temporaryBase, [StringComparison]::OrdinalIgnoreCase) -and
        (Test-Path -LiteralPath $resolvedTemporaryRoot)) {
        Remove-Item -LiteralPath $resolvedTemporaryRoot -Recurse -Force
    }
}
