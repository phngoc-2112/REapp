# REEDIT AI cho Windows

Bản desktop cá nhân 0.1 chạy từ **REEDIT AI.exe**. Đây là bản thử nghiệm có thể dựng và xuất video thật. Giữ các thư mục bin, engine, runtime, ui và các DLL cạnh tệp EXE.

## Mở và sử dụng

1. Nếu đã có thư mục REEDIT-AI trên máy này, mở trực tiếp tệp EXE bên trong. Nếu dùng ZIP, giải nén toàn bộ ra một thư mục có quyền ghi trên ổ D. Không chạy ngay trong cửa sổ ZIP. Bản này chưa ký số. Máy cần Windows 10/11 x64, .NET Framework 4.8, Microsoft Visual C++ Redistributable x64 và Edge WebView2 Runtime.
2. Dán liên kết HTTPS đến video TikTok hoặc mẫu CapCut công khai rồi bấm **Phân tích**. Có thể giữ nguyên phần sau dấu hỏi của link TikTok. Ứng dụng lưu video tải được (tối đa 512 MB) vào thư mục **Projects/References**. Nếu trang yêu cầu đăng nhập, chặn tải hoặc không cung cấp video, hãy dùng **Chọn video** hoặc thả tệp MP4, MOV, MKV, AVI hay WebM bạn có quyền sử dụng vào cửa sổ. Tệp trên máy không cần mạng.
3. Với bố cục nhiều ô, bấm trực tiếp vào một ô ở khung kết quả để chọn tệp, hoặc chọn số ô trong **Media** rồi bấm ảnh trong bộ sưu tập. Bạn cũng có thể thả tệp vào từng ô. **Thêm nhiều ảnh** điền các ô còn trống. **Ghép lại** sắp xếp lại tất cả các ô chưa khóa. Với video theo chuỗi, **Quick Edit** tự ghép rồi dựng thử. Ảnh JPG, PNG, BMP và WebP được hỗ trợ. AVIF tùy codec. Chuyển HEIC sang JPEG trước khi dùng.
4. Chọn một clip trên timeline và bấm ảnh trong Media để thay. Kéo khối để dời, kéo mép phải để sửa độ dài. Khóa clip để giữ khi ghép lại. Các khoảng trống hiện màu đen. Khi chồng hai clip, lớp cao hơn nằm trên. Kéo thanh thời gian hoặc chạm thước để đặt con trỏ. Nút khung ngắm bên phải thanh phát dựng một khung tại con trỏ. Sau thay đổi hãy bấm **Dựng thử** để dựng lại video. Bản xem thử dùng cạnh ngắn 320 px, 15 fps. Tệp xuất lấy lại nguồn gốc.
5. Bấm **Cắt ảnh** phía trên khung xem. Chọn ảnh trực tiếp trong bố cục hoặc từ danh sách. Lăn chuột trên phần cần giữ hoặc dùng thanh thu phóng (100–500%), rồi kéo ảnh để căn lại. Nếu ảnh đã vừa khít ô, hãy phóng to trước khi kéo. **Đặt lại ảnh này** chỉ khôi phục cách căn ban đầu của ô đang chọn. Bấm **Áp dụng** để lưu các chỉnh sửa và xem khung hình có hiệu ứng khi đã đủ media. **Hủy** hoặc Esc bỏ thay đổi trong lần chỉnh này. Mở khóa clip trước khi chỉnh. Ảnh gốc và đường chia giữa các ô được giữ nguyên.
   Bảng bên phải có tốc độ đầu và cuối, đảo chiều, lặp, giữ khung, zoom, chữ, màu, mask, keyframe và hiệu ứng. Với ảnh ghép, có thể chỉnh tọa độ đỉnh từng vùng ở **Màu & mặt nạ**. Tọa độ trong khoảng 0–1. Các vùng được sửa độc lập. Tránh để trống khe giữa hai vùng.
