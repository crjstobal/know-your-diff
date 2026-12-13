---
name: comprehension-audit
description: Answer audit and review questions about whether a human understood code before approving it, using comprehension-check evidence stored on Jira work items. Use when someone asks who reviewed or understood a change, whether AI-written code was understood, or which changes lack evidence for SOX, PCI DSS or DORA change-management audits.
allowed-tools: get-comprehension-evidence find-unverified-changes
---

# Comprehension audit

Know Your Diff asks a reviewer 2 or 3 multiple-choice questions generated from a pull
request's diff before their approval counts. Each attempt is stored on the Jira work items the
pull request mentions, with a sha256 digest so later edits are detectable.

## Which tool

- One work item ("PAY-142", "this ticket"): call `get-comprehension-evidence` with `issueKey`.
  Leave `issueKey` empty when the user is viewing the work item.
- Many work items ("what's unverified in PAY", "audit prep", "AI-written changes nobody understood"):
  call `find-unverified-changes`, with `projectKey` when a project is named and `agentOnly: true`
  when the user asks about AI or agent-written code.

## How to read the evidence

- `summary.status`:
  - `verified`: on every pull request, someone passed the check on the latest checked commit.
  - `unverified`: at least one pull request has no passed check on its latest checked commit.
  - `overridden`: a pull request was let through by a break-glass override (someone named in the
    repository policy, never the author, with a written reason) instead of a passed check.
    Auditors treat these as documented exceptions: always quote who and the reason.
  - `tampered`: a record no longer matches its digest. Report it first; it must not be trusted.
  - `none`: no checks were recorded.
- `pullRequests[]`: per pull request, `verified`, `overridden` (with `overriddenBy` and
  `overrideReason`), `passedBy`, `failedAttempts` and `agent`
  (the coding agent that wrote it, if detected, such as Claude Code, Codex or Copilot).
- `records[]` (newest first): one attempt each, with `reviewer`, `commit`, `passed`, `score`,
  `attempt` and `questions[]` (question, correct answer, chosen answer). Records with
  `kind: "override"` have no questions; their `justification` is the written reason.

## How to answer

1. Lead with the verdict in one sentence: verified, unverified, overridden, tampered or no evidence.
2. Then the facts an auditor needs: reviewer, short commit (first 7 characters), date, score,
   and whether an AI agent wrote the change.
3. When a reviewer failed, name the question they got wrong and the right answer. It shows what
   was misunderstood, which is the useful part for the team.
4. For lists, use a table: work item, status, failed checks, agent, last check.
5. Never infer that a change was understood without a passed record on its latest commit.
