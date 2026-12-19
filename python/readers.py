"""Restricted text extraction; anchors refer to extracted text, not visual layout."""
import hashlib
import io
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

MAX_BYTES = 8 * 1024 * 1024
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'


def read_document(name, data):
    if not isinstance(data, bytes) or not data or len(data) > MAX_BYTES:
        raise ValueError('Tệp phải khác rỗng và tối đa 8 MB.')
    suffix = Path(name).suffix.lower()
    warnings = []
    blocks = []
    if suffix == '.txt':
        try:
            text = data.decode('utf-8-sig')
        except UnicodeDecodeError:
            raise ValueError('TXT phải dùng UTF-8.') from None
        blocks = [{'anchor': f'line:{i}', 'text': line.strip()} for i, line in enumerate(text.splitlines(), 1) if line.strip()]
    elif suffix == '.docx':
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                info = archive.infolist()
                if len(info) > 1000 or sum(x.file_size for x in info) > 30 * 1024 * 1024:
                    raise ValueError('DOCX quá lớn sau giải nén.')
                if any(x.file_size > 10 * 1024 * 1024 or x.file_size > 300 * max(x.compress_size, 1) for x in info):
                    raise ValueError('DOCX có thành phần quá lớn hoặc nén bất thường.')
                raw = archive.read('word/document.xml')
                if b'<!DOCTYPE' in raw or b'<!ENTITY' in raw:
                    raise ValueError('Không hỗ trợ XML có khai báo thực thể.')
                root = ET.fromstring(raw)
                if any(root.find('.//' + W + tag) is not None for tag in ('ins', 'del', 'moveFrom', 'moveTo', 'txbxContent', 'altChunk')):
                    raise ValueError('Không hỗ trợ tracked changes, text box hoặc nội dung nhúng. Xuất bản sạch thành TXT trước.')
                paragraphs = root.findall('.//' + W + 'body//' + W + 'p')
                for i, paragraph in enumerate(paragraphs, 1):
                    text = ''.join((node.text or '') if node.tag == W + 't' else '\t' if node.tag == W + 'tab' else '\n' if node.tag in (W + 'br', W + 'cr') else '' for node in paragraph.iter()).strip()
                    if text:
                        lines = text.splitlines()
                        for line_no, line in enumerate(lines, 1):
                            if line.strip():
                                anchor = f'paragraph:{i}' + (f'/line:{line_no}' if len(lines) > 1 else '')
                                blocks.append({'anchor': anchor, 'text': line.strip()})
                warnings.append('DOCX: chỉ đọc đoạn văn trong thân tài liệu, gồm đoạn trong bảng; không giữ bố cục/cột, định dạng, chữ ký hoặc xác thực chữ ký.')
                names = archive.namelist()
                if any(re.match(r'word/(header|footer|footnotes|endnotes|comments)', x) for x in names):
                    warnings.append('DOCX có header/footer/chú thích hoặc bình luận không được đưa vào so sánh; phải kiểm tra bản gốc.')
        except (zipfile.BadZipFile, KeyError, ET.ParseError, RuntimeError, OSError):
            raise ValueError('Không đọc được DOCX hợp lệ.') from None
    elif suffix == '.pdf':
        try:
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted:
                raise ValueError('Không hỗ trợ PDF được mã hóa.')
            if not 1 <= len(reader.pages) <= 40:
                raise ValueError('PDF phải có 1–40 trang.')
            for page_no, page in enumerate(reader.pages, 1):
                content = page.get_contents()
                if content is not None and len(content.get_data()) > 5 * 1024 * 1024:
                    raise ValueError('Luồng nội dung PDF quá lớn.')
                text = page.extract_text() or ''
                if not text.strip():
                    raise ValueError(f'Trang {page_no} không có văn bản đọc được; demo không có OCR. Xuất TXT để đối chiếu.')
                blocks.extend({'anchor': f'page:{page_no}/line:{i}', 'text': line.strip()}
                              for i, line in enumerate(text.splitlines(), 1) if line.strip())
            warnings.append('PDF: thứ tự đọc và ngắt dòng có thể sai; chỉ so sánh văn bản trích xuất, không so sánh bố cục, chữ ký hoặc ảnh. Hãy đối chiếu trang gốc.')
        except ImportError:
            raise ValueError('Cần cài requirements.txt để đọc PDF.') from None
        except ValueError:
            raise
        except Exception:
            raise ValueError('Không đọc được PDF hợp lệ.') from None
    else:
        raise ValueError('Chỉ hỗ trợ TXT UTF-8, DOCX và PDF có lớp văn bản.')
    if not blocks or sum(len(b['text']) for b in blocks) > 300000 or len(blocks) > 10000:
        raise ValueError('Văn bản rỗng hoặc vượt giới hạn 300.000 ký tự/10.000 đoạn.')
    if any('\x00' in b['text'] for b in blocks):
        raise ValueError('Văn bản có ký tự NUL không được hỗ trợ.')
    return {'name': Path(name).name, 'sha256': hashlib.sha256(data).hexdigest(),
            'format': suffix[1:], 'blocks': blocks, 'warnings': warnings}