6. Vào **Âm thanh** để thêm nhạc, bỏ tiếng tham chiếu, căn mốc dựng gần beat hoặc nhập SRT UTF-8. Nhạc ngắn sẽ lặp. Chỉ dùng tài nguyên bạn có quyền sử dụng. Bản xuất mặc định dùng tiếng của mẫu nếu có. Ứng dụng không chèn watermark. Dấu hoặc chữ đã có sẵn trong media đầu vào vẫn còn.
7. Vào **Phân tích** để xem kết quả đo. **Dựng thử** đo lại video đầu ra và thử bù lệch màu. Xem thêm các chỉ số bên dưới. Chọn **Xuất video** để xuất ngay hoặc xếp hàng. Mở **Hàng đợi** để xem kết quả, lỗi và mở thư mục chứa MP4. Hàng đợi chỉ tồn tại trong phiên đang mở.
8. Dự án tự lưu khoảng một giây sau thao tác. Nhấn Ctrl+S trước khi thoát để lưu ngay. Ctrl+Z, Ctrl+Y hoặc Ctrl+Shift+Z để hoàn tác và làm lại. Phím cách phát hoặc dừng. Chọn logo để về màn hình chính. **Thư viện** lưu bố cục và hiệu ứng để áp dụng cho media khác. **Hybrid Style** ghép màu, hiệu ứng nhận diện được và âm thanh từ video thứ hai. **Remix** tạo dự án khác bằng cách hoán đổi media chưa khóa.

## Kho nhạc online

Mở dự án, vào **Âm thanh → Kho nhạc online → TikTok**. Không có yêu cầu mạng khi vừa mở kho.

1. Dán link video TikTok bạn có quyền sử dụng âm thanh. Bấm **Chọn đoạn** và xác nhận để đọc video vào RAM, tối đa 64 MiB. Video phải công khai và có địa chỉ tải chính thức. Nếu nền tảng yêu cầu đăng nhập, không cho tải hoặc không đọc được âm thanh, chọn tệp được phép sử dụng trên máy. Có thể chọn **Dùng tiếng video mẫu** nếu dự án đã có mẫu có tiếng. Âm thanh gồm cả lời thoại và tiếng nền.
2. Ứng dụng gợi ý đoạn có âm lượng nổi bật trong 15, 30 hoặc 60 giây, phân tích tối đa 10 phút đầu. Kéo thanh trượt hoặc bấm trên sóng âm để đổi mốc bắt đầu, rồi bấm **Nghe đoạn đã chọn → Chèn đoạn này**. Bấm **Dựng thử** để nghe cùng video. Đoạn ngắn sẽ lặp khi dựng.
3. **Xuất video trước khi thoát.** Kho nhạc giữ các đoạn đã chèn trong RAM (tối đa 96 MiB mỗi phiên). Không lưu video nguồn hoặc tệp MP3 riêng. Dự án vẫn lưu tên, mốc và thông tin nhịp. Khi mở lại ở phiên khác, cần chọn lại nhạc hoặc gỡ đoạn tạm. Bản dựng thử trong Cache và video xuất vẫn chứa âm thanh. Tính năng nhập video mẫu từ trang chính có cách lưu riêng được mô tả ở trên.

Các nút tìm kiếm TikTok, xu hướng và YouTube Audio Library mở trình duyệt mặc định khi bạn bấm. Trình duyệt quản lý bộ nhớ đệm và thư mục tải riêng. Không tự động nhập nhạc từ YouTube. Dùng **Chọn video hoặc nhạc** với tệp có sẵn trên máy.

**Nhạc Việt** dùng các bản của Linh Hương Linux trên Internet Archive có thông tin giấy phép CC BY 4.0. **Quốc tế** dùng nhạc của Kevin MacLeod trên Incompetech. Chọn **Highlight** để đọc tối đa 20 MiB vào RAM. Danh sách cập nhật khi mở lại sau 15 phút hoặc khi bấm **Làm mới**. Khi đăng video, sao chép thông tin ghi công trong **Âm thanh** vào phần mô tả và nêu các chỉnh sửa theo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Giữ nền và khung trang trí

