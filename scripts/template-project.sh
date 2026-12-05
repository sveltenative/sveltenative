#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p template/node_modules/@sveltenative
ln -sfn ../../.. template/node_modules/@sveltenative/core
trap 'rm -r template/node_modules' EXIT
xcodegen generate --spec template/ios/project.yml
