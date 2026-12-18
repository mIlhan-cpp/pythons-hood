# How useful is Python’s Hood on pandas?

Tested 18 December 2026 with pandas 2.2.2, VS Code 1.150.0 on Apple silicon, Python 3.12.7 and Node 22.16.0.

**Best use** — Start with an unfamiliar function. Read its purpose, check what it returns and click a condition that might explain an error. This worked especially well for `DataFrame.dropna`. The earlier build asked for a complete function header. The new one explains that it removes missing values, returns a result by default and calls `self._update_inplace(result)` before returning `None` on the other path.

**Main limitation** — Static analysis can show where a method delegates without explaining the domain concept. For instance, `groupby` points to `DataFrameGroupBy` and the check for missing grouping arguments. Its documentation comes from a shared template. A beginner still needs an example to learn what grouping does.

## Checks across the package

The local audit used CPython's syntax tree as the reference for declaration names and source docstrings. It visited the name on each definition line, ran the analyzer and rendered the panel. It covered 299 Python files with 230,613 lines, excluding tests, overload declarations and ellipsis stubs. The audit never imported pandas or sent code to an AI service.

| Check | 1.0.0 | 1.0.1 |
| --- | ---: | ---: |
| Functions and methods with a matching name | 6,702 / 6,928 | 6,928 / 6,928 |
| Functions with their docstring visible in the overview | 2,020 / 3,133 | 3,133 / 3,133 |
| Parser or incomplete excerpt warnings | 33 | 3 |
| Explicit partial function messages | 1 | 4 |
| Analysis or rendering exceptions | 0 | 0 |

These measure coverage. They do not score whether an explanation is correct. The old build missed 226 names in three large files. Recognizing those definitions also exposed more partial bodies. The four limited functions were `fillna`, `interpolate`, `resample` and `make_doc` in `core/generic.py`. Three excerpts ended mid-syntax. Select a smaller block for details. The limit stays at 300 lines or 32,768 characters for automatic excerpts in large files.

## Manual review

I compared the overview with the implementation and available documentation on 15 examples. This was a targeted review, not a random sample or a beginner user study.

| Examples | What the reader learns | Remaining gap |
| --- | --- | --- |
| `isna`, `unique` | Missing-value detection and distinct values appear before internal helper names. | Exact output depends on the input type. |
| `read_csv`, `_read` | The literal decorator summary explains CSV loading. The nested iterator warning names both the PyArrow engine and the iterator flag. | The decorator summary omits the possible iterator return. The warning shows one error path. |
| `dropna`, `iterrows` | The update path returns None. Iteration produces index and Series pairs. | No live data or row values appear. |
| `head`, `tail` | First or last rows appear first. Source lines reveal copying and slicing. | Inspect the steps for zero and negative counts. |
| `factorize`, `sort_values`, `to_numeric`, `to_datetime`, `concat` | Purpose and relevant checks are easier to find. Lengthy alternative results move into More information. | The return list is a sample. Types and branches still depend on runtime inputs. |
| `groupby`, `merge` | The panel identifies the grouping object and the module that implements the merge. | Shared documentation templates remain unresolved. The explanation is stronger for navigation than for learning these operations. |

## Speed and memory

Three independent, clean VS Code profiles per build ran the packaged extension with other installed extensions disabled. Each opened `core/series.py` (6,631 lines), warmed up six times, then alternated 60 explanations across six methods. Values below are medians across the three runs.

| Metric | 1.0.0 | 1.0.1 |
| --- | ---: | ---: |
| Median command time | 19.86 ms | 0.52 ms |
| 95th percentile command time | 22.62 ms | 0.92 ms |
| Peak sampled resident memory of the extension host | 204.86 MiB | 149.63 MiB |
| Peak sampled JavaScript heap used in the host | 112.86 MiB | 53.77 MiB |

Command timing ends when the command returns, before the panel necessarily finishes painting. Samples followed each measured command. The host includes VS Code and the test harness. It excludes the webview renderer. Peak resident memory ranged from 203.20 to 209.33 MiB before and 127.58 to 170.33 MiB after. Startup, garbage collection and OS memory management vary. The speedup applies to repeated requests on an unchanged file.

A separate Node process measured live JavaScript heap after forced garbage collection. With all three source strings kept in memory, it used 6.72 MiB after warmup, 7.20 MiB after 1,000 explanations on one file, 6.10 MiB after 300 more switching files and 5.89 MiB after clearing the cache. This run showed no sustained heap growth. It cannot rule out a leak in longer sessions.

## Repeat locally

Set `PANDAS_ROOT` to a local pandas 2.2.2 source package containing `core/series.py`. Run these in the project root after installing the project dependencies.

```sh
npm test
node tools/audit.cjs "$PANDAS_ROOT" > /tmp/pyhood-audit.json
node --expose-gc tools/memory.cjs "$PANDAS_ROOT"
```

The audit uses Python 3.12 by default. Set `TEST_PYTHON` to change it. Both scripts take an optional second argument pointing to an unpacked extension folder. For the VS Code test, set `BUILD` to the unpacked extension folder containing package.json. Use a fresh directory for each run.

```sh
PROFILE=$(mktemp -d)
PANDAS_ROOT="$PANDAS_ROOT" code --wait --disable-extensions --skip-welcome --skip-release-notes \
  --user-data-dir "$PROFILE/data" --extensions-dir "$PROFILE/extensions" \
  --extensionDevelopmentPath="$BUILD" --extensionTestsPath="$PWD/.vscode/pandas.cjs"
grep -R PANDAS_RESULT "$PROFILE/data/logs"
```

Use `.vscode/smoke.cjs` in place of `.vscode/pandas.cjs` to exercise the real DataFrame method and a synthetic 100,000-line file.
