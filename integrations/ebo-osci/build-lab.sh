#!/bin/sh
# Nur die festgelegten LAB-Klassen und Laufzeitabhängigkeiten in das Image übernehmen.
set -eu
cd "$(dirname "$0")"
mvn -B -ntp "$@" clean test-compile \
  org.apache.maven.plugins:maven-dependency-plugin:3.9.0:copy-dependencies \
  -DincludeScope=runtime -DoutputDirectory=target/lab/lib
out=target/lab/classes
pkg=de/betreuungsbuero/ebo
manager=de/osci/osci12/messagetypes
mkdir -p "$out/$pkg" "$out/$manager"
cp -R target/classes/. "$out/"
for name in LabIdentity LabPackage LabRoundTrip LabServer LabVhn DemoReport MemoryTransport; do
  cp "target/test-classes/$pkg/$name.class" "$out/$pkg/"
  for inner in "target/test-classes/$pkg/$name"\$*.class; do
    if [ -f "$inner" ]; then cp "$inner" "$out/$pkg/"; fi
  done
done
cp "target/test-classes/$manager/OfflineManager.class" "$out/$manager/"
