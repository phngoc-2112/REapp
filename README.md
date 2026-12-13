# REEDIT AI

Ứng dụng dựng video trên Windows từ một video mẫu. Chọn ảnh hoặc clip cho từng ô, căn khung hình, thêm nhạc rồi xuất MP4. Bạn có thể so sánh bản dựng với video mẫu ngay trong trình chỉnh sửa.

![Trình chỉnh sửa REEDIT AI với năm ô ảnh, video mẫu bên trái, bản dựng bên phải và timeline bên dưới](docs/screenshots/reedit-ai.png)

[Hướng dẫn sử dụng](desktop/README.md) · [Build từ mã nguồn](desktop/README.md#cài-đặt-và-build-từ-mã-nguồn) · [Thư viện và giấy phép](desktop/THIRD_PARTY.md)

## Mở dự án

Mở `REEDIT AI.exe` trong bản Windows đã giải nén. Bấm **Chọn video** để dùng tệp trên máy, hoặc dán liên kết TikTok hay CapCut công khai rồi bấm **Phân tích**. Nếu đã có bản nháp CapCut dạng mở, chọn **CapCut JSON**.

![Màn hình chính với các cách nhập video, dự án gần đây và phong cách đã lưu](docs/screenshots/home.png)

| Dự án | Thư viện |
| --- | --- |
| ![Danh sách dự án đã lưu trên máy](docs/screenshots/projects.png) | ![Thư viện phong cách có nút Lưu phong cách](docs/screenshots/styles.png) |
| Mở lại bản dựng đang làm. Nhấn **Ctrl+S** để lưu ngay. | Chọn **Lưu phong cách** để dùng lại bố cục và hiệu ứng với bộ ảnh khác. |

## Chọn ảnh và phân tích mẫu

Trong ví dụ này, video dài 14 giây và có **5 ô ảnh**. Bấm số ô trong **Media**, rồi chọn ảnh thay thế. Bạn có thể khóa ô đã ưng ý trước khi ghép lại.

| Media | Phân tích | Hiệu ứng |
| --- | --- | --- |
| ![Năm ô đã có ảnh và nút chọn ảnh cho ô đầu tiên](docs/screenshots/media.png) | ![Kết quả đo 420 khung hình, 30 FPS và 109,1 BPM](docs/screenshots/analysis.png) | ![Các hiệu ứng có ảnh xem trước, gồm Bloom, Bokeh và Contrast](docs/screenshots/effects.png) |
| Thêm nhiều ảnh hoặc thay riêng từng ô. | Xem số cảnh, nhịp ước tính và hiệu ứng nhận diện được. | Chọn clip trên timeline rồi bấm hiệu ứng muốn thêm. |

### Cắt ảnh và giữ chữ mẫu

| Cắt ảnh | Giữ chữ mẫu |
| --- | --- |
| ![Căn lại ảnh đầu tiên trong bố cục năm ô ở mức thu phóng 125%](docs/screenshots/crop.png) | ![Khoanh vùng chữ trên video và xem phần nét trắng đã tách](docs/screenshots/lettering.png) |
| Chọn ô, kéo ảnh để căn lại và lăn chuột để thu phóng. Bấm **Áp dụng** khi đã vừa khung. | Trong **Media**, chọn **Giữ chữ mẫu**. Khoanh vùng chữ rồi chọn **Giữ nét gốc** hoặc **Sửa nội dung**. |
