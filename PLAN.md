# Python’s Hood — single release plan

## What the reader needs

A developer in a large, unfamiliar Python project selects a name or a block. The first screen should answer what it does, what comes back and what deserves attention. More information should stay one click away. The same shortcut should work for a beginner and an experienced developer.

## What ships together

| Reader's question | Default answer | Available on request |
| --- | --- | --- |
| What does this do? | A short explanation anchored to a file and line. Show the operation behind a returned variable when the source is clear. | Full signature, available docstring and numbered source steps |
| What comes back? | A labelled prediction when supported, otherwise a return expression or a clear limit | Supporting values, example inputs and other return paths |
| What could surprise me? | Surface explicit raises, writes and possible changes to inputs where visible. Keep uncertainty and stale-source warnings visible. | Source links for checking the details |
| How do the files fit together? | One call-flow action when calls are available | A compact tree with inputs, predicted returns, links, collapsible branches and individual call navigation |
| How does Python handle it? | Keep the main answer focused | Local bytecode on request, and optional AI only after a separate preview and confirmation |

## Boundaries

- Start only on an explicit command. Keep the book icon, right-click command and existing shortcut. No project indexing, background Python worker or setup wizard.
- Limit the default source highlights to three. Retain a bounded walkthrough. For oversized files, read a bounded selection instead of blocking the editor or silently guessing about omitted context.
- Use one short-lived parse cache while following calls. Stop at cycles, time and size limits and label partial results. Keep the full small tree visible and fold large branches.
- Preserve workspace trust, key storage and the existing AI budget. No automatic execution of workspace code. Predictions describe source, not runtime observations.
- Leave out quizzes, a playground, automatic loop replay, continuous analysis and new language support. They do not help answer the immediate reading question.

## Release checks

- The checkout example identifies the delegated call. Its tree explains the values 3, 36 and 34 across three files.
- A long function retains its final return and important warnings. A large file can be read using just the selected lines with correct navigation.
- Tests cover selection boundaries, uncertainty, repeated calls, recursion, trusted and restricted workspaces, stale documents, HTML escaping, and the on-demand compiler.
- Package a single local VSIX and test the installed release. Document how to use it, what it cannot infer and how to repeat the checks.
