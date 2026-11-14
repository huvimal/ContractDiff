import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from streamlit.testing.v1 import AppTest
from review_store import Reviews

ROOT = Path(__file__).resolve().parents[1]


class AppTests(unittest.TestCase):
    @staticmethod
    def button(app, label):
        return next(b for b in app.button if b.label == label)

    def test_review_all_demo_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'reviews.sqlite3'
            with patch('review_store.Reviews', side_effect=lambda *_: Reviews(path)), patch('provider.summarize') as provider:
                app = AppTest.from_file(str(ROOT / 'app.py'), default_timeout=15).run()
                self.button(app, 'So sánh hai phiên bản').click().run()
                self.assertEqual(len(app.exception), 0)
                store = Reviews(path)
                bundle, _ = store.run(app.session_state['run_id'])
                ids = [r['id'] for r in bundle['records'] if r['kind'] != 'unchanged']
                store.close()
                for change in ids:
                    next(s for s in app.selectbox if s.label == 'Chọn thay đổi').set_value(change).run()
                    next(t for t in app.text_area if t.label == 'Ghi chú đối chiếu').set_value('Đã đọc hai bản và ghi nhận thay đổi câu chữ trong demo.')
                    next(c for c in app.checkbox if c.label.startswith('Tôi đã đối chiếu')).check()
                    self.button(app, 'Lưu ghi chú duyệt').click().run()
                    self.assertEqual(len(app.exception), 0)
                next(c for c in app.checkbox if c.label.startswith('Tôi đã kiểm tra bản gốc')).check().run()
                self.assertEqual(len(app.exception), 0)
                store = Reviews(path)
                self.assertTrue(store.export(app.session_state['run_id']))
                self.assertEqual(len(store.notes(app.session_state['run_id'])), 4)
                store.close()
                provider.assert_not_called()

    def test_source_selection_change_clears_displayed_run(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'reviews.sqlite3'
            with patch('review_store.Reviews', side_effect=lambda *_: Reviews(path)):
                app = AppTest.from_file(str(ROOT / 'app.py'), default_timeout=15).run()
                self.button(app, 'So sánh hai phiên bản').click().run()
                self.assertTrue(app.session_state['run_id'])
                app.radio[0].set_value('Tải hai tệp').run()
                self.assertEqual(len(app.exception), 0)
                self.assertNotIn('run_id', app.session_state)
                self.assertFalse(any(b.label == 'Lưu ghi chú duyệt' for b in app.button))
