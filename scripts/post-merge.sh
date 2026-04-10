#!/bin/bash
set -e

cd Laweyrewith

npm install --legacy-peer-deps --prefer-offline --no-audit --no-fund 2>/dev/null || npm install --legacy-peer-deps --no-audit --no-fund

echo "Post-merge setup complete."
