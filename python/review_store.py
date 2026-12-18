"""Local revision-bound review notes; no authentication or legal approval."""
import csv
import io
import json
import sqlite3
import zipfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

STATES = ('acknowledged', 'needs_followup', 'dismissed')


def now():
    return datetime.now(timezone.utc).isoformat()


class Reviews:
    def __init__(self, path='private/reviews.sqlite3'):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, timeout=15)
        self.db.row_factory = sqlite3.Row
        self.db.executescript('''
        CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, bundle TEXT NOT NULL, warnings_ack INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS reviews(run TEXT, change_id TEXT, revision INTEGER NOT NULL,
          state TEXT NOT NULL, reviewer TEXT NOT NULL, note TEXT NOT NULL, created TEXT NOT NULL,
          PRIMARY KEY(run,change_id));
        CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, run TEXT, change_id TEXT, payload TEXT, created TEXT);
        ''')

    @contextmanager
    def transaction(self):
        self.db.execute('BEGIN IMMEDIATE')
        try:
            yield
            self.db.commit()
        except BaseException:
            self.db.rollback()
            raise

    def close(self):
        self.db.close()

    def save_run(self, bundle):
        content = json.dumps(bundle, ensure_ascii=False, sort_keys=True)
        with self.transaction():
            old = self.db.execute('SELECT bundle FROM runs WHERE id=?', (bundle['id'],)).fetchone()
            if old and old['bundle'] != content:
                raise ValueError('Nội dung khác với lượt so sánh đã lưu.')
            self.db.execute('INSERT OR IGNORE INTO runs(id,bundle) VALUES(?,?)', (bundle['id'], content))
        return bundle['id']

    def run(self, run_id):
        row = self.db.execute('SELECT * FROM runs WHERE id=?', (run_id,)).fetchone()
        if not row:
            raise ValueError('Không tìm thấy lượt so sánh.')
        return json.loads(row['bundle']), bool(row['warnings_ack'])

    def notes(self, run_id):
        return {r['change_id']: dict(r) for r in self.db.execute('SELECT * FROM reviews WHERE run=?', (run_id,))}

    def acknowledge_warnings(self, run_id, checked):
        if type(checked) is not bool:
            raise ValueError('Invalid acknowledgement')
        with self.transaction():
            self.run(run_id)
            self.db.execute('UPDATE runs SET warnings_ack=? WHERE id=?', (int(checked), run_id))
            self.db.execute('INSERT INTO events(run,change_id,payload,created) VALUES(?,?,?,?)',
                (run_id, None, json.dumps({'warnings_ack': checked}), now()))

    def review(self, run_id, change_id, revision, state, reviewer, note):
        if state not in STATES or not reviewer.strip() or not note.strip() or len(note) > 5000 or len(reviewer) > 100:
            raise ValueError('Cần trạng thái, tên người duyệt và ghi chú (tối đa 5.000 ký tự).')
        with self.transaction():
            bundle, _ = self.run(run_id)
            if not any(r['id'] == change_id and r['kind'] != 'unchanged' for r in bundle['records']):
                raise ValueError('Thay đổi không thuộc lượt so sánh này.')
            old = self.db.execute('SELECT * FROM reviews WHERE run=? AND change_id=?', (run_id, change_id)).fetchone()
            if revision != (old['revision'] if old else 0):
                raise ValueError('Ghi chú đã thay đổi. Hãy tải lại trước khi lưu.')
            payload = {'state': state, 'reviewer': reviewer.strip(), 'note': note.strip(), 'revision': revision + 1, 'created': now()}
            self.db.execute('INSERT INTO reviews VALUES(?,?,?,?,?,?,?) ON CONFLICT(run,change_id) DO UPDATE SET revision=excluded.revision,state=excluded.state,reviewer=excluded.reviewer,note=excluded.note,created=excluded.created',
                (run_id, change_id, payload['revision'], payload['state'], payload['reviewer'], payload['note'], payload['created']))
            self.db.execute('INSERT INTO events(run,change_id,payload,created) VALUES(?,?,?,?)',
                (run_id, change_id, json.dumps({'before': dict(old) if old else None, 'after': payload}, ensure_ascii=False), now()))

    def export(self, run_id):
        with self.transaction():
            bundle, ack = self.run(run_id)
            notes = self.notes(run_id)
            changes = [r for r in bundle['records'] if r['kind'] != 'unchanged']
            if not ack or any(r['id'] not in notes for r in changes):
                raise ValueError('Cần duyệt mọi thay đổi và xác nhận đã đối chiếu giới hạn trích xuất trước khi xuất.')
            report = {'run': bundle, 'review_notes': notes, 'warnings_acknowledged': ack,
                      'exported': now(), 'scope': 'Text comparison and reviewer notes, not legal approval or legal advice.'}
            stream = io.StringIO(newline='')
            writer = csv.writer(stream)
            writer.writerow(['change_id', 'kind', 'old_clause', 'new_clause', 'state', 'reviewer', 'note'])
            def safe(value):
                text = str(value)
                return "'" + text if text.lstrip().startswith(('=', '+', '-', '@', '\t', '\r', '\n')) else text
            for row in changes:
                review = notes[row['id']]
                writer.writerow([safe(v) for v in (row['id'], row['kind'], (row['before'] or {}).get('key', ''),
                    (row['after'] or {}).get('key', ''), review['state'], review['reviewer'], review['note'])])
            output = io.BytesIO()
            with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
                archive.writestr('comparison.json', json.dumps(report, ensure_ascii=False, indent=2))
                archive.writestr('review-notes.csv', '\ufeff' + stream.getvalue())
            return output.getvalue()
