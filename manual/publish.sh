#!/bin/sh
# Copies the manual to its public repo beside this one and pushes it; GitHub Pages shows it.
set -eu
cd "$(dirname "$0")"
TO=../../local-store-manual
cp index.html style.css map.js stock-example.xlsx "$TO/"
mkdir -p "$TO/pictures"; cp pictures/*.webp "$TO/pictures/"
cd "$TO"
git add -A
git diff --cached --quiet && { echo "Nothing new."; exit; }
git commit -q -m "${1:-Update the manual}"
git push -q
