@echo off
setlocal EnableExtensions EnableDelayedExpansion
echo === WebClone Skill ? Environment Setup ===
echo.

echo [1/3] Installing Python dependencies...
pip install -r requirements.txt
if errorlevel 1 (
    echo ERROR: pip install failed
    exit /b 1
)

echo.

echo [2/3] Checking for a system browser...
set "SYSTEM_BROWSER="
for /f "delims=" %%B in ('python scripts\detect-system-browser.py') do set "SYSTEM_BROWSER=%%B"
if defined SYSTEM_BROWSER (
    echo Using system browser: !SYSTEM_BROWSER!
) else (
    echo No system Chrome/Chromium/Edge found; installing Playwright Chromium fallback...
    python -m playwright install chromium
    if errorlevel 1 (
        echo ERROR: playwright install failed
        exit /b 1
    )
)

echo.

echo [3/3] Verifying installation...
python -c "from playwright.sync_api import sync_playwright; print(\"Playwright: OK\")"
python -c "from PIL import Image; print(\"Pillow: OK\")"
python -c "import numpy; print(\"NumPy: OK\")"

echo.

echo === Setup Complete ===
echo.
echo Usage:
echo   node scripts/js/extract-page.mjs ^<URL^> --multi-viewport=375x667,1280x720 -o extraction.json
echo   python scripts/component-boundary-pipeline.py ^<URL^> -o components.json --mock-multimodal
echo   python scripts/pixel-diff.py image_a.png image_b.png --heatmap diff.png
