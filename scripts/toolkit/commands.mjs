// One shallow command table; no parser framework, plugins or workflow execution.
export const commands = {
  capture: { module: './scripts/materials/capture.mjs', description: 'Capture a page with the existing Playwright/browser session', usage: '--config <recipe.json> --out <empty-directory> [--cdp <endpoint>] [--executable <chrome>] [--storage-state <private-session.json>]', dependency: { name: 'playwright', version: '1.58.2' } },
  validate: { module: './scripts/materials/validate.mjs', description: 'Check a saved material bundle', usage: '--bundle <directory>' },
  review: { module: './scripts/materials/review.mjs', description: 'Write review.html inside a saved bundle', usage: '--bundle <directory> (writes a new review.html inside the bundle)' },
  regions: { module: './scripts/materials/regions.mjs', description: 'Slice saved PNG regions (sharp)', usage: '--plan <regions.json> --out <new-directory>', dependency: { name: 'sharp', version: '0.35.6' } },
  interpret: { module: './scripts/materials/interpretation.mjs', description: 'Draft notes or export a single-frame brief', usage: 'draft --handoff <region.json> --out <new-notes.json> | brief --notes <notes.json> --out <new-directory>' },
  subset: { module: './scripts/materials/subset.mjs', description: 'Export explicitly selected DOM/style materials', usage: 'draft --bundle <directory> --handoff <region.json> --out <new-binding.json> | export --binding <binding.json> --out <new-directory>' },
  states: { module: './scripts/materials/states.mjs', description: 'Package selected frames and saved direct actions', usage: 'draft --bundle <directory> --region <id> --out <new-plan.json> | export --plan <plan.json> --out <new-directory>' },
  'state-interpret': { module: './scripts/materials/state-interpretation.mjs', description: 'Draft notes or export a cross-state brief', usage: 'draft --materials <directory> --out <new-notes.json> | brief --notes <notes.json> --out <new-directory>' },
  'state-verify': { module: './scripts/materials/state-verification.mjs', description: 'Record external checks and export open issues', usage: 'draft --brief <interaction-brief.json> --target <target-states> --out <new-record.json> | report --record <record.json> --out <new-directory>' },
  export: { module: './scripts/toolkit/export.mjs', description: 'Copy a portable materials toolkit (no dependencies)', usage: '--out <new-directory>' },
};
