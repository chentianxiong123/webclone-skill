// Pure comparison: report raw and ancestor-relative drift independently.
export function compareSamples(reference, clone, spec) {
  const checks = [];
  const add = (id, pass, actual, expected) =>
    checks.push({ id, status: pass ? "PASS" : "FAIL", actual, expected });
  for (const key of [
    "innerWidth",
    "innerHeight",
    "devicePixelRatio",
    "scrollX",
    "scrollY",
  ]) {
    add(
      "environment." + key,
      Math.abs(reference.environment[key] - clone.environment[key]) <= 0.1,
      clone.environment[key],
      reference.environment[key],
    );
  }
  for (const [id, rule] of Object.entries(spec.landmarks)) {
    const a = reference.landmarks[id],
      b = clone.landmarks[id];
    if (!a || !b || a.count !== 1 || b.count !== 1) {
      add(id + ".unique", false, b?.count ?? 0, a?.count ?? 0);
      continue;
    }
    add(id + ".visible", a.visible === b.visible, b.visible, a.visible);
    if (spec.expectedVisibility?.[id] !== undefined) {
      for (const [side, element] of [
        ["reference", a],
        ["clone", b],
      ])
        add(
          id + "." + side + ".expectedVisible",
          element.visible === spec.expectedVisibility[id],
          element.visible,
          spec.expectedVisibility[id],
        );
    }
    const tolerance = rule.tolerance ?? spec.tolerance ?? 1;
    if (a.visible && b.visible) {
      for (const axis of ["x", "y", "width", "height"]) {
        const delta = b.rect[axis] - a.rect[axis];
        add(
          id + ".raw." + axis,
          Math.abs(delta) <= tolerance,
          delta,
          "|delta| <= " + tolerance + " CSS px",
        );
      }
      if (rule.relativeTo) {
        const ar = reference.landmarks[rule.relativeTo],
          br = clone.landmarks[rule.relativeTo];
        for (const axis of ["x", "y"]) {
          const valid =
            ar?.visible && br?.visible && ar.count === 1 && br.count === 1;
          const delta = valid
            ? b.rect[axis] - br.rect[axis] - (a.rect[axis] - ar.rect[axis])
            : null;
          add(
            id + ".relative." + axis,
            valid && Math.abs(delta) <= tolerance,
            delta,
            "|delta| <= " + tolerance + " CSS px",
          );
        }
      }
    }
    for (const prop of rule.styles ?? []) {
      add(
        id + ".style." + prop,
        a.styles[prop] === b.styles[prop],
        b.styles[prop],
        a.styles[prop],
      );
    }
    for (const [side, element] of [
      ["reference", a],
      ["clone", b],
    ]) {
      if (rule.href?.[side] !== undefined)
        add(
          id + "." + side + ".href",
          element.href === rule.href[side],
          element.href,
          rule.href[side],
        );
    }
  }
  const failures = checks.filter((c) => c.status === "FAIL");
  return {
    status: failures.length ? "FAIL" : "PASS",
    checks,
    failures,
    diagnostics: {
      referenceScrollbar:
        reference.environment.innerWidth - reference.environment.clientWidth,
      cloneScrollbar:
        clone.environment.innerWidth - clone.environment.clientWidth,
    },
  };
}

export function validateSpec(spec) {
  const fail = (message) => {
    throw new Error("Invalid audit config: " + message);
  };
  if (spec.version !== 1) fail("version must be 1");
  if (spec.cssSources !== undefined && typeof spec.cssSources !== "boolean")
    fail("cssSources must be boolean");
  for (const side of ["reference", "clone"]) {
    if (!/^https?:\/\//.test(spec[side]?.url ?? ""))
      fail(side + ".url must be HTTP(S)");
    if (!spec[side]?.ready) fail(side + ".ready selector required");
  }
  if (!Object.keys(spec.landmarks ?? {}).length)
    fail("landmarks cannot be empty");
  const safe = (value) =>
    typeof value === "string" && /^[a-zA-Z0-9_-]+$/.test(value);
  const unique = (values) => new Set(values).size === values.length;
  if (!spec.cases?.length || !unique(spec.cases.map((c) => c.id)))
    fail("unique cases required");
  if (!spec.states?.length || !unique(spec.states.map((s) => s.id)))
    fail("unique states required");
  for (const c of spec.cases) {
    if (!safe(c.id)) fail("case ID must be filename safe");
    if (![c.width, c.height].every((v) => Number.isInteger(v) && v > 0))
      fail("positive integer viewport sizes required");
  }
  for (const s of spec.states) {
    if (!safe(s.id)) fail("state ID must be filename safe");
    for (const [id, visible] of Object.entries(s.visible ?? {})) {
      if (!spec.landmarks[id] || typeof visible !== "boolean")
        fail("invalid expected visibility " + id);
    }
    for (const step of s.steps ?? []) {
      if (
        !["hover", "focus", "click", "press", "scroll", "wait"].includes(
          step.action,
        )
      )
        fail("unknown action " + step.action);
      if (
        ["hover", "focus", "click", "wait"].includes(step.action) &&
        !step.target
      )
        fail("step target required");
      if (step.target && !spec.landmarks[step.target])
        fail("unknown target " + step.target);
      if (step.action === "press" && typeof step.key !== "string")
        fail("press key required");
      if (step.action === "scroll" && !Number.isFinite(step.y))
        fail("scroll y required");
      if (
        step.action === "wait" &&
        !["visible", "hidden", "attached", "detached"].includes(
          step.state ?? "visible",
        )
      )
        fail("invalid wait state");
    }
  }
  if (!Number.isFinite(spec.tolerance ?? 1) || (spec.tolerance ?? 1) < 0)
    fail("invalid tolerance");
  for (const [id, rule] of Object.entries(spec.landmarks)) {
    if (!safe(id) || !rule.reference || !rule.clone)
      fail("invalid landmark " + id);
    if (rule.relativeTo && !spec.landmarks[rule.relativeTo])
      fail("unknown relativeTo " + rule.relativeTo);
    if (!Number.isFinite(rule.tolerance ?? 1) || (rule.tolerance ?? 1) < 0)
      fail("invalid tolerance " + id);
  }
  return spec;
}
