# Multi-page and candidate build

Use this workflow when a task covers several routes or when a consequential visual/interaction choice has multiple plausible implementations. It turns the request into explicit route coverage, source states, file ownership, shared contracts, and observable acceptance checks.

## Plan the work

Copy `references/clone-plan.example.json` to a temporary task workspace and replace the sample data. Each page records its reference URL, canonical local pathname, observed states, exact owned files, shared components, and one build-unit owner. Query strings and fragments that only select a state belong in `states`; genuinely distinct pages need distinct local routes.

Assign shared navigation, tokens, typography, routing, and app shell to one foundation owner. Build that contract first. Page units depend on the foundation and may then proceed independently with disjoint files; the final integration unit depends on all page units. Never let two units edit the same destination.

Validate before implementation:

```bash
pnpm plan:validate -- --plan /tmp/clone-task/clone-plan.json
```

The validator rejects route ambiguity, missing/duplicate page ownership, unsafe or conflicting output paths, unknown shared components, and dependency errors. Its build waves expose which units can proceed independently. A valid plan defines scope; it does not prove that a page is implemented.

## Build complete routes

Establish the shared foundation and observed component states first. Implement every requested route as a coherent first pass using the real project router, data, assets, and local navigation. Keep the canonical route, state list, viewport evidence, and destination files attached to each page brief. Then run the same build and route smoke checks across the complete route set before visual repair.

## Compare alternative implementations

Create a candidate set only where evidence leaves a meaningful decision open, such as grid versus carousel behavior, a responsive composition, or an interaction model. Keep it to a few candidates that vary one key assumption; do not multiply code for choices already resolved by reference measurements or form a combinatorial matrix.

Every candidate in a set receives identical source URL, observed states, viewport dimensions, available assets/data, and acceptance criteria. Start each from the same runnable application baseline, then implement the candidate in an isolated worktree or temporary copy with an explicit output file list. Keep workspaces under one isolated task directory, preferably in the system temporary area; the plan stores safe relative paths so it can move with that task directory. Candidate code must not share mutable files or share a changing application instance. Reuse the package manager cache instead of copying dependency directories.

Build and render every candidate at the specified states and viewports. Compare it against the same reference using the visual review and paired audit tools, and verify the interaction criteria. Select the candidate that best satisfies the evidence-based criteria. If none passes, make one evidence-driven correction to the strongest candidate and re-run the same checks; if it still fails, record the gap instead of generating variants indefinitely. Integrate only the selected implementation into the application, then remove the isolated candidate workspace after the result is recorded. A component that merely compiles is not a candidate acceptance pass.

## Close integration

After integration, validate every canonical route, shared navigation, key interactions, configured viewport cases, and the real application build. Report route coverage, candidate decision evidence, visual and interaction findings, and anything not run separately. The route-plan validator is not a substitute for browser acceptance.
