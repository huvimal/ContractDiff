import json
from pathlib import Path
import streamlit as st
from readers import read_document
from diff_engine import compare
from review_store import Reviews, STATES
from provider import summarize

ROOT = Path(__file__).resolve().parent


def main():
    st.set_page_config(page_title='ContractDiff', layout='wide')
    st.title('ContractDiff')
    st.caption('Compare versions → Inspect source evidence → Review changes → Export')
    st.info('Demo so sánh văn bản, không kết luận hiệu lực hay rủi ro pháp lý. Chỉ dùng hợp đồng giả lập hoặc tài liệu được phép xử lý.')
    key = st.sidebar.text_input('Groq API key (tùy chọn)', type='password')
    model = st.sidebar.text_input('Groq model', 'openai/gpt-oss-120b')
    st.sidebar.caption('Mặc định xử lý cục bộ. SQLite lưu văn bản trích xuất và ghi chú trong private/. Không có đăng nhập hoặc phân quyền.')
    mode = st.radio('Nguồn tài liệu', ['Demo giả lập', 'Tải hai tệp'], horizontal=True)
    old = new = None
    if mode == 'Demo giả lập':
        old = ('before.txt', (ROOT / 'data/before.txt').read_bytes())
        new = ('after.txt', (ROOT / 'data/after.txt').read_bytes())
    else:
        left, right = st.columns(2)
        a = left.file_uploader('Bản trước', type=['txt', 'docx', 'pdf'])
        b = right.file_uploader('Bản sau', type=['txt', 'docx', 'pdf'])
        if a is not None and b is not None:
            old, new = (a.name, a.getvalue()), (b.name, b.getvalue())
    # Bind all displayed/exportable state to the currently selected file bytes/names.
    signature = None
    if old and new:
        import hashlib
        signature = (old[0], hashlib.sha256(old[1]).hexdigest(), new[0], hashlib.sha256(new[1]).hexdigest(), mode)
    if st.session_state.get('signature') != signature:
        st.session_state.pop('run_id', None)
        st.session_state.pop('ai_summary', None)
        st.session_state['signature'] = signature
    store = Reviews(ROOT / 'private/reviews.sqlite3')
    try:
        if st.button('So sánh hai phiên bản', disabled=signature is None):
            try:
                bundle = compare(read_document(*old), read_document(*new))
                st.session_state['run_id'] = store.save_run(bundle)
                st.session_state.pop('ai_summary', None)
            except ValueError as exc:
                st.session_state.pop('run_id', None)
                st.error(str(exc))
        run_id = st.session_state.get('run_id')
        if not run_id:
            st.write('Bấm so sánh để bắt đầu. Hỗ trợ tiêu đề dạng Điều 1., Clause 1., Section 1.; không có OCR.')
            return
        bundle, ack = store.run(run_id)
        st.write('Kết quả:', bundle['counts'])
        st.caption(f"Lượt so sánh {run_id[:12]} · thuật toán {bundle['algorithm']}. Chỉ bỏ khác biệt khoảng trắng/Unicode composition; không bỏ chữ hoa hoặc dấu câu.")
        for warning in bundle['warnings']:
            st.warning(warning)
        with st.expander('Dấu vân tay tệp và văn bản trích xuất'):
            for side in ('before', 'after'):
                doc = bundle[side]
                st.write(f"{side}: {doc['name']} · SHA-256 {doc['sha256']}")
                st.dataframe(doc['blocks'], hide_index=True)
        changes = [r for r in bundle['records'] if r['kind'] != 'unchanged']
        notes = store.notes(run_id)
        if changes:
            selected = st.selectbox('Chọn thay đổi', [r['id'] for r in changes],
                format_func=lambda value: next(f"{r['kind']} · {(r['before'] or {}).get('key', '∅')} → {(r['after'] or {}).get('key', '∅')}" for r in changes if r['id'] == value), key=f'change_{run_id}')
            record = next(r for r in changes if r['id'] == selected)
            st.write({'alignment': record['alignment'], 'renumbered': record['renumbered'], 'reordered': record['reordered'], 'review_tags': record['tags']})
            st.caption('Nhãn theo số/từ khóa là gợi ý xem lại văn bản, không phải phân loại mức độ rủi ro.')
            left, right = st.columns(2)
            for column, side, label in ((left, 'before', 'Bản trước'), (right, 'after', 'Bản sau')):
                column.subheader(label)
                source = record[side]
                if source:
                    column.text(source['text'])
                    column.caption('Vị trí trích xuất: ' + ', '.join(source['anchors']))
                else:
                    column.write('Không có điều khoản được ghép ở phía này.')
            with st.expander('Các đoạn từ bị thay đổi'):
                st.json(record['diff'])
            old_note = notes.get(selected)
            revision = old_note['revision'] if old_note else 0
            with st.form(f'review_{run_id}_{selected}_{revision}'):
                reviewer = st.text_input('Tên người duyệt', old_note['reviewer'] if old_note else 'huni-demo')
                status = st.selectbox('Trạng thái ghi chú', STATES, index=STATES.index(old_note['state']) if old_note else 0)
                note = st.text_area('Ghi chú đối chiếu', old_note['note'] if old_note else '', max_chars=5000)
                checked = st.checkbox('Tôi đã đối chiếu cả hai phía và vị trí nguồn')
                if st.form_submit_button('Lưu ghi chú duyệt'):
                    try:
                        if not checked:
                            raise ValueError('Cần đối chiếu nguồn trước khi lưu.')
                        store.review(run_id, selected, revision, status, reviewer, note)
                        st.rerun()
                    except ValueError as exc:
                        st.error(str(exc))
            consent = st.checkbox('Cho phép gửi riêng cặp điều khoản đang chọn đến Groq', key=f'consent_{run_id}_{selected}')
            if st.button('AI tóm tắt thay đổi câu chữ', disabled=not (key and consent)):
                try:
                    with st.spinner('Đang tóm tắt...'):
                        summary = summarize(key, model, record)
                    st.session_state['ai_summary'] = {'run': run_id, 'change': selected, 'result': summary}
                except ValueError as exc:
                    st.session_state.pop('ai_summary', None)
                    st.error(str(exc))
            saved = st.session_state.get('ai_summary')
            if saved and saved['run'] == run_id and saved['change'] == selected:
                st.json(saved['result'])
                st.caption('Đã kiểm tra trích nguyên văn; chưa xác minh tóm tắt đúng ngữ nghĩa. Ghi chú duyệt và xuất báo cáo không tự dùng kết quả AI.')
        else:
            st.success('Không có thay đổi văn bản theo thuật toán này. Vẫn cần đối chiếu giới hạn đọc tệp và bản gốc.')
        st.divider()
        st.write(f"Đã ghi chú {len(notes)}/{len(changes)} thay đổi.")
        warning_ack = st.checkbox('Tôi đã kiểm tra bản gốc và hiểu giới hạn trích xuất/căn chỉnh', value=ack, key=f'ack_{run_id}')
        if warning_ack != ack:
            store.acknowledge_warnings(run_id, warning_ack)
        try:
            archive = store.export(run_id)
            st.download_button('Tải ZIP báo cáo đã duyệt', archive, 'contractdiff-review.zip', 'application/zip')
            st.caption('ZIP chứa comparison.json và review-notes.csv, gồm văn bản trích xuất. Ghi chú needs_followup vẫn được xuất; xuất báo cáo không có nghĩa chấp thuận hợp đồng.')
        except ValueError as exc:
            st.caption(str(exc))
    finally:
        store.close()


if __name__ == '__main__':
    main()
