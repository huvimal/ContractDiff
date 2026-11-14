"""Tiny authored alignment fixtures, not legal/AI accuracy measurement."""
import argparse
import json
from pathlib import Path
from readers import read_document
from diff_engine import compare


def comparison(old, new):
    return compare(read_document('before.txt', old.encode('utf-8')), read_document('after.txt', new.encode('utf-8')))


def evaluate():
    root = Path(__file__).resolve().parent
    cases = [
        ('same', 'Clause 1. Scope\nData work.', 'Clause 1. Scope\nData work.', {'unchanged': 1}),
        ('whitespace', 'Clause 1. Scope\nData  work.', 'Clause 1. Scope\nData work.', {'unchanged': 1}),
        ('numeric_edit', 'Clause 1. Payment\nPay 100 in 15 days.', 'Clause 1. Payment\nPay 120 in 30 days.', {'modified': 1}),
        ('renumber', 'Clause 1. Scope\nData work.', 'Clause 7. Scope\nData work.', {'moved': 1}),
        ('renumber_and_edit', 'Clause 1. Scope\nData work.', 'Clause 7. Scope\nOther work.', {'modified': 1}),
        ('addition', 'Clause 1. Scope\nData work.', 'Clause 1. Scope\nData work.\nClause 2. Contact\nDemo contact.', {'unchanged': 1, 'added': 1}),
        ('removal', 'Clause 1. Scope\nData work.\nClause 2. Contact\nDemo contact.', 'Clause 1. Scope\nData work.', {'unchanged': 1, 'removed': 1}),
        ('reorder', 'Clause 1. A\nAlpha.\nClause 2. B\nBeta.', 'Clause 2. B\nBeta.\nClause 1. A\nAlpha.', {'unchanged': 1, 'moved': 1}),
    ]
    output = []
    for name, before, after, expected in cases:
        bundle = comparison(before, after)
        output.append({'id': name, 'expected': expected, 'actual': bundle['counts'], 'passed': bundle['counts'] == expected})
    bundle = compare(read_document('before.txt', (root / 'data/before.txt').read_bytes()),
                     read_document('after.txt', (root / 'data/after.txt').read_bytes()))
    expected = {'unchanged': 3, 'modified': 1, 'moved': 1, 'removed': 1, 'added': 1}
    output.append({'id': 'vietnamese_demo', 'expected': expected, 'actual': bundle['counts'], 'passed': bundle['counts'] == expected})
    return {'mode': 'offline_authored_alignment_fixtures', 'results': output,
            'summary': {'cases': len(output), 'passed': sum(r['passed'] for r in output)},
            'limits': 'Tiny authored text fixtures, not general contract alignment, OCR, AI summary accuracy or legal review.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default='reports/evaluation.json')
    args = parser.parse_args()
    report = evaluate()
    path = Path(args.output)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report['summary'], indent=2))
    print(f'Report: {path}')
    raise SystemExit(0 if all(r['passed'] for r in report['results']) else 1)
