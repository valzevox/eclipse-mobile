// Words of Eclipse the translator gets wrong, written by hand (ui/i18n.js asks here first). Alone on a button a short
// word has no context: "Party" came back as the political party, "Import" as trade, "Auto" as a car, "Library" as the
// building with books, "Canvas" as cloth. Three lists:
//  VI, CJK  what to show in Vietnamese; Chinese (simplified, traditional), Japanese, Korean
//  SAY      for every other language: what to send to the translator instead of the short word
//  OWN      messages that reach the screen as plain strings (errors): Eclipse's own, so they may be translated
// One entry per line, "|" between the columns. {0} stays {0}. test/i18n-words.test.js checks the lists.
(function (root) {
  'use strict';

  const VI = `
Play|Phát
Pause|Tạm dừng
Play / Pause|Phát / Tạm dừng
Play or pause|Phát hoặc tạm dừng
Previous|Bài trước
Next|Bài tiếp
Next / Previous|Bài tiếp / Bài trước
Play All|Phát tất cả
Play all|Phát tất cả
Play next|Phát kế tiếp
Playing next|Sẽ phát kế tiếp
Play here|Phát trên máy này
Playing on {0}|Đang phát trên {0}
Now playing|Đang phát
Now playing on another device|Đang phát trên thiết bị khác
Now playing & lyrics|Đang phát và lời bài hát
Up next|Tiếp theo
Shuffle|Trộn bài
Shuffle play|Phát trộn bài
Shuffle style|Kiểu trộn bài
Fully random|Ngẫu nhiên hoàn toàn
Least played first|Ưu tiên bài ít nghe
Favorites sooner|Ưu tiên bài yêu thích
Smart|Thông minh
On repeat|Nghe đi nghe lại
Most played|Nghe nhiều nhất
Recently played|Nghe gần đây
Recently played and Encore|Nghe gần đây và Encore
Recently played tracks on the home page|Bài nghe gần đây ở trang chủ
{0} play|{0} lượt nghe
{0} plays|{0} lượt nghe
{0} plays · {1} min|{0} lượt nghe · {1} phút
{0} plays of {1} different songs|{0} lượt nghe, {1} bài khác nhau
{0} fans|{0} người hâm mộ
Track|Bài hát
Tracks|Bài hát
Song|Bài hát
Songs|Bài hát
Artist|Nghệ sĩ
Artists|Nghệ sĩ
Your artists|Nghệ sĩ của bạn
Album|Album
Albums|Album
{0} album|{0} album
{0} albums|{0} album
{0} album saved|Đã lưu {0} album
{0} albums saved|Đã lưu {0} album
Album downloaded|Đã tải album
{0} song|{0} bài hát
{0} songs|{0} bài hát
{0} track|{0} bài hát
{0} tracks|{0} bài hát
1 track|1 bài hát
{0} of {1} tracks|{0} trên {1} bài hát
{0} track ({1})|{0} bài hát ({1})
{0} tracks ({1})|{0} bài hát ({1})
{0} tracks ({1} B)|{0} bài hát ({1} B)
{0} tracks ({1} MB)|{0} bài hát ({1} MB)
{0} tracks saved|Đã lưu {0} bài hát
{0} tracks in library|{0} bài hát trong thư viện
{0} tracks not found|Không tìm thấy {0} bài hát
{0} artist followed|Đang theo dõi {0} nghệ sĩ
{0} artists followed|Đang theo dõi {0} nghệ sĩ
{0} selected|Đã chọn {0}
Track info updated|Đã cập nhật thông tin bài hát
Edit track info|Sửa thông tin bài hát
Track title|Tên bài hát
Artist name|Tên nghệ sĩ
Edit track title and artist|Sửa tên bài hát và nghệ sĩ
Playlist title|Tên danh sách phát
Album title|Tên album
Customize track art|Đổi ảnh bài hát
Art: {0}|Ảnh: {0}
Default art|Ảnh mặc định
Cover|Bìa
Custom cover|Ảnh bìa riêng
Custom banner|Ảnh nền riêng
Banner|Ảnh nền
Global banner|Ảnh nền chung
Banner blur|Độ mờ nhòe ảnh nền
Banner opacity|Độ đậm ảnh nền
Banner fade|Độ mờ dần ảnh nền
Custom banner effects|Hiệu ứng ảnh nền riêng
Blur, opacity and fade of this song's backdrop in fullscreen karaoke|Độ nhòe, độ đậm và độ mờ dần của nền bài này khi karaoke toàn màn hình
Change cover/banner for this track|Đổi ảnh bìa/ảnh nền của bài này
Customize cover & banner|Đổi ảnh bìa và ảnh nền
Audio & Art|Nhạc và ảnh bìa
Looking for covers…|Đang tìm ảnh bìa…
Find covers|Tìm ảnh bìa
No covers found|Không tìm thấy ảnh bìa
Wrong or missing cover?|Ảnh bìa sai hoặc thiếu?
Tap a cover to use it for this song|Chạm vào một ảnh bìa để dùng cho bài này
Finding tracks…|Đang tìm bài hát…
loading track...|đang tải bài hát...
{0} • buffering stream|{0} • đang tải nhạc
buffering audio stream|đang tải nhạc
Finding {0} song on YouTube…|Đang tìm {0} bài hát trên YouTube…
Finding {0} songs on YouTube…|Đang tìm {0} bài hát trên YouTube…
Imported {0} playlists ({1} songs, {2} not found)|Đã nhập {0} danh sách phát ({1} bài hát, {2} bài không tìm thấy)
Devices this profile syncs with get the restored ones too.|Các thiết bị đồng bộ với hồ sơ này cũng nhận dữ liệu đã khôi phục.
Not much yet|Chưa có gì nhiều
Play some songs and come back: Encore fills up as you listen.|Nghe vài bài rồi quay lại: bạn càng nghe, Encore càng có nhiều thứ để xem.
{0}, played back.|{0}, nhìn lại.
You listened for|Bạn đã nghe
You listened on|Bạn đã nghe vào
You're a|Bạn là
Also: {0}|Và: {0}
Your top songs|Bài bạn nghe nhiều nhất
Your top artist|Nghệ sĩ bạn nghe nhiều nhất
Top songs|Bài nghe nhiều nhất
Top artists|Nghệ sĩ nghe nhiều nhất
Play my top songs|Phát các bài tôi nghe nhiều nhất
All time|Từ trước đến nay
Your #{0} song|Bài số {0} của bạn
My Eclipse Encore ({0})|Eclipse Encore của tôi ({0})
My Eclipse Encore|Eclipse Encore của tôi
Scrobbling as {0}|Đang ghi lịch sử nghe cho {0}
Last.fm scrobbling|Ghi lịch sử nghe lên Last.fm
Scrobble to Last.fm|Ghi lịch sử nghe lên Last.fm
Shared secret|Mã bí mật (shared secret)
Not connected|Chưa kết nối
Not connected yet|Chưa kết nối
Couldn't start the sign-in|Không bắt đầu đăng nhập được
Allow Eclipse on the Last.fm page, then come back here|Cho phép Eclipse trên trang Last.fm rồi quay lại đây
The sign-in took too long. Try again.|Đăng nhập quá lâu. Hãy thử lại.
The sign-in expired. Try again.|Phiên đăng nhập đã hết hạn. Hãy thử lại.
Last.fm signed Eclipse out. Connect again in Settings.|Last.fm đã đăng xuất Eclipse. Hãy kết nối lại trong Cài đặt.
syncs with {0} device|đồng bộ với {0} thiết bị
syncs with {0} devices|đồng bộ với {0} thiết bị
Cancel|Hủy
Switch|Chuyển
Open now|Mở ngay
Unlink|Bỏ liên kết
Link|Liên kết
New|Mới
Sync|Đồng bộ
Sync your devices?|Đồng bộ các thiết bị của bạn?
Set up sync|Thiết lập đồng bộ
Each profile has its own playlists, favorites, history, Encore stats, theme, sound and lyrics settings, and links to its own devices in Sync. Switching profiles restarts Eclipse.|Mỗi hồ sơ có danh sách phát, mục yêu thích, lịch sử, thống kê Encore, chủ đề, cài đặt âm thanh và lời bài hát riêng, và liên kết với thiết bị riêng trong Đồng bộ. Đổi hồ sơ sẽ khởi động lại Eclipse.
Shared by every profile on this device: songs kept for offline listening, downloads and your music folder, plus window, tray, media key and performance settings.|Dùng chung cho mọi hồ sơ trên máy này: các bài lưu để nghe ngoại tuyến, bài đã tải, thư mục nhạc và cài đặt hiệu suất.
Delete the profile "{0}"? Its playlists, favorites, history and settings are removed from this device. Devices it syncs with keep their copy.|Xóa hồ sơ "{0}"? Danh sách phát, mục yêu thích, lịch sử và cài đặt của hồ sơ này sẽ bị xóa khỏi máy. Các thiết bị đồng bộ với nó vẫn giữ bản của mình.
On your other device open {0}, or scan this with your phone's camera.|Trên thiết bị kia, hãy mở {0}, hoặc quét mã này bằng camera điện thoại.
This links the profile “{0}”; every profile on this device links its own devices. Open the same profile on the other device before you link.|Bạn đang liên kết hồ sơ “{0}”; mỗi hồ sơ trên máy này liên kết với thiết bị riêng. Hãy mở đúng hồ sơ đó trên thiết bị kia trước khi liên kết.
Your music on all your devices|Nhạc của bạn trên mọi thiết bị
Link your phone and computer: playlists, favorites, history, Encore stats and what you're listening to stay the same everywhere. Free, no account. Your data stays on your devices; linked devices talk to each other directly while they're open.|Liên kết điện thoại với máy tính: danh sách phát, mục yêu thích, lịch sử, thống kê Encore và bài đang nghe giống nhau ở mọi nơi. Miễn phí, không cần tài khoản. Dữ liệu nằm trên thiết bị của bạn; các thiết bị nói chuyện trực tiếp với nhau khi cùng mở.
Colors, font and lyrics style follow you too. You can change this later in Settings → Sync.|Màu sắc, phông chữ và kiểu lời bài hát cũng đi theo bạn. Có thể đổi sau trong Cài đặt → Đồng bộ.
Yes, sync my theme|Có, đồng bộ cả chủ đề
No, just my music|Không, chỉ nhạc thôi
Show a code here and enter it on the other device (or scan the QR code with your phone), or enter the code your other device shows.|Hiện mã ở đây rồi nhập trên thiết bị kia (hoặc quét mã QR bằng điện thoại), hoặc nhập mã mà thiết bị kia đang hiện.
Keep playlists, favorites and history the same on your phone and computer. Free, no account.|Giữ danh sách phát, mục yêu thích và lịch sử giống nhau trên điện thoại và máy tính. Miễn phí, không cần tài khoản.
Unlink {0}? Its music stays on it, it just stops syncing.|Bỏ liên kết {0}? Nhạc trên đó vẫn còn, chỉ ngừng đồng bộ.
Stop syncing this device|Ngừng đồng bộ thiết bị này
Stop syncing this device? Everything stays on it.|Ngừng đồng bộ thiết bị này? Mọi thứ trên máy vẫn còn.
I have a code|Tôi có mã
Pick up where another device left off|Nghe tiếp từ chỗ thiết bị khác đang dừng
Connected{0}|Đã kết nối{0}
Opening…|Đang mở…
Choose lists|Chọn danh sách
In use|Đang dùng
Updated {0} lists from your accounts|Đã cập nhật {0} danh sách từ tài khoản của bạn
Updated {0} list from your accounts|Đã cập nhật {0} danh sách từ tài khoản của bạn
Remove {0} from this phone? Lists you added stay in your Library.|Xóa {0} khỏi điện thoại này? Các danh sách bạn đã thêm vẫn ở trong Thư viện.
Remove account|Xóa tài khoản
Account removed. Lists you added stay in your Library|Đã xóa tài khoản. Các danh sách bạn đã thêm vẫn ở trong Thư viện
Select none|Bỏ chọn tất cả
Select|Chọn
Jump back in|Nghe tiếp
Playlists, albums and liked songs from your YouTube Music account|Danh sách phát, album và bài đã thích từ tài khoản YouTube Music của bạn
Your likes, playlists, albums and recent plays|Bài đã thích, danh sách phát, album và bài nghe gần đây
Your liked songs and playlists|Bài đã thích và danh sách phát của bạn
Nothing found in this account yet|Chưa có gì trong tài khoản này
Reading your library…|Đang đọc thư viện của bạn…
Blocked {0}: their songs are skipped|Đã chặn {0}: bài của họ sẽ được bỏ qua
Following|Đang theo dõi
Show less|Thu gọn
Show all|Xem tất cả
Couldn't play {0}|Không phát được {0}
Could not play this song. Try again or skip.|Không phát được bài này. Hãy thử lại hoặc bỏ qua.
AutoMix|AutoMix
The next mix is worked out in the second half of a song.|Đoạn chuyển bài được tính ở nửa sau của bài hát.
This is the last song of the queue.|Đây là bài cuối trong hàng đợi.
Same album: the next song follows without a mix.|Cùng album: bài sau phát tiếp luôn, không trộn.
Next: {0}, mixed over {1} s|Tiếp theo: {0}, chuyển bài trong {1} giây
{0} failed|{0} bị lỗi
{0} downloaded|Đã tải {0}
{0} already downloaded|{0} đã tải trước đó
Stopped. {0} of {1} songs were downloaded to {2}|Đã dừng. Đã tải {0} trên {1} bài vào {2}
Stopped. {0} of {1} songs were downloaded|Đã dừng. Đã tải {0} trên {1} bài
Downloaded {0}/{1} ({2} failed)|Đã tải {0}/{1} ({2} bài bị lỗi)
Downloaded {0} tracks to {1}|Đã tải {0} bài vào {1}
Download|Tải xuống
Download {0} song|Tải {0} bài hát
Download {0} songs|Tải {0} bài hát
Download {0} track|Tải {0} bài hát
Download {0} tracks|Tải {0} bài hát
Download {0}|Tải {0}
Download MP{0}|Tải MP{0}
Download track|Tải bài hát
Download playlist|Tải danh sách phát
Download favorites|Tải mục yêu thích
Download all|Tải tất cả
Download all songs|Tải tất cả bài hát
Download all favorites|Tải tất cả bài yêu thích
Download file|Tải tệp
Download…|Tải xuống…
download & options|tải xuống và tùy chọn
Download folder reset to default|Đã đưa thư mục tải về mặc định
~/Downloads|~/Downloads
Retry failed ({0})|Thử lại {0} bài bị lỗi
Trim end must be after start|Điểm cuối phải sau điểm đầu
Trim saved: {0} – {1}|Đã lưu đoạn cắt: {0} – {1}
That keeps the whole song, so there is no trim|Như vậy là giữ cả bài, nên không có gì để cắt
Trim removed|Đã bỏ đoạn cắt
Trim audio|Cắt nhạc
Trim best part|Cắt đoạn hay nhất
Reset trim|Bỏ đoạn cắt
Save trim|Lưu đoạn cắt
Drag start|Kéo điểm đầu
Drag end|Kéo điểm cuối
Drag the handles to keep only your favorite part of this track. Outside parts will be skipped automatically during playback.|Kéo hai đầu để chỉ giữ đoạn bạn thích. Khi phát, phần bên ngoài sẽ tự được bỏ qua.
Added {0} themes. Turn one on to try it|Đã thêm {0} chủ đề. Bật một cái để thử
Added {0} theme. Turn it on to try it|Đã thêm {0} chủ đề. Bật lên để thử
Added {0} plugins. Turn one on to run it|Đã thêm {0} plugin. Bật một cái để chạy
Added {0} plugin. Turn it on to run it|Đã thêm {0} plugin. Bật lên để chạy
Audio settings reset|Đã đặt lại cài đặt âm thanh
Failed to start auth|Không bắt đầu đăng nhập được
Waiting for login in browser...|Đang chờ bạn đăng nhập trong trình duyệt...
Login timed out|Hết thời gian đăng nhập
{0} Spotify playlists unavailable|{0} danh sách phát Spotify không dùng được
{0} Spotify playlists could not be read:|Không đọc được {0} danh sách phát Spotify:
Select at least Liked songs or Playlists|Chọn ít nhất Bài đã thích hoặc Danh sách phát
Pick liked songs, playlists or both|Hãy chọn bài đã thích, danh sách phát, hoặc cả hai
Import the available tracks only?|Chỉ nhập những bài có thể nhập?
Partial import cancelled|Đã hủy nhập
Imported {0} tracks. {1} not found.|Đã nhập {0} bài hát. Không tìm thấy {1} bài.
Imported {0} tracks. {1} not found on YouTube.|Đã nhập {0} bài hát. Không tìm thấy {1} bài trên YouTube.
Imported the first {0} tracks. Use Export files to import everything.|Đã nhập {0} bài đầu tiên. Hãy dùng Tệp đã xuất để nhập tất cả.
Not connected. If Google said this browser or app may not be secure, it blocks sign-ins inside apps: import your public playlists with their link instead.|Chưa kết nối. Nếu Google báo trình duyệt hoặc ứng dụng này có thể không an toàn thì Google đang chặn đăng nhập trong ứng dụng: hãy nhập danh sách phát công khai bằng liên kết.
Import|Nhập
Import failed|Nhập không thành công
New playlist (Spotify name)|Danh sách phát mới (tên từ Spotify)
New playlist (Apple Music name)|Danh sách phát mới (tên từ Apple Music)
Couldn't read your library: {0}|Không đọc được thư viện của bạn: {0}
Export|Xuất
Export files|Tệp đã xuất
Import into|Nhập vào
Import from link|Nhập từ liên kết
Or import one|Hoặc nhập một danh sách
Separate playlists|Để riêng từng danh sách
No songs found to import|Không có bài nào để nhập
calculating...|đang tính...
Radio uses the first {0} selected songs|Radio dùng {0} bài đầu tiên đã chọn
Radio · {0}|Radio · {0}
Radio · {0} and {1} more|Radio · {0} và {1} bài khác
Starting radio from "{0}"…|Đang mở radio từ "{0}"…
Starting radio from {0} songs…|Đang mở radio từ {0} bài hát…
Radio needs the internet|Radio cần có mạng
Couldn't find songs for a radio. Try another song|Không tìm được bài cho radio. Hãy thử bài khác
Start radio|Mở radio
Song radio|Radio theo bài hát
Radio from selected songs|Radio từ các bài đã chọn
"Start radio" in a song's menu and the player bar: a mix of songs like it that keeps going|Nút "Mở radio" trong menu bài hát và thanh phát: phát liên tục các bài tương tự
Added {0} track to favorites|Đã thêm {0} bài vào yêu thích
Added {0} tracks to favorites|Đã thêm {0} bài vào yêu thích
Added 1 track to "{0}"|Đã thêm 1 bài hát vào "{0}"
Added {0} tracks to "{1}"|Đã thêm {0} bài hát vào "{1}"
Added {0} tracks|Đã thêm {0} bài hát
{0} added to favorites|Đã thêm {0} vào yêu thích
Add to favorites|Thêm vào yêu thích
Remove from favorites|Bỏ khỏi yêu thích
Add all to favorites|Thêm tất cả vào yêu thích
Already in favorites|Đã có trong yêu thích
{0} new favorite|{0} bài yêu thích mới
{0} new favorites|{0} bài yêu thích mới
favorite|yêu thích
Favorite|Yêu thích
Like|Thích
Remove {0} track?|Xóa {0} bài hát?
Remove {0} tracks?|Xóa {0} bài hát?
Nothing is playing|Chưa phát bài nào
No track currently playing|Chưa phát bài nào
No track playing|Chưa phát bài nào
Select a track to listen|Chọn một bài để nghe
Queue is empty. Play a track to start.|Hàng đợi trống. Hãy phát một bài.
Preset saved|Đã lưu mẫu
Presets|Mẫu có sẵn
Save preset|Lưu mẫu
Delete preset|Xóa mẫu
Delete preset "{0}"?|Xóa mẫu "{0}"?
Delete this preset?|Xóa mẫu này?
Rename preset|Đổi tên mẫu
Preset name...|Tên mẫu...
New preset name...|Tên mẫu mới...
Effect presets|Mẫu hiệu ứng
Audio presets|Mẫu âm thanh
Speed & pitch presets|Mẫu tốc độ và cao độ
Smooth preset transitions|Chuyển mẫu mượt mà
Interface opacity set to {0}% so the glass shows|Đã đặt độ đậm giao diện thành {0}% để thấy lớp kính
Couldn't reach the translation service. What is missing stays in English for now.|Không kết nối được dịch vụ dịch. Phần còn thiếu tạm để tiếng Anh.
Save at least {0} tracks to tune My Wave|Hãy lưu ít nhất {0} bài để My Wave hiểu gu của bạn
Playing My Wave|Đang phát My Wave
My Wave|My Wave
Play wave|Phát My Wave
Refresh wave|Làm mới My Wave
My Wave recommendations|Gợi ý My Wave
Diagnostics copied. Paste it into your report|Đã sao chép thông tin chẩn đoán. Hãy dán vào báo cáo của bạn
Couldn't copy the diagnostics|Không sao chép được thông tin chẩn đoán
Diagnostics|Thông tin chẩn đoán
Copy diagnostics|Sao chép thông tin chẩn đoán
Play a song to give it its own speed, pitch and volume|Phát một bài để đặt tốc độ, cao độ và âm lượng riêng cho nó
Per-track settings are ignored: every song uses the global values|Đang bỏ qua cài đặt riêng: mọi bài dùng giá trị chung
Ignore per-track settings|Bỏ qua cài đặt riêng của từng bài
For this track only|Chỉ cho bài này
Play every song with the global values; saved per-track settings are kept|Phát mọi bài với giá trị chung; cài đặt riêng đã lưu vẫn được giữ
Glad you like this mix|Rất vui vì bạn thích bản mix này
Got it. Less like this from now on|Đã hiểu. Từ giờ sẽ ít bài kiểu này hơn
I like this mix|Tôi thích bản mix này
Not my taste|Không hợp gu của tôi
Do you like these songs?|Bạn có thích những bài này không?
New mixes|Mix mới
Daily Mix {0}|Mix hằng ngày {0}
Made for you|Dành cho bạn
New for you|Mới cho bạn
Hot picks|Đang hot
Popular right now|Đang được nghe nhiều
Trending now|Đang thịnh hành
Trending Now|Đang thịnh hành
Trending|Thịnh hành
Global Hot 50|50 bài hot toàn cầu
Global Hot {0}|{0} bài hot toàn cầu
The 50 most played songs worldwide|50 bài được nghe nhiều nhất thế giới
The {0} most played songs worldwide|{0} bài được nghe nhiều nhất thế giới
Fresh Picks|Mới chọn
Today's Hits|Hit hôm nay
The new pop songs everyone is playing|Những bài pop mới ai cũng đang nghe
Chill Vibes|Thư giãn
Deep Focus & Lo-Fi|Tập trung & Lo-Fi
Calm beats to keep you inspired and relaxed|Nhạc nhẹ giúp bạn thoải mái và có cảm hứng
Top {0} - Global|Top {0} toàn cầu
Top {0} - Vietnam|Top {0} Việt Nam
The most played songs on Spotify worldwide|Những bài được nghe nhiều nhất trên Spotify toàn cầu
What Vietnam plays most this week|Việt Nam nghe gì nhiều nhất tuần này
Everything you liked on Spotify|Mọi bài bạn đã thích trên Spotify
Everything you liked on SoundCloud|Mọi bài bạn đã thích trên SoundCloud
Trending Hip Hop|Hip hop thịnh hành
Trending Pop|Pop thịnh hành
Rising on SoundCloud right now|Đang lên trên SoundCloud
The pop tracks everyone is playing|Những bài pop ai cũng đang nghe
Your library|Thư viện của bạn
Make your first one|Tạo cái đầu tiên của bạn
Popular songs|Bài nổi tiếng
songs right now|bài hot lúc này
Top {0}|Top {0}
All|Tất cả
Relax|Thư giãn
Workout|Tập luyện
Focus|Tập trung
Energy|Năng lượng
Party|Tiệc tùng
Discover|Khám phá
Paste a YouTube playlist or video link|Dán liên kết danh sách phát hoặc video YouTube
Paste a Facebook video or reel link|Dán liên kết video hoặc reel Facebook
Nothing to play yet. Search for a song first.|Chưa có gì để phát. Hãy tìm một bài trước.
Nothing to play here yet|Ở đây chưa có gì để phát
Search favorites...|Tìm trong yêu thích...
Search these songs...|Tìm trong các bài này...
Scan Local Files|Quét nhạc trong máy
No local tracks in library yet.|Chưa có nhạc trong máy.
Offline: this track is not available in local cache|Không có mạng: bài này chưa được lưu trên máy
Offline: connect to the internet to search new tracks|Không có mạng: hãy kết nối để tìm bài mới
{0} song from your own files left out|Bỏ qua {0} bài từ tệp của bạn
{0} songs from your own files left out|Bỏ qua {0} bài từ tệp của bạn
Link copied. Anyone can open it in the browser or in Eclipse{0}|Đã sao chép liên kết. Ai cũng mở được bằng trình duyệt hoặc Eclipse{0}
That playlist link didn't work. It may have been cut off, so ask for it again|Liên kết danh sách phát này không dùng được. Có thể nó bị cắt mất một phần, hãy xin lại
Remove {0} duplicate|Xóa {0} bài trùng
Remove {0} duplicates|Xóa {0} bài trùng
Removed {0} duplicate|Đã xóa {0} bài trùng
Removed {0} duplicates|Đã xóa {0} bài trùng
Remove duplicates|Xóa bài trùng
Remove duplicate tracks|Xóa bài trùng
Play a song first|Hãy phát một bài trước
This song plays {0} times|Bài này sẽ phát {0} lần
{0} times|{0} lần
Live streams can't be looped|Không lặp được buổi phát trực tiếp
Into the language of the app|Sang ngôn ngữ của ứng dụng
These lyrics are already in your language|Lời bài này đã đúng ngôn ngữ bạn đang dùng
Songs from an earlier install|Bài hát từ lần cài trước
Finds the songs Eclipse saved in Music/Eclipse before you installed it again. The phone asks if Eclipse may read music|Tìm các bài Eclipse đã lưu trong Music/Eclipse trước khi bạn cài lại. Điện thoại sẽ hỏi có cho Eclipse đọc nhạc không
Find|Tìm
Allow Music and audio for Eclipse in the phone's settings, then press Find again|Hãy cho Eclipse quyền Nhạc và âm thanh trong cài đặt điện thoại, rồi bấm Tìm lại
Eclipse restarts to find your songs|Eclipse khởi động lại để tìm bài hát của bạn
Did Eclipse save songs on this phone before you installed it again? It can find them if you let it read music.|Trước khi cài lại, Eclipse có lưu bài hát nào trên máy này không? Nếu bạn cho phép đọc nhạc, Eclipse sẽ tìm lại được.
Backup restored. Sign in to your music accounts again|Đã khôi phục bản sao lưu. Hãy đăng nhập lại các tài khoản nhạc
Backup of "{0}" saved. Switch to your other profiles and back them up too|Đã lưu bản sao lưu của "{0}". Hãy chuyển sang các hồ sơ khác và sao lưu nữa
Android cannot put this version over the one you have: the old one has to be removed first. Eclipse keeps your data for you.|Android không cho cài đè bản này lên bản đang có, phải gỡ bản cũ trước. Eclipse sẽ giữ lại dữ liệu cho bạn.
Saving…|Đang lưu…
Keep your data|Giữ lại dữ liệu
Saving playlists, favorites, history and settings…|Đang lưu danh sách phát, bài yêu thích, lịch sử và cài đặt…
Saved in {0}|Đã lưu ở {0}
It could not be saved. Nothing was removed.|Chưa lưu được. Chưa có gì bị xóa.
Download the new version|Tải bản mới
The website opens by itself. Come back here when the file is downloaded.|Trang web sẽ tự mở. Tải xong thì quay lại đây.
Come back here when the file is downloaded. Tap here to open the website again.|Tải xong thì quay lại đây. Chạm vào đây để mở lại trang web.
Remove the old version|Gỡ bản cũ
Android asks you once more. Your saved file stays.|Android sẽ hỏi lại một lần nữa. File đã lưu vẫn còn.
Install and get your data back|Cài bản mới và lấy lại dữ liệu
Open Eclipse.apk in your downloads, then choose "Get my data back" at the first start. Sign in to your music accounts again.|Mở file Eclipse.apk trong mục Tải xuống, rồi chọn "Lấy lại dữ liệu" khi mở app lần đầu. Đăng nhập lại các tài khoản nhạc.
Open the website|Mở trang web
Had Eclipse on this phone before?|Trước đây bạn đã dùng Eclipse trên máy này?
Choose the eclipse-data file in Download/Eclipse, or a backup you saved, to get your playlists, favorites, history and settings back.|Chọn file eclipse-data trong Download/Eclipse, hoặc bản sao lưu bạn đã lưu, để lấy lại danh sách phát, bài yêu thích, lịch sử và cài đặt.
No, start new|Không, bắt đầu mới
Get my data back|Lấy lại dữ liệu
Bring back {0} playlists and {1} favorites?|Lấy lại {0} danh sách phát và {1} bài yêu thích?
Eclipse restarts afterwards.|Sau đó Eclipse sẽ khởi động lại.
Words|Từ
Lyrics removed|Đã xóa lời bài hát
{0} / {1} lines synced|Đã khớp {0} / {1} dòng
Press play, then click or tap each line when you hear it|Bấm phát, rồi chạm vào từng dòng khi nghe tới
The song changed. Save or restart the sync.|Đã đổi bài. Hãy lưu hoặc khớp lại từ đầu.
Sync restarted|Khớp lại từ đầu
Synced lyrics saved|Đã lưu lời đã khớp
Failed to save synced lyrics: {0}|Không lưu được lời đã khớp: {0}
Add lyrics first using the edit button, then sync them|Hãy thêm lời bằng nút sửa trước, rồi khớp thời gian
Play a track first to add lyrics|Hãy phát một bài trước để thêm lời
Play a track first to sync lyrics|Hãy phát một bài trước để khớp lời
Sync lyrics|Khớp lời theo nhạc
Real-time lyrics sync|Khớp lời theo nhạc
Recording|Đang ghi
Current track|Bài hiện tại
Tap a line or press Space on beat|Chạm vào dòng hoặc bấm phím cách đúng nhịp
Restart|Làm lại
Custom lyrics editor|Sửa lời bài hát
Edit lyrics|Sửa lời bài hát
Paste or type lyrics for the current track. One line per row.|Dán hoặc gõ lời của bài đang phát. Mỗi câu một dòng.
Paste or type the lyrics here|Dán hoặc gõ lời vào đây
Lyrics display|Hiển thị lời bài hát
Lyrics earlier|Lời sớm hơn
Lyrics later|Lời trễ hơn
Reset lyrics offset|Đặt lại độ lệch lời
Lyrics over the video|Hiện lời trên video
No lyrics|Chưa có lời
Synced lyrics|Lời chạy theo nhạc
Plain lyrics|Lời thường
Your own synced lyrics|Lời chạy theo nhạc của bạn
Your own lyrics|Lời của bạn
Visualizer video|Video visualizer
Romanization|Phiên âm Latinh
Romanization (Romaji/Pinyin/Romaja)|Phiên âm Latinh (Romaji/Pinyin/Romaja)
Aa|Aa
YouTube Music is unavailable|YouTube Music hiện không dùng được
This background video is larger than {0}p and may stutter. A {1}p file plays smoother.|Video nền này lớn hơn {0}p và có thể bị giật. Tệp {1}p sẽ mượt hơn.
Current|Hiện tại
on|bật
off|tắt
Nothing blocked. Block an artist or a song from its menu or the artist page.|Chưa chặn gì. Bạn có thể chặn nghệ sĩ hoặc bài hát từ menu của nó hoặc trang nghệ sĩ.
Unavailable|Không dùng được
Update Now|Cập nhật ngay
You're up to date (v{0})|Bạn đang dùng bản mới nhất (v{0})
Eclipse v{0} is available|Đã có Eclipse v{0}
Checks for new builds automatically|Tự kiểm tra bản mới
Song storage limit|Giới hạn dung lượng nhạc
Songs you play are kept for offline use. Over this limit, the ones played longest ago are removed.|Bài bạn đã phát được giữ lại để nghe ngoại tuyến. Quá giới hạn này, bài lâu nhất chưa nghe sẽ bị xóa.
If something breaks, send this so it can be fixed.|Nếu có lỗi, hãy gửi tệp này để được sửa.
Play the official audio for music videos|Phát bản audio chính thức thay cho MV
Lyrics match better. Live, cover and remix videos play as they are.|Lời khớp hơn. Video live, cover và remix vẫn phát nguyên bản.
Automatically skip sponsor and non-music segments on YouTube tracks.|Tự bỏ qua đoạn quảng cáo và đoạn không phải nhạc trong bài từ YouTube.
Skipped sponsor segment|Đã bỏ qua đoạn quảng cáo
Show the current synced lyric line in the Android status bar.|Hiện câu hát hiện tại trên thanh trạng thái Android.
Crash & exit report|Báo cáo lỗi thoát ứng dụng
Crash &amp; exit report|Báo cáo lỗi thoát ứng dụng
Copy recent abnormal app exit reasons (Android {0}+).|Sao chép lý do ứng dụng bị tắt bất thường gần đây (Android {0}+).
Copied exit report|Đã sao chép báo cáo
High refresh rate|Tần số quét cao
High refresh rate ({0}/{1} Hz)|Tần số quét cao ({0}/{1} Hz)
Prefer the highest display refresh rate supported by your screen.|Dùng tần số quét cao nhất mà màn hình hỗ trợ.
Gapless playback|Phát nối liền không ngắt
Preload the next track before the current one ends to minimize silence.|Tải trước bài sau để không bị khoảng lặng giữa hai bài.
Lock screen &amp; Dynamic Island|Màn hình khóa & Dynamic Island
The song, its progress and the line being sung. Long-press the Dynamic Island for play, skip and shuffle (iOS {0}).|Bài đang phát, tiến trình và câu đang hát. Nhấn giữ Dynamic Island để phát, chuyển bài và trộn bài (iOS {0}).
Turn on Live Activities for Eclipse in the iPhone Settings app first (needs iOS {0} or newer).|Trước hết hãy bật Hoạt động trực tiếp cho Eclipse trong Cài đặt iPhone (cần iOS {0} trở lên).
Compact island: lyric line|Đảo thu gọn: câu hát
Show the current lyric line on the right side of the compact Dynamic Island instead of the waveform.|Hiện câu hát ở bên phải Dynamic Island thu gọn thay cho sóng nhạc.
Some phones stop apps to save battery, even while music plays. Allow Eclipse to keep running.|Một số máy tắt ứng dụng để tiết kiệm pin, kể cả khi đang phát nhạc. Hãy cho phép Eclipse chạy tiếp.
Could not save to storage. Is your phone full?|Không lưu được vào bộ nhớ. Điện thoại có đang đầy không?
Hide < {0}s|Ẩn bài dưới {0} giây
Hide &lt; {0}s|Ẩn bài dưới {0} giây
Custom order|Thứ tự tùy chỉnh
Manual order|Tự sắp xếp
Most songs|Nhiều bài nhất
Date added (newest)|Ngày thêm (mới nhất)
Date added (order added)|Ngày thêm (theo thứ tự thêm)
Title (A-Z)|Tên bài (A-Z)
Title (Z-A)|Tên bài (Z-A)
Year (newest)|Năm (mới nhất)
Recently saved|Mới lưu
Recently followed|Mới theo dõi
Sort playlists|Sắp xếp danh sách phát
Sort playlist|Sắp xếp danh sách phát
Sort favorites|Sắp xếp yêu thích
Theme|Chủ đề
Eclipse's menus and messages. Other languages are translated automatically by Google Translate the first time, then kept on this device. Song titles, names and your playlists are never sent.|Menu và thông báo của Eclipse. Lần đầu, phần còn thiếu của ngôn ngữ khác được Google Dịch dịch tự động rồi lưu trên máy này. Tên bài hát, tên nghệ sĩ và danh sách phát của bạn không bao giờ được gửi đi.
UI scale|Cỡ giao diện
Font scale|Cỡ chữ
Compact|Gọn
Large|Lớn
Small|Nhỏ
SF Pro is loaded from fonts.cdnfonts.com when selected|SF Pro được tải từ fonts.cdnfonts.com khi bạn chọn
Google Symbols (Default)|Google Symbols (Mặc định)
iOS / SF Symbols|iOS / SF Symbols
Lucide Crisp|Lucide Crisp
Solar Duotone|Solar Duotone
Corner radius|Độ bo góc
Sharp|Vuông
Round|Tròn
{0}% (Sharp)|{0}% (Sắc nét)
{0}% (Soft)|{0}% (Mềm)
Left|Trái
Middle|Giữa
Right|Phải
Mid|Trung
Low|Trầm
High|Cao
Search engine|Nguồn tìm kiếm
Compact engine buttons|Nút nguồn tìm kiếm thu gọn
Hide engine buttons|Ẩn nút nguồn tìm kiếm
Hide search engine buttons from the top bar|Ẩn các nút nguồn tìm kiếm ở thanh trên cùng
Show artists in search|Hiện nghệ sĩ khi tìm kiếm
Shows albums in search results|Hiện album trong kết quả tìm kiếm
Home layout|Bố cục trang chủ
Eclipse: the big carousel. Spotify: quick picks, Daily Mixes and what's trending, in rows.|Eclipse: các thẻ lớn. Spotify: chọn nhanh, mix hằng ngày và nhạc thịnh hành, xếp theo hàng.
Ambient light on home page|Ánh sáng nền ở trang chủ
Display colored glow behind the recommendation card|Hiện quầng sáng màu sau thẻ gợi ý
Wavy progress bar|Thanh tiến trình lượn sóng
Progress bar knob|Nút kéo trên thanh tiến trình
Show the uncompleted track rail in the playbar|Hiện phần chưa phát trên thanh phát
Show wave visualizer in bottom bar|Hiện sóng nhạc ở thanh dưới
Shaped cover in the bottom bar|Ảnh bìa tạo hình ở thanh dưới
Morphing Material {0} shape with a wavy progress ring around the cover|Ảnh bìa đổi hình kiểu Material {0} với vòng tiến trình lượn sóng
Visualizer|Sóng nhạc
Visualizer in full karaoke mode|Sóng nhạc khi karaoke toàn màn hình
Show wave visualizer when track has no lyrics|Hiện sóng nhạc khi bài không có lời
Visualizer with lyrics|Sóng nhạc kèm lời
Show wave visualizer at the bottom even when track has lyrics|Hiện sóng nhạc ở dưới kể cả khi bài có lời
Visualizer opacity|Độ đậm sóng nhạc
Adjust transparency of the TV karaoke visualizer|Chỉnh độ trong suốt của sóng nhạc khi karaoke
Visualizer smoothness|Độ mượt sóng nhạc
Higher = calmer, slower bars|Càng cao, sóng càng êm và chậm
Visualizer sensitivity|Độ nhạy sóng nhạc
Higher = taller bars|Càng cao, sóng càng cao
Visualizer frame rate|Tốc độ khung hình sóng nhạc
Caps the visualizer and progress animation. Lower uses less CPU and GPU|Giới hạn chuyển động của sóng nhạc và thanh tiến trình. Thấp hơn thì tốn ít CPU và GPU hơn
Playbar visualizer position|Vị trí sóng nhạc trên thanh phát
Playbar visualizer opacity|Độ đậm sóng nhạc trên thanh phát
Show visualizer as a small icon on the right or wide behind the playbar|Hiện sóng nhạc thành biểu tượng nhỏ bên phải hoặc trải rộng sau thanh phát
Behind bar|Phía sau thanh
Connected liquid visualizer|Sóng nhạc liền mạch
Connected wave style|Kiểu sóng liền mạch
Draw a smooth connected liquid wave instead of separate bars|Vẽ một làn sóng liền mạch thay cho các cột rời
No-lyrics visualizer|Sóng nhạc khi không có lời
Performance mode|Chế độ hiệu suất
Disables visualizers, animated gradient and blur effects, limits animations to {0} FPS|Tắt sóng nhạc, nền chuyển màu và hiệu ứng nhòe, giới hạn chuyển động ở {0} FPS
Replace spring animations with simple fades|Thay chuyển động nảy bằng hiệu ứng mờ dần đơn giản
Blur effects|Hiệu ứng nhòe
Frosted glass and blurred artwork. Off saves GPU memory|Kính mờ và ảnh bìa nhòe. Tắt đi để tiết kiệm bộ nhớ GPU
Pure Black (AMOLED)|Đen tuyền (AMOLED)
Turn off background blur and use true #000000 black to save battery.|Tắt nền nhòe và dùng màu đen thật #000000 để tiết kiệm pin.
Dynamic Studio Palettes|Bảng màu Studio
Light|Sáng
Dark|Tối
Auto|Tự động
Auto (album)|Tự động (theo album)
Automatic|Tự động
Off|Tắt
Classic|Cổ điển
Tonal spot|Dịu
Expressive|Biểu cảm
Vibrant|Rực rỡ
Vivid|Đậm
Neutral|Trung tính
Custom|Tùy chỉnh
Hue|Sắc độ
Intensity|Độ đậm màu
Interface opacity|Độ đậm giao diện
Text opacity|Độ đậm chữ
Opacity|Độ đậm
Blur|Độ nhòe
Glass blur|Kính mờ
Glass blur strength|Mức kính mờ
Frosts see-through panels so your background shows through softly. Lower the interface opacity to see it. Uses extra GPU|Làm mờ các bảng trong suốt để nền hiện nhẹ phía sau. Giảm độ đậm giao diện để thấy rõ. Tốn thêm GPU
Image, GIF or video behind the app. Pauses while Eclipse is hidden; off in performance mode|Ảnh, GIF hoặc video phía sau ứng dụng. Tạm dừng khi Eclipse bị ẩn; tắt ở chế độ hiệu suất
Cover background|Nền từ ảnh bìa
Uses a blurred version of the current cover as the background|Dùng ảnh bìa đang phát, làm nhòe, để làm nền
Cover background brightness|Độ sáng nền từ ảnh bìa
Mesh follows theme intensity|Nền chuyển màu theo độ đậm chủ đề
Low intensity makes the gradient colors grayer|Độ đậm thấp làm màu nền xám hơn
Mesh color from current cover|Màu nền lấy từ ảnh bìa
Lower interface opacity for backgrounds|Giảm độ đậm giao diện khi có nền
Sets interface opacity to {0}% when you add a background. You can change it afterwards.|Đặt độ đậm giao diện thành {0}% khi bạn thêm nền. Có thể đổi lại sau.
Apply intensity to background|Áp dụng độ đậm màu cho nền
Tint background and surface panels with the accent color and intensity|Nhuộm nền và các bảng theo màu nhấn và độ đậm
Transparency|Độ trong suốt
Falling blossoms, lanterns and a warm red sky. Turns on by itself {0} days before the Lunar New Year and off {1} days after it. The blossoms rest in performance mode and with Reduce motion|Hoa mai hoa đào rơi, đèn lồng và bầu trời đỏ ấm. Tự bật trước Tết {0} ngày và tự tắt sau mùng một {1} ngày. Hoa ngừng rơi ở chế độ hiệu suất và khi bật Giảm chuyển động
Moving background|Nền chuyển động
Canvas|Nền video (Canvas)
Canvas videos on Wi-Fi only|Nền video chỉ khi có Wi-Fi
A short moving video behind Now Playing when the song has one; otherwise the cover drifts slowly. Rests in performance mode, with Reduce motion and on low battery|Video ngắn chạy sau trang Đang phát nếu bài có; nếu không, ảnh bìa trôi nhẹ. Tạm nghỉ ở chế độ hiệu suất, khi bật Giảm chuyển động và khi pin yếu
Saves mobile data: on mobile data only the cover moves|Tiết kiệm dữ liệu: khi dùng mạng di động chỉ có ảnh bìa chuyển động
Match the tempo|Khớp nhịp
Match the tempo: the next song starts at the speed of this one ({0}% at most) and goes back to its own.|Khớp nhịp: bài sau bắt đầu bằng tốc độ bài này (lệch tối đa {0}%) rồi trở về tốc độ của nó.
Goes from one song into the next by itself: finds where the song really ends, skips the silence and keeps two voices apart|Tự chuyển từ bài này sang bài khác: tìm chỗ bài thật sự kết thúc, bỏ khoảng lặng và không để hai giọng hát chồng nhau
Pick the length by itself|Tự chọn độ dài
Leave albums as they are|Giữ nguyên album
AutoMix style|Kiểu AutoMix
Smooth|Mượt
Crossfade|Chuyển bài mờ dần
Automatically save High Quality, effects and the active preset|Tự lưu Chất lượng cao, hiệu ứng và mẫu đang dùng
Show explicit tag [E] on songs|Hiện nhãn [E] trên bài hát
An [E] next to songs with explicit lyrics|Chữ [E] cạnh bài có lời nhạy cảm
Every song plays once before any repeats. Smart keeps the same artist apart and leaves songs you just heard or often skip for later|Mỗi bài phát một lần rồi mới lặp lại. Kiểu Thông minh không phát liền hai bài cùng nghệ sĩ, và để sau những bài bạn vừa nghe hoặc hay bỏ qua
Skipped when the queue moves on and kept out of My Wave and the mixes. Tap one to unblock it|Được bỏ qua khi phát và không xuất hiện trong My Wave và các bản mix. Chạm để bỏ chặn
Preferred lyrics provider with automatic fallback|Nguồn lời ưu tiên, tự đổi nguồn khác nếu không có
Word-by-word source|Nguồn lời từng từ
Source for karaoke word timings|Nguồn thời gian từng từ cho karaoke
Fetch synced and plain lyrics from network providers|Lấy lời bài hát từ các nguồn trên mạng
Auto-translate|Tự dịch
Lyrics animation|Chuyển động lời
Lyrics animation speed|Tốc độ chuyển động lời
How the active line moves|Cách câu đang hát di chuyển
Ease in-out (Cubic)|Êm hai đầu (Cubic)
Ease in-out|Êm hai đầu
Smooth (Quad)|Mượt (Quad)
Gentle (Sine)|Nhẹ nhàng (Sine)
Ease out (Quart)|Chậm dần (Quart)
Soft ease out|Chậm dần nhẹ
Snappy (Expo)|Dứt khoát (Expo)
Linear|Đều
Karaoke word highlighting|Tô chữ karaoke
Highlight individual words in synchronized lyrics|Tô sáng từng từ khi lời chạy theo nhạc
Word mode style|Kiểu tô từng từ
How the active line is highlighted in Word mode|Cách tô câu đang hát ở kiểu Từng từ
Gradient|Chuyển màu
Gradient tightness|Độ gọn của chuyển màu
Auto-scroll synced lyrics|Tự cuộn lời bài hát
Smoothly follow the active lyric line during playback|Cuộn êm theo câu đang hát
Yandex Music|Yandex Music
Temporary web and partial data|Dữ liệu tạm và dữ liệu tải dở
Load small cover images in lists instead of full HD frames. Biggest RAM saver for long lists|Dùng ảnh bìa nhỏ trong danh sách thay vì ảnh full HD. Tiết kiệm RAM nhiều nhất với danh sách dài
Lightweight thumbnails|Ảnh thu nhỏ nhẹ
Free memory in background|Giải phóng bộ nhớ khi chạy nền
Drops cached images {0} seconds after Eclipse is minimized or hidden|Bỏ ảnh đã lưu tạm {0} giây sau khi Eclipse bị thu nhỏ hoặc ẩn
Native|Theo màn hình
Stream timeout|Thời gian chờ tải nhạc
How long a song may sit without loading anything before Eclipse gives up on it|Eclipse chờ bao lâu khi một bài không tải được gì trước khi bỏ qua
Support Eclipse (Donate)|Ủng hộ Eclipse
Donate now|Ủng hộ ngay
Legal|Pháp lý
Eclipse is a free, independent player and hosts no music. Use it for private listening and only download music you have the right to.|Eclipse là trình phát độc lập, miễn phí và không lưu trữ nhạc. Hãy dùng để nghe riêng và chỉ tải nhạc bạn có quyền.
Clear cache and free up your storage, don't do it too often because Eclipse will get laggy.|Xóa bộ nhớ đệm để giải phóng dung lượng. Đừng xóa quá thường xuyên vì Eclipse sẽ chậm lại.
Web & App Data|Dữ liệu web và ứng dụng
Clear Selected|Xóa mục đã chọn
Equalizer|Chỉnh âm
{0}-band Equalizer|Chỉnh âm {0} dải
Sleep|Hẹn giờ
Sleep timer: end of track|Hẹn giờ ngủ: hết bài
Sleep timer: end of queue|Hẹn giờ ngủ: hết hàng đợi
Stop after a time|Dừng sau một khoảng thời gian
Stop at|Dừng lúc
Stop after songs|Dừng sau số bài
End of track|Hết bài
End of queue|Hết hàng đợi
The song playing now is the first one. Skipped songs are not counted.|Bài đang phát là bài đầu tiên. Bài bị bỏ qua không tính.
Fade out|Nhỏ dần
How slowly the music gets quiet when the time runs out.|Nhạc nhỏ dần chậm hay nhanh khi hết giờ.
Bookmarks|Điểm đánh dấu
Remove bookmark|Xóa điểm đánh dấu
Enhancement Engine|Bộ tăng cường
hqmusic-{0} (Harmonic Restorer)|hqmusic-{0} (Phục hồi hài âm)
glyphs-{0}B (High-End Upscaler)|glyphs-{0}B (Tăng chi tiết âm cao)
fyro{0} (Dynamic Depth)|fyro{0} (Chiều sâu động)
Vocal Clarity|Độ rõ giọng hát
High-End Air|Độ thoáng âm cao
Bass Depth|Độ sâu âm trầm
Normalize volume|Cân bằng âm lượng
Keeps loudness similar between tracks (adjusts live, up to {0} dB)|Giữ âm lượng các bài đều nhau (tự chỉnh khi phát, tối đa {0} dB)
Eclipse needs yt-dlp and ffmpeg to play and save tracks (~{0} MB).|Eclipse cần yt-dlp và ffmpeg để phát và lưu nhạc (~{0} MB).
Log in with your Google account to bring over your liked songs and playlists. The login stays in its own browser storage inside Eclipse, for this profile only.|Đăng nhập Google để mang bài đã thích và danh sách phát sang. Thông tin đăng nhập nằm riêng trong Eclipse, chỉ cho hồ sơ này.
Put playlists into|Đưa danh sách phát vào
We don't steal anything, and Eclipse is open-source. Want to import everything? Use the export files. Want zero risk? Import a single playlist by link instead.|Chúng tôi không lấy gì của bạn, và Eclipse là mã nguồn mở. Muốn nhập tất cả? Hãy dùng tệp đã xuất. Muốn an toàn tuyệt đối? Hãy nhập từng danh sách phát bằng liên kết.
We don't steal anything, and Eclipse is open-source. Want to import everything? Use the export files (or log in, if you set that up). Want zero risk? Import a single playlist by link instead.|Chúng tôi không lấy gì của bạn, và Eclipse là mã nguồn mở. Muốn nhập tất cả? Hãy dùng tệp đã xuất (hoặc đăng nhập, nếu bạn đã thiết lập). Muốn an toàn tuyệt đối? Hãy nhập từng danh sách phát bằng liên kết.
Eclipse only reads your likes and playlists, and is open-source. Want zero risk? Import a single playlist by link instead.|Eclipse chỉ đọc bài đã thích và danh sách phát, và là mã nguồn mở. Muốn an toàn tuyệt đối? Hãy nhập từng danh sách phát bằng liên kết.
Delete all cached tracks from offline storage? They will need to be downloaded again when played.|Xóa mọi bài đã lưu trên máy? Khi phát lại sẽ phải tải lại.
Space|Phím cách
Seek|Tua
Seek ±{0}s|Tua ±{0} giây
TV Karaoke|Karaoke toàn màn hình
Mini player|Trình phát mini
Compact mini player|Trình phát mini thu gọn
Close / Blur|Đóng / Bỏ chọn
Universal|Phổ biến
Lossless|Không nén
Opus|Opus
Modern|Hiện đại
Bitrate quality|Chất lượng (bitrate)
Apply current audio effects (Preset/High Quality)|Áp dụng hiệu ứng âm thanh hiện tại (mẫu / Chất lượng cao)
Saved to|Lưu vào
Only download music you have the right to, for your own use.|Chỉ tải nhạc bạn có quyền, để dùng cho riêng mình.
Rounded|Bo tròn
Mono|Đơn cách
Condensed|Hẹp
Weight|Độ đậm chữ
Animation|Chuyển động
Animation speed|Tốc độ chuyển động
Slide|Trượt
Fade|Mờ dần
Pop|Bật lên
None|Không
@user|@user
Minimize|Thu nhỏ
Maximize|Phóng to
Close drawer|Đóng bảng
Search settings|Tìm trong cài đặt
Search language...|Tìm ngôn ngữ...
Search my files...|Tìm trong tệp của tôi...
Search in playlist...|Tìm trong danh sách phát...
Primary|Màu chính
Primary container|Nền màu chính
Secondary|Màu phụ
Tertiary|Màu thứ ba
Surface|Màu bề mặt
Purple|Tím
Blue|Xanh dương
Teal|Xanh mòng két
Green|Xanh lá
Amber|Hổ phách
Red|Đỏ
Pink|Hồng
Gray|Xám
Lunar New Year theme|Giao diện Tết
The Lunar New Year theme is on|Giao diện Tết đang bật
Fullscreen karaoke|Karaoke toàn màn hình
Loop|Lặp
Start: half a second later|Bắt đầu: muộn hơn nửa giây
End: half a second later|Kết thúc: muộn hơn nửa giây
Enter track title...|Nhập tên bài hát...
Client ID|Client ID
Cached|Đã lưu tạm
Home button icon|Biểu tượng nút Trang chủ
App icon on Home button|Biểu tượng ứng dụng trên nút Trang chủ
Choose the icon displayed on the Home button|Chọn biểu tượng hiện trên nút Trang chủ
Choose the icon pack used across navigation and player controls|Chọn bộ biểu tượng cho thanh điều hướng và nút phát nhạc
SponsorBlock|SponsorBlock
Top island|Đảo phía trên
Bottom bar|Thanh phía dưới
Every playlist in one JSON file, readable by Eclipse on phones and computers|Mọi danh sách phát trong một tệp JSON, Eclipse trên điện thoại và máy tính đều đọc được
From a JSON file exported by Eclipse|Từ tệp JSON do Eclipse xuất ra
Performance tuning|Tinh chỉnh hiệu suất
Library|Thư viện
History and stats|Lịch sử và thống kê
Same colors, font and lyrics style on every device|Màu sắc, phông chữ và kiểu lời giống nhau trên mọi thiết bị
Default / Global|Mặc định / Chung
Songs you listen to in this profile show up on your Last.fm page. Eclipse keeps the login on this device only.|Bài bạn nghe trong hồ sơ này sẽ hiện trên trang Last.fm của bạn. Thông tin đăng nhập chỉ lưu trên máy này.
Normal|Bình thường
Slowed|Làm chậm
Daycore|Daycore
Sped up|Tăng tốc
Nightcore|Nightcore
Practice 0.75x|Tập hát 0.75x
Practice {0}x|Tập hát {0}x
default|mặc định
speed up (orig pitch)|tăng tốc (giữ cao độ)
speed up (tape pitch)|tăng tốc (đổi cao độ)
slowed + reverb|chậm + vang
nightcore|nightcore
distortion hard|méo tiếng mạnh
Actions|Thao tác
Online|Trên mạng
View|Xem
Your stats|Thống kê của bạn
In playlists|Trong danh sách phát
Songs left: {0}|Còn {0} bài
Open favorites|Mở yêu thích
Open local library|Mở nhạc trong máy
Open queue|Mở hàng đợi
Open history|Mở lịch sử
Open discover|Mở khám phá
Open settings|Mở cài đặt
Audio settings|Cài đặt âm thanh
view artist profile|xem trang nghệ sĩ
Profile|Trang nghệ sĩ
Open|Mở
Open {0}|Mở {0}
Play {0}|Phát {0}
Verified artist|Nghệ sĩ đã xác minh
Open Now Playing|Mở trang Đang phát
Play/Pause|Phát/Tạm dừng
Ready|Sẵn sàng
Failed|Bị lỗi
Download failed|Tải không thành công
Search failed|Tìm kiếm bị lỗi
Sign-in cancelled|Đã hủy đăng nhập
Could not load this list|Không tải được danh sách này
Could not load this chart|Không tải được bảng xếp hạng này
Could not open this list|Không mở được danh sách này
Could not read the library|Không đọc được thư viện
Could not read your SoundCloud library|Không đọc được thư viện SoundCloud của bạn
Could not read your Spotify library|Không đọc được thư viện Spotify của bạn
Could not read your YouTube library|Không đọc được thư viện YouTube của bạn
SoundCloud only has a 30-second preview of this song|SoundCloud chỉ có đoạn nghe thử 30 giây của bài này
Artist not found|Không tìm thấy nghệ sĩ
Playlist not found|Không tìm thấy danh sách phát
SoundCloud sign-in expired. Connect again.|Phiên đăng nhập SoundCloud đã hết hạn. Hãy kết nối lại.
Spotify sign-in expired. Connect again.|Phiên đăng nhập Spotify đã hết hạn. Hãy kết nối lại.
Accounts & import|Tài khoản & nhập nhạc
Video & Canvas|Video & nền động
Colors & background|Màu sắc & nền
Screen & language|Màn hình & ngôn ngữ
Downloads & storage|Tải về & bộ nhớ
You|Của bạn
Look|Giao diện
This phone|Máy này
Between songs|Giữa hai bài
Outside the app|Khi rời ứng dụng
Searched before|Đã tìm
{0} on|Đang bật {0}
One part|Lặp một đoạn
{0} st|{0} nửa cung
+{0} st|+{0} nửa cung
Find songs|Tìm bài hát
Bring back removed songs ({0})|Hiện lại bài đã xóa ({0})
Found {0} songs on this phone|Tìm thấy {0} bài trong máy
No new songs on this phone|Không có bài mới trong máy
Could not read the phone's music|Không đọc được nhạc trong máy
Put songs into the Eclipse folder in the Files app and they show up here|Bỏ nhạc vào thư mục Eclipse trong ứng dụng Tệp, bài hát sẽ hiện ở đây
Eclipse finds the songs on this phone by itself once it may read music. They stay where they are.|Cho phép đọc nhạc thì Eclipse tự tìm bài hát trong máy. Tệp vẫn nằm nguyên chỗ cũ.
The file could not be played, so it plays online|Tệp không phát được nên đang phát bản trực tuyến
Matched with "{0}"|Đã ghép với "{0}"
No song is matched with this file|Tệp này không ghép với bài nào
Change the matched song|Đổi bài được ghép
Choose the matching song|Chọn bài khớp với tệp
Which song is this file?|Tệp này là bài nào?
Its cover, moving background and music video come from the song you choose. The sound stays your file.|Ảnh bìa, nền động và MV lấy theo bài bạn chọn. Tiếng vẫn là tệp của bạn.
None of these|Không phải bài nào ở đây
Searching…|Đang tìm…
No songs found|Không tìm thấy bài nào
`;

  // simplified Chinese | traditional Chinese | Japanese | Korean
  const CJK = `
Play|播放|播放|再生|재생
Play All|播放全部|全部播放|すべて再生|모두 재생
Play all|播放全部|全部播放|すべて再生|모두 재생
Play here|在此设备播放|在此裝置播放|このデバイスで再生|이 기기에서 재생
Playing on {0}|正在 {0} 上播放|正在 {0} 上播放|{0} で再生中|{0}에서 재생 중
Playing next|即将播放|即將播放|次に再生します|다음에 재생
Play next|下一首播放|下一首播放|次に再生|다음에 재생
Now playing|正在播放|正在播放|再生中|재생 중
Previous|上一首|上一首|前の曲|이전 곡
Next|下一首|下一首|次の曲|다음 곡
Next / Previous|下一首 / 上一首|下一首 / 上一首|次の曲 / 前の曲|다음 곡 / 이전 곡
Up next|接下来播放|接下來播放|次に再生|다음 곡
Playback|播放|播放|再生|재생
Lunar New Year theme|春节主题|春節主題|旧正月テーマ|설날 테마
The Lunar New Year theme is on|春节主题已开启|春節主題已開啟|旧正月テーマがオンです|설날 테마가 켜져 있습니다
Shuffle play|随机播放|隨機播放|シャッフル再生|셔플 재생
Recently played|最近播放|最近播放|最近再生した曲|최근 재생한 곡
Most played|播放最多|最常播放|再生回数順|가장 많이 재생
Least played first|优先播放听得少的|優先播放少聽的|再生の少ない曲から|적게 들은 곡 먼저
Favorites sooner|优先播放收藏|優先播放最愛|お気に入りを優先|즐겨찾기 먼저
{0} play|播放 {0} 次|播放 {0} 次|{0} 回再生|{0}회 재생
{0} plays|播放 {0} 次|播放 {0} 次|{0} 回再生|{0}회 재생
{0} fans|{0} 位粉丝|{0} 位粉絲|ファン {0} 人|팬 {0}명
Song|歌曲|歌曲|曲|노래
Songs|歌曲|歌曲|曲|노래
Track|歌曲|歌曲|曲|곡
Tracks|歌曲|歌曲|曲|곡
{0} song|{0} 首歌曲|{0} 首歌曲|{0} 曲|{0}곡
{0} songs|{0} 首歌曲|{0} 首歌曲|{0} 曲|{0}곡
{0} track|{0} 首歌曲|{0} 首歌曲|{0} 曲|{0}곡
{0} tracks|{0} 首歌曲|{0} 首歌曲|{0} 曲|{0}곡
{0} album|{0} 张专辑|{0} 張專輯|アルバム {0} 枚|앨범 {0}개
{0} albums|{0} 张专辑|{0} 張專輯|アルバム {0} 枚|앨범 {0}개
{0} albums saved|已保存 {0} 张专辑|已儲存 {0} 張專輯|アルバム {0} 枚を保存済み|앨범 {0}개 저장됨
Album title|专辑名称|專輯名稱|アルバム名|앨범 제목
Save album|保存专辑|儲存專輯|アルバムを保存|앨범 저장
Album downloaded|专辑已下载|專輯已下載|アルバムをダウンロードしました|앨범 다운로드됨
Show Albums tab|显示“专辑”标签|顯示「專輯」分頁|「アルバム」タブを表示|앨범 탭 표시
Sort albums|专辑排序|專輯排序|アルバムを並べ替え|앨범 정렬
Artist|歌手|歌手|アーティスト|아티스트
Artists|歌手|歌手|アーティスト|아티스트
Your artists|你的歌手|你的歌手|あなたのアーティスト|내 아티스트
Popular artists|热门歌手|熱門歌手|人気アーティスト|인기 아티스트
Top artists|最常听的歌手|最常聽的歌手|よく聴くアーティスト|많이 들은 아티스트
Your top artist|你最常听的歌手|你最常聽的歌手|一番聴いたアーティスト|가장 많이 들은 아티스트
Go to artist|查看歌手|查看歌手|アーティストを見る|아티스트로 이동
Block artist|屏蔽歌手|封鎖歌手|アーティストをブロック|아티스트 차단
Unblock artist|取消屏蔽歌手|解除封鎖歌手|アーティストのブロックを解除|아티스트 차단 해제
Block song|屏蔽歌曲|封鎖歌曲|曲をブロック|노래 차단
Unblock song|取消屏蔽歌曲|解除封鎖歌曲|曲のブロックを解除|노래 차단 해제
Block|屏蔽|封鎖|ブロック|차단
Blocked|已屏蔽|已封鎖|ブロック中|차단됨
Unblock|取消屏蔽|解除封鎖|ブロックを解除|차단 해제
Library|音乐库|音樂庫|ライブラリ|보관함
Your library|你的音乐库|你的音樂庫|あなたのライブラリ|내 보관함
{0} · in Library|{0} · 已在音乐库|{0} · 已在音樂庫|{0} · ライブラリにあり|{0} · 보관함에 있음
Add {0} to Library|将 {0} 个加入音乐库|將 {0} 個加入音樂庫|{0} 件をライブラリに追加|{0}개를 보관함에 추가
Offline library|离线音乐|離線音樂|オフラインの曲|오프라인 노래
History|历史记录|歷史記錄|履歴|기록
History and stats|历史与统计|歷史與統計|履歴と統計|기록과 통계
Your stats|你的统计|你的統計|あなたの統計|내 통계
Favorites|收藏|最愛|お気に入り|즐겨찾기
Favorite|收藏|加入最愛|お気に入り|즐겨찾기
Liked|已点赞|已按讚|高評価|좋아요
Like|点赞|讚|いいね|좋아요
Home from|主页来源|首頁來源|ホームの表示元|홈 표시 출처
Home layout|主页布局|首頁版面|ホームのレイアウト|홈 레이아웃
Import|导入|匯入|インポート|가져오기
Import into|导入到|匯入到|インポート先|가져올 위치
Export|导出|匯出|エクスポート|내보내기
Partial import cancelled|已取消导入|已取消匯入|インポートをキャンセルしました|가져오기 취소됨
Auto|自动|自動|自動|자동
Auto (album)|自动（跟随专辑）|自動（依專輯）|自動（アルバム）|자동(앨범)
Off|关|關|オフ|끔
on|开|開|オン|켬
off|关|關|オフ|끔
Turn on|开启|開啟|オンにする|켜기
Turn off|关闭|關閉|オフにする|끄기
Connect|连接|連接|接続|연결
Switch|切换|切換|切り替え|전환
Not now|以后再说|以後再說|あとで|나중에
Later|稍后|稍後|あとで|나중에
Open now|立即打开|立即開啟|今すぐ開く|지금 열기
Opening…|正在打开…|正在開啟…|開いています…|여는 중…
Profiles|个人资料|個人資料|プロフィール|프로필
Light|浅色|淺色|ライト|라이트
Dark|深色|深色|ダーク|다크
Interface|界面|介面|インターフェース|인터페이스
Large|大|大|大|크게
Small|小|小|小|작게
Compact|紧凑|緊湊|コンパクト|좁게
Sharp|直角|直角|角ばった|각지게
Round|圆角|圓角|丸い|둥글게
Custom|自定义|自訂|カスタム|사용자 지정
Custom cover|自定义封面|自訂封面|カスタムカバー|사용자 지정 커버
Custom banner|自定义横幅|自訂橫幅|カスタムバナー|사용자 지정 배너
Global banner|通用横幅|通用橫幅|共通バナー|공통 배너
Default art|默认封面|預設封面|デフォルトの画像|기본 이미지
Art: {0}|封面：{0}|封面：{0}|画像: {0}|이미지: {0}
Audio & Art|音频与封面|音訊與封面|音声と画像|오디오 및 이미지
Customize track art|自定义歌曲封面|自訂歌曲封面|曲の画像を変更|노래 이미지 변경
Custom order|自定义顺序|自訂順序|カスタム順|사용자 지정 순서
Manual order|手动排序|手動排序|手動で並べ替え|직접 정렬
Name (A-Z)|名称（A-Z）|名稱（A-Z）|名前 (A-Z)|이름(A-Z)
Name (Z-A)|名称（Z-A）|名稱（Z-A）|名前 (Z-A)|이름(Z-A)
Most songs|歌曲最多|歌曲最多|曲数が多い順|노래 많은 순
Duration|时长|時長|長さ|길이
Duration (shortest)|时长（最短）|時長（最短）|長さ（短い順）|길이(짧은 순)
Soft|柔和|柔和|ソフト|부드럽게
Primary|主色|主色|メインカラー|기본 색상
Secondary|辅助色|輔助色|サブカラー|보조 색상
Tertiary|第三色|第三色|第3の色|세 번째 색상
Surface|表面色|表面色|背面の色|표면 색상
Native|跟随屏幕|跟隨螢幕|画面に合わせる|화면에 맞춤
Space|空格键|空白鍵|スペースキー|스페이스바
Seek|调整进度|調整進度|シーク|탐색
Seek ±{0}s|快进/快退 {0} 秒|快轉/倒轉 {0} 秒|{0} 秒進む/戻る|{0}초 앞/뒤로
Volume ±{0}%|音量 ±{0}%|音量 ±{0}%|音量 ±{0}%|볼륨 ±{0}%
These lyrics are already in your language|歌词已经是你当前使用的语言|歌詞已經是你目前使用的語言|この歌詞はすでに使用中の言語です|이 가사는 이미 사용 중인 언어입니다
Songs from an earlier install|以前安装时保存的歌曲|以前安裝時儲存的歌曲|以前のインストールの曲|이전 설치에서 저장한 곡
Finds the songs Eclipse saved in Music/Eclipse before you installed it again. The phone asks if Eclipse may read music|查找重新安装前 Eclipse 保存在 Music/Eclipse 中的歌曲。手机会询问是否允许 Eclipse 读取音乐|尋找重新安裝前 Eclipse 儲存在 Music/Eclipse 中的歌曲。手機會詢問是否允許 Eclipse 讀取音樂|再インストール前に Eclipse が Music/Eclipse に保存した曲を探します。音楽の読み取りを許可するか確認されます|다시 설치하기 전에 Eclipse가 Music/Eclipse에 저장한 곡을 찾습니다. 휴대폰에서 음악 읽기 허용 여부를 묻습니다
Find|查找|尋找|探す|찾기
Allow Music and audio for Eclipse in the phone's settings, then press Find again|请在手机设置中允许 Eclipse 访问音乐和音频，然后再次点击“查找”|請在手機設定中允許 Eclipse 存取音樂和音訊，然後再次點選「尋找」|端末の設定で Eclipse に「音楽とオーディオ」を許可してから、もう一度「探す」を押してください|휴대폰 설정에서 Eclipse에 음악 및 오디오를 허용한 다음 찾기를 다시 누르세요
Eclipse restarts to find your songs|Eclipse 将重新启动以查找你的歌曲|Eclipse 將重新啟動以尋找你的歌曲|曲を探すため Eclipse を再起動します|곡을 찾기 위해 Eclipse를 다시 시작합니다
Did Eclipse save songs on this phone before you installed it again? It can find them if you let it read music.|重新安装之前，Eclipse 是否在这部手机上保存过歌曲？允许读取音乐后即可找回。|重新安裝之前，Eclipse 是否在這支手機上儲存過歌曲？允許讀取音樂後即可找回。|再インストール前に、Eclipse はこの端末に曲を保存していましたか？音楽の読み取りを許可すると見つけられます。|다시 설치하기 전에 Eclipse가 이 휴대폰에 곡을 저장했나요? 음악 읽기를 허용하면 찾을 수 있습니다.
Backup restored. Sign in to your music accounts again|备份已恢复。请重新登录你的音乐账号|備份已還原。請重新登入你的音樂帳號|バックアップを復元しました。音楽アカウントにもう一度ログインしてください|백업을 복원했습니다. 음악 계정에 다시 로그인하세요
Backup of "{0}" saved. Switch to your other profiles and back them up too|已保存“{0}”的备份。请切换到其他个人资料并同样备份|已儲存「{0}」的備份。請切換到其他個人檔案並同樣備份|「{0}」のバックアップを保存しました。ほかのプロフィールに切り替えて同じように保存してください|"{0}" 백업을 저장했습니다. 다른 프로필로 전환해 함께 백업하세요
Android cannot put this version over the one you have: the old one has to be removed first. Eclipse keeps your data for you.|Android 无法将此版本直接覆盖安装，需要先卸载旧版本。Eclipse 会为你保留数据。|Android 無法將此版本直接覆蓋安裝，需要先移除舊版本。Eclipse 會為你保留資料。|Android ではこのバージョンを上書きできないため、先に古い方を削除する必要があります。データは Eclipse が保存します。|Android에서 이 버전을 덮어쓸 수 없어 이전 버전을 먼저 삭제해야 합니다. 데이터는 Eclipse가 보관합니다.
Saving…|正在保存…|正在儲存…|保存中…|저장 중…
Keep your data|保留你的数据|保留你的資料|データを保存|데이터 보관
Saving playlists, favorites, history and settings…|正在保存播放列表、收藏、历史记录和设置…|正在儲存播放清單、收藏、歷史記錄和設定…|プレイリスト、お気に入り、履歴、設定を保存しています…|재생목록, 즐겨찾기, 기록, 설정을 저장하는 중…
Saved in {0}|已保存到 {0}|已儲存到 {0}|{0} に保存しました|{0}에 저장됨
It could not be saved. Nothing was removed.|未能保存。没有删除任何内容。|未能儲存。沒有移除任何內容。|保存できませんでした。何も削除されていません。|저장하지 못했습니다. 삭제된 것은 없습니다.
Download the new version|下载新版本|下載新版本|新しいバージョンをダウンロード|새 버전 다운로드
The website opens by itself. Come back here when the file is downloaded.|网站会自动打开。文件下载完成后请回到这里。|網站會自動開啟。檔案下載完成後請回到這裡。|ウェブサイトは自動で開きます。ダウンロードが終わったらここに戻ってください。|웹사이트가 자동으로 열립니다. 다운로드가 끝나면 여기로 돌아오세요.
Come back here when the file is downloaded. Tap here to open the website again.|文件下载完成后请回到这里。点击此处可再次打开网站。|檔案下載完成後請回到這裡。點一下此處可再次開啟網站。|ダウンロードが終わったらここに戻ってください。ここをタップするとウェブサイトをもう一度開きます。|다운로드가 끝나면 여기로 돌아오세요. 여기를 누르면 웹사이트가 다시 열립니다.
Remove the old version|卸载旧版本|移除舊版本|古いバージョンを削除|이전 버전 삭제
Android asks you once more. Your saved file stays.|Android 会再次询问。已保存的文件会保留。|Android 會再次詢問。已儲存的檔案會保留。|Android がもう一度確認します。保存したファイルは残ります。|Android가 한 번 더 묻습니다. 저장된 파일은 남습니다.
Install and get your data back|安装并找回数据|安裝並取回資料|インストールしてデータを戻す|설치하고 데이터 되찾기
Open Eclipse.apk in your downloads, then choose "Get my data back" at the first start. Sign in to your music accounts again.|打开下载中的 Eclipse.apk，首次启动时选择“找回我的数据”。然后重新登录你的音乐账号。|開啟下載項目中的 Eclipse.apk，首次啟動時選擇「取回我的資料」。然後重新登入你的音樂帳號。|ダウンロードの Eclipse.apk を開き、最初の起動時に「データを戻す」を選びます。音楽アカウントにはもう一度ログインしてください。|다운로드 폴더의 Eclipse.apk를 열고 처음 시작할 때 "내 데이터 되찾기"를 선택하세요. 음악 계정에 다시 로그인하세요.
Open the website|打开网站|開啟網站|ウェブサイトを開く|웹사이트 열기
Had Eclipse on this phone before?|这部手机以前装过 Eclipse 吗？|這支手機以前裝過 Eclipse 嗎？|以前この端末で Eclipse を使っていましたか？|이 휴대폰에서 Eclipse를 쓴 적이 있나요?
Choose the eclipse-data file in Download/Eclipse, or a backup you saved, to get your playlists, favorites, history and settings back.|选择 Download/Eclipse 中的 eclipse-data 文件或你保存的备份，即可找回播放列表、收藏、历史记录和设置。|選擇 Download/Eclipse 中的 eclipse-data 檔案或你儲存的備份，即可取回播放清單、收藏、歷史記錄和設定。|Download/Eclipse にある eclipse-data ファイル、または保存したバックアップを選ぶと、プレイリスト、お気に入り、履歴、設定が戻ります。|Download/Eclipse의 eclipse-data 파일이나 저장해 둔 백업을 선택하면 재생목록, 즐겨찾기, 기록, 설정을 되찾을 수 있습니다.
No, start new|没有，重新开始|沒有，重新開始|いいえ、新しく始める|아니요, 새로 시작
Get my data back|找回我的数据|取回我的資料|データを戻す|내 데이터 되찾기
Bring back {0} playlists and {1} favorites?|恢复 {0} 个播放列表和 {1} 首收藏？|還原 {0} 個播放清單和 {1} 首收藏？|プレイリスト {0} 件とお気に入り {1} 曲を戻しますか？|재생목록 {0}개와 즐겨찾기 {1}곡을 되찾을까요?
Eclipse restarts afterwards.|之后 Eclipse 会重新启动。|之後 Eclipse 會重新啟動。|そのあと Eclipse は再起動します。|그 후 Eclipse가 다시 시작됩니다.
Words|字词|字詞|単語|단어
Pitch|音高|音高|ピッチ|음높이
Speed & Pitch|速度与音高|速度與音高|速度とピッチ|속도와 음높이
Speed (pitch)|速度（变调）|速度（變調）|速度（ピッチも変化）|속도(음높이 포함)
Enhancer|增强|增強|エンハンサー|음질 향상
Distortion|失真|失真|ディストーション|디스토션
High-End Air|高频通透感|高頻通透感|高音の抜け|고음 선명도
Vocal Clarity|人声清晰度|人聲清晰度|ボーカルの明瞭さ|보컬 선명도
Small room|小房间|小房間|小さな部屋|작은 방
Lo-fi|Lo-fi|Lo-fi|Lo-fi|로파이
Set|设置|設定|設定|설정
Stop at|停止时间|停止時間|停止する時刻|중지 시각
Stop after songs|播放几首后停止|播放幾首後停止|指定の曲数で停止|몇 곡 뒤 중지
End of track|本曲结束时|本曲結束時|曲の終わり|노래 끝
End of queue|队列结束时|佇列結束時|キューの終わり|대기열 끝
Repeat one part|重复一段|重複一段|一部分を繰り返す|한 부분 반복
Repeat|循环|循環|リピート|반복
Party|派对|派對|パーティー|파티
Focus|专注|專注|集中|집중
Energy|活力|活力|エネルギッシュ|에너지
Canvas|动态背景 (Canvas)|動態背景 (Canvas)|動く背景 (Canvas)|움직이는 배경 (Canvas)
Moving background|动态背景|動態背景|動く背景|움직이는 배경
Visualizer|音乐频谱|音樂頻譜|ビジュアライザー|비주얼라이저
Visualizer opacity|频谱不透明度|頻譜不透明度|ビジュアライザーの不透明度|비주얼라이저 불투명도
Visualizer smoothness|频谱平滑度|頻譜平滑度|ビジュアライザーの滑らかさ|비주얼라이저 부드러움
Visualizer sensitivity|频谱灵敏度|頻譜靈敏度|ビジュアライザーの感度|비주얼라이저 감도
Visualizer frame rate|频谱帧率|頻譜影格率|ビジュアライザーのフレームレート|비주얼라이저 프레임 속도
Behind bar|播放栏后面|播放列後面|バーの後ろ|바 뒤쪽
Top island|顶部岛|頂部島|上部のアイランド|상단 아일랜드
Use Eclipse’s island|使用 Eclipse 的岛|使用 Eclipse 的島|Eclipse のアイランドを使う|Eclipse 아일랜드 사용
Weight|字重|字重|文字の太さ|글자 굵기
Mono|等宽|等寬|等幅|고정폭
Condensed|窄体|窄體|幅の狭い書体|좁은 글꼴
Rounded|圆体|圓體|丸ゴシック|둥근 글꼴
Slide|滑动|滑動|スライド|슬라이드
Pop|弹出|彈出|ポップアップ|튀어나오기
Alignment|对齐|對齊|配置|정렬
Close drawer|关闭面板|關閉面板|パネルを閉じる|패널 닫기
Start radio|开启电台|開啟電台|ラジオを開始|라디오 시작
Radio · {0}|电台 · {0}|電台 · {0}|ラジオ · {0}|라디오 · {0}
My Wave|My Wave|My Wave|My Wave|My Wave
Play wave|播放 My Wave|播放 My Wave|My Wave を再生|My Wave 재생
Playing My Wave|正在播放 My Wave|正在播放 My Wave|My Wave を再生中|My Wave 재생 중
Refresh wave|刷新 My Wave|重新整理 My Wave|My Wave を更新|My Wave 새로고침
My Wave recommendations|My Wave 推荐|My Wave 推薦|My Wave のおすすめ|My Wave 추천
Jump back in|继续收听|繼續收聽|続きを聴く|이어서 듣기
Continue listening|继续收听|繼續收聽|続きを聴く|이어서 듣기
Made for you|为你推荐|為你推薦|あなたへのおすすめ|나를 위한 추천
New for you|为你带来的新歌|為你帶來的新歌|あなたへの新着|새로운 추천
Daily Mix {0}|每日歌单 {0}|每日歌單 {0}|デイリーミックス {0}|데일리 믹스 {0}
songs right now|当前热门歌曲|目前熱門歌曲|今人気の曲|지금 인기곡
Top {0}|前 {0} 名|前 {0} 名|トップ {0}|톱 {0}
You listened for|你一共听了|你一共聽了|聴いた時間|들은 시간
You listened on|你听歌的天数|你聽歌的天數|聴いた日数|들은 날
Scrobbling as {0}|正在以 {0} 记录播放|正在以 {0} 記錄播放|{0} として再生を記録中|{0}(으)로 재생 기록 중
Scrobble to Last.fm|记录播放到 Last.fm|記錄播放到 Last.fm|再生を Last.fm に記録|Last.fm에 재생 기록
Last.fm scrobbling|Last.fm 播放记录|Last.fm 播放記錄|Last.fm への再生記録|Last.fm 재생 기록
Last.fm password|Last.fm 密码|Last.fm 密碼|Last.fm のパスワード|Last.fm 비밀번호
Listening activity|收听动态|收聽動態|再生アクティビティ|듣기 활동
SponsorBlock|SponsorBlock|SponsorBlock|SponsorBlock|SponsorBlock
Zing MP{0}|Zing MP{0}|Zing MP{0}|Zing MP{0}|Zing MP{0}
Yandex Music|Yandex Music|Yandex Music|Yandex Music|Yandex Music
Lucide Crisp|Lucide Crisp|Lucide Crisp|Lucide Crisp|Lucide Crisp
Solar Duotone|Solar Duotone|Solar Duotone|Solar Duotone|Solar Duotone
Nightcore|Nightcore|Nightcore|Nightcore|나이트코어
Daycore|Daycore|Daycore|Daycore|데이코어
Slowed|慢速|慢速|スロー|느리게
Sped up|加速|加速|スピードアップ|빠르게
Aa|Aa|Aa|Aa|Aa
@user|@user|@user|@user|@user
~/Downloads|~/Downloads|~/Downloads|~/Downloads|~/Downloads
Compact engine buttons|精简搜索来源按钮|精簡搜尋來源按鈕|検索元ボタンを小さく|검색 소스 버튼 작게
Hide engine buttons|隐藏搜索来源按钮|隱藏搜尋來源按鈕|検索元ボタンを隠す|검색 소스 버튼 숨기기
Ease out (Quart)|缓出 (Quart)|緩出 (Quart)|イーズアウト (Quart)|천천히 멈춤 (Quart)
Ease in-out (Cubic)|缓入缓出 (Cubic)|緩入緩出 (Cubic)|イーズインアウト (Cubic)|부드럽게 시작·멈춤 (Cubic)
Ease in-out|缓入缓出|緩入緩出|イーズインアウト|부드럽게 시작·멈춤
Snappy (Expo)|干脆 (Expo)|俐落 (Expo)|キビキビ (Expo)|경쾌하게 (Expo)
Smooth (Quad)|平滑 (Quad)|平滑 (Quad)|なめらか (Quad)|매끄럽게 (Quad)
Gentle (Sine)|柔和 (Sine)|柔和 (Sine)|やさしく (Sine)|은은하게 (Sine)
Smooth|平滑|平滑|なめらか|매끄럽게
Client ID|Client ID|Client ID|Client ID|Client ID
Shared secret|共享密钥|共用金鑰|共有シークレット|공유 비밀 키
Copied exit report|已复制退出报告|已複製結束報告|終了レポートをコピーしました|종료 보고서 복사됨
Download MP{0}|下载 MP{0}|下載 MP{0}|MP{0} をダウンロード|MP{0} 다운로드
Hide < {0}s|隐藏短于 {0} 秒的歌曲|隱藏短於 {0} 秒的歌曲|{0} 秒未満を隠す|{0}초 미만 숨기기
Saved to|保存位置|儲存位置|保存先|저장 위치
Clear Selected|清除所选|清除所選|選択した項目を消去|선택 항목 지우기
Search settings|搜索设置|搜尋設定|設定を検索|설정 검색
Search language...|搜索语言...|搜尋語言...|言語を検索...|언어 검색...
Actions|操作|操作|操作|작업
Small window|小窗播放|小視窗播放|小さいウィンドウ|작은 창
Verified artist|认证歌手|認證歌手|認証済みアーティスト|인증된 아티스트
Synced lyrics|同步歌词|同步歌詞|同期歌詞|동기화된 가사
Plain lyrics|普通歌词|一般歌詞|通常の歌詞|일반 가사
Visualizer video|可视化视频|視覺化影片|ビジュアライザー動画|비주얼라이저 영상
New playlist (Spotify name)|新播放列表（使用 Spotify 名称）|新播放清單（使用 Spotify 名稱）|新しいプレイリスト（Spotify の名前）|새 재생목록(Spotify 이름)
New playlist (Apple Music name)|新播放列表（使用 Apple Music 名称）|新播放清單（使用 Apple Music 名稱）|新しいプレイリスト（Apple Music の名前）|새 재생목록(Apple Music 이름)
Open favorites|打开收藏|開啟收藏|お気に入りを開く|즐겨찾기 열기
Open local library|打开本地音乐|開啟本機音樂|端末の音楽を開く|기기 음악 열기
Open queue|打开播放队列|開啟播放佇列|再生キューを開く|재생 대기열 열기
Open history|打开播放历史|開啟播放紀錄|再生履歴を開く|재생 기록 열기
Open discover|打开发现|開啟探索|見つけるを開く|둘러보기 열기
Open settings|打开设置|開啟設定|設定を開く|설정 열기
View this page|前往此页面|前往此頁面|このページへ|이 페이지로 이동
New|新|新|新着|신규
Sleep|睡眠定时|睡眠定時|おやすみ|취침 타이머
Sleep timer|睡眠定时|睡眠定時|スリープタイマー|취침 타이머
No lyrics|暂无歌词|沒有歌詞|歌詞なし|가사 없음
Accounts & import|账号与导入|帳號與匯入|アカウントと取り込み|계정 및 가져오기
Video & Canvas|视频与动态背景|影片與動態背景|動画と動く背景|동영상 및 배경
Colors & background|颜色与背景|顏色與背景|色と背景|색상 및 배경
Screen & language|屏幕与语言|螢幕與語言|画面と言語|화면 및 언어
Downloads & storage|下载与存储|下載與儲存|ダウンロードと保存|다운로드 및 저장공간
You|你的|你的|あなた|내 정보
Look|外观|外觀|見た目|모양
This phone|本机|本機|この端末|이 휴대폰
Between songs|歌曲之间|歌曲之間|曲と曲の間|곡 사이
Outside the app|离开应用时|離開 App 時|アプリの外|앱 밖에서
Searched before|搜索过|搜尋過|以前の検索|이전 검색
{0} on|已开启 {0} 项|已開啟 {0} 項|{0} 件オン|{0}개 켜짐
One part|循环片段|循環片段|一部分|한 부분
{0} st|{0} 半音|{0} 半音|{0} 半音|{0} 반음
+{0} st|+{0} 半音|+{0} 半音|+{0} 半音|+{0} 반음
Bring back removed songs ({0})|恢复已移除的歌曲（{0}）|恢復已移除的歌曲（{0}）|削除した曲を戻す（{0}）|삭제한 노래 다시 표시 ({0})
Find songs|查找歌曲|尋找歌曲|曲を探す|노래 찾기
Found {0} songs on this phone|在本机找到 {0} 首歌曲|在本機找到 {0} 首歌曲|この端末で {0} 曲見つかりました|이 휴대폰에서 {0}곡을 찾았습니다
No new songs on this phone|本机没有新歌曲|本機沒有新歌曲|この端末に新しい曲はありません|이 휴대폰에 새 노래가 없습니다
Change the matched song|更换匹配的歌曲|更換配對的歌曲|対応する曲を変更|연결된 노래 변경
Choose the matching song|选择匹配的歌曲|選擇配對的歌曲|対応する曲を選ぶ|맞는 노래 선택
Which song is this file?|这个文件是哪首歌？|這個檔案是哪首歌？|このファイルはどの曲ですか？|이 파일은 어떤 노래인가요?
None of these|都不是|都不是|どれでもない|해당 없음
`;

  // the short word | what the translator gets
  const SAY = `
Play|Play music
Play All|Play all songs
Play next|Play this song next
Playing next|Will play next
Play here|Play the music on this device
Previous|Previous song
Next|Next song
Track|Music track
Tracks|Music tracks
Library|Music library
Party|Dance party
Focus|Concentration
Energy|Lively
Workout|Fitness training
Import|Import data
Export|Export data
Auto|Automatically
Light|Light mode
Dark|Dark mode
Off|Turned off
on|turned on
off|turned off
Left|Left side
Middle|In the middle
Right|Right side
Hue|Color hue
Primary|Primary color
Secondary|Secondary color
Tertiary|Third color
Surface|Surface color
Opening…|Opening the page…
Finding tracks…|Searching for songs…
loading track...|loading the song...
Canvas|Moving picture background
Space|Space bar
Seek|Skip to a point in the song
Set|Set the time
Weight|Font weight
Pop|Pop-up
Slide|Slide in
Mono|Monospaced font
Condensed|Narrow font
Rounded|Rounded font
Sharp|Sharp corners
Round|Rounded corners
Large|Large size
Small|Small size
Compact|Compact size
Pitch|Musical pitch
Sleep|Sleep timer
Block|Block this user
Blocked|Blocked user
Unblock|Remove the block
Profiles|User profiles
Switch|Switch over
Current|Current one
Liked|Liked by you
Like|I like it
Home from|Home page source
Home layout|Home page layout
Custom order|Custom sort order
Manual order|Sort manually
Most songs|With the most songs
Most played|Most listened to
Recently played|Recently listened to
Least played first|Songs heard least come first
Favorites sooner|Favorite songs come first
Enhancer|Sound enhancement
High-End Air|Airy treble
Native|Same as the screen
Behind bar|Behind the player bar
Top island|Floating island at the top
Visualizer|Sound wave animation
Scrobbling as {0}|Recording listening history as {0}
Scrobble to Last.fm|Record listening history on Last.fm
Last.fm scrobbling|Listening history on Last.fm
Compact engine buttons|Small search source buttons
Hide engine buttons|Hide the search source buttons
Close drawer|Close this panel
Art: {0}|Picture: {0}
Default art|Default picture
Customize track art|Change the picture of this song
Read|Read this text
View|View this page
Set up sync|Set up synchronization
You|Your account
Look|Appearance
Outside the app|When the app is not open
Searched before|Previously searched
{0} on|{0} switched on
One part|One part of the song
{0} st|{0} semitones
+{0} st|+{0} semitones
Find songs|Look for songs
`;

  // names and sample text: the same in every language
  const SAME = ['Aa', 'My Wave', 'SponsorBlock', 'Lucide Crisp', 'Solar Duotone', 'Yandex Music', 'Zing MP{0}', 'Nightcore', 'nightcore', 'Daycore', 'Opus', 'Client ID',
    '@user', '~/Downloads', 'AutoMix', 'iOS / SF Symbols', 'soun', 'fmt', 'M{0}A mp{1}isom'];

  // errors that code throws as plain strings and a toast or a page shows
  const OWN = `
Sign-in cancelled
Sign-in failed
Could not load this list
Could not load this chart
Could not open this list
Could not read the library
Could not read your SoundCloud library
Could not read your Spotify library
Could not read your YouTube library
Spotify did not accept the sign-in
SoundCloud did not accept the sign-in
SoundCloud only has a 30-second preview of this song
SoundCloud refused the request
SoundCloud sign-in expired. Connect again.
SoundCloud short link could not be opened
Spotify sign-in expired. Connect again.
Spotify sign-in needs the phone app
SoundCloud sign-in needs the phone app
YouTube sign-in is not available here
YouTube refused the request
YouTube Music is unavailable
This song is already on your phone
Artist not found
Album not found
Playlist not found
Download failed
Search failed
Import failed
Failed to load search results
Failed to download
Failed to extract audio stream
Failed to locate track audio stream
Offline: track not cached locally
No source answered. Check your connection
Translation service unavailable
That file is too big
That backup is too big to restore
Default output
Not connected
Unknown list
`;

  const lines = (s) => s.split(/\r?\n/).filter(Boolean).map((l) => l.split('|'));
  const words = { vi: {}, 'zh-CN': {}, 'zh-TW': {}, ja: {}, ko: {} };
  const codes = ['zh-CN', 'zh-TW', 'ja', 'ko'];
  for (const [en, vi] of lines(VI)) words.vi[en] = vi;
  for (const [en, ...row] of lines(CJK)) row.forEach((w, i) => { words[codes[i]][en] = w; });
  const say = {};
  for (const [en, more] of lines(SAY)) say[en] = more;
  const out = { words, say, same: new Set(SAME), own: lines(OWN).map((l) => l[0]), rows: { VI: lines(VI), CJK: lines(CJK), SAY: lines(SAY) } };
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
  else root.EclipseI18nWords = out;
})(typeof window !== 'undefined' ? window : globalThis);
