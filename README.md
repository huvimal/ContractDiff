# ContractDiff

Compares two versions of a contract and shows which amounts, deadlines and duties changed. It works in Vietnamese and English, reads Word, PDF and text files, and runs entirely in the browser, so a contract never leaves your computer.

![A transport contract with seven changed clauses, shown side by side](docs/demo.png)

## What it catches

The sample contract contains the changes people miss when they read two versions by eye:

- A late fee that went from 0.05% to 0.5% a day
- "Must not subcontract" that became "may subcontract"
- A removed insurance clause, hidden because every later clause was renumbered
- "See Article 7", which now points to the wrong clause

It also stays quiet about what did not change: "45.000.000 đồng" and "45 triệu đồng" are the same amount.

## Results

I planted edits in 100 document pairs made from articles of Vietnam's Labor Code, then renumbered every article:

| | Result |
| --- | ---: |
| Changes to numbers, limits, duties, parties or whole clauses, put under "Needs a look" | 700 of 700 |
| Changes of form only, wrongly put there | 3 of 900 |
| Clauses matched to their counterpart: this tool | 100% |
| Clauses matched by identical title | 90% |
| Clauses matched by number | 47% |

The 700 edits are of kinds that the rules look for, so the perfect score shows that the rules work, not that nothing can slip through. I also planted 100 edits that no rule knows, such as "in writing" becoming "verbally". All 100 were shown, but under "Wording changed" and not under "Needs a look". [Full report](reports/benchmark.md).

## How it works

```mermaid
flowchart LR
    F[Word, PDF or text] --> C[Split into clauses]
    C --> M[Match clauses by content]
    M --> D[Compare word by word]
    D --> T[Read amounts, dates, limits, duties, parties]
    T --> L{What changed?}
    L -->|a term| A[Needs a look]
    L -->|other words| B[Wording changed]
    L -->|numbering, case, punctuation| E[Only form changed]
```

- **Clauses are matched by what they say**, with TF-IDF and the Hungarian algorithm, so inserting one clause does not make all later ones look different.
- **Values are compared, not spellings.** Thirty days is thirty days whether written "30 ngày" or "ba mươi (30) ngày".
- **PDF text is rebuilt from glyph positions.** Many Vietnamese PDFs take accented letters from a second font, and ordinary extraction returns "H P Đ NG Ợ Ồ" for "HỢP ĐỒNG".
- **No language model decides anything.** The same two files always give the same result.

## Run it

Needs Node 22:

```bash
npm install
npm run dev
```

Checks: `npm test` for the engine, `npm run bench` for the planted edits, and `npm run build && npm run e2e` for the app in a real browser with Word and PDF files.

The site is static. To publish it on GitHub Pages, open Settings > Pages and set Source to GitHub Actions. `netlify.toml` is ready for Netlify.

## Limits

- It shows where the text differs. It does not judge whether a term is fair or lawful.
- Scanned files need OCR first.
- Clause numbers that Word adds automatically are not in the file's text. Saving as PDF solves this, and the app says so.
- Tables are read as plain text, and tracked changes are not supported.
- The benchmark uses simulated edits in legal text, not real negotiated contracts.

The earlier Python version, with review notes and an optional AI summary, is in [python/](python/README.md).
