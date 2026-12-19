import type { FactKind } from './engine/facts'

const vi = {
  tagline: 'So sánh hai bản hợp đồng', old: 'Bản cũ', new: 'Bản mới', choose: 'Chọn tệp', replace: 'Đổi tệp', drop: 'Thả tệp .docx, .pdf hoặc .txt vào đây', paste: 'Dán văn bản', pasteHint: 'Dán nội dung hợp đồng vào đây', use: 'Dùng văn bản này', cancel: 'Hủy',
  sample: 'Xem hợp đồng mẫu', sampleName: 'Hợp đồng mẫu', pasted: 'Văn bản đã dán', private: 'Tệp được xử lý ngay trong trình duyệt và không gửi đi đâu.', reading: 'Đang đọc tệp...',
  headline: (n: number, all: number) => (n ? `${n} trong ${all} mục cần xem lại` : 'Không thấy thay đổi nào về điều khoản'), identical: 'Hai bản giống hệt nhau',
  check: 'Cần xem lại', wording: 'Đổi câu chữ', format: 'Chỉ đổi hình thức', all: 'Toàn bộ', same: 'Không đổi',
  opening: 'Phần mở đầu', added: 'Điều khoản mới thêm', removed: 'Điều khoản đã bị bỏ', moved: 'Đã đổi vị trí', renumbered: (a: string, b: string) => `Đánh số lại từ ${a} thành ${b}`, missing: 'Không có trong bản cũ', gone: 'Không còn trong bản mới',
  stale: (text: string, now: string) => (now ? `“${text}” có thể đang dẫn sai. Điều khoản đó nay mang số ${now}` : `“${text}” dẫn tới điều khoản đã bị bỏ`),
  from: 'từ', to: 'thành', factAdded: 'thêm', factRemoved: 'bỏ', download: 'Tải danh sách (CSV)', print: 'In bản so sánh', empty: 'Không có mục nào thuộc nhóm này.', needTwo: 'Thêm bản còn lại để bắt đầu so sánh.',
  notLegal: 'Công cụ chỉ ra chỗ văn bản khác nhau. Nó không đánh giá điều khoản có lợi hay hợp pháp.', emptyFile: 'Tệp này không có chữ đọc được. Nếu là bản quét, hãy chuyển thành văn bản trước.', badFile: 'Không đọc được tệp này. Hãy dùng .docx, .pdf hoặc .txt.', big: 'Tệp lớn hơn 15 MB. Hãy chia nhỏ tệp.',
  autoNumber: 'Tệp Word này không có tiêu đề như “Điều 1.” trong phần chữ. Nếu số điều do Word tự đánh, hãy lưu thành PDF rồi thử lại.', source: 'Mã nguồn', summary: 'Danh sách thay đổi', wordingOnly: 'Câu chữ thay đổi',
  kind: { money: 'Số tiền', percent: 'Tỷ lệ', duration: 'Thời hạn', date: 'Ngày', quantity: 'Con số', limit: 'Giới hạn', duty: 'Nghĩa vụ', party: 'Bên liên quan', reference: 'Dẫn chiếu' } as Record<FactKind, string>,
}
const en: typeof vi = {
  tagline: 'Compare two versions of a contract', old: 'Old version', new: 'New version', choose: 'Choose file', replace: 'Change file', drop: 'Drop a .docx, .pdf or .txt file here', paste: 'Paste text', pasteHint: 'Paste the contract here', use: 'Use this text', cancel: 'Cancel',
  sample: 'Show the sample contract', sampleName: 'Sample contract', pasted: 'Pasted text', private: 'Files are read in your browser and are not sent anywhere.', reading: 'Reading the file...',
  headline: (n, all) => (n ? `${n} of ${all} items need a look` : 'No terms have changed'), identical: 'The two versions are identical',
  check: 'Needs a look', wording: 'Wording changed', format: 'Only form changed', all: 'Everything', same: 'Unchanged',
  opening: 'Opening text', added: 'New clause', removed: 'Clause removed', moved: 'Moved', renumbered: (a, b) => `Renumbered from ${a} to ${b}`, missing: 'Not in the old version', gone: 'No longer in the new version',
  stale: (text, now) => (now ? `“${text}” may point to the wrong clause. That clause is now number ${now}` : `“${text}” points to a clause that was removed`),
  from: 'from', to: 'to', factAdded: 'added', factRemoved: 'removed', download: 'Download list (CSV)', print: 'Print comparison', empty: 'Nothing in this group.', needTwo: 'Add the other version to start.',
  notLegal: 'This tool shows where the text differs. It does not judge whether a term is fair or lawful.', emptyFile: 'This file has no readable text. If it is a scan, convert it to text first.', badFile: 'This file could not be read. Use .docx, .pdf or .txt.', big: 'This file is over 15 MB. Split it into smaller files.',
  autoNumber: 'This Word file has no headings such as “Article 1.” in its text. If Word numbers the clauses automatically, save it as PDF and try again.', source: 'Source code', summary: 'List of changes', wordingOnly: 'Wording changed',
  kind: { money: 'Amount', percent: 'Rate', duration: 'Period', date: 'Date', quantity: 'Number', limit: 'Limit', duty: 'Duty', party: 'Party', reference: 'Reference' },
}
export type Language = 'vi' | 'en'
export const texts = { vi, en }
export type Texts = typeof vi
