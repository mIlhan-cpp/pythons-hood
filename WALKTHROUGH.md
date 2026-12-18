# Follow a purchase through three files

**Goal** — Three tickets at 12 each, with a single discount of 2, should cost **34**. No API key or Python execution is needed to follow the calculation.

## What the main view tells you

Use the same shortcut on the last call to build_report in examples/report.py. The result comes from passing active_customers(rows) into order_total. The code also raises ValueError for empty input and calls output.write_text. The panel links to these lines. You do not need to execute it or supply a real file.

Open **More information** to read the original documentation, arguments and the source walkthrough. **Follow a call** inspects a single helper. The **Show call flow** button outside this section shows the tree together. Both use the source available in the editor.

## See everything in one view

In a trusted workspace open examples/checkout.py and place the cursor on checkout in line 10. Press **⌘⌥E** on Mac or **Ctrl+Alt+E** on Windows and Linux. Click **Show call flow**. No more clicks are needed to see the calculation.

```text
checkout.py    checkout(count ← 3)             ↩ 34
└─ pricing.py    quote(count ← 3)               ↩ 34
   └─ discounts.py   apply_discount(subtotal ← 36) ↩ 34
```

Read down to see what each function receives. Start at the bottom to see what comes back. The discount function returns 34. quote returns that answer unchanged. checkout stores it as total and returns it. Click a filename to open the definition while keeping the tree. If you change the input to 5, explain again and expect 58 throughout.

### How it works

1. **Find calls.** inspectRange in src/calls.js identifies the calls written inside a function. The extension uses VS Code's definition provider or a nearby file with a matching import. Alias names appear under the real function name.
2. **Pass inputs down.** buildFlow in src/flow.js starts at the selected function. Its visit helper follows each direct call, with inner arguments first. The existing preview function calculates supported whole-number expressions, including the subtotal of 36.
3. **Pass answers back.** After a child returns a predictable integer, preview rechecks the caller's arithmetic with that answer. This can supply a later call's inputs. It never runs the source. If an operation is unsupported, the view keeps the expression and marks the answer unknown.
4. **Draw the tree.** flowHTML in src/view.js uses its branch helper to render nested HTML lists and CSS lines. Each row links to a source location. validate checks document revisions before opening those links. Explain again after editing.
5. **Keep the work bounded.** Only the selected call tree is explored. A repeated function on the same path stops recursion. Separate calls to the same helper still get separate results. Limits are eight levels, eight direct calls per function, 32 nodes in total and a six-second budget for starting new lookups. A lookup already in progress may finish later. A partial view is labelled.

This is a map of possible calls. It can show both sides of a condition, and a loop's call site appears once. The view does not measure live values or the number of times a function runs.

## Explore one function at a time

1. Open the examples folder in a trusted desktop VS Code workspace. Open `checkout.py`. On line 10, click the word `checkout` in `amount = checkout(3)`. Press **⌘⌥E** on Mac or **Ctrl+Alt+E** on Windows and Linux. The book icon does the same thing.
2. Look for **count ← 3**. In **More information → Follow a call**, click **calculate(count)**. The import on line 1 makes calculate another name for quote in pricing.py. Click a numbered step whenever you want to see the original line.
3. In **pricing.py**, quote multiplies count by 12. Under **More information**, follow **apply_discount(subtotal)**. Look for **subtotal ← 36** in discounts.py.
4. The predicted return is **34**. Choose **More information → Show bytecode** to see how Python compiles the subtraction. No dependency files are imported.
5. Choose **Back** twice. The return path is discounts.py → pricing.py → checkout.py. The panel records the path you explored. It does not run or step through the program.

| Source | What this function does | Value in this example |
| --- | --- | --- |
| checkout.py, checkout | Passes the ticket count to calculate, stores its answer in total and returns it | count = 3, total = 34 |
| pricing.py, quote | Multiplies the ticket count by 12 and passes the subtotal to apply_discount | 3 × 12 = 36 |
| discounts.py, apply_discount | Subtracts a fixed discount from the whole subtotal | 36 − 2 = 34 |
| checkout.py, line 10 | Stores the returned answer in amount | 34 |

**Second test** — Change the 3 on line 10 to 5 and explain again. Follow the same two links. Expect 60 at the last function's input and 58 at its output. The sample line in discounts.py is independent of this call. Restore 3 afterwards.

## Read the bytecode

In the final function, the source is `return subtotal - 2`. The left column in the panel shows instruction offsets. A stack is a temporary place where the interpreter puts values while it works. The final column below illustrates the stack for this input. These values were worked out by hand.

| CPython 3.12 instruction | Meaning | Illustrative stack |
| --- | --- | --- |
| RESUME | Enter the function | empty |
| LOAD_FAST subtotal | Read the local parameter | 36 |
| LOAD_CONST 2 | Load the fixed discount | 36, 2 |
| BINARY_OP - | Subtract the second number from the first | 34 |
| RETURN_VALUE | Send 34 back to quote | empty |

