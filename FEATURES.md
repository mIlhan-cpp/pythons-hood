# What changed

Add a dated entry here with every feature. Explain what it does, how to try it, what it cannot do yet and how it was tested.

## 1.0.1 · 18 December 2026

- **Purpose first.** Try explaining a short wrapper such as pandas `isna`. Its documentation appears above the helper call. A literal summary in a decorator is labeled separately. Long lists of return expressions stay in **More information**.
- **More accurate steps.** The panel keeps nested error conditions together, shows keyword-only inputs and explains a common pattern where a function either returns a result or updates an object. A bare `yield` and simple tuple or attribute names after `with … as` now work.
- **Large files.** Place the cursor on the name in a multiline definition such as `DataFrame.dropna`. The closing parenthesis no longer cuts off the body. Very long functions still show a partial explanation.
- **Repeated explanations.** While the panel is open, it reuses one unchanged file's syntax tree. Editing the source or closing the panel clears it.
- **Checks.** Tested on pandas 2.2.2, including a repeated-command test in VS Code. The project contains the test scripts and a report in PANDAS_AUDIT.md.

## 1.0.0 · 18 December 2026

- **The answer comes first.** Explain the last line in examples/report.py. See how two calls produce the total. Click the possible error or file write to inspect the relevant line. Longer functions show up to three key lines.
- **More information** keeps the detailed walkthrough, arguments, available docstring, individual calls, examples, bytecode and optional AI in one place. Nothing extra runs when you expand it.
- **Call flow** folds branches on larger trees. Expand them individually or all together. The tree reuses syntax for up to three unchanged files during one request, then clears the cache.
- **Large files** use the selected lines or a nearby function body. The panel marks limited context and keeps source links aligned with the original file.
- **Edit warning** flags a changed source snapshot. Explain the selection again with the button in the panel.
- **Checks** cover effect warnings, hidden detail sections, long functions, a simulated 100,000-line buffer, source jumps, refresh and folded branches. The VS Code smoke test also opens a generated 100,000-line document.

Earlier entries describe each version at the time it shipped. The current controls and limits are in README.md.

## 0.4.0 · 18 December 2026

- **Show call flow** — Explain checkout(3) in examples/checkout.py and choose Show call flow. A tree shows each function, its source line, arguments and predicted return. Click a filename to see the source without leaving the tree.
- **Follow values in both directions** — Simple integer arguments pass into functions. Their predicted answers can flow back into calculations and later calls. Unknown values and possible branches stay visible.
- **Lightweight by design** — The tree loads only on request in a trusted workspace. It follows the selected code, with no project-wide index, new dependency, Python execution or AI request. It flags incomplete paths. See WALKTHROUGH.md for limits.
- **Checks** — The three-file example returns 34 at each level. Other tests cover nested calls, repeated calls with different arguments, recursion, inaccessible functions, source edits and partial trees.

## 0.3.0 · 18 December 2026

- **Follow a call** — Explain checkout(3) in examples/checkout.py. Click calculate(count), then apply_discount(subtotal). Use Back to retrace your steps. Only the chosen call is opened. The panel limits navigation to eight levels and stops loops.
- **Inferred inputs** — Simple whole-number arguments travel to the next function. The example passes 3, calculates 36 and predicts 34. Dynamic expressions may stay unknown.
- **Show bytecode** — See what CPython compiles, grouped by source line. Only this button starts Python. The process exits after each request, displays at most 80 instructions and times out after 3.5 seconds. No new runtime packages are needed.
- **Checks** — Tested both compiler versions available locally, a three-file import alias, the Back controls with a simulated editor, stale source rejection and a file that would raise if run.
- **Guide** — WALKTHROUGH.md explains each function and the steps to reproduce the result.

## 0.2.0 · 17 December 2026

- **Predicted result** — Explain `ticket_price(3)` near the bottom of demo.py. The panel shows the subtotal of 36 and return value of 34. It works with small functions that use known whole numbers, simple assignments, parentheses, addition, subtraction and multiplication. Unknown inputs and unsupported operations stay unpredicted.
- **Examples at the boundaries** — Explain `age_group(18)` and expand **Try the boundaries**. See how the result changes just below, at and just above each cutoff. This supports one integer input, up to four thresholds and simple literal returns. Examples reflect the code as written. They cannot tell whether its rules are correct.
- **Library help** — Explain a call like `json.loads(raw)` after `import json`. There are 12 built-in reference notes for common JSON, math, environment, regular expression and CSV calls. Simple aliases work. The notes assume the standard library.
- **More cautious lookups** — The extension skips some guesses when other names or assignments may hide a function. Selecting a variable name as well as clicking it can show its earlier assignment.
- **Checks** — Tested whole-number calculations, example outputs, HTML escaping, imports, aliases, shadowing and unsupported cases. No new background processes, AI requests or dependencies.
- **Code map** — src/preview.js computes the examples. src/library.js holds the reference notes. test/preview.test.js checks both.

## 0.1.1 · 17 December 2026

- **Quick explanation** — Put the cursor on a call or select Python code. Press **⌘⌥E** on Mac or **Ctrl+Alt+E** on Windows and Linux. The shortcut only runs in a focused Python editor.
- **Book button** — Click the book in the Python editor toolbar to run the same offline command. If the toolbar is crowded, check **…**. The menu item is now called **Explain Python Selection**.
- **Checks** — The shortcut and toolbar are tested against the command registration. Neither sends text to an AI service.

## 0.1.0 · 17 December 2026

| Feature | How it helps | How to try it |
| --- | --- | --- |
| Explain Selection | Read one statement or a whole block beside your code. Nothing runs. | Select lines in a Python file and right-click. |
| Follow a function | See the function body and match simple arguments with their names. | Put the cursor on eligible_ids in demo.py inside review. |
| Find a variable | Look for a nearby assignment or function parameter. This is a clue, not a live value. | Click records in that call and explain it. |
| Read a loop | See what a simple filtering loop collects and which condition it checks. | Explain the whole eligible_ids definition. |
| Jump to source | Open the relevant line while keeping the explanation visible. | Click a line number in the panel. |
| Follow an import | Ask the editor for a single local Python definition in a trusted project. | Explain load(path) with a Python definition provider active. |
| Optional AI | Ask a free model for a second explanation. Review the snippet before each send. | Select a few lines, explain them and choose Preview selection for AI. |
| Key controls | Replace or remove your own saved key. | Run Manage AI Key in the Command Palette. |

### Why this version is small

One right-click command keeps everyday use simple. The parser runs on demand inside VS Code. There is no background Python process, project index or model download. The panel shows up to 32 steps at a time. Select a smaller section to dig deeper. Files above 262,144 characters are skipped. The panel is a snapshot and can go out of date.

### Where the work lives

| File | Job |
| --- | --- |
| src/extension.js | Connects the editor, source jumps, workspace trust and key storage. |
| src/analyze.js | Reads Python syntax, follows names and describes common patterns. |
| src/view.js | Shows the explanation and clickable lines. |
| src/ai.js | Sends one approved short request to the free router. |
| test/core.test.js | Checks examples, size limits, safe display and simulated AI responses. |

### Checks and next improvements

The offline tests cover function calls, arguments, branches, source offsets, shadowed names, output limits and escaped content. AI tests use fake responses. The highest priorities for another build are clearer handling of uncertain bindings, more patterns for custom functions and better explanations of library calls. Bytecode and runtime tracing remain future work.
