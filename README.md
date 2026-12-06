# Phim tương tác KHKT

Ứng dụng web giáo dục tương tác bằng HTML, CSS và JavaScript thuần, sử dụng Firebase Firestore khi triển khai trực tuyến. Có hai tập phim dài 45 giây: **Lên tiếng đúng lúc** và **Bóng tối sau màn hình**. Web dừng hỏi ở giây 15; chọn B nhảy tới giây 30; cuối phim ghi nhận lựa chọn và lý do khi chọn A.

## Chạy trên máy

Mở PowerShell tại `C:\KHKT` và chạy `python preview.py`:

| Chế độ | Học sinh | Quản lý |
|---|---|---|
| Thử cục bộ | [Trang xem](http://127.0.0.1:8765/) | [Trang quản lý](http://127.0.0.1:8765/admin.html), PIN `2026` |
| Firebase thật | [Trang xem](http://127.0.0.1:8765/?firebase) | [Trang quản lý](http://127.0.0.1:8765/admin.html?firebase), email và mật khẩu Firebase |

Bản thử lưu phản hồi trong localStorage và tệp đã tải lên trong IndexedDB của cùng trình duyệt. Khi cấu hình Firebase trống, web tự dùng chế độ này. Có thể chạy lại kiểm thử tự động bằng `python -m pip install playwright` rồi `python test_e2e.py` trên máy đã có Google Chrome. Ảnh và CSV kiểm thử được lưu vào `test_screenshots/`.

## Đăng và thay video

Vào **Quản lý → Đăng tập phim**, nhập tên, chọn tệp MP4 hoặc nhập đường dẫn trực tiếp, kiểm tra hai mốc rồi bấm **Đăng video**. Tập mới xuất hiện trong danh sách ở trang học sinh.

- Tải trực tiếp hỗ trợ MP4 tối đa **6 MiB**. Trong chế độ Firebase, tệp nhỏ được lưu theo phần trong Firestore để chạy với gói Spark. Người xem tải đủ tệp trước khi phát.
- Với video Google Flow lớn hơn, dùng link HTTPS phát MP4 trực tiếp hoặc thêm MP4 vào thư mục `videos/` của repo rồi đăng đường dẫn như `./videos/tap-moi.mp4`. Đường dẫn này hoạt động sau khi bản deploy chứa tệp. Trang chia sẻ hoặc xem trước của Google Flow cần được thay bằng URL trả về tệp MP4.
- Muốn thay tập được đóng gói sẵn, cập nhật `src`, `pauseTime` và `branchBStartTime` trong danh sách `episodes` ở `firebase-config.js`. Với phim mẫu, hai mốc là **15 giây** và **30 giây**.
- Để dựng lại video mẫu, cài Pillow, NumPy và FFmpeg, rồi chạy `python make_video.py`.

## Firebase

Dự án `khkt-phim-tuong-tac` đã được điền sẵn. Khi đổi dự án, vào Firebase Console → Project settings → General → Your apps → SDK setup → Config, rồi dán đối tượng của Web App vào `firebase-config.js`.

1. Tạo Cloud Firestore, bật Anonymous và Email/Password trong Authentication.
2. Sao chép nội dung `firestore.rules` vào Firestore → Rules và bấm **Publish**.
3. Tạo tài khoản quản trị cá nhân trong Authentication → Users. Trong Firestore → Data, tạo document `admins/<UID>` với trường Boolean `active: true`. Dùng email và mật khẩu của tài khoản này để vào trang quản lý.

Danh sách phim và nội dung phim đã đăng có thể phát công khai. Chỉ tài khoản được cấp quyền mới có thể đăng tập, đọc toàn bộ phản hồi và xuất CSV. Học sinh dùng xác thực tự động và không nhập tên hoặc email.

## Đưa lên GitHub và Render trong 3 bước

1. Tạo repo GitHub và đẩy mã HTML, CSS, JS, thư mục `videos/` và `firestore.rules` lên đó.
2. Trên Render chọn **New → Static Site**, kết nối repo và chọn nhánh triển khai.
3. Đặt **Publish Directory** là `dist` và **Build Command** như bên dưới, rồi deploy. Trang quản lý nằm tại `/admin.html` của site.

```sh
node build.mjs
```

Bản xuất `dist` chỉ có các tệp web và hai MP4 đang sử dụng. Công cụ dựng phim, tài liệu Word, ảnh/CSV kiểm thử được giữ cục bộ và không đưa vào bản xuất. `render.yaml` lưu sẵn cấu hình Static Site.

Trên tên miền công khai, ứng dụng dùng Firebase thật: trang quản lý đăng nhập bằng email/mật khẩu của tài khoản Firebase đã được cấp quyền. PIN `2026` chỉ dùng cho bản thử trên localhost. Các lượt thử trước đây trong trình duyệt cục bộ không tự chuyển lên Firestore.
