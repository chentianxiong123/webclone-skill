#!/usr/bin/env node

process.stderr.write(
  'Retired: platform-specific skill generation has not been validated. Use the root SKILL.md as the canonical skill and install it through the target agent supported workflow.\n',
);
process.exitCode = 2;
