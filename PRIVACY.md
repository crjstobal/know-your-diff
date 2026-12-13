# Privacy policy

Last updated: 2026-12-13

This policy covers the two Forge apps of Know Your Diff: the Bitbucket app
(merge check and pull request panel) and the Jira app (evidence panel, Rovo agent, skill and
MCP tools). Both run entirely on Atlassian Forge. There is no server of our own.

## What the apps read

- **Bitbucket:** pull request title, author, participants and approvals, the diff, commit
  messages, and the `.comprehension.yml` policy file of the destination branch.
- **Jira:** the summary, status and description (acceptance criteria) of work items whose keys
  appear in a pull request, and the evidence the apps store on those work items.

## What the apps store

- Generated questions with their correct answers, the answers a reviewer chose, the result, the
  commit they apply to, and the reviewer's Atlassian account ID and display name.
- Break-glass overrides: who overrode, for which commit, and the written reason.
- An integrity digest (sha256) of each record.

Records are kept in Forge storage of the site or workspace where the app is installed, and a
summary is written as a property of the related Jira work items. The pairing secret that connects
the two apps is kept in Forge secret storage.

## Where data goes

- **Question generation:** an excerpt of the diff, the pull request title and the linked work
  item's acceptance criteria are sent to Atlassian's Forge LLM service (`llm` module) to write
  the questions. This processing happens on Atlassian's platform under Atlassian's terms.
- **Between the two apps:** the Bitbucket app sends evidence records to the paired Jira app's
  Forge web trigger, and reads acceptance criteria from it. Both ends are hosted by Atlassian.
- Nothing is sent to any other service. The apps use no analytics, tracking or cookies, and no
  data is sold or shared with third parties.

## Who can see it

- Pull request participants see the check status in the pull request panel. Correct answers are
  never sent to the browser before a reviewer submits.
- People who can view a Jira work item can see its evidence. The Rovo agent and the MCP tools
  read evidence with the permissions of the person asking.

## Retention and deletion

Forge storage is deleted by Atlassian when the app is uninstalled. Work item properties are part
of the customer's Jira data and remain until the work item or the property is deleted. Evidence
is meant for audits, so the apps never edit or delete records themselves.

## Contact

Questions or deletion requests: open an issue in the project repository.
