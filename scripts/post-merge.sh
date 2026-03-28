#!/bin/bash
set -e

cd buddy-mail-magic-a52e763e-1

npm install --legacy-peer-deps --prefer-offline --no-audit --no-fund 2>/dev/null || npm install --legacy-peer-deps --no-audit --no-fund

echo "Post-merge setup complete."
