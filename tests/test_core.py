import io
import tempfile
import unittest
import zipfile
from pathlib import Path
from readers import read_document
from diff_engine import compare
from evaluate import comparison, evaluate


class EngineTests(unittest.TestCase):
    def test_fixtures(self):
        self.assertEqual(evaluate()['summary'], {'cases': 9, 'passed': 9})

    def test_duplicate_numbers_rejected(self):
        with self.assertRaises(ValueError):
            comparison('Clause 1. A\nText\nClause 1. B\nText', 'Clause 1. A\nText')

    def test_unnumbered_rejected(self):
        with self.assertRaises(ValueError):
            comparison('Free text only', 'Free text only')

    def test_numbered_anchors(self):
        result = comparison('Intro\nClause 1. A\nText', 'Intro\nClause 1. A\nChanged')
        row = next(r for r in result['records'] if r['kind'] == 'modified')
        self.assertEqual(row['before']['anchors'], ['line:2', 'line:3'])
        self.assertIn('Text', row['before']['text'])

    def test_numeric_tag(self):
        result = comparison('Clause 1. Payment\nPay 100.', 'Clause 1. Payment\nPay 200.')
        self.assertIn('numeric_text_changed', result['records'][0]['tags'])

    def test_case_changes_not_ignored(self):
        self.assertEqual(comparison('Clause 1. A\nMay', 'Clause 1. A\nmay')['counts'], {'modified': 1})

    def test_punctuation_changes_not_ignored(self):
        self.assertEqual(comparison('Clause 1. A\nDo.', 'Clause 1. A\nDo!')['counts'], {'modified': 1})

    def test_heading_label_changes_not_ignored(self):
        self.assertEqual(comparison('Clause 1. A\nDo.', 'Section 1. A\nDo.')['counts'], {'modified': 1})

    def test_heading_punctuation_not_ignored(self):
        self.assertEqual(comparison('Clause 1. A\nDo.', 'Clause 1: A\nDo.')['counts'], {'modified': 1})

    def test_renumber_not_amount_change(self):
        row = comparison('Clause 1. A\nPay 100.', 'Clause 7. A\nPay 100.')['records'][0]
        self.assertTrue(row['renumbered'])
        self.assertEqual(row['tags'], [])

    def test_insertion_not_false_reorder(self):
        result = comparison('Clause 1. A\nAlpha.\nClause 2. B\nBeta.', 'Clause 0. New\nNew.\nClause 1. A\nAlpha.\nClause 2. B\nBeta.')
        self.assertFalse(any(r['reordered'] for r in result['records']))

    def test_ambiguous_duplicate_text_not_fuzzy_matched(self):
        result = comparison('Clause 1. A\nText\nClause 2. A\nText', 'Clause 5. A\nText\nClause 6. A\nText')
        self.assertEqual(result['counts'], {'removed': 2, 'added': 2})
        self.assertTrue(result['warnings'])

    def test_title_alignment_for_renumbered_edit(self):
        row = comparison('Clause 1. Scope\nA', 'Clause 9. Scope\nB')['records'][0]
        self.assertEqual(row['alignment'], 'unique_title')
        self.assertTrue(row['renumbered'])

    def test_changed_input_new_run(self):
        a = comparison('Clause 1. A\nA', 'Clause 1. A\nB')
        b = comparison('Clause 1. A\nA', 'Clause 1. A\nC')
        self.assertNotEqual(a['id'], b['id'])


def docx_bytes(xml, extras=None):
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w') as archive:
        archive.writestr('word/document.xml', xml)
        for name, content in (extras or {}).items():
            archive.writestr(name, content)
    return output.getvalue()


class ReaderTests(unittest.TestCase):
    def test_utf8_bom(self):
        self.assertEqual(read_document('a.txt', b'\xef\xbb\xbfClause 1. A')['blocks'][0]['text'], 'Clause 1. A')

    def test_bad_utf8(self):
        with self.assertRaises(ValueError):
            read_document('a.txt', b'\xff\xff')

    def test_empty_file(self):
        with self.assertRaises(ValueError):
            read_document('a.txt', b'  ')

    def test_unsupported_type(self):
        with self.assertRaises(ValueError):
            read_document('a.exe', b'hello')

    def test_docx_body_and_table(self):
        xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Clause 1. A</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Text</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>'
        doc = read_document('a.docx', docx_bytes(xml))
        self.assertEqual([b['text'] for b in doc['blocks']], ['Clause 1. A', 'Text'])
        self.assertEqual(doc['blocks'][1]['anchor'], 'paragraph:2')

    def test_docx_tracked_changes_rejected(self):
        xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:ins/></w:body></w:document>'
        with self.assertRaises(ValueError):
            read_document('a.docx', docx_bytes(xml))

    def test_docx_break_preserves_body_change(self):
        xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Clause 1. A</w:t><w:br/><w:t>BEFORE</w:t></w:r></w:p></w:body></w:document>'
        before = read_document('a.docx', docx_bytes(xml))
        after = read_document('b.docx', docx_bytes(xml.replace('BEFORE', 'AFTER')))
        self.assertEqual(compare(before, after)['counts'], {'modified': 1})
        self.assertEqual(before['blocks'][1]['anchor'], 'paragraph:1/line:2')

    def test_docx_header_warning(self):
        xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Clause 1. A</w:t></w:r></w:p></w:body></w:document>'
        doc = read_document('a.docx', docx_bytes(xml, {'word/header1.xml': '<header/>'}))
        self.assertEqual(len(doc['warnings']), 2)

    def test_malformed_docx(self):
        with self.assertRaises(ValueError):
            read_document('a.docx', b'not a zip')

    def test_pdf_without_text_rejected(self):
        from pypdf import PdfWriter
        stream = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=100, height=100)
        writer.write(stream)
        with self.assertRaises(ValueError):
            read_document('blank.pdf', stream.getvalue())

    def test_pdf_encrypted_rejected(self):
        from pypdf import PdfWriter
        stream = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=100, height=100)
        writer.encrypt('demo')
        writer.write(stream)
        with self.assertRaises(ValueError):
            read_document('locked.pdf', stream.getvalue())

    def test_pdf_text_and_page_anchors(self):
        from pypdf import PdfWriter
        from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject
        writer = PdfWriter()
        page = writer.add_blank_page(width=300, height=200)
        font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'), NameObject('/BaseFont'): NameObject('/Helvetica')})
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): writer._add_object(font)})})
        content = DecodedStreamObject()
        content.set_data(b'BT /F1 12 Tf 10 170 Td (Clause 1. A) Tj 0 -20 Td (Pay 100.) Tj ET')
        page[NameObject('/Contents')] = writer._add_object(content)
        stream = io.BytesIO()
        writer.write(stream)
        doc = read_document('text.pdf', stream.getvalue())
        self.assertEqual(doc['blocks'][0]['anchor'], 'page:1/line:1')
        self.assertIn('Pay 100.', '\n'.join(b['text'] for b in doc['blocks']))
        self.assertTrue(doc['warnings'])
