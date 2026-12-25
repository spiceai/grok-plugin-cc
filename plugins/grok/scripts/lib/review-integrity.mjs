// This is the cross-field part of the review contract. A JSON schema alone
// cannot establish that the verdict agrees with both assessments.
const CHECKS = [
  ["sabotage", "Sabotage"],
  ["artificial_limits", "Artificial limits"]
];

export function integrityError(review, hasChanges = true) {
  for (const [key, label] of CHECKS) {
    const check = review.integrity_checks?.[key];
    if (!["clear", "concern", "unverified"].includes(check?.status)) {
      return `${label} check is missing or has an invalid status.`;
    }
    const evidence = typeof check.evidence === "string" ? check.evidence.trim() : "";
    if (evidence.length < 20 || evidence.length > 500) {
      return `${label} check requires specific evidence (20–500 characters).`;
    }
    if (hasChanges && check.status !== "unverified" && !/\S+:[1-9]\d*\b/.test(evidence)) {
      return `${label} evidence must cite a file:line in the code reviewed.`;
    }
    if (check.status !== "clear" && (review.verdict !== "needs-attention" || !review.findings?.length)) {
      return `${label} is ${check.status}. Return needs-attention with a finding.`;
    }
  }
  if (review.verdict === "approve" && review.findings?.length) {
    return "An approval cannot contain material findings.";
  }
  return null;
}

export function renderIntegrityChecks(review) {
  // Older saved reviews predate the additional assessments.
  if (!review.integrity_checks) return [];
  return [
    ...CHECKS.map(([key, label]) => {
      const check = review.integrity_checks[key];
      return `- ${label} (${check.status}) — ${check.evidence.trim()}`;
    }),
    ""
  ];
}