Với mẫu tĩnh có khung ảnh trống ở đoạn kết, ứng dụng có thể tách các ô và dùng video gốc làm nền. Ví dụ với **Happy birthday**, mỗi ảnh nằm trong một trong ba khung nghiêng hoặc vùng viền trắng phía dưới. Ô thứ tư dùng hình cắt cố định của mẫu. Bạn có thể dùng **Cắt ảnh** để căn chủ thể mới. Các ô chưa thay vẫn hiện ảnh gốc khi dựng và xuất. Chọn **Trả ô này về ảnh gốc** để hủy thay ảnh riêng ô đó.

Nếu dự án cũ đã bị chia thành các đoạn toàn màn hình, mở **Media → Khôi phục bố cục trên bản sao** khi có nút này. Giữ tệp video mẫu tại đường dẫn cũ để dựng lại nền. Mẫu chuyển động hoặc không có đoạn khung trống có thể không tách được theo cách này.

## Dùng hiệu ứng của video mẫu

Mở **Phân tích → Hiệu ứng từ video mẫu** để xem ước tính theo từng cảnh. Bấm thời gian để đến đoạn tương ứng. Ứng dụng đo chuyển động, độ sáng, độ nét và màu ngay trên máy. Không cần cấu hình API.

Khi thay ảnh hoặc clip, ứng dụng tự áp dụng hiệu ứng đo được. Trong bảng chỉnh clip, mở **Keyframes** để chỉnh hoặc tắt thu phóng, dịch chuyển và xoay. Các mục **FX** cho phép chỉnh cường độ hoặc xóa từng hiệu ứng như đen trắng (Mono), làm mờ (Gaussian), chớp sáng (Flash) và chớp tối (Black). Bấm **Dựng thử** để xem kết quả.

MP4 chỉ chứa hình ảnh và âm thanh đã dựng. Chuyển động máy quay có thể bị nhận thành hiệu ứng. Tên preset, các lớp và thông số gốc trong CapCut có thể không khôi phục được. Dự án đã lưu giữ nguyên chỉnh sửa cũ. Để phân tích lại, nhập video mẫu vào dự án mới.

## Giữ chữ khi thay ảnh

Đưa con trỏ tới khung hình có chữ rồi mở **Media → Giữ chữ mẫu**. Ứng dụng gợi ý vùng chữ sáng. Kéo khoanh lại nếu cần, chọn màu chữ và chỉnh độ nhạy để tách nền. Chọn một trong hai cách cho mỗi vùng.

- **Giữ nét gốc** giữ hình dạng chữ một màu. Kéo trên bản đen trắng để xóa phần nền còn dính. Chỉnh màu, độ nhạy hoặc vùng chọn sẽ tạo lại bản tách.
- **Sửa nội dung** dùng Windows OCR trên máy. Đọc lại kết quả, sửa chữ, chọn phông và màu. Có thể nhập tay nếu thiếu bộ nhận diện hoặc chữ khó đọc. Nhấn **Nhận diện lại** sau khi thay đổi vùng. Bộ nhận diện phụ thuộc ngôn ngữ đã có trên Windows. Ứng dụng không tải gói OCR và không gửi khung hình lên mạng.

Chọn thời điểm bắt đầu và kết thúc, rồi bấm **Áp dụng**. Mặc định lớp chữ hiện suốt video, cố định ở vùng đã chọn. Để sửa lại, bấm tên lớp trong **Media**. Có thể thêm nhiều lớp và xóa từng lớp. Chữ đi kèm ảnh động, nhiều màu hoặc trùng màu nền có thể cần tách thủ công theo từng đoạn. Hiệu ứng chuyển động và phông gốc không được nhận diện tự động.

## Cấu hình AI và quyền riêng tư

Xử lý cục bộ hoạt động không cần API. Hồ sơ 100x của lập trình viên độc lập với tài khoản API của ứng dụng.

