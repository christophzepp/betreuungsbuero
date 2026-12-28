#!/usr/bin/env bash
set -euo pipefail
build_dir="$RUNNER_TEMP/backup-postgres18"
mkdir -p "$build_dir"
cd "$build_dir"
curl --fail --location --silent --show-error https://ftp.postgresql.org/pub/source/v18.4/postgresql-18.4.tar.bz2 -o source.tar.bz2
if [[ "$(uname -s)" == Darwin ]]; then checksum=(shasum -a 256 -c); else checksum=(sha256sum -c); fi
printf '%s  source.tar.bz2\n' '81a81ec695fb0c7901407defaa1d2f7973617154cf27ba74e3a7ab8e64436094' | "${checksum[@]}"
tar -xjf source.tar.bz2
./postgresql-18.4/configure --without-readline --without-zlib --without-icu --prefix="$build_dir/install" > configure.log
make -C src/backend generated-headers > headers.log
make -j2 -C src/bin/pg_dump > build.log
make -C src/bin/pg_dump install >> build.log
make -C src/interfaces/libpq install >> build.log
printf 'BACKUP_PG_BIN=%s/install/bin\n' "$build_dir" >> "$GITHUB_ENV"
