$ErrorActionPreference = 'Stop'
$archive = Join-Path $env:RUNNER_TEMP 'postgresql-18.4-1-windows-x64-binaries.zip'
Invoke-WebRequest 'https://get.enterprisedb.com/postgresql/postgresql-18.4-1-windows-x64-binaries.zip' -OutFile $archive
if ((Get-FileHash $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne '7effe34c0bf89027b3f171447d351cbc460f4566c8d0f643daec67f140787858') { throw 'PostgreSQL tools checksum mismatch' }
$destination = Join-Path $env:RUNNER_TEMP 'backup-postgres18'
Expand-Archive -LiteralPath $archive -DestinationPath $destination
$bin = Join-Path $destination 'pgsql\bin'
& (Join-Path $bin 'pg_dump.exe') --version
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL tools unavailable' }
"BACKUP_PG_BIN=$bin" | Out-File -FilePath $env:GITHUB_ENV -Encoding utf8 -Append
