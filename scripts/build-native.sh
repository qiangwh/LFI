#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "$0")/.." && pwd)"
source_file="$project_dir/src-tauri/native/FileInboxExtractor.m"
binary_dir="$project_dir/src-tauri/binaries"
module_cache="$project_dir/.cache/clang-modules"

case "$(uname -m)" in
  arm64) target_triple="aarch64-apple-darwin" ;;
  x86_64) target_triple="x86_64-apple-darwin" ;;
  *)
    echo "Unsupported macOS architecture: $(uname -m)" >&2
    exit 1
    ;;
esac

mkdir -p "$binary_dir"
mkdir -p "$module_cache"
CLANG_MODULE_CACHE_PATH="$module_cache" xcrun clang \
  -O \
  -fobjc-arc \
  -fmodules \
  -mmacosx-version-min=12.0 \
  -framework Foundation \
  -framework AppKit \
  -framework ImageIO \
  -framework PDFKit \
  -framework Vision \
  "$source_file" \
  -o "$binary_dir/file-inbox-extractor-$target_triple"
