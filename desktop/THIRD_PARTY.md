# Thành phần bên thứ ba

Bản thử nghiệm dành cho máy cá nhân Windows x64. Trước khi phân phối lại, xem giấy phép từng tệp, đặc biệt là nghĩa vụ cung cấp thông báo và mã nguồn tương ứng với các binary FFmpeg. ZIP này không phải bộ hồ sơ phát hành thương mại.

| Thành phần | Tài liệu, giấy phép và nguồn |
|---|---|
| Microsoft Edge WebView2 SDK | [Trao đổi thông điệp giữa host và webview](https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/communicate-btwn-web-native). WebView2-LICENSE.txt và WebView2-NOTICE.txt đi kèm. Windows cung cấp runtime. |
| Windows DPAPI | [CryptProtectData](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata) |
| Python 3.12.10 embedded | [Python Software Foundation License](https://docs.python.org/3/license.html). Giữ nguyên runtime/LICENSE.txt. |
| FFmpeg, FFprobe | [Tài liệu bộ lọc](https://ffmpeg.org/ffmpeg-filters.html), [nguồn FFmpeg static](https://github.com/eugeneware/ffmpeg-static), [FFprobe installer](https://www.npmjs.com/package/@ffprobe-installer/win32-x64). Binary có thành phần GPL. Xem bin/FFmpeg-LICENSE.txt và kết quả lệnh -version, -buildconf, -L của từng binary. |
| OpenCV 4.12 | [Lucas–Kanade](https://github.com/opencv/opencv/blob/4.x/samples/python/lk_track.py) và [Apache 2.0](https://github.com/opencv/opencv/blob/4.x/LICENSE). Cascade có thông báo riêng trong XML. |
| PySceneDetect | [ContentDetector](https://www.scenedetect.com/docs/latest/api/detectors.html), [BSD-3-Clause](https://github.com/Breakthrough/PySceneDetect) |
| NumPy, Pillow, ModernGL, glcontext | Xem thư mục dist-info tương ứng trong runtime/Lib/site-packages. [Tài liệu ModernGL](https://moderngl.readthedocs.io/). Shader của ứng dụng viết riêng. |
| React, React DOM, Tailwind CSS, Lucide | [React](https://github.com/facebook/react), [Tailwind](https://github.com/tailwindlabs/tailwindcss), [Lucide](https://github.com/lucide-icons/lucide). MIT và ISC theo từng gói. |
| Tài liệu tham khảo | [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/), [librosa beat tracking](https://github.com/librosa/librosa/blob/main/librosa/beat.py), [TikTok Display API](https://developers.tiktok.com/doc/display-api-overview/), [Gemini image input](https://ai.google.dev/gemini-api/docs/image-understanding) |

Không đóng gói video tham chiếu của người dùng, nhạc mẫu, API key, model AI tải ngoài hoặc dữ liệu project trong tệp ZIP.