CPython 3.9 uses BINARY_SUBTRACT and omits RESUME. The panel reports the compiler version actually used. Look at the Show bytecode view in pricing.py to find the call instruction. It invokes apply_discount. Its body has a separate list of instructions, which you see after following the call.

## How the extension works

### Editor and navigation · src/extension.js

| Function | Plain-language job |
| --- | --- |
| activate | Registers the shortcuts' commands when VS Code activates the extension. |
| snippet | Remembers the selected text range, editor column and document revision. |
| check | Stops an action if its document changed or closed. |
| read | Reads the editor buffer, including unsaved changes, within the size limit. |
| explain | Starts an explanation and discards late answers from older requests. |
| resolve | Analyzes the current code and asks for a definition when needed. |
| follow | Requests a definition from VS Code, then tries a simple sibling import if none is available. Reads one matching local Python file. |
| show | Displays the current function and handles Back, call links, code jumps and bytecode requests. Its line helper converts offsets to line numbers. draw refreshes the current panel. |
| safe | Turns command errors into readable warnings. |
| manage | Saves, changes or removes the optional OpenRouter key. |
| ai | Previews the original selection and requests an AI explanation only after consent. |

### Understanding code · src/analyze.js and src/calls.js

| Function | Plain-language job |
| --- | --- |
| analyze | Parses a file and decides which statement, variable or function to explain. |
| children, ancestor, statements | List direct syntax parts, find an enclosing block and keep its statements. |
| clip, text | Shorten long labels and read a syntax fragment for display. |
| filtered | Recognizes a loop that adds matching values to a new list. |
| getArgs, argumentsFor | Read the values passed at a call and pair them with the function's parameters. |
| substitute | Replaces a known argument name with the whole number inferred in the caller. |
| describe, returned | Describe an expression and identify what a return statement sends back. |
| walk, add, push | Visit statements, indent nested steps and record a limited number of clickable lines. |
| inspectRange | Identifies the compiled scope and finds up to eight direct call sites without entering nested function bodies. |
| sibling | Recognizes a simple import or alias that may point to a neighboring Python file. |
| definitionAt | Locates a single top-level function with the requested name in that file. |
| reference in library.js | Looks up a plain-language note for a supported standard library import. |

### Predictions, compiler and display

| Function | Plain-language job |
| --- | --- |
| preview in preview.js | Models supported calculations or decisions. Carries known integer inputs to the next direct call when possible. |
| integer, parts, raw | Check for a safe whole number, list relevant syntax parts and read their original text. |
| add, output in preview.js | Record simple conditions and pick the first matching result for an example input. |
| calc | Works out supported integer arithmetic without evaluating Python code. |
| disassemble in bytecode.js | Starts a short-lived local Python process, sends the current buffer over standard input and reads its instructions. |
| meaning in bytecode.js | Adds a short explanation for common instructions. Unrecognized instructions retain their original names. |
| find_scope in bytecode.py | Finds the compiled function by name and starting line, or selects the module. |
| instructions in bytecode.py | Compiles the buffer and keeps instructions for the requested source lines. |
| render, esc in view.js | Build the side panel and display source text safely as text. |
| previewHTML, rows | Create the predicted result and example tables. |
| bytecodeHTML | Group instructions by source line and show the compiler version. |
| explainAI in ai.js | Send the approved snippet and a short prompt to the free model router. Both new features work without this function. |

### Overview and large documents

| Function | Plain-language job |
| --- | --- |
| summarize in summary.js | Reads the selected scope for possible return paths, error checks and visible effects. Keeps a few useful source locations. |
| loopSummary, returnSource | Recognize simple searches and totals, and trace a returned name to a nearby assignment when possible. |
| analyzeDocument, size and excerpt in document.js | Choose a full file or a small range and preserve the original positions for clicks. |
| parseCache in document.js | Reuse one unchanged file while the panel is open. A call flow has its own cache of up to three files, cleared after the request. |
| parsePython in parse.js | If a simple tuple or attribute after `with … as` confuses the parser, retry with a placeholder of the same length. Original text and line links stay intact. |
| decoratorSummary in summary.js | Find a short quoted summary supplied by a decorator. Leave computed documentation alone. |
| compactSummary in view.js | Move long lists of possible results under More information. |
| overview and detailHTML in view.js | Put the answer and warnings first. Keep source steps, examples and optional actions under More information. |
| invalidate in extension.js | Mark the explanation stale when one of the source documents changes. |

## Limits worth knowing

- Call links show possible calls, including conditional ones. They do not claim that every call runs. Dynamic imports, complex methods and compiled packages may have no unique Python definition.
- Inferred inputs work for simple whole-number expressions on a straight path. Only supported expressions propagate returns back to the caller. Unknown inputs stay symbolic.
- The compiler reads the entire current buffer, so a syntax error elsewhere may block bytecode. It does not run the compiled program. A selected call that resolves to a function shows that function's instructions. Select a statement inside the function to narrow the view.
- Cross-file lookup and bytecode require a trusted workspace. The compiler uses python3 or python.exe on Windows. To use another version, set **Python’s Hood › Python Path** in user settings to a trusted absolute CPython 3.9+ path. It may differ from the interpreter selected by the Python extension.
