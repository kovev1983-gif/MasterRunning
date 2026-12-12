param(
    [string]$Gradle = "gradle",
    [string]$GradleCache = "",
    [switch]$Offline,
    [ValidateSet('Debug','Preview','PublicTest')][string]$Channel = 'Debug',
    [switch]$UseBuiltWeb
)
$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
if ($Channel -eq 'PublicTest') {
    $releaseUser = Join-Path $projectRoot '.cache/android-user'
    if (Test-Path -LiteralPath (Join-Path $releaseUser 'debug.keystore')) {
        $env:ANDROID_USER_HOME = $releaseUser
    }
}
if (-not $UseBuiltWeb) {
    Push-Location $projectRoot
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "Web build failed" }
    } finally { Pop-Location }
}
$buildArguments = @("--project-dir", $PSScriptRoot, "--no-daemon", "--max-workers=1", "--console=plain")
if ($GradleCache) { $buildArguments += @("--gradle-user-home", $GradleCache) }
if ($Offline) { $buildArguments += "--offline" }
& $Gradle @buildArguments ":app:assemble$Channel"
if ($LASTEXITCODE -ne 0) { throw "Android build failed" }
$apkDir = Join-Path $projectRoot "artifacts"
New-Item -ItemType Directory -Force -Path $apkDir | Out-Null
$variant = if ($Channel -eq 'PublicTest') { 'publicTest' } elseif ($Channel -eq 'Preview') { 'preview' } else { 'debug' }
$version = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
$target = Join-Path $apkDir "Virgin42-$version-$variant.apk"
if ($Channel -eq 'Preview') { $target = Join-Path $apkDir "MasterRunning-$version-preview.apk" }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot "app/build/outputs/apk/$variant/app-$variant.apk") -Destination $target -Force
Get-FileHash -LiteralPath $target -Algorithm SHA256
if ($Channel -eq 'PublicTest') {
    $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:ANDROID_SDK_ROOT }
    $signer = Join-Path $sdk 'build-tools/36.0.0/lib/apksigner.jar'
    $java = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin/java.exe' } else { 'java' }
    $cert = (& $java -jar $signer verify --print-certs $target) -join ' '
    if ($LASTEXITCODE -ne 0 -or $cert -notmatch '467e0cb9a6200f17086dd7b965c33e931fa4e2d65cba647e201e4d71e3ae7958') {
        throw 'APK is not signed with the Virgin42 update certificate.'
    }
    & node (Join-Path $projectRoot 'deploy/android-update.mjs') $target (Join-Path $apkDir "update-$version")
    if ($LASTEXITCODE -ne 0) { throw "Update manifest generation failed" }
}
