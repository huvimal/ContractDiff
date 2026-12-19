# Hướng dẫn ContractDiff

## 1. Cài đặt và chạy kiểm thử

```powershell
cd "C:\Users\LOQ\Documents\Codex\2026-11-06\cj\outputs\ContractDiff"
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -X utf8 -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -X utf8 evaluate.py --output reports/my-evaluation-v1.json
```

Kiểm thử phải kết thúc bằng Ran 52 tests và OK. Báo cáo kỳ vọng cases=9, passed=9; đây là mẫu tự soạn để kiểm tra thuật toán, không phải độ chính xác hợp đồng thực tế.

```powershell
Get-Content reports/my-evaluation-v1.json -Encoding utf8
```

## 2. Mở ứng dụng

```powershell
.\.venv\Scripts\python.exe -m streamlit run app.py --server.address 127.0.0.1 --server.port 8514
```

Mở http://127.0.0.1:8514, giữ PowerShell chạy. Nếu cổng bận, đổi sang 8515 và mở đúng cổng mới. Chưa cần API key.

## 3. So sánh demo

Giữ nguồn Demo giả lập, bấm So sánh hai phiên bản. Kết quả dự kiến:

- unchanged: 3 — phần mở đầu, Điều 1, Điều 3.
- modified: 1 — Điều 2: 10.000.000 thành 12.000.000 VND; 15 thành 30 ngày.
- moved: 1 — Điều 5 cũ thành Điều 6 mới, nội dung giữ nguyên.
- removed: 1 — Điều 4 về báo cáo tuần không còn mục được ghép.
- added: 1 — Điều 5 mới về đầu mối trao đổi.

Có 4 mục cần ghi chú, không phải 7: các mục unchanged không cần ghi chú. Added/removed là kết quả căn chỉnh; công cụ không tự kết luận tách/gộp hay ý nghĩa pháp lý.

## 4. Kiểm tra nguồn và ghi chú từng thay đổi

Chọn mục modified 2 → 2. Hai cột phải hiển thị nguyên văn cũ/mới và vị trí line tương ứng. Mở Các đoạn từ bị thay đổi để xem phần bị thay. numeric_text_changed chỉ là nhãn văn bản số.

Nhập tên người duyệt giả lập, trạng thái và ghi chú, ví dụ:

```text
Đối chiếu Điều 2: số tiền đổi từ 10.000.000 thành 12.000.000 VND; thời hạn từ 15 thành 30 ngày. Cần trao đổi lại với người phụ trách nội dung.
```

Chọn needs_followup nếu còn cần trao đổi. Tích đã đối chiếu rồi bấm Lưu ghi chú duyệt. Làm tương tự với moved, removed và added. Không cần khẳng định điều khoản tốt/xấu hoặc hợp pháp.

## 5. Xuất báo cáo

Khi đã ghi chú 4/4, tích Tôi đã kiểm tra bản gốc và hiểu giới hạn trích xuất/căn chỉnh. Nút Tải ZIP báo cáo đã duyệt sẽ xuất hiện.

ZIP chứa comparison.json và review-notes.csv. JSON có toàn bộ văn bản trích xuất và vị trí nguồn; CSV có ghi chú và trạng thái. Báo cáo có needs_followup vẫn xuất được, vì xuất báo cáo không đồng nghĩa chấp thuận hợp đồng.

## 6. Thử đổi tệp và kiểm tra tách lượt duyệt

Chọn Tải hai tệp. Tải data/before.txt làm Bản trước và data/after.txt làm Bản sau, rồi bấm so sánh. Nếu tên/tệp/nội dung và kết quả giống lượt cũ, ghi chú đã lưu có thể được khôi phục.

Để thử phiên bản mới, tạo một bản sao after.txt trong thư mục private/, thay số tiền 12.000.000 thành 13.000.000, rồi tải bản sao đó làm Bản sau. Lượt mới phải có dấu vân tay mới và chưa có ghi chú. Đừng sửa tệp demo gốc nếu muốn giữ nguyên kết quả kiểm thử.

Đổi nguồn/tệp sẽ bỏ kết quả đang hiển thị cho đến khi bạn bấm so sánh lại. Bản cũ vẫn ở SQLite để không mất lịch sử.

## 7. Thử DOCX hoặc PDF

Chỉ dùng tài liệu giả lập hoặc được phép xử lý. Tiêu đề phải được viết rõ Điều 1., Clause 1. hoặc Section 1.; demo không khôi phục số thứ tự tự động của Word.

DOCX: đọc thân tài liệu và chữ trong bảng; không giữ cột/bố cục. File có tracked changes/text box/nội dung nhúng sẽ bị từ chối. Header/footer/chú thích không được so sánh và có cảnh báo khi phát hiện.

PDF: cần lớp văn bản, tối đa 40 trang. Trang không đọc được chữ hoặc PDF mã hóa sẽ bị từ chối. Không có OCR, không so sánh ảnh/chữ ký. Vị trí page/line là vị trí trong văn bản trích xuất; hãy mở bản gốc để kiểm tra thứ tự đọc.

## 8. AI tóm tắt tùy chọn

Nhập Groq key ở thanh bên, chọn một thay đổi. Tích cho phép gửi riêng cặp điều khoản đó và bấm AI tóm tắt thay đổi câu chữ.

Phản hồi phải có đúng ID và quote nguyên văn phía cũ/mới. Hãy tự đối chiếu tóm tắt: quote thật chưa chứng minh kết luận đúng. Kết quả AI không tự điền ghi chú và không được xuất trong ZIP. Không gọi API khi bạn chỉ so sánh hoặc duyệt.

Nếu gặp 401/403/404/429, kiểm tra key/quyền model/hạn mức; phần so sánh cục bộ vẫn dùng được. Không đưa key vào ảnh hoặc GitHub. Dữ liệu trích xuất được lưu không mã hóa trong private/reviews.sqlite3; đây chưa phải dịch vụ lưu hợp đồng thật có phân quyền.
