import json
import unittest
import urllib.error
from unittest.mock import MagicMock, patch
from evaluate import comparison
from provider import validate, summarize


class ProviderTests(unittest.TestCase):
    def setUp(self):
        self.change = comparison('Clause 1. Fee\nPay 100.', 'Clause 1. Fee\nPay 120.')['records'][0]
        self.reply = {'change_id': self.change['id'], 'summary': 'Số tiền đổi từ 100 thành 120.',
                      'before_quote': 'Pay 100.', 'after_quote': 'Pay 120.'}

    def test_valid_quotes(self):
        self.assertEqual(validate(self.reply, self.change), self.reply)

    def test_invented_quote(self):
        self.reply['after_quote'] = 'Pay 999.'
        with self.assertRaises(ValueError):
            validate(self.reply, self.change)

    def test_wrong_change(self):
        self.reply['change_id'] = 'other'
        with self.assertRaises(ValueError):
            validate(self.reply, self.change)

    def test_extra_legal_field_rejected(self):
        self.reply['risk_score'] = 10
        with self.assertRaises(ValueError):
            validate(self.reply, self.change)

    def test_genuine_quote_not_entailment(self):
        self.reply['summary'] = 'Số tiền không thay đổi.'
        self.assertEqual(validate(self.reply, self.change)['summary'], 'Số tiền không thay đổi.')

    def test_added_clause_absent_side_null(self):
        change = next(r for r in comparison('Clause 1. A\nA', 'Clause 1. A\nA\nClause 2. B\nB')['records'] if r['kind'] == 'added')
        payload = {'change_id': change['id'], 'summary': 'Thêm B.', 'before_quote': None, 'after_quote': 'B'}
        validate(payload, change)
        payload['before_quote'] = 'Invented'
        with self.assertRaises(ValueError):
            validate(payload, change)

    def test_error_redaction(self):
        with patch('urllib.request.urlopen', side_effect=urllib.error.HTTPError('url', 429, 'secret', {}, None)):
            with self.assertRaises(ValueError) as caught:
                summarize('secret', 'demo', self.change)
        self.assertNotIn('secret', str(caught.exception))

    def test_mock_request_sends_selected_pair(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps({'choices': [{'message': {'content': json.dumps(self.reply)}}]}).encode()
        with patch('urllib.request.urlopen', return_value=response) as request:
            self.assertEqual(summarize('fake', 'demo', self.change), self.reply)
        body = json.loads(request.call_args.args[0].data)
        selected = json.loads(body['messages'][1]['content'])
        self.assertEqual(set(selected), {'change_id', 'before', 'after'})

    def test_bad_json(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'not-json'
        with patch('urllib.request.urlopen', return_value=response):
            with self.assertRaises(ValueError):
                summarize('fake', 'demo', self.change)
