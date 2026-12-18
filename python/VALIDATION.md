# Validation scope

Verified locally on 2026-11-14 in the project's own Python 3.11 environment (Streamlit 1.67.0, pypdf 7.1.0): all 52 tests passed, syntax compilation passed, and `reports/verification-v1.json` records 9/9 passed cases. No live Groq request was made.

The evaluator contains nine small self-authored TXT alignment cases: identical text, whitespace normalization, numeric edit, renumbering, renumbering with changed content, addition, removal, reorder, and a Vietnamese fictional service agreement. Expected report: 9/9 passed.

The demo has 3 unchanged records (including its preamble) and 4 changed records: 1 modified, 1 moved/renumbered, 1 removed and 1 added. The labels describe algorithmic text matching, not legal effect.

Automated tests cover clause ambiguity, literal anchors, case/punctuation changes, duplicate headings, insertion versus reorder, DOCX body/table text, line breaks, rejected tracked changes, header warnings, text PDF anchors, encrypted/empty PDF rejection, input-version isolation, stale note revisions, export gating, persistence and CSV formula escaping. Provider calls are mocked. A test deliberately shows that a false summary can pass if its quotes are genuine.

The Streamlit tests review all four demo changes, confirm export gating, verify that no AI call occurs during the offline workflow, and clear the displayed run when switching input mode. Temporary databases are used; tests do not populate the application database.

DOCX/PDF fixtures are minimal parser checks, not a general layout-fidelity or extraction benchmark. No real contracts, legal correctness study, broad alignment accuracy, live Groq summaries, privacy certification or production deployment were evaluated. Local file-size limits do not make this an adversarial-document sandbox.

```powershell
.\.venv\Scripts\python.exe -X utf8 -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -X utf8 evaluate.py --output reports/my-evaluation-v1.json
```

The PDF extraction approach follows [pypdf text extraction documentation](https://pypdf.readthedocs.io/en/stable/user/extract-text.html); extracted text is not proof of visual reading order or preserved layout.
