# Python’s Hood

Understand the Python under your cursor without leaving your editor. The first screen gives a short explanation, relevant inputs, a predicted result when available and source links for things worth checking. Open **More information** for the walkthrough.

## Install in VS Code

**[Download Python’s Hood v1.0.1 for Windows, macOS and Linux (.vsix)](https://github.com/mIlhan-cpp/pythons-hood/releases/download/v1.0.1/pythons-hood-1.0.1.vsix)**

1. Save the `.vsix` file using the link above. Leave it packaged.
2. Open desktop VS Code 1.96 or newer. Click **Extensions** in the left sidebar.
3. Click **…** at the top of the Extensions view and choose **Install from VSIX…**.
4. Select `pythons-hood-1.0.1.vsix` from your Downloads folder. Reload VS Code if prompted.

If you prefer the terminal, run this from the folder containing the download.

```sh
code --install-extension pythons-hood-1.0.1.vsix
```

## Try your first explanation

1. Open a `.py` file. Select a block or put the cursor on a function name.
2. Press **Ctrl+Alt+E** on Windows or Linux, or **⌘⌥E** on Mac. You can also right-click and choose **Explain Python Selection**.
3. Read the explanation beside your code. Choose **Show call flow** when available to follow calls across files.

Reading a file locally needs no Python installation, API key or background service. If you edit a file in the explanation, use **Explain current selection** to update the snapshot.

## Read only what you need

- **Overview** describes the result and shows up to three key lines for longer functions. **What to watch** links to possible exceptions, changes to inputs and read or write operations. These are clues from the visible source. An empty list of warnings does not guarantee safety.
- **Show call flow** follows the selected code across Python files on demand. Small trees open together. Larger trees fold branches. Click a filename to jump to the definition or **Expand all** to see the collected tree.
- **More information** includes available documentation, arguments, intermediate values, examples, individual call links and up to 32 source steps. Click a line to inspect it. To narrow the explanation, select fewer lines.
- **Show bytecode** inside More information starts a temporary local CPython 3.9+ process. It compiles the current buffer without executing the compiled code or importing project modules. The panel labels the compiler version. Set **Python’s Hood › Python Path** to an absolute trusted executable if you need a specific version.

## Three quick examples

| File | Explain | What to look for |
| --- | --- | --- |
| examples/report.py | The build_report call on the final line | What produces the total, an empty-input check and a possible file write |
| examples/checkout.py | checkout(3) on line 10 | Show call flow displays three files and the predicted return of 34 |
| examples/demo.py | age_group(18) | The result appears first. More information contains examples around the two thresholds. |

See WALKTHROUGH.md for a step-by-step test and FEATURES.md for the change log. The repository also contains a pandas test report in PANDAS_AUDIT.md.

## Scope and limits

This extension reads source code. It cannot observe live values or guarantee which branches run. It models simple whole-number calculations and comparisons. Dynamic imports, decorators, rebinding, compiled packages and complex method dispatch can leave values unknown. Docstrings and literal decorator summaries come from the file and can be out of date. The panel can reuse one unchanged file's syntax tree until you close it or change the source.

For files larger than 262,144 characters, the extension reads selected lines up to 32,768 characters. A cursor on a function header can also include its nearby body up to 300 lines. This view omits cross-file calls, value prediction and bytecode. The warning in the panel tells you when local context is limited.

In trusted workspaces the extension can use VS Code definition providers or an explicit sibling import to find another Python file. It can show up to eight calls per function, eight levels and 32 entries per tree. Cross-file analysis, bytecode and AI are disabled in Restricted Mode.

## Optional AI

Choose **More information → Preview original editor selection for AI…**. Paste your own [OpenRouter key](https://openrouter.ai/keys) into the masked prompt. Review the code and choose **Send once** to share it. An empty selection uses the cursor line. Change or remove the key using **Python’s Hood: Manage AI Key**.

Keys use VS Code SecretStorage. Each approved request sends up to 1,200 characters and one short instruction, with a 160-token output cap, no history, no automatic retries and no paid fallback. Character count is only a proxy for input tokens. [OpenRouter’s free router](https://openrouter.ai/openrouter/free) chooses the model. Availability and limits vary. Review [provider data handling](https://openrouter.ai/docs/guides/privacy/data-collection) and avoid sensitive code. Ordinary explanations do not send code to AI.

## Development

Use Node 22, npm and CPython 3.9+ for the compiler tests. Run `npm ci`, then `npm test`. Press F5 to open the examples in an Extension Development Host. Run `npm run package` to make the local VSIX. Packaging may need network access on first use.
