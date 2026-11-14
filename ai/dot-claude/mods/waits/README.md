# waits

A Claude Code mod that shows everything a session is waiting on, and lets Claude wait on a command without spending turns.

- **ETAs.** Claude calls `eta` with a label, minutes and a one-line note. The wait shows above the prompt and in the status line as `⏳ Mac rollout batch 3 22m (16:15)`, counting down in IST. A toast says when the ETA passes.
- **Watches.** Claude calls `watch` with a read-only command (argv, no shell), an interval and an optional `until` regex, then ends its turn. The mod runs the command itself on a timer with no model calls, and starts a turn only when the output changes, matches `until`, fails three times in a row, or runs out of time (6 hours by default, 24 at most).
- **Details.** Each wait is a chip above the prompt. Clicking one, or running `/waits`, opens the "Waiting on" pane: the note, the exact command, interval, polls and changes, next poll and end time in IST, and the last output, with a button to stop or clear it.

Watches run with nobody asked, so only reads are allowed: `gh` view/list/checks and `gh api` GET, `kubectl get/describe/logs/rollout status`, `nomad … status`, `git log/status/ls-remote/show/diff`, `aws describe-*/list-*/get-*` (not `get-secret-value`), plain `curl` GET, and `cat/tail/ls/date/dig`. Follow and watch flags are refused, since the mod already polls.

Tests: `claude plugin test ai/dot-claude/mods/waits`.
