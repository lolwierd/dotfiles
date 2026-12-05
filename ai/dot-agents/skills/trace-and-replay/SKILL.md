---
name: trace-and-replay
description: Teach a technical mechanism through a worked trace that changes one condition at a time. Use for in-depth crash courses, Effect Institute–style explanations, and questions about whether a technology fits a real system.
---

Keep a real object in view. Pick one packet, call, transaction, file or request the reader could actually observe. Give it stable names and values. Begin with the smallest version that works. Show what the caller expects and what happens on the other side.

Replay the same example with one consequential change. Let the reader predict a specific observation before explaining it. Give the answer close enough that reading can continue without a conversation. Show which component now has to remember something, who owns that state, and how it changes the outcome. Bring in terms and diagrams at the moment they explain an otherwise surprising step. Spend detail on the difficult handoff.

For example, let one clean runner fetch a 100 MiB layer, destroy the runner, and start another. Ask which link still carries 100 MiB and which carries zero. Now move the mirror's storage off-site: the hit is still real, but the site uplink is busy again. The best counterexample changes the reader's prediction while leaving almost all the example intact.

Match the medium to the question. Successive code edits, a packet trace, a compact diagram, or a small interactive replay can all work. Let the reader pause and revisit a step. Preserve the teaching technique in original prose; a source author's mannerisms add little. Avoid turning a one-off explanation into a quiz.

If the reader asks whether it fits their system, follow a real entry point through to the effect they care about. Cite the evidence at the handoff. Distinguish a configuration, an observed run, a design proposal and a hypothetical example. Give the cheapest plausible alternative a fair trial. End with a judgment, the fact that could change it, and a small experiment that would reveal that fact.
