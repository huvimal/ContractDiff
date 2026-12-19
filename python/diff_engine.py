"""Deterministic clause alignment and textual changes; no legal interpretation."""
import hashlib
import json
import re
import unicodedata
from collections import Counter
from difflib import SequenceMatcher

VERSION = 'numbered-clauses-v1'
HEADER = re.compile(r'^(?:Điều|Clause|Section)\s+(\d+(?:\.\d+)*)(?:[.:)\-]\s*|\s+|$)(.*)$', re.I)


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def canonical(text):
    # Whitespace and Unicode composition only; case and punctuation remain meaningful.
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFC', text)).strip()


def clauses(document):
    output = []
    current = None
    for block in document['blocks']:
        match = HEADER.match(block['text'])
        if match:
            heading = block['text'][:match.start(1)] + '<NUMBER>' + block['text'][match.end(1):]
            current = {'key': match[1], 'title': match[2].strip(), 'heading_content': heading, 'parts': [], 'anchors': [], 'body': []}
            output.append(current)
        elif current is None:
            current = {'key': '__preamble__', 'title': 'Preamble', 'heading_content': '', 'parts': [], 'anchors': [], 'body': []}
            output.append(current)
        else:
            current['body'].append(block['text'])
        current['parts'].append(block['text'])
        current['anchors'].append(block['anchor'])
    if not any(c['key'] != '__preamble__' for c in output):
        raise ValueError('Cần tiêu đề rõ dạng Điều 1., Clause 1. hoặc Section 1. Demo không suy đoán điều khoản từ văn bản tự do.')
    keys = [c['key'] for c in output]
    if len(keys) != len(set(keys)):
        raise ValueError('Số điều khoản bị lặp; không tự ghép các mục mơ hồ. Chuẩn hóa bản TXT trước.')
    if len(output) > 300:
        raise ValueError('Tối đa 300 điều khoản mỗi bản.')
    for c in output:
        c['text'] = '\n'.join(c.pop('parts'))
        c['body'] = '\n'.join(c['body'])
        c['content'] = canonical(c['heading_content'] + '\n' + c['body']) if c['key'] != '__preamble__' else canonical(c['text'])
    return output


def word_diff(before, after):
    a, b = before.split(), after.split()
    if len(a) + len(b) > 6000:
        return [{'operation': 'full_text', 'before': before, 'after': after}]
    return [{'operation': tag, 'before': ' '.join(a[i:j]), 'after': ' '.join(b[k:l])}
            for tag, i, j, k, l in SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if tag != 'equal']


def review_tags(before, after):
    tags = []
    # Label only literal numeric/keyword differences, never severity or legal risk.
    number = r'\d+(?:[.,/]\d+)*'
    if re.findall(number, before) != re.findall(number, after):
        tags.append('numeric_text_changed')
    for label, words in [('payment_wording', ['thanh toán', 'payment']),
                         ('termination_wording', ['chấm dứt', 'termination']),
                         ('liability_wording', ['trách nhiệm', 'liability']),
                         ('confidentiality_wording', ['bảo mật', 'confidential'])]:
        if before != after and any(word in (before + ' ' + after).casefold() for word in words):
            tags.append(label)
    return tags


def compare(before, after):
    old, new = clauses(before), clauses(after)
    pairs = []
    used_a, used_b = set(), set()
    def pair(i, j, method):
        pairs.append((i, j, method))
        used_a.add(i)
        used_b.add(j)
    counts_a, counts_b = Counter(c['content'] for c in old), Counter(c['content'] for c in new)
    for i, a in enumerate(old):
        if counts_a[a['content']] == counts_b[a['content']] == 1:
            j = next(j for j, b in enumerate(new) if b['content'] == a['content'])
            pair(i, j, 'unique_exact_content')
    for i, a in enumerate(old):
        if i not in used_a:
            candidates = [j for j, b in enumerate(new) if j not in used_b and b['key'] == a['key']]
            if len(candidates) == 1:
                pair(i, candidates[0], 'same_number')
    for i, a in enumerate(old):
        if i in used_a or a['key'] == '__preamble__' or not a['title']:
            continue
        ca = [k for k, c in enumerate(old) if k not in used_a and canonical(c['title']) == canonical(a['title'])]
        cb = [j for j, b in enumerate(new) if j not in used_b and canonical(b['title']) == canonical(a['title'])]
        if len(ca) == len(cb) == 1:
            pair(i, cb[0], 'unique_title')
    old_order = [i for i, j, method in sorted(pairs)]
    new_order = [i for i, j, method in sorted(pairs, key=lambda p: p[1])]
    stationary = set()
    for block in SequenceMatcher(None, old_order, new_order, autojunk=False).get_matching_blocks():
        stationary.update(old_order[block.a:block.a + block.size])
    records = []
    for i, j, method in sorted(pairs, key=lambda p: p[1]):
        a, b = old[i], new[j]
        modified = a['content'] != b['content']
        renumbered = a['key'] != b['key']
        reordered = i not in stationary
        kind = 'modified' if modified else 'moved' if renumbered or reordered else 'unchanged'
        records.append({'kind': kind, 'before': a, 'after': b, 'alignment': method,
                        'renumbered': renumbered, 'reordered': reordered,
                        'tags': review_tags(a['content'], b['content']), 'diff': word_diff(a['text'], b['text']) if modified else []})
    for i, a in enumerate(old):
        if i not in used_a:
            records.append({'kind': 'removed', 'before': a, 'after': None, 'alignment': 'unpaired',
                            'renumbered': False, 'reordered': False, 'tags': review_tags(a['content'], ''), 'diff': word_diff(a['text'], '')})
    for j, b in enumerate(new):
        if j not in used_b:
            records.append({'kind': 'added', 'before': None, 'after': b, 'alignment': 'unpaired',
                            'renumbered': False, 'reordered': False, 'tags': review_tags('', b['content']), 'diff': word_diff('', b['text'])})
    for record in records:
        record['id'] = digest(record)[:24]
    warnings = before['warnings'] + after['warnings']
    if any(r['alignment'] == 'unpaired' for r in records):
        warnings.append('Có điều khoản chưa ghép. Added/removed là kết quả căn chỉnh văn bản; cần kiểm tra khả năng đổi tên/tách/gộp thủ công.')
    counts = dict(Counter(r['kind'] for r in records))
    bundle = {'algorithm': VERSION, 'before': before, 'after': after, 'records': records,
              'warnings': list(dict.fromkeys(warnings)), 'counts': counts}
    bundle['id'] = digest(bundle)
    return bundle
