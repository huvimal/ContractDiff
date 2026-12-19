import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from evaluate import comparison
from review_store import Reviews


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / 'reviews.sqlite3'
        self.store = Reviews(self.path)
        self.bundle = comparison('Clause 1. A\nBefore', 'Clause 1. A\nAfter')
        self.run = self.store.save_run(self.bundle)
        self.change = self.bundle['records'][0]['id']

    def tearDown(self):
        self.store.close()
        self.tmp.cleanup()

    def note(self, **overrides):
        data = {'run_id': self.run, 'change_id': self.change, 'revision': 0,
                'state': 'acknowledged', 'reviewer': 'demo-reviewer', 'note': 'Compared both source excerpts.'}
        data.update(overrides)
        self.store.review(**data)

    def test_pending_export_blocked(self):
        with self.assertRaises(ValueError):
            self.store.export(self.run)

    def test_missing_ack_blocks_export(self):
        self.note()
        with self.assertRaises(ValueError):
            self.store.export(self.run)

    def test_missing_note_blocks_export(self):
        self.store.acknowledge_warnings(self.run, True)
        with self.assertRaises(ValueError):
            self.store.export(self.run)

    def test_reviewed_export_has_sources(self):
        self.note()
        self.store.acknowledge_warnings(self.run, True)
        output = self.store.export(self.run)
        with zipfile.ZipFile(io.BytesIO(output)) as archive:
            self.assertEqual(set(archive.namelist()), {'comparison.json', 'review-notes.csv'})
            report = json.loads(archive.read('comparison.json'))
            self.assertEqual(report['run']['id'], self.run)
            self.assertIn('Before', report['run']['records'][0]['before']['text'])

    def test_new_input_does_not_inherit_reviews(self):
        self.note()
        new = comparison('Clause 1. A\nBefore', 'Clause 1. A\nOther')
        run = self.store.save_run(new)
        self.assertEqual(self.store.notes(run), {})
        self.assertFalse(self.store.run(run)[1])

    def test_same_run_preserves_notes(self):
        self.note()
        self.store.save_run(self.bundle)
        self.assertEqual(len(self.store.notes(self.run)), 1)

    def test_stale_note_rejected(self):
        self.note()
        with self.assertRaises(ValueError):
            self.note(note='Stale overwrite')

    def test_update_keeps_history(self):
        self.note()
        self.note(revision=1, state='needs_followup', note='Need clarification.')
        self.assertEqual(self.store.notes(self.run)[self.change]['revision'], 2)
        self.assertEqual(self.store.db.execute('SELECT count(*) FROM events').fetchone()[0], 2)

    def test_foreign_change_rejected(self):
        with self.assertRaises(ValueError):
            self.note(change_id='unknown')

    def test_blank_note_rejected(self):
        with self.assertRaises(ValueError):
            self.note(note=' ')

    def test_invalid_state_rejected(self):
        with self.assertRaises(ValueError):
            self.note(state='legally_approved')

    def test_csv_formula_escape(self):
        self.note(note='=IMPORT()', reviewer='@demo')
        self.store.acknowledge_warnings(self.run, True)
        with zipfile.ZipFile(io.BytesIO(self.store.export(self.run))) as archive:
            text = archive.read('review-notes.csv').decode('utf-8-sig')
            self.assertIn("'=IMPORT()", text)
            self.assertIn("'@demo", text)

    def test_persistence(self):
        self.note()
        self.store.close()
        self.store = Reviews(self.path)
        self.assertEqual(len(self.store.notes(self.run)), 1)

    def test_followup_does_not_mean_approved(self):
        self.note(state='needs_followup')
        self.store.acknowledge_warnings(self.run, True)
        self.assertTrue(self.store.export(self.run))

    def test_identical_versions_export_with_ack(self):
        identical = comparison('Clause 1. A\nSame', 'Clause 1. A\nSame')
        run = self.store.save_run(identical)
        self.store.acknowledge_warnings(run, True)
        self.assertTrue(self.store.export(run))
