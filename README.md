# Know Your Diff

**Know your diff.** Approvals on AI-written code only count when the reviewer proves they
understood it.

Coding agents (Claude Code, Codex, Copilot, Cursor, Rovo Dev) now open a large share of pull
requests, and reviewers approve diffs they skimmed. In regulated teams (SOX, PCI DSS, DORA) an
approval is a control, and an auditor will ask whether it meant anything. Know Your Diff turns the
approval into evidence: on risky or agent-written pull requests, Bitbucket's merge check only
accepts an approval once that reviewer answers a short multiple-choice check about the diff and
the Jira work item's acceptance criteria. Every attempt is recorded, tamper-evident, on the Jira
work item, where people, JQL, Rovo agents and external MCP clients can read it.

## How it works

1. **A pull request needs a check** when it touches sensitive paths, is large, or was written by
   an AI agent (detected from commit trailers, branch prefixes and bot authors). The rules live in
   `.comprehension.yml`, read from the destination branch so a pull request cannot loosen them.
2. **The reviewer takes the check** in the pull request panel: one question per page, generated
   by Forge LLM from the diff and the linked work item's acceptance criteria. The first question
   appears in seconds; the rest are written while the reviewer reads.
3. **Grading is deterministic.** The model only writes questions. Correct answers never reach the
   browser before submission. Reviewers get a limited number of attempts per commit, and a new
   commit needs a new check.
4. **The merge check** (`on-merge`) passes only when every approval is backed by a passed check on
   the exact head commit. It fails closed.
5. **Evidence lands in Jira** on every work item the pull request mentions: reviewer, commit,
   questions, chosen answers, result and a sha256 digest. The issue panel shows it, and an indexed
   property makes it searchable:
   `comprehensionStatus = "unverified"`, `comprehensionAgent is not EMPTY`,
   `comprehensionReviewer = currentUser()`.
6. **Break glass.** People named under `overrideBy` in the policy (never the pull request's author)
   can let one commit through with a written reason. The override is recorded as evidence and the
   work item shows `overridden`.
7. **Ask about it anywhere.** The *Know Your Diff auditor* Rovo agent, the `comprehension-audit`
   skill and two MCP tools answer questions such as "who understood the code that shipped for
   PAY-142?" or "which AI-written changes did nobody understand?".

## Forge modules

| App | Modules |
|---|---|
| Bitbucket (`bitbucket/`) | `bitbucket:mergeCheck`, `bitbucket:repoPullRequestOverviewPanel`, `bitbucket:workspaceSettingsMenuPage`, `llm` |
| Jira (`jira/`) | `jira:issueContext`, `jira:adminPage`, `jira:entityProperty`, `webtrigger`, `action` (x2), `rovo:agent`, `rovo:skill`, `rovo:mcp` |

Forge multi-product apps cannot combine Jira and Bitbucket, so there are two apps. They pair
with a one-time code: the Jira app exposes a web trigger, and a workspace admin pastes its URL and
shared secret into the Bitbucket app. The Bitbucket app accepts only Forge web trigger hosts.

All business logic is in `core/`, plain JavaScript with no Forge dependency and its own tests.
The two apps are thin Forge layers around it.

## Install

You need a Jira site and a Bitbucket workspace. The merge check can only *block* merges on
Bitbucket Premium; on other plans it reports its result without blocking.

1. **Install both apps** with the installation links from the submission page.
2. **Pair them.** In Jira: *Settings → Apps → Manage apps*, expand *Know Your Diff* and select
   **Configure**, then copy the pairing code. In
   Bitbucket: *Workspace settings → Know Your Diff*, paste it and select **Connect**.
3. **Enable the merge check** in the repository: *Repository settings → Merge checks*, then make
   *Know Your Diff* required (Premium).
4. **Add a policy** (optional) as `.comprehension.yml` on the default branch:

   ```yaml
   sensitivePaths:
     - src/payments/**
     - "*.sql"
   minLinesChanged: 300      # any change this large needs a check
   agentAuthored: always     # always | sensitive-only | ignore
   questions: 3
   maxAttempts: 3
   overrideBy:               # Atlassian account IDs allowed to break glass
     - 712020:00000000-0000-0000-0000-000000000000
   ```

5. **Rovo agent:** in Rovo chat, browse agents and enable *Know Your Diff auditor*, or open
   *Agents* on a work item.
6. **MCP tools for external clients** (optional): in admin.atlassian.com, *Apps* → *Marketplace
   and third-party apps* → *Know Your Diff* → *View app details* → *Tools selection*, enable both
   tools. Then, for example in Claude Code:

   ```sh
   claude mcp add --transport http know-your-diff https://mcp.atlassian.com/forge/1760f510-add0-44f9-bf65-48d16fc948c7
   ```

## Cost control

Questions are written by Forge LLM, billed to the app's developer, not to the customer's
site. Three limits keep that bounded: one question per call (a few cents per check), at most 12
checks per pull request, and a monthly allowance per installation (500 checks by default,
`KYD_MONTHLY_CHECKS` to change it). Workspace admins see this month's usage on the settings page.
When the allowance runs out, the panel says so and people named under `overrideBy` can still
break glass, so no team is ever stuck.

## Try it

Open a pull request whose title or branch mentions a Jira work item (for example
`PAY-142 Support partial refunds`) and that touches a sensitive path or carries an agent trailer
such as `Co-Authored-By: Claude`. Have a reviewer approve it: the panel shows *Check pending* and
the merge check blocks. The reviewer takes the check; once passed, the merge goes through and the
work item's *Know Your Diff* panel shows who understood which commit.

## Development

```sh
cd core && npm test           # pure logic: rules, diff parsing, grading, gate, evidence, ledger
cd bitbucket && forge deploy  # each app is a regular Forge app
cd jira && forge deploy
```

## Privacy

Everything runs on Atlassian Forge; there is no external server. See [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE)
