#!/usr/bin/env node
// Retired: the former implementation dispatched synthetic events and then saved
// static computed styles, which did not establish real CSS hover/focus states.
console.error('This extractor cannot provide valid state evidence. Use scripts/audit/capture.mjs with a state recipe; see references/measurement-workflow.md.');
process.exitCode = 2;
