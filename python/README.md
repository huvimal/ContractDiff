# ContractDiff

A personal Python/Streamlit prototype for comparing numbered contract clauses with source anchors, human review notes and ZIP reports. Optional AI summarizes visible wording changes; it does not make legal decisions.

## Run

Python 3.11+, Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -X utf8 -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -X utf8 evaluate.py --output reports/my-evaluation-v1.json
.\.venv\Scripts\python.exe -m streamlit run app.py --server.address 127.0.0.1 --server.port 8514
```

Open http://127.0.0.1:8514. [Vietnamese walkthrough](HUONG_DAN.md) · [Validation scope](VALIDATION.md) · [Case study](CASE_STUDY.md).

## Workflow

```mermaid
flowchart LR
  A[Before and after files] --> B[Extract text and anchors]
  B --> C[Numbered clause segmentation]
  C --> D[Deterministic alignment and word diff]
  D --> E[Inspect both source excerpts]
  E --> F[Human review notes]
  F --> G[ZIP: comparison JSON and review CSV]
  E --> H[Optional AI wording summary]
```

### Supported inputs

- UTF-8 TXT with physical line anchors.
- DOCX body paragraphs and text in tables, flattened in document order. Paragraph/line anchors are extracted-text locations, not Word page numbers. Headers, footers, notes and comments are excluded with a warning. Tracked changes, text boxes and altChunk embedded content are rejected. Automatic Word list numbering is not reconstructed.
- PDF with a readable text layer, 1–40 pages. Page/line anchors refer to extracted text. Encrypted PDFs and pages without readable text are rejected. There is no OCR. PDF reading order, wrapped headings and complex columns can break clause extraction; inspect the original.
- Files up to 8 MB, extracted text up to 300,000 characters, up to 300 clauses per version. These are local guardrails, not a hardened parser for hostile files.

Headings must explicitly resemble `Điều 1.`, `Clause 1.` or `Section 1.`. Duplicate clause numbers and unnumbered free text are rejected instead of silently aligned. Inline references resembling headings can be mis-segmented; this requires source review.

### Matching and change labels

Alignment prioritizes unique exact normalized content, then the same clause number, then a unique identical title. No fuzzy match is automatically accepted. Clauses that remain unpaired appear as added/removed with a warning to check renames, splits and merges manually. Even same-number or same-title matches can be wrong when a document has been substantially reorganized.

Whitespace and Unicode composition are normalized. Case, punctuation and heading-label changes remain meaningful. Clause numbers are compared separately from content so renumbering can appear as `moved`; movement labels are textual alignment labels, not legal interpretations. Reordering is identified relative to other matched clauses; inserting an unrelated clause does not mark every later clause as moved.

Tags indicate literal numeric or keyword-related changes only. They do not infer legal importance, risk severity, validity, enforceability or a recommended position.

### Review and export

The run fingerprint binds file hashes/names, extracted text, algorithm version and comparison output. Each changed record needs an explicit reviewer note and state (`acknowledged`, `needs_followup`, `dismissed`). Source/extraction limitations must be acknowledged before export. Notes use revision checks and retain prior versions in an event table. The same run can resume its notes; changed inputs create a new run without inheriting them.

Exports contain `comparison.json` (including full extracted text, anchors and notes) and `review-notes.csv`. They do not include original file binaries or optional AI summaries. A `needs_followup` note can be exported: export means the changes were annotated, not that a contract is approved. An identical pair still requires acknowledging extraction limits before export.

### Optional AI

Enter a key, consent to sending the selected clause pair, then click the AI button. Other clauses, file binaries, reviewer notes and the SQLite database are not sent by this feature. The editable default `openai/gpt-oss-120b` was listed in [Groq models](https://console.groq.com/docs/models) when checked on 2026-11-14. Provider tests are mocked; no live AI evaluation is claimed.

The response validator checks record ID and verbatim quotes against extracted text. Genuine quotes do not establish that a summary is accurate or that it avoids legal conclusions. Human verification remains necessary; AI output does not fill or approve reviewer notes.

## Local data and limits

Only process synthetic or authorized documents. The unencrypted `private/reviews.sqlite3` stores extracted document text, comparisons, notes and history. Reviewer labels are not authentication; this is a local single-user prototype, not a confidential multi-user document service or immutable audit system. API keys and AI summaries are not persisted in SQLite; entered keys remain in the local Streamlit session while present.

No legal advice, real-client outcomes, signature validation, general contract accuracy, OCR accuracy or production readiness is claimed. The evaluator uses nine small self-authored text fixtures; DOCX/PDF reader tests use minimal in-memory fixtures, not broad format compatibility benchmarks. Publication notes stay outside this repository.
