#!/usr/bin/env python3
from browser_runtime import resolve_system_browser_executable

print(resolve_system_browser_executable() or "")
