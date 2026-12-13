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

## Chỉnh clip trên timeline

Kéo khối để đổi thời điểm xuất hiện, kéo mép phải để đổi thời lượng. Cuộn xuống hàng **A1** để xem sóng âm và các mốc nhịp. Nhấn **Phím cách** để phát hoặc dừng.

![Timeline với con trỏ ở giây 3,2 cùng các hàng video, hiệu ứng, chữ, keyframe và âm thanh](docs/screenshots/timeline.png)

Chọn một clip để mở bảng chỉnh sửa bên phải. Các thay đổi dưới đây chỉ áp dụng cho clip đang chọn.

| Thời gian và lớp | Tốc độ và thời gian | Màu và mặt nạ |
| --- | --- | --- |
| ![Mốc bắt đầu, thời lượng, lớp và kiểu chuyển cảnh](docs/screenshots/layers.png) | ![Tốc độ đầu và cuối, đảo ngược, đóng băng và lặp](docs/screenshots/speed.png) | ![Khớp màu, độ sáng, độ đục và mặt nạ](docs/screenshots/color.png) |
| Xếp lớp và chọn chuyển cảnh. | Tăng tốc dần, đảo chiều hoặc giữ một khung hình. | Chỉnh độ sáng và làm mềm mép vùng ảnh. |

| Chữ và chuyển động | Keyframes | Thông số hiệu ứng |
| --- | --- | --- |
| ![Lớp chữ Tháng Năm với phông, màu, cỡ chữ và thời gian hiển thị](docs/screenshots/caption.png) | ![Keyframe với độ phóng, vị trí và góc xoay](docs/screenshots/keyframes.png) | ![Hiệu ứng Bloom với cường độ và hai mốc chuyển động](docs/screenshots/fx-edit.png) |
| Đặt vị trí và thời gian hiển thị chữ. | Đặt con trỏ ở mốc cần chỉnh rồi thêm keyframe. | Chỉnh cường độ và thời điểm bắt đầu, kết thúc của từng hiệu ứng. |

## Chèn nhạc và phụ đề

Trong **Âm thanh**, bạn có thể dùng tiếng video mẫu, nhập tệp trên máy hoặc mở **Kho nhạc online**. Nếu dùng TikTok, dán link video công khai có bật tải và chỉ dùng âm thanh bạn có quyền sử dụng. Đoạn trích có thể chứa cả lời thoại và tiếng nền.

| Âm thanh | Nguồn TikTok | Chọn highlight |
| --- | --- | --- |
| ![Bảng âm thanh với nhập SRT, âm lượng, fade và căn theo nhịp](docs/screenshots/audio.png) | ![Ô dán link TikTok và các lựa chọn dùng video mẫu hoặc tệp có sẵn](docs/screenshots/tiktok.png) | ![Đoạn 15 giây được chọn từ giây 25,5 đến 40,5 trên sóng âm](docs/screenshots/highlight.png) |
| Nhập phụ đề SRT, chỉnh âm lượng và căn theo nhịp. | Bấm **Chọn đoạn** để đọc video vào RAM sau khi xác nhận. | Chọn 15, 30 hoặc 60 giây, kéo đến đoạn muốn nghe rồi bấm **Chèn đoạn này**. |

**Xuất video trước khi thoát.** Nhạc chèn từ kho chỉ được giữ trong RAM trong phiên hiện tại. Nếu mở lại dự án ở phiên khác, bạn cần chọn lại nhạc. Video MP4 đã xuất vẫn có âm thanh.

<details>
<summary>Xem hai danh mục nhạc có thể dùng khi ghi công tác giả</summary>

| Nhạc Việt | Quốc tế |
| --- | --- |
| ![Danh mục nhạc Việt của Linh Hương Linux với nút chọn highlight từng bài](docs/screenshots/vietnam.png) | ![Danh mục Incompetech của Kevin MacLeod với lựa chọn nghe thử, chọn đoạn hoặc dùng cả bài](docs/screenshots/international.png) |

Khi đăng video, sao chép thông tin ghi công từ mục **Âm thanh** vào phần mô tả và nêu các chỉnh sửa theo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

</details>

## Dựng thử và xuất MP4

Sau mỗi lần chỉnh sửa, bấm **Dựng thử** để xem kết quả mới. Khi đã ưng ý, bấm **Xuất video**. Ví dụ dưới đây dùng khung dọc 9:16, H.264, 1080p và 30 FPS.

| Xuất video | Hàng đợi |
| --- | --- |
| ![Hộp thoại xuất MP4 với các thiết lập cho Story, Reels và TikTok](docs/screenshots/export.png) | ![Một bản dựng 1080p đang chờ xuất](docs/screenshots/queue.png) |
| Chọn cấu hình có sẵn hoặc tự chỉnh tỷ lệ, codec và bitrate. Bấm **Xuất ngay** để tạo một video. | Bấm **Xếp hàng** cho từng bản dựng, sau đó mở **Hàng đợi** và chọn **Xuất hàng đợi**. |

## Cài đặt AI

Dựng và xuất video trên máy không cần khóa API. Để dùng **Vision AI** hoặc **AI Match**, mở **Cài đặt**, chọn nhà cung cấp, nhập khóa và tên model rồi bấm **Lưu & sử dụng**. Ứng dụng hỏi trước khi gửi ảnh để phân tích hoặc ghép bằng AI.

![Cài đặt nhà cung cấp AI với các ô Base URL, API key và Model](docs/screenshots/preferences.png)

Xem [hướng dẫn cho Windows](desktop/README.md) để biết cách đổi nơi lưu dự án, quản lý bộ nhớ đệm và kiểm tra các giới hạn của bản dựng.
