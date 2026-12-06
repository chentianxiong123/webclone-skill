import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts.browser_runtime import launch_chromium, resolve_system_browser_executable


class BrowserRuntimeTests(unittest.TestCase):
    def make_browser(self, directory: str, name: str = "google-chrome") -> str:
        browser = Path(directory, name)
        browser.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
        browser.chmod(0o755)
        return str(browser)

    def test_discovers_system_browser_from_path(self):
        with tempfile.TemporaryDirectory() as directory:
            browser = self.make_browser(directory)
            with patch.dict(os.environ, {"PATH": directory}, clear=True), patch.object(sys, "platform", "linux"):
                self.assertEqual(resolve_system_browser_executable(), str(Path(browser).resolve()))

    def test_browser_path_environment_overrides_path_discovery(self):
        with tempfile.TemporaryDirectory() as preferred_dir, tempfile.TemporaryDirectory() as legacy_dir, tempfile.TemporaryDirectory() as path_dir:
            preferred = self.make_browser(preferred_dir, "preferred-chrome")
            legacy = self.make_browser(legacy_dir, "legacy-chrome")
            self.make_browser(path_dir)
            with patch.dict(
                os.environ,
                {
                    "WEB_CLONE_BROWSER_PATH": preferred,
                    "CHROME_PATH": legacy,
                    "PATH": path_dir,
                },
                clear=True,
            ), patch.object(sys, "platform", "linux"):
                self.assertEqual(resolve_system_browser_executable(), str(Path(preferred).resolve()))
            with patch.dict(os.environ, {"CHROME_PATH": legacy, "PATH": path_dir}, clear=True), patch.object(sys, "platform", "linux"):
                self.assertEqual(resolve_system_browser_executable(), str(Path(legacy).resolve()))

    def test_explicit_missing_browser_fails_fast(self):
        with self.assertRaisesRegex(FileNotFoundError, "Configured system browser"):
            resolve_system_browser_executable("/missing/webclone-browser")

    def test_launch_prefers_system_browser(self):
        with tempfile.TemporaryDirectory() as directory:
            browser = self.make_browser(directory)

            class Chromium:
                def launch(self, **options):
                    return options

            with patch.dict(os.environ, {"PATH": directory}, clear=True), patch.object(sys, "platform", "linux"):
                result = launch_chromium(Chromium(), headless=True)
            self.assertEqual(result["executable_path"], str(Path(browser).resolve()))

    def test_failed_system_launch_uses_managed_browser(self):
        with tempfile.TemporaryDirectory() as directory:
            self.make_browser(directory)

            class Chromium:
                def __init__(self):
                    self.calls = []

                def launch(self, **options):
                    self.calls.append(options)
                    if options.get("executable_path"):
                        raise RuntimeError("incompatible system browser")
                    return "managed-browser"

            chromium = Chromium()
            with patch.dict(os.environ, {"PATH": directory}, clear=True), patch.object(sys, "platform", "linux"):
                with self.assertWarnsRegex(RuntimeWarning, "using Playwright-managed Chromium"):
                    result = launch_chromium(chromium, headless=True)
            self.assertEqual(result, "managed-browser")
            self.assertEqual(len(chromium.calls), 2)


if __name__ == "__main__":
    unittest.main()
