"""System-first Chromium selection shared by the Python Playwright tools."""
from __future__ import annotations

import os
import shutil
import sys
import warnings
from pathlib import Path

_BROWSER_NAMES = {
    "linux": ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "chrome"),
    "darwin": ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "chrome"),
    "win32": ("chrome.exe", "msedge.exe", "chromium.exe"),
}
_APP_BUNDLES = (
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
)


def _usable(path: str) -> bool:
    return os.path.isfile(path) and (os.name == "nt" or os.access(path, os.X_OK))


def resolve_system_browser_executable(explicit_path: str | None = None) -> str | None:
    configured = explicit_path or os.environ.get("WEB_CLONE_BROWSER_PATH") or os.environ.get("CHROME_PATH")
    if configured:
        candidate = shutil.which(configured) if not any(sep in configured for sep in ("/", "\\")) else configured
        if candidate and _usable(candidate):
            return str(Path(candidate).resolve())
        raise FileNotFoundError(f"Configured system browser is missing or not executable: {configured}")

    if sys.platform == "darwin":
        for candidate in _APP_BUNDLES:
            if _usable(candidate):
                return candidate
    elif sys.platform == "win32":
        roots = (os.environ.get("PROGRAMFILES"), os.environ.get("PROGRAMFILES(X86)"), os.environ.get("LOCALAPPDATA"))
        for root in filter(None, roots):
            for relative in (("Google", "Chrome", "Application", "chrome.exe"), ("Microsoft", "Edge", "Application", "msedge.exe")):
                candidate = str(Path(root).joinpath(*relative))
                if _usable(candidate):
                    return candidate

    names = _BROWSER_NAMES.get(sys.platform, _BROWSER_NAMES["linux"])
    for name in names:
        candidate = shutil.which(name)
        if candidate and _usable(candidate):
            return str(Path(candidate).resolve())
    return None


def launch_chromium(chromium, *, executable_path: str | None = None, **options):
    """Prefer configured/system Chrome and fall back to Playwright's managed build."""
    configured = executable_path or os.environ.get("WEB_CLONE_BROWSER_PATH") or os.environ.get("CHROME_PATH")
    system = resolve_system_browser_executable(configured)
    if configured:
        return chromium.launch(executable_path=system, **options)
    if not system:
        return chromium.launch(**options)
    try:
        return chromium.launch(executable_path=system, **options)
    except Exception as system_error:
        try:
            browser = chromium.launch(**options)
        except Exception as managed_error:
            raise RuntimeError(
                f"Could not launch either system ({system_error}) or managed ({managed_error}) Chromium"
            ) from managed_error
        warnings.warn(
            "System browser could not launch; using Playwright-managed Chromium instead.",
            RuntimeWarning,
            stacklevel=2,
        )
        return browser
