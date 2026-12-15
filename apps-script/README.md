# Cài máy chủ trên Google Sheets (Apps Script)

1. Tạo một **Google Sheet** mới.
2. Menu **Tiện ích mở rộng → Apps Script**. Xóa code mẫu, dán toàn bộ nội dung `Code.gs` vào. Sửa tên kỳ thi, số câu, thời gian, danh sách đơn vị ở đầu file nếu cần.
3. Chọn hàm **`setup`** ở thanh công cụ, bấm **Chạy**, cấp quyền khi được hỏi. Sheet sẽ có thêm hai tab `CauHoi` và `KetQua`.
4. Nạp câu hỏi: mở tab `CauHoi`, **Tệp → Nhập → Tải lên** file `cauhoi.csv` → chọn **Thay thế trang tính hiện tại**.
   Cột: `Câu hỏi | A | B | C | D | Đáp án (A/B/C/D)`. Sửa, thêm, xóa câu hỏi ngay trong Sheet (có hiệu lực sau tối đa 1 phút).
5. **Triển khai → Triển khai mới → Ứng dụng web**: *Thực thi bằng* = **Tôi**, *Người có quyền truy cập* = **Bất kỳ ai**. Sao chép địa chỉ `.../exec`.
6. Đặt biến môi trường **`VITE_API_URL`** = địa chỉ vừa sao chép (Vercel: Settings → Environment Variables, rồi Redeploy; chạy máy: tạo `client/.env`).

Sửa `Code.gs` về sau: **Triển khai → Quản lý triển khai → ✏️ → Phiên bản mới → Triển khai** (địa chỉ giữ nguyên).

## Dùng hằng ngày
- Kết quả nằm ở tab `KetQua`; xem, lọc, tải về Excel/CSV ngay trong Sheet.
- **Cho một người thi lại:** xóa dòng của họ ở tab `KetQua`.
- Không sửa/ xóa dòng tiêu đề, không chèn cột ở `KetQua`. Bảng xếp hạng tự cập nhật (trễ tối đa 10 giây).

## Giới hạn cần biết
- Mỗi lần gọi Apps Script mất khoảng 1–2 giây; tối đa khoảng 30 yêu cầu chạy cùng lúc. Vài chục người thi cùng lúc vẫn ổn, vài trăm người nên chia đợt.
- Ai có địa chỉ `/exec` đều gọi được máy chủ, nhưng không đọc được dữ liệu trong Sheet ngoài bảng xếp hạng (tên, đơn vị, điểm) và không thấy đáp án đúng.
