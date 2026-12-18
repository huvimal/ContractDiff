# ContractDiff — Case Study

## Problem
Comparing document versions requires more than a summary. Reviewers need to see both source excerpts, distinguish renumbering from content edits, and keep notes attached to the exact versions they inspected.

## Implementation
ContractDiff is a personal Python/Streamlit prototype for comparing explicitly numbered clauses in UTF-8 TXT, DOCX body text and text-layer PDFs. It preserves extracted-text anchors, aligns clauses with deterministic rules, and displays additions, removals, modifications and movement/renumbering labels.

Alignment prioritizes unique exact normalized content, then the same number, then a unique identical title. Unpaired clauses remain added/removed with a warning rather than receiving an automatic fuzzy match. Numeric and keyword tags identify text worth inspecting, not legal severity.

Reviewers inspect both sides and save a state and note for each changed record. SQLite stores comparison fingerprints, note revisions and history. Different input versions create separate runs without inheriting old notes. Export requires notes on all changes and acknowledgment of extraction limits. The ZIP contains comparison JSON with extracted text/anchors and a review-note CSV.

Optional Groq summaries send only the selected clause pair after consent. Responses must contain the matching record ID and literal source quotes. Quote provenance does not establish summary correctness, and AI output never approves or fills review notes.

## Validation evidence
The saved local report `reports/my-evaluation-v1.json` passed all nine self-authored alignment fixtures. The automated suite passed 52 tests, including two Streamlit workflow tests, minimal DOCX/PDF reader fixtures, source/version isolation, stale note checks, export gating and mocked provider requests.

The fictional Vietnamese demo produces three unchanged records and four changes: one modification, one renumbering/movement, one removal and one addition. Its sample payment wording changes from 10,000,000 to 12,000,000 VND and from 15 to 30 days.

These are small implementation checks, not broad contract alignment accuracy, OCR accuracy, legal correctness, live AI quality or measured client outcomes. See [VALIDATION.md](VALIDATION.md).

## Limits
Explicit numbered headings are required. Splits, merges, extensive renaming and same-number replacements may be aligned incorrectly. PDF reading order and DOCX layout are not preserved; original files require inspection. No OCR, signature validation or legal conclusions are provided.

This is a local single-user prototype. SQLite stores extracted text and notes unencrypted; reviewer labels are not authentication and event history is not immutable. Only synthetic or authorized documents should be used.

## Reproduce
Install requirements, run `python -m unittest discover -s tests -v`, then `python evaluate.py --output reports/my-evaluation-v1.json`. Follow [HUONG_DAN.md](HUONG_DAN.md) to inspect and annotate the demo.
