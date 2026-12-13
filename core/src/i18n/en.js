// English catalog (base locale). Add a sibling file per locale.
export default {
  "gate.notRequired": "No comprehension check needed: {reason}.",
  "gate.noApprovals": "Waiting for an approval. Approvers of sensitive changes must pass a short comprehension check.",
  "gate.pending": "{count} approval(s) not yet backed by a comprehension check: {names}. Open the \"Know Your Diff\" panel on this pull request.",
  "gate.passed": "Every approval is backed by a passed comprehension check for commit {commit}.",
  "gate.override": "Break-glass override by {name} for commit {commit}. The reason is recorded as audit evidence.",
  "gate.stale": "New commits were pushed after the check was passed. Approvers must answer new questions for commit {commit}.",
  "reason.sensitivePaths": "touches sensitive paths ({paths})",
  "reason.largeChange": "{lines} lines changed (threshold {threshold})",
  "reason.none": "no sensitive paths touched and below the size threshold",
  "grade.passed": "Check passed. Your approval now counts.",
  "grade.failed": "{wrong} of {total} answers were wrong. Review the parts of the change listed below, then try again with new questions.",
  "reason.agentAuthored": "written by an AI agent ({agent})",
  "reason.join": "{first}; {second}"
};
