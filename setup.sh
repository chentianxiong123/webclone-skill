#!/bin/bash
set -e

echo "=== WebClone Skill ? Environment Setup ==="
echo ""

echo "[1/3] Installing Python dependencies..."
pip install -r requirements.txt

echo ""
echo "[2/3] Checking for a system browser..."
SYSTEM_BROWSER=$(python scripts/detect-system-browser.py)
if [ -n "$SYSTEM_BROWSER" ]; then
    echo "Using system browser: $SYSTEM_BROWSER"
else
    echo "No system Chrome/Chromium/Edge found; installing Playwright Chromium fallback..."
    python -m playwright install chromium
fi

echo ""
echo "[3/3] Verifying installation..."
python -c "from playwright.sync_api import sync_playwright; print(\"Playwright: OK\")"
python -c "from PIL import Image; print(\"Pillow: OK\")"
python -c "import numpy; print(\"NumPy: OK\")"

echo ""
echo "=== Setup Complete ==="
echo ""
echo "Usage:"
echo "  node scripts/js/extract-page.mjs <URL> --multi-viewport=375x667,1280x720 -o extraction.json"
echo "  python scripts/component-boundary-pipeline.py <URL> -o components.json --mock-multimodal"
echo "  python scripts/pixel-diff.py image_a.png image_b.png --heatmap diff.png"
