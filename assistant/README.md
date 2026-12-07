# Trợ lý hỗ trợ Game Net

Mở `Mo-tro-ly.cmd` trên Windows. Bản đầu đọc danh bạ từ web Game Net trên máy này. Nút **Mở bảng dulieu** mở Google Sheets để chỉnh sửa. Để nạp thay đổi vào trợ lý, tải tab cần dùng dưới dạng CSV trong Google Sheets, chọn nhóm tương ứng trong trợ lý rồi bấm **Nhập CSV của mục này**.

1. Chọn phòng và mở **AnyDesk**. Với **UltraViewer**, nhập ID đối tác trong ứng dụng.
2. Dán hoặc soạn nội dung ở ô **Nội dung nhập liệu đã chuẩn bị**, rồi bấm **Sao chép**. Kiểm tra phiên và ô nhập trước khi dán thủ công.
3. Ghi yêu cầu, các bước đã làm và kết quả kiểm tra. Bấm **Lưu ca đã kiểm tra**. Lần sau, nhập mô tả và bấm **Gợi ý từ ca trước** để xem các ca tương tự.

Nhật ký SQLite và danh bạ nhập từ CSV nằm trong `%LOCALAPPDATA%\GameNetAssistant`. Chỉ ghi thông tin cần thiết để xử lý ca, tránh đưa mật khẩu hoặc mã xác thực vào nhật ký hay ô nhập liệu.

Python ưu tiên bản AutoIt Portable trong thư mục `runtime`, sau đó tìm AutoIt 3 trong Program Files. Phần gợi ý xếp hạng ca đã lưu bằng từ khóa tiếng Việt. Việc đọc Google Sheets thực hiện qua CSV và chưa tự đồng bộ.