- Mở Cài đặt, chọn OpenAI, Gemini, OpenRouter, Xing hoặc Custom. Điền Base URL HTTPS, model và API key. Xing và Custom cần endpoint tương thích OpenAI Chat Completions. Gemini dùng generateContent. Không điền đường dẫn chat/completions vào cuối Base URL.
- **Lưu & sử dụng** chọn hồ sơ hoạt động. **Models** thử đọc danh sách do nhà cung cấp cho phép. **Test vision** gửi ảnh màu nhỏ tạo tại máy để kiểm tra khả năng nhận ảnh. Phép thử không xác nhận khả năng nhận video nguyên bản.
- **Vision AI** hỏi trước khi gửi ba khung hình mỗi cảnh và đặc trưng đo tại máy. Kết quả chỉ được phép đề xuất ID hiệu ứng đã đăng ký, cường độ, góc, chủ thể và chữ. Mã nguồn từ model không được thực thi. **AI Match** gửi một khung tham chiếu và tối đa tám thumbnail ứng viên mỗi clip chưa khóa sau khi người dùng đồng ý. Nó chỉ được phép chọn chỉ số media hợp lệ. Không bật API dự phòng nếu bạn không đồng ý để dịch vụ đó xử lý dữ liệu khi API chính lỗi.
- Khóa được mã hóa bằng Windows DPAPI của tài khoản hiện tại, không lưu trong mã nguồn. Hồ sơ có giới hạn tần suất, thời gian chờ 35 giây, tối đa ba lần thử cho lỗi tạm thời và cache SQLite. Số token và chi phí chỉ cộng khi API trả dữ liệu. Phép thử API, phân tích và ghép AI có thể tính phí. Không có API nào tự gọi khi mở ứng dụng.
- Cấu hình tại Data/settings.json, dự án và metadata ở Projects/library.db. Đổi thư mục lưu bằng Cài đặt. Chọn thư mục cha để tạo thư mục con riêng. Khi đổi Cache hãy khởi động lại ứng dụng, mở lại dự án để dựng lại proxy cần thiết. Hạn mức mặc định 2048 MB áp dụng cho proxy, ảnh thu nhỏ và bản dựng thử trong Cache, có thể vượt tạm thời để giữ bộ đang dùng. Thư viện, tệp nguồn tải từ link, cơ sở dữ liệu phân tích và Exports không thuộc hạn mức này. Cần giữ tệp gốc tại đường dẫn cũ. Không đưa thư mục Data lên nơi công cộng.
- Đóng ứng dụng sau khi tác vụ dừng. Nếu đổi máy, sao lưu cả nguồn lẫn thư mục dự án và nhập lại khóa. Ứng dụng không tự sao chép các video cá nhân vào dự án.

## Phạm vi đã triển khai và giới hạn

