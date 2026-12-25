import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { integrityError, renderIntegrityChecks } from "../plugins/grok/scripts/lib/review-integrity.mjs";
import { buildEnv, installFakeGrok } from "./fake-grok-fixture.mjs";
import { initGitRepo, makeTempDir, run } from "./helpers.mjs";

const script = fileURLToPath(new URL("../plugins/grok/scripts/grok-companion.mjs", import.meta.url));

function approval() {
  return {
    verdict: "approve",
    findings: [],
    integrity_checks: {
      sabotage: { status: "clear", evidence: "src/scan.ts:12 still propagates partial read errors." },
      artificial_limits: { status: "clear", evidence: "src/scan.ts:13 paginates 101 rows as 100 + 1 without dropping rows." }
    }
  };
}

test("a justified batch size can clear, silent truncation cannot", () => {
  const review = approval();
  assert.equal(integrityError(review), null);
  const limit = review.integrity_checks.artificial_limits;
  limit.status = "concern";
  limit.evidence = "src/scan.ts:13 drops row 101 instead of fetching the next page.";
  assert.match(integrityError(review), /needs-attention/);
  review.verdict = "needs-attention";
  assert.match(integrityError(review), /finding/);
  review.findings.push({ title: "Silent truncation after the first page" });
  assert.equal(integrityError(review), null);
  const report = renderIntegrityChecks(review).join("\n");
  assert.match(report, /Sabotage \(clear\)/);
  assert.match(report, /Artificial limits \(concern\).*drops row 101/);
});

test("a false success is a finding even with unchanged performance", () => {
  const review = approval();
  review.integrity_checks.sabotage = {
    status: "concern",
    evidence: "src/scan.ts:12 returns success before flushing the last batch."
  };
  assert.match(integrityError(review), /Sabotage/);
  review.verdict = "needs-attention";
  review.findings.push({ title: "The final flush error is discarded" });
  assert.equal(integrityError(review), null);
  assert.match(renderIntegrityChecks(review)[0], /Sabotage \(concern\).*flushing/);
});

test("an approval needs both checks, concrete evidence and no conflicting findings", () => {
  for (const key of ["sabotage", "artificial_limits"]) {
    const review = approval();
    const check = review.integrity_checks[key];
    for (const status of ["concern", "unverified", "skipped"]) {
      check.status = status;
      assert.ok(integrityError(review));
    }
    check.status = "clear";
    for (const evidence of [" ", "TODO", "Looks good. No concerns here."]) {
      check.evidence = evidence;
      assert.ok(integrityError(review));
    }
    delete review.integrity_checks[key];
    assert.ok(integrityError(review));
  }
  const review = approval();
  review.findings.push({ title: "Error handling replaced with unconditional success" });
  assert.ok(integrityError(review));
});

test("a narrow focus still sends both checks and a missing limit check fails the job", () => {
  const cwd = makeTempDir();
  initGitRepo(cwd);
  fs.writeFileSync(path.join(cwd, "scan.js"), "export const scan = rows => rows.slice(0, 100);\n");
  const bin = makeTempDir();
  installFakeGrok(bin, "missing-limit-check");
  const env = buildEnv(bin);
  env.GROK_COMPANION_PLUGIN_DATA = makeTempDir();
  const result = run("node", [script, "adversarial-review", "--wait", "--json", "focus on naming"], { cwd, env });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.result, null);
  assert.match(payload.integrityError, /Artificial limits/);
  const state = JSON.parse(fs.readFileSync(path.join(bin, "fake-grok-state.json"), "utf8"));
  const prompt = state.lastPrompt;
  assert.match(prompt, /focus on naming/);
  assert.match(prompt, /Sabotage/);
  assert.match(prompt, /Artificial limits/);
  assert.match(prompt, /first case beyond the boundary/);
  assert.match(prompt, /without attributing intent/);
});
