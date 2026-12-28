#!/bin/sh
set -eu

if [ "$#" -ne 1 ] || [ -z "$1" ]; then
    echo "Aufruf: sh build.sh NEUES_AUSGABEVERZEICHNIS" >&2
    exit 1
fi

case $0 in
    /*) source_dir=$(dirname "$0") ;;
    *) source_dir=$(dirname "$PWD/$0") ;;
esac
case $1 in
    /*) out=$1 ;;
    *) out=$PWD/$1 ;;
esac

mkdir "$out"
cd "$out"
trap 'rm -rf .fixture-build' EXIT
mkdir lib .fixture-build .fixture-build/classes .fixture-build/resources
javac --release 21 -encoding UTF-8 -d .fixture-build/classes "$source_dir/Fixture.java"
printf '%s' 'fixture-library' > .fixture-build/resources/fixture-library.txt
jar --create --file lib/fixture-lib.jar -C .fixture-build/resources .
printf '%s\n' 'Manifest-Version: 1.0' 'Main-Class: Fixture' 'Class-Path: lib/fixture-lib.jar' '' > .fixture-build/manifest.mf
jar --create --file fixture.jar --manifest .fixture-build/manifest.mf -C .fixture-build/classes .
