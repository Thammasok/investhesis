---
name: process-improver
description: "Improves the delivery process itself: applies retrospective actions the owner accepted to skills, rules and docs, and reviews the whole process across features (recurring friction, gate numbers, stale or conflicting skills and rules). Use whenever the user says: 'accept AI-R3', 'apply the retrospective actions', 'apply accepted actions', 'improve the skills', 'update the skill from the retrospective', 'review the process', 'process review', 'how is our workflow doing', 'which actions are pending', 'did that action work', 'clean up the rules', or asks to audit, tidy or improve `.claude/skills`, `.claude/rules`, `.claude/knowledges` or `CLAUDE.md`. Also use after every third feature gate. Do NOT use to write a feature's own retrospective (that is the feature gate, template `.claude/knowledges/retrospective.md`)."
---

# Process Improver

The feature retrospective finds problems and proposes actions. This skill closes the loop: it puts
accepted actions into the files that steer the next feature, and it checks across features whether
the process is getting better.

```
feature gate -> retrospective.md -> owner accepts / rejects -> APPLY -> next feature
                                                                 ^            |
                                        REVIEW (every 3rd feature) <----------+
```

Files it works with:

| File | Role |
|---|---|
| `docs/overview/retrospectives.md` | The open list, kept short because agents read it: "Open" (`pending`, `accepted`) and "To verify" (applied, not yet proved by a later feature). |
| `docs/overview/retrospectives-archive.md` | Closed actions (applied or rejected) with their result. Read only in a review or for the history of one action. The two files together are the single source of truth for action status. |
| `docs/features/<feature>/v<version>/retrospective.md` | Evidence and the full action text. Its `Owner decision` cell is updated together with the table. |
| `docs/overview/process-reviews/YYYY-MM-DD.md` | The report of one review. |
| `.claude/skills/*/SKILL.md` (and their refs), `.claude/rules/*.md`, `.claude/knowledges/*.md`, `CLAUDE.md` | What gets improved. |

## Rules (both modes)

1. **Propose, then apply only what the owner accepted.** Never change a skill, rule, knowledge note
   or `CLAUDE.md` without a row whose status is `accepted`. The owner's message ("accept AI-R3") is
   the acceptance: set the row to `accepted` first, then apply.
2. **Evidence or it goes.** Every finding and action cites a sha, a test id, a task id, a file and
   line, or a measured figure.
3. **Never loosen the gate.** No action lowers a bar, skips a test, widens a budget or removes a
   check. That kind of question goes to the owner as a decision, not as an action.
4. **Smallest edit at the cause.** Change the one file and section that would have prevented the
   problem. Prefer changing an existing sentence over adding a new section.
5. **Removal counts as improvement.** A review proposes at least as many removals, merges or moves
   as additions. An apply that adds text looks first for text the new text replaces.
6. **Traceable.** Every applied edit carries its action id, and every commit cites it.
7. **This skill only edits `.claude/`, `docs/` and `CLAUDE.md`.** These skip the test gate. An
   action whose target is code or a script (`scripts/`, `apps/`, `e2e/`, `package.json`) is not
   applied here: hand it to the owner as a one-off dev task under `.claude/rules/test-gate.md`.
8. Git as in `.claude/rules/git.md`: on `main`, one action per commit, no push.

## Pick the mode

| The user says | Mode |
|---|---|
| "accept X-Rn", "reject X-Rn: reason", "apply accepted actions" | Apply |
| "review the process", "which actions worked", the third feature gate since the last review | Review |
| "what is pending" | Print the table rows with status `pending` or `accepted`, nothing else |

---

## Mode: Apply

Input: `docs/overview/retrospectives.md`. Do each action on its own, in id order.

1. **Record the decision.** For each id the owner named, set the status in the table and the
   `Owner decision` cell in the feature's `retrospective.md`:
   - rejected -> `rejected (<reason>, owner YYYY-MM-DD)`; move the row to the archive. Done with
     this action.
   - accepted -> `accepted`. Continue.
   When every action of a feature retrospective has an answer, set its front matter to
   `status: decided`.
2. **Read the evidence.** Open the feature's `retrospective.md` row and the cited commits or test
   report, so the edit fixes what happened and not only what the short action text says.
3. **Check the target.** If it is code or a script, stop for this action (rule 7) and list it in
   the summary as "needs a dev task". Otherwise open the target file and find the section that
   steers the behaviour (a phase step, a template, a checklist).
4. **Check for conflict.** Search the other skills, rules and `CLAUDE.md` for text that says the
   opposite or the same (`grep -rn` on the key terms). Opposite text is fixed in the same commit;
   duplicate text is replaced by a pointer.
5. **Edit.** Write the instruction where the agent will read it at the moment it matters, with the
   reason in one clause, and end the paragraph or list item with the id in brackets, for example
   `(AI-R3)`. When the action changes a template, change the template itself, not a note beside it.
6. **Set `Verify by`.** If the row has none, write the check the next feature's retrospective can
   answer with yes or no from evidence (for example "no `fix` commit that only repairs lint").