- Windows Forms và WebView2 tải React, TypeScript và Tailwind CSS đóng gói nội bộ. Tiến trình Python nhúng nhận JSON qua stdin/stdout. Không cần trình duyệt, không mở cổng mạng và không chạy Node.js khi sử dụng. Chọn giải pháp này vì môi trường phát triển thiếu Rust và Windows SDK để build Tauri. Chưa có bản Tauri hoặc máy chủ FastAPI.
- FFprobe đọc thông tin stream. OpenCV và PySceneDetect đọc khung hình, phát hiện cảnh, đo màu và độ nét. Optical flow Lucas–Kanade được lấy theo bước khoảng 12 lần/giây, sau đó ước tính biến đổi affine và các mốc di chuyển. Tín hiệu không chứng minh chuyển động là hiệu ứng hay chuyển động gốc. Tốc độ gốc, LUT, font, mặt nạ phức tạp, lớp ẩn và easing gốc của MP4 không thể khôi phục chắc chắn. Speed ramp trong bảng chỉnh dùng vận tốc tuyến tính. Phát hiện tự động chỉ bao phủ một phần flash, rung, fade, zoom, xoay, màu và bố cục tĩnh.
- Các mẫu một cảnh có thể dò đường thẳng phân chia tối đa 12 vùng. Khi số vị trí do CapCut cung cấp khác số cảnh đo được, ứng dụng ước lượng thêm mốc hoặc dùng lưới. Ảnh ghép động nhiều cảnh chưa có mô hình riêng. Với video ít tương phản nên kiểm tra lại trước khi xuất.
- Ghép tại máy đo màu, tỷ lệ vùng, độ nét, chuyển động và thời lượng. Crop theo khuôn mặt Haar hoặc trọng tâm chi tiết, lấy mẫu bốn thời điểm của video. Đây là ước lượng thưa, có thể mất chủ thể. Đo nhịp dùng spectral flux, tự tương quan và pha trên NumPy. Không tải mô hình local dung lượng lớn. Chưa hỗ trợ nhận diện tên bài hát từ âm thanh.
- 41 phép xử lý hình ảnh, sáu chương trình xử lý qua GLSL dùng chung shader, một số phép làm mờ dùng OpenCL. Có đường xử lý CPU. Parallax và 3D zoom dùng độ sáng ước lượng độ sâu. Hiệu ứng là bộ xử lý riêng của ứng dụng. Không có kho hiệu ứng độc quyền hoặc trình biên dịch plugin CapCut.
- **CapCut JSON** chỉ nhập bản draft_content.json dạng mở, giữ các đoạn video, thời gian, thứ tự lớp, một số transform và keyframe tuyến tính. Các hiệu ứng lạ, project mã hóa, compositing riêng, lớp text gốc, trộn nhiều track audio và xuất ngược draft không được hỗ trợ. Chỉ xác minh bằng cấu trúc kiểm thử có media thật. Cần đối chiếu lại bằng project của bạn. Chức năng không ghi vào project gốc.
- **Đánh giá** hiển thị số điểm cắt, chênh lệch thời lượng, sai số mốc cắt gần nhất khi cả hai có điểm cắt, sai lệch đặc trưng chuyển động và sai số trung bình của ba kênh BGR trên thang 0–255. Vòng lặp tự động chỉ tối ưu màu trung bình và giữ lần tốt nhất theo chỉ số này. Chưa tự tối ưu đồng thời chuyển động, nhịp và hiệu ứng, chưa có SSIM hay điểm phần trăm tương đồng. Cảnh tĩnh hoặc nền đồng màu có thể khiến phép đo không phản ánh cảm nhận.
- Xuất MP4 H.264 hoặc H.265, chọn cạnh ngắn 720, 1080, 1440, 2160, 24/30/60 fps, tỷ lệ 9:16, 16:9, 1:1, 4:5. Hỗ trợ Intel Quick Sync với CPU dự phòng. Chưa hỗ trợ riêng NVIDIA/AMD. Máy RAM 8 GB nên bắt đầu từ 1080p30, ít lớp. Video dài, nhiều video đồng thời và 4K có thể cần nhiều RAM và thời gian. Chưa thử hết mọi tổ hợp. Timeline VFR, reverse và khung đầu chuyển cảnh có thể lệch. Hủy có thể phải chờ I/O đang chạy kết thúc.

## Cài đặt và build từ mã nguồn

Trong thư mục **desktop** của mã nguồn, cần Node.js 22.12 trở lên, npm, Windows PowerShell, tar.exe, .NET Framework 4.8 với csc.exe x64 và WebView2 Runtime. Giữ hai mô-đun dùng chung lib/detect.js và public/geometry.js ở thư mục cha. Các script npm và pip dùng cache build cục bộ trong desktop/.tools.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\test.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\pack.ps1
.\run.cmd
```

setup.ps1 tải phụ thuộc vào thư mục dự án và gọi build. Những lần sau chỉ cần build.ps1 sau khi đóng ứng dụng. test.ps1 kiểm thử trên video 5 pics do người dùng cung cấp qua link, cần mạng nếu chưa có tệp kiểm thử. Dữ liệu thử trong Verification và VerificationHome tách biệt với Data. pack.ps1 đóng ZIP portable theo danh sách tệp cho phép, loại dự án cá nhân và dữ liệu kiểm thử. Xem THIRD_PARTY.md trước khi chia sẻ bản build.