7. **Commit**: `docs(claude): <what changed> (<ID>)` with a `Refs: <ID>` footer. Then, in a second
   small commit `docs(retrospective): mark <ID> done` (the sha is not known before the first
   commit): move the row from "Open" to `retrospectives-archive.md` as `done (<sha>)` with result
   `not yet verified`, add a line `| <ID> | <Verify by> | <sha> |` under "To verify", and set the
   feature retrospective's cell to `done (<sha>)`.
8. **Summary to the owner:** per action: file and section changed, sha, `Verify by`; then the
   actions that need a dev task; then what is still `pending`.

If an accepted action turns out to be wrong when the target is open (the file already says it, or
it would conflict with a later owner decision), do not apply it: say what was found and ask.

---

## Mode: Review

A review looks across features. Run it after every third feature gate since the last file in
`docs/overview/process-reviews/`, or when the owner asks. It changes nothing but its own report and
new `pending` rows.

### 1. Collect

- Every `docs/features/*/*/retrospective.md` since the last review, the open list and the archive.
- `friction:` lines: `grep -rn "friction:" docs/features/*/*/dev-plan.md`.
- Gate numbers: `docs/features/test-speed/v1.0/timings.md`, `docs/overview/performance-baseline.md`,
  the "Feature gate" rows of the retrospectives.
- Commits since the last review: `git log --since=<date> --pretty='%h %ad %s' --date=short`.

### 2. Did the applied actions work?

For every line still under "To verify", answer its `Verify by` from the features finished after the
action's sha: `worked` (evidence), `not yet tested` (no feature since; the line stays), or
`came back` (evidence). Write `worked` and `came back` into the archive row's Result and remove the
line. Also re-read the archive rows marked `worked` in earlier reviews for the same friction. An action that
came back did not reach the cause: propose a replacement at a deeper place (a template or a script
check instead of a sentence), and say so in the row.

Rows `pending` for more than one feature are listed for the owner to decide: an undecided action
is a problem that repeats.

### 3. Recurring friction

Group friction lines and "Feedback between roles" rows by cause, not by wording. A cause seen in
two or more features goes into "Recurring themes" of `retrospectives.md` with the features, the
evidence and one cause-level fix.

### 4. Numbers

Report each as this period against the last review (or "first measurement"):

| Figure | How |
|---|---|
| Feature gate runs until green | retrospectives' Facts tables |
| Gate and E2E wall time | `timings.md`, gate reports |
| Fix commits after a task went to review | `git log --grep='^fix\|^test'` between a task's review commit and the feature gate |
| Regressions first seen at the feature gate | retrospectives |
| Pinned findings: count, oldest | `grep -rnE "it\.fails|test\.fail" apps e2e packages scripts \| wc -l`, the test reports |
| Blocked tasks, owner rejections | dev plans |
| Size of steering text | `wc -l CLAUDE.md .claude/rules/*.md .claude/skills/*/SKILL.md` |

A figure that got worse needs a cause or an honest "cause not found".

### 5. Health of skills and rules

Read each skill used in the period and every rule, and list, with file and line:

- **Stale:** names a path, command, tool or stack this repo does not have (check that it exists).
- **Conflict:** two files that give different instructions for one situation; say which one the
  agents actually followed.
- **Duplicate:** the same instruction in two places; name the one that should keep it.
- **Unused:** a skill or knowledge note no feature in the period used.
- **Dead weight in `CLAUDE.md`:** per-feature detail that a feature's docs already hold and that a
  session on another feature does not need.
- **Gap:** a step the retrospectives show nobody owned.

### 6. Report and propose

Write `docs/overview/process-reviews/YYYY-MM-DD.md`:

```markdown
---
date: YYYY-MM-DD
head: <sha>
features: [<feature vX.Y>, ...]      # finished since the last review
---

# Process review YYYY-MM-DD

## For the owner
1. <the most important finding>
2. <the decision wanted>
3. <the risk if nothing changes>

## Applied actions: did they work?
| Id | Verify by | Result | Evidence |

## Recurring themes
| Cause | Features | Evidence | Cause-level fix |

## Numbers
| Figure | Last review | Now | Note |

## Skills and rules health
| File:line | Kind (stale / conflict / duplicate / unused / dead weight / gap) | Finding |

## Proposed actions
| Id | Action | Kind (add / change / remove / merge / move) | Target file | Evidence | Verify by |
```

Proposed actions get ids `PROC-R<n>` (numbered on from the last one in the table), at most 7 per
review, removals at least as many as additions (rule 5). Add each as a `pending` row to
`docs/overview/retrospectives.md` and update its "Recurring themes". Commit the report and the
table together: `docs(process): process review YYYY-MM-DD`.

Then post the "For the owner" lines and the proposed actions, and ask for
`accept PROC-Rn` / `reject PROC-Rn: <reason>`. Stop there: applying is the Apply mode, after the
owner answers.
