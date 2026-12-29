// Eclipse in other languages (Settings → Interface → Language). Eclipse's own words (menus, buttons, settings,
// messages) are machine-translated through server.js (/api/i18n-batch, the service the lyrics translation uses)
// the first time each one is needed, and then kept: on disk per language (the data dir; on phones the app's
// storage), in memory here, and a copy of the open language's words in localStorage, so a restart shows them
// translated straight away instead of flashing English first. English costs nothing: no requests, nothing watched.
//
// Only text Eclipse itself wrote is ever sent, never anything from the library (song titles, artists, playlist
// names) or typed by someone:
//  - the page as index.html has it, before app.js fills anything in: every text node, and the title, placeholder
//    and aria-label attributes. A node or attribute app.js changes later is app.js's from then on.
//  - elements marked data-i18n: their own text, also when app.js changes it later (labels it updates), and the
//    attributes named in data-i18n-attr="title aria-label". Only for elements whose text is always Eclipse's own.
//  - T('English') and Tf('{0} songs in {1}', n, name) in code: what goes into {0}, {1} is filled in after
//    translating, so it never reaches the translator. Tm(...) is the same kept as a message: a toast (or
//    EclipseI18n.text) shows it and updates it when the words come in or the language changes.
// Translations only ever go into text nodes and attribute values; Th(...), for HTML built as a string, escapes them.
// data-no-i18n (or translate="no") keeps a whole subtree as it is: the language list, brand names, user content.
//
// Right-to-left languages keep Eclipse's layout as it is (mirroring a layout built left to right breaks more than
// it fixes); the translated text itself is laid out right to left (unicode-bidi: plaintext, styles.css), so
// punctuation lands where it belongs. test/i18n.test.js runs the pure part in Node.
(function (root) {
  'use strict';

  // ---------- pure part ----------
  const KEY = 'eclipse_ui_lang'; const LEGACY_KEY = KEY; // per profile, like every other setting
  const SNAP = 'eclipse_i18n_snap'; // device-wide (profiles-core DEVICE): the open language's words, for a quick start
  const LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
  const RTL = new Set(['ar', 'he', 'iw', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb']);
  const MAX_LEN = 500;
  // names that stay as they are in every language
  const KEEP = new Set(['eclipse', 'encore', 'youtube', 'youtube music', 'soundcloud', 'spotify', 'apple music', 'deezer', 'itunes',
    'last.fm', 'lrclib', 'synclrc', 'zing mp3', 'nhaccuatui', 'kugou', 'better lyrics', 'qq music', 'youtube music', 'musixmatch', 'genius', 'netease', 'google sans', 'sf pro', 'peerjs', 'yt-dlp', 'ffmpeg', 'github',
    'android', 'ios', 'iphone', 'windows', 'macos', 'linux', 'electron', 'material 3', 'material you', 'riff', 'eclipse encore',
    'rootscripts', 'cloverscripts', 'ctrl', 'shift', 'alt', 'esc', 'cmd', 'tab', 'enter']);
  // words the translator gets wrong ("Block artist" -> "Khối nghệ sĩ"): these win over its answer
  const FIXED = {
    zh: { 'Song': '歌曲' }, // the translator takes it for the Song dynasty
    vi: {
      'No connection: playing songs saved on this phone': 'Mất mạng: đang phát các bài đã lưu trên máy',
      'No connection, and no other songs are saved on this phone': 'Mất mạng và máy chưa lưu bài nào khác',
      'Block': 'Chặn', 'Blocked': 'Đã chặn', 'Unblock': 'Bỏ chặn',
      'Block artist': 'Chặn nghệ sĩ', 'Block song': 'Chặn bài hát', 'Block track': 'Chặn bài hát',
      'Unblock artist': 'Bỏ chặn nghệ sĩ', 'Unblock song': 'Bỏ chặn bài hát', 'Unblock track': 'Bỏ chặn bài hát',
      'Blocked "{0}": it is skipped': 'Đã chặn "{0}": sẽ được bỏ qua', 'Unblocked "{0}"': 'Đã bỏ chặn "{0}"', 'Unblocked {0}': 'Đã bỏ chặn {0}',
      'Blocked artists and songs': 'Nghệ sĩ và bài hát đã chặn',
      'Connect accounts': 'Kết nối tài khoản', 'Add account': 'Thêm tài khoản', 'Add lists': 'Thêm danh sách', 'Sign in again': 'Đăng nhập lại', 'Liked songs': 'Bài đã thích', 'Your likes': 'Bài đã thích', 'Home from': 'Trang chủ lấy từ', 'Accounts': 'Tài khoản', 'Sync lists now': 'Đồng bộ danh sách ngay', 'Connect this account first': 'Hãy kết nối tài khoản này trước', 'Your lists are up to date': 'Danh sách đã mới nhất', 'In use': 'Đang dùng', 'Switch': 'Chuyển', 'Choose lists': 'Chọn danh sách', 'Jump back in': 'Nghe tiếp',
      "{0} can't be reached on this network. Some internet providers block it. Switch to another network or turn on a VPN, then try again.": 'Mạng này không vào được {0}. Một số nhà mạng chặn dịch vụ này. Hãy đổi sang mạng khác hoặc bật VPN rồi thử lại.',
      'Spotify sign-in expired. Sign in again to get its moving backgrounds.': 'Phiên đăng nhập Spotify đã hết hạn. Đăng nhập lại để có nền động của Spotify.',
      'Repeat': 'Lặp lại', 'Repeat the whole song': 'Lặp cả bài', 'Repeat one part': 'Lặp một đoạn', 'Forever': 'Mãi mãi', '2 times': '2 lần', '3 times': '3 lần', '5 times': '5 lần',
      'Start the part here': 'Bắt đầu đoạn từ đây', 'End the part here': 'Kết thúc đoạn ở đây', 'Stop repeating': 'Dừng lặp', 'Start': 'Đầu', 'End': 'Cuối', 'Let the part play first, then press again where it ends': 'Hãy để đoạn nhạc chạy, rồi bấm lại khi hết đoạn',
      'No effect': 'Không hiệu ứng', 'Small room': 'Phòng nhỏ', 'Concert hall': 'Nhà hát', 'Live stage': 'Sân khấu', 'Cave': 'Hang động', 'Lo-fi': 'Lo-fi', 'Audio FX': 'Hiệu ứng', 'Enhancer': 'Tăng cường', 'Reverb': 'Vang', 'Echo': 'Vọng', 'Distortion': 'Méo tiếng',
      'Sounds like a bigger room': 'Như đang nghe trong phòng lớn', 'Repeats the sound after a moment': 'Tiếng lặp lại sau một nhịp', 'Rough, warm, like an old amp': 'Thô và ấm, như loa cũ',
      'Try again': 'Thử lại', 'Close': 'Đóng',
      'Island over other apps': 'Đảo nổi trên ứng dụng khác', 'Allow display over other apps': 'Cho phép hiển thị trên ứng dụng khác',
      'The song around the camera while you use other apps. Works on every phone. A new song opens it, a tap shows the buttons.': 'Hiện bài đang phát quanh camera khi bạn dùng ứng dụng khác. Chạy trên mọi máy. Đổi bài thì đảo tự mở ra, chạm để hiện các nút.',
      "This phone's island only takes chosen apps. Turn on Eclipse's own island in Settings > Playback.": 'Đảo của máy này chỉ nhận một số ứng dụng. Hãy bật đảo riêng của Eclipse trong Cài đặt > Phát nhạc.',
      'The song in the Origin Island at the top of the screen.': 'Hiện bài đang phát trên Origin Island ở đầu màn hình.',
      'Needs OriginOS 5 or later. On this phone, use “Island over other apps” instead.': 'Cần OriginOS 5 trở lên. Trên máy này, hãy dùng “Đảo nổi trên ứng dụng khác”.',
      'The song in the Origin Island at the top of the screen. This phone refused Eclipse there: it only lets in apps its maker chose. Eclipse’s own island works instead.': 'Máy này từ chối cho Eclipse lên Origin Island: đảo chỉ nhận ứng dụng do hãng chọn. Bạn có thể dùng đảo riêng của Eclipse.',
      'The song in the Origin Island at the top of the screen. Allow Eclipse’s notifications for it.': 'Hiện bài đang phát trên Origin Island ở đầu màn hình. Hãy cho phép Eclipse gửi thông báo.',
      'Use Eclipse’s island': 'Dùng đảo của Eclipse',
      "Song": 'Bài hát', "Music videos": 'Video âm nhạc (MV)', "A Song | MV switch in Now Playing: the video runs behind the song, the sound stays the same": 'Nút Bài hát | MV ở trang đang phát: hình chạy theo nhạc, tiếng vẫn giữ nguyên', "Videos on Wi-Fi only": 'Chỉ xem video bằng Wi-Fi', "On mobile data Eclipse asks before a video plays": 'Khi dùng mạng di động, Eclipse hỏi trước khi phát video', "Video quality": 'Chất lượng video', "Auto: 480p on Wi-Fi, 360p on mobile data. 1080p uses about 35 MB a minute": 'Tự động: 480p khi có Wi-Fi, 360p khi dùng mạng di động. 1080p tốn khoảng 35 MB mỗi phút', "Videos use a lot of mobile data. Play them without Wi-Fi this time?": 'Video tốn nhiều dữ liệu di động. Lần này vẫn phát khi không có Wi-Fi?', "No video for this song": 'Bài này chưa có video', "Could not look for a video. Check the connection and try again": 'Chưa tìm được video. Hãy kiểm tra mạng rồi thử lại', "No music video for this song. Here are its other recordings": 'Bài này chưa có MV. Đây là các bản khác', "The video could not be played. The song goes on": 'Không phát được video. Nhạc vẫn chạy tiếp', "Music video": 'MV', "Visualizer": 'Visualizer', "Lyric video": 'Video lời', "Other upload": 'Bản đăng khác', "Live": 'Live', "Dance": 'Vũ đạo', "Cover": 'Cover', "This recording": 'Bản đang phát', "Lyrics over the video": 'Lời trên video', "Play the video's own sound": 'Dùng tiếng của video', "Versions": 'Các bản khác', "Wrong video? Choose another one. Live versions and covers play with their own sound.": 'Sai video? Chọn bản khác. Bản live và cover phát bằng tiếng của chính nó.', "Looking for videos…": 'Đang tìm video…', "Up next": 'Tiếp theo', "Back to Now Playing": 'Về trang đang phát', "Small window": 'Cửa sổ nhỏ', "Keep the video when leaving Eclipse": 'Giữ video khi rời Eclipse', "The video goes on in a small window over other apps": 'Video chạy tiếp trong cửa sổ nhỏ trên các app khác',
      'Recent searches': 'Tìm kiếm gần đây', 'Hot right now': 'Đang hot', 'Suggestions': 'Gợi ý', 'Songs': 'Bài hát', 'Put in the search box': 'Đưa vào ô tìm kiếm', 'Clear all': 'Xóa tất cả', 'Show all': 'Hiện tất cả', 'Search for "{0}"': 'Tìm "{0}"',
      'Thank you! Eclipse will remind you in a week.': 'Cảm ơn bạn! Eclipse sẽ nhắc lại sau 1 tuần.',
      'Thank you so much! Eclipse will not ask again.': 'Cảm ơn bạn rất nhiều! Eclipse sẽ không nhắc lại nữa.',
      'Copied the MBBank account number: {0}': 'Đã copy số tài khoản MBBank: {0}',
      'QR code saved': 'Đã lưu mã QR về máy',
      'Saving the QR code…': 'Đang tải ảnh mã QR về máy…',
      'Touch and hold the picture to save it': 'Vui lòng chạm giữ vào ảnh để lưu về máy',
      'Copied the BNB Smart Chain (BEP20) wallet address': 'Đã copy địa chỉ ví BNB Smart Chain (BEP20)',
      'Copied the Tron (TRC20) wallet address': 'Đã copy địa chỉ ví Tron (TRC20)',
      'Eclipse Mobile was just updated! Buy the developer a coffee if you find the app useful ☕': 'Eclipse Mobile vừa cập nhật bản mới! Mời dev một ly cà phê nếu bạn thấy app hữu ích nhé ☕',
      'You are listening with Eclipse Mobile! Buy the developer a coffee ☕': 'Bạn đang nghe nhạc cùng Eclipse Mobile! Hãy mời dev một ly cà phê nhé ☕',
      'Buy the developer a coffee with VietQR, PayPal or crypto': 'Mời dev một ly cà phê qua VietQR, PayPal hoặc Crypto',
      'Donate now': 'Ủng hộ ngay',
      'Notifications': 'Thông báo',
      'Shows the music controls and the progress of app updates.': 'Hiện nút điều khiển nhạc và tiến độ tải bản cập nhật.',
      'Install unknown apps': 'Cài ứng dụng không rõ nguồn',
      'Lets Eclipse install its own updates.': 'Để Eclipse tự cài bản cập nhật mới trong app.',
      'Play in the background': 'Phát nhạc nền',
      'Keeps the music on when the screen is off or another app is open.': 'Để máy không tắt nhạc khi bạn tắt màn hình hoặc mở app khác.',
      'Display over other apps': 'Hiển thị trên ứng dụng khác',
      'Shows the song in an island at the top of the screen while you use other apps.': 'Hiện bài đang phát trên đảo ở đầu màn hình khi bạn dùng ứng dụng khác.',
      'Allowed': 'Đã cho phép',
      'Allow': 'Cho phép',
      'Skip': 'Bỏ qua',
      'Allow a few things': 'Cho phép vài quyền',
      'So Eclipse works at its best. You can change this in Settings at any time.': 'Để Eclipse chạy tốt nhất. Bạn có thể đổi lại trong Cài đặt bất cứ lúc nào.',
      'Done': 'Xong',
      'Sync YouTube': 'Đồng bộ YouTube',
      "Couldn't read the YouTube library": 'Không lấy được thư viện YouTube',
      'No lyrics to romanize yet': 'Chưa có lời bài hát để phiên âm',
      'This song has no Chinese, Japanese or Korean words to romanize': 'Bài hát không có chữ Hán/Nhật/Hàn để phiên âm',
      'Lyrics source for this song: {0}': 'Nguồn lời cho bài này: {0}',
      'No lyrics found from {0}': 'Không tìm thấy lời từ {0}',
      'this phone': 'bộ nhớ máy',
      'Lyrics found from {0} (really from {1})': 'Đã tìm thấy lời từ {0} (thực ra từ {1})',
      'Lyrics found from {0}': 'Đã tìm thấy lời từ {0}',
      'Syncing playlists from YouTube…': 'Đang đồng bộ playlist từ YouTube…',
      "Couldn't get playlists from YouTube": 'Không thể lấy playlist từ YouTube',
      'YouTube has no playlists for this account. Details are in the error log (Settings).': 'YouTube không trả về playlist nào cho tài khoản này. Chi tiết đã ghi trong log lỗi (Cài đặt).',
      "Synced {0} playlists; couldn't get the songs of: {1}": 'Đã đồng bộ {0} playlist; không lấy được bài của: {1}',
      'Synced {0} playlists ({1} new songs)': 'Đã đồng bộ {0} playlist ({1} bài mới)',
      'Signed in to YouTube (no playlists yet)': 'Đã đăng nhập YouTube (chưa có playlist)',
      'Synced': 'Đồng bộ thành công',
      'Sync failed': 'Đồng bộ thất bại',
      "Couldn't start the YouTube sync. Close Eclipse and open it again": 'Không bắt đầu đồng bộ YouTube được. Hãy đóng rồi mở lại Eclipse',
      'The YouTube account of the profile "{0}" is signed out. Sign in again': 'Tài khoản YouTube của hồ sơ "{0}" không còn đăng nhập. Hãy đăng nhập lại',
      "Couldn't switch to this profile's YouTube account": 'Không đổi được sang tài khoản YouTube của hồ sơ này',
      'This release was withdrawn': 'Bản phát hành đã bị thu hồi',
      'Your version (v{0}) was withdrawn': 'Phiên bản hiện tại (v{0}) đã bị thu hồi',
      'Move to the Universal version': 'Cần chuyển sang bản Universal',
      'The old build ({0}) cannot update itself': 'Gói cũ ({0}) không thể tự cập nhật',
      "Can't update by itself": 'Không thể tự động cập nhật',
      'This build is not the Universal version': 'Gói ứng dụng này không phải bản Universal',
      'Your version has a serious problem': 'Phiên bản đang dùng bị lỗi',
      'Version {0} was withdrawn because of a serious error.': 'Bản v{0} đã bị thu hồi do lỗi nghiêm trọng.',
      'Install the fix now': 'Cập nhật bản vá ngay',
      'Update required': 'Bắt buộc cập nhật',
      'Your version is no longer supported.': 'Phiên bản hiện tại không còn được hỗ trợ.',
      'Update now': 'Cập nhật ngay',
      'The download failed': 'Tải không thành công',
      'Allow “Install unknown apps”, then press Try again.': 'Vui lòng cho phép “Cài ứng dụng không rõ nguồn”, rồi bấm Thử lại.',
      'Pause the music before installing.': 'Vui lòng tạm dừng phát nhạc trước khi cài đặt.',
      'Update failed: {0}': 'Cập nhật thất bại: {0}',
      'Hide': 'Ẩn',
      'Eclipse v{0} is ready to install': 'Eclipse v{0} sẵn sàng để cài',
      'The old vivo build has to be moved to the Universal version by hand': 'Bản Vivo cũ cần chuyển đổi thủ công sang bản Universal',
      'The old build ({0}) cannot be updated with the Universal APK ({1}).': 'Gói cũ ({0}) không thể cập nhật trực tiếp bằng APK Universal ({1}).',
      'Step 1: back up your data in the app': 'Bước 1: Sao lưu dữ liệu trong ứng dụng',
      'Step 2: uninstall the old build': 'Bước 2: Gỡ cài đặt bản cũ',
      'Step 3: install the Universal version': 'Bước 3: Cài đặt bản Universal mới',
      'Step 4: restore the backup': 'Bước 4: Khôi phục dữ liệu từ bản sao lưu',
      'The whole guide:': 'Hướng dẫn chi tiết:',
      "Couldn't find an update that fits this build": 'Không tìm thấy gói cập nhật tương thích',
      'Update blocked': 'Cập nhật bị chặn',
      'There is no Universal APK for {0}. Get the official release here:': 'Không có gói APK Universal cho {0}. Vui lòng tải bản phát hành chính thức tại:',
      'A fix is on its way': 'Bản vá đang được chuẩn bị',
      'Your version has a serious error. A fix is on its way, please check again later.': 'Phiên bản hiện tại gặp lỗi nghiêm trọng. Bản vá đang được chuẩn bị, vui lòng quay lại sau.',
      'Your version has a serious error. Please install the fix now.': 'Phiên bản hiện tại gặp lỗi nghiêm trọng. Vui lòng cập nhật bản vá ngay.',
      'Version {0} is no longer supported': 'Bản v{0} hết hạn hỗ trợ',
      'Your version is no longer supported. Please update to the newest one.': 'Phiên bản hiện tại đã ngừng hỗ trợ. Vui lòng nâng cấp lên phiên bản mới nhất.',
      'Updated to v{0}': 'Cập nhật thành công v{0}',
      'Welcome to the newest version of Eclipse!': 'Chào mừng bạn đến với phiên bản mới nhất của Eclipse!',
      'In the background': 'Tải ngầm',
      'Downloading the update… You can close this box, the music plays on.': 'Đang tải bản cập nhật… Bạn có thể đóng hộp này, nhạc vẫn phát.',
      'Checking…': 'Đang kiểm tra…',
      'Checking the file…': 'Đang kiểm tra tệp cài đặt…',
      'Downloaded. Let Eclipse “Install unknown apps”, then come back to install it.': 'Đã tải xong. Hãy cho phép Eclipse “Cài ứng dụng không rõ nguồn”, rồi quay lại để cài.',
      'Install now': 'Cài đặt ngay',
      'Downloaded and checked. Press Install now to update.': 'Đã tải và kiểm tra xong. Bấm Cài đặt ngay để cập nhật.',
      'Android needs you to let Eclipse “Install unknown apps”. Turn it on and come back: the download starts by itself.': 'Android cần bạn cho phép Eclipse “Cài ứng dụng không rõ nguồn”. Bật quyền rồi quay lại, việc tải sẽ tự bắt đầu.',
      'The download failed ({0}). Press Try again.': 'Tải không thành công ({0}). Bấm Thử lại.',
      'The download failed. Press Try again.': 'Tải không thành công. Bấm Thử lại.',
      'Update': 'Cập nhật',
      'Automatic': 'Tự động',
      'Language set to match your region. Change it in Settings > Interface': 'Đã chọn ngôn ngữ theo khu vực của bạn. Đổi lại trong Cài đặt > Giao diện',
      'See the song at the top of the screen': 'Xem bài đang phát ở đầu màn hình',
      'Turn on': 'Bật',
      'Not now': 'Để sau',
      'Later': 'Để sau',
      'Your {0} phone keeps its own island for apps its maker chose. Eclipse has one that works here: allow “display over other apps” on the next screen, then come back.': 'Đảo có sẵn trên máy {0} chỉ dành cho ứng dụng do hãng chọn. Eclipse có đảo riêng chạy được trên máy này: hãy cho phép “hiển thị trên ứng dụng khác” ở màn hình tiếp theo, rồi quay lại.',
      'Open the phone’s autostart list': 'Mở danh sách tự khởi chạy của máy',
      'Previous': 'Bài trước',
      'Next': 'Bài sau',
      'Play': 'Phát',
      'Pause': 'Tạm dừng',
      'Play or pause': 'Phát hoặc tạm dừng',
      'Playback': 'Phát nhạc',
      "The song that's playing, with play, pause and skip": 'Bài đang phát, có nút phát, tạm dừng và chuyển bài',
      'Now playing in the island': 'Bài đang phát trên đảo',
      'App updates': 'Cập nhật ứng dụng',
      'Download progress and install of new Eclipse versions': 'Tiến độ tải và cài bản Eclipse mới',
      'Downloading Eclipse v{0}': 'Đang tải Eclipse v{0}',
      'Eclipse v{0} is ready': 'Eclipse v{0} đã sẵn sàng',
      'Tap to install the update': 'Chạm để cài bản cập nhật',
      'Eclipse update failed': 'Cập nhật Eclipse thất bại',
      'Open Eclipse to try again': 'Mở Eclipse để thử lại',
      'Update Available': 'Có bản cập nhật',
      'Download & Install': 'Tải và cài đặt',
      'Got it': 'Đã hiểu',
      "What's New in Eclipse": 'Có gì mới trong Eclipse',
      'Just Updated': 'Vừa cập nhật',
    },
  };
  // the longer lists, and the words the translator gets in a plainer form, are in i18n-words.js
  const WORDS = typeof module !== 'undefined' && module.exports ? require('./i18n-words.js') : (root.EclipseI18nWords || { words: {}, say: {}, same: new Set(), own: [] });
  const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  function fixedFor(code, key) {
    code = String(code || '');
    const short = code.split('-')[0];
    if (short === 'en' || !short) return undefined;
    if (WORDS.same.has(key)) return key;
    const t = WORDS.words[code] || WORDS.words[code === 'zh' ? 'zh-CN' : short];
    if (has(t, key)) return t[key];
    return has(FIXED[short], key) ? FIXED[short][key] : undefined;
  }

  // Eclipse's names inside a sentence: the translator turned "Eclipse" into the eclipse of the sun ("日食"), so each
  // is sent as a slot number the sentence does not use and put back afterwards
  const NAMES = /\b(?:Eclipse Encore|Eclipse|Encore|My Wave|AutoMix|SponsorBlock|Yandex Music|Last\.fm)\b/g;
  function hideNames(text) {
    const names = [];
    const out = text.replace(NAMES, (name) => {
      let i = names.indexOf(name);
      if (i < 0) i = names.push(name) - 1;
      return `{${9 - i}}`;
    });
    return names.length && !names.some((_, i) => text.includes(`{${9 - i}}`)) ? { text: out, names } : { text, names: [] };
  }
  const showNames = (tr, names) => names.reduce((t, name, i) => t.replace(new RegExp(`\\{\\s*${9 - i}\\s*\\}`, 'g'), () => name), tr);
  // what the translator gets for an English string, and the string made of its answer (null: not usable)
  const outgoing = (key) => hideNames(has(WORDS.say, key) ? WORDS.say[key] : key).text;
  function incoming(key, tr, code) {
    if (typeof tr !== 'string') return null;
    const sent = hideNames(has(WORDS.say, key) ? WORDS.say[key] : key);
    let out = pick(sent.text, tr);
    if (!out) return null;
    out = showNames(out, sent.names);
    // a label starts with a capital like the English one
    if (/^\p{Lu}/u.test(key) && /^(?=\p{Ll})[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]/u.test(out) && !/^(i[A-Z]|yt-dlp|ffmpeg)/.test(out)) {
      const first = String.fromCodePoint(out.codePointAt(0));
      let up = first.toUpperCase();
      try { up = first.toLocaleUpperCase(code); } catch (e) {}
      out = up + out.slice(first.length);
    }
    return out;
  }
  // a text with every slot and number renumbered in the order they stand, to find it again on the page once the
  // slots are filled: '{1} of {0}' -> { form: '{0} of {1}', order: [1, 0] }
  function shape(s) {
    const order = [];
    const args = [];
    const form = s.replace(/\{(\d)\}|\d+(?:[.,:]\d+)*/g, (m, slot) => { args.push(m); return `{${order.push(slot === undefined ? null : +slot) - 1}}`; });
    return { form, order, args };
  }
  const UNIT = /^[\d\s.,:;/+\-–—×x%°]*(ms|s|sec|min|h|x|db|hz|khz|px|kb|mb|gb|kbps|bpm|fps|lufs)?[\d\s.,:;/+\-–—×x%°]*$/i;

  const normLang = (code) => (LANG_RE.test(String(code || '')) ? String(code) : 'en');
  const isRtl = (code) => RTL.has(String(code || '').split('-')[0]);
  // the key a string is cached under: HTML collapses whitespace anyway
  const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  // is this worth sending to the translator? (numbers, times, codes, links and names: no)
  function translatable(s) {
    if (typeof s !== 'string') return false;
    s = norm(s).replace(/\{\d\}/g, '0');
    if (s.length < 2 || s.length > MAX_LEN) return false;
    const letters = s.match(/\p{L}/gu);
    if (!letters || letters.length < 2) return false;
    if (UNIT.test(s)) return false;
    if (/^(https?:\/\/|www\.|mailto:)|:\/\/|^[\w.+-]+@[\w-]+\.[\w.]+$/i.test(s)) return false;
    if (/^v?\d+(\.\d+)+\S*$/i.test(s)) return false; // versions
    if (/^[A-Z0-9]{2,5}$/.test(s)) return false; // HQ, FLAC, AAC, EQ, LRC
    if (/^(ctrl|cmd|alt|shift|meta|⌘|⌥|⇧)\s*[+-]/i.test(s)) return false; // shortcuts
    if (/^[\w-]+\.(js|json|css|html|lrc|mp3|m4a|txt)$/i.test(s)) return false; // file names
    if (KEEP.has(s.toLowerCase())) return false;
    return true;
  }

  // page text with numbers in it ('12 tracks', '0 / 0 lines synced') is translated as '{0} tracks' and the numbers
  // put back: one entry for every count, and the numbers never leave the device
  function numbered(s) {
    if (/\{\d\}/.test(s)) return null;
    const args = [];
    const template = s.replace(/\d+(?:[.,:]\d+)*/g, (m) => (args.length < 10 ? `{${args.push(m) - 1}}` : m));
    return args.length ? { template, args } : null;
  }

  const slots = (s) => (String(s).match(/\{\d\}/g) || []).sort().join('');
  // a translation is used only when it is a real string that kept every {n} of the English one
  function pick(src, tr) {
    if (typeof tr !== 'string') return null;
    const out = norm(tr.replace(/\{\s*(\d)\s*\}/g, '{$1}'));
    if (!out || out.length > src.length * 4 + 60) return null;
    return slots(out) === slots(src) ? out : null;
  }
  // '{0} songs' + [12] -> '12 songs'; a missing argument leaves its slot empty
  const fill = (template, args) => String(template).replace(/\{(\d)\}/g, (_, i) => (args && args[i] != null ? String(args[i]) : ''));
  // keeps the spaces around a string the way the page had them
  function keepSpace(orig, tr) {
    const lead = /^\s*/.exec(orig)[0];
    const trail = orig.length > lead.length ? /\s*$/.exec(orig)[0] : '';
    return lead + tr + trail;
  }

  const core = { fixedFor, outgoing, incoming, shape, KEY, SNAP, RTL, normLang, isRtl, norm, translatable, pick, fill, keepSpace, numbered };
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (typeof document === 'undefined' || !root.localStorage) return;

  // ---------- in the app ----------
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  let lang = normLang(read(KEY) || read(LEGACY_KEY) || 'en');
  let dict = new Map(); // English (normalised) -> translation, for `lang`
  let raw = new Map(); // the server's answers, by what it was sent (outgoing())
  // every translation shown since the start, whatever the language -> its English: words of a language left behind
  // are found again and turned into the new one
  const seen = new Map();
  const english = new Set(); // Eclipse's English strings met so far
  const asked = new Set(); // asked for this language and session; a failure takes them out again
  const queue = new Set();
  let base = ''; // the local server, once app.js knows its port
  let flushTimer = null, busy = false, failUntil = 0;
  let observer = null;
  const settled = []; // resolve() of setLang/ready waiting for the queue to empty
  const statics = []; // { n: Text, src, cur }: the page as index.html had it
  const staticAttrs = []; // { el, a, src, cur }
  const nodeRec = new WeakMap(); // Text inside [data-i18n] -> { src, cur }
  const attrRec = new WeakMap(); // [data-i18n-attr] element -> { [attr]: { src, cur } }
  const liveRec = new WeakMap(); // element -> { ref, template, args, cur }: EclipseI18n.text / toasts
  const liveAttrs = new WeakMap();
  const liveAttrRefs = new Set();
  const liveRefs = new Set(); // WeakRef(element) of those, to go through on a switch
  const known = new Set(); // words code shows often that the page doesn't have (menus, messages): asked for up front
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE', 'KBD', 'TEMPLATE', 'svg', 'SVG', 'math', 'CANVAS', 'VIDEO', 'AUDIO']);
  const optedOut = (el) => el.hasAttribute('data-no-i18n') || el.getAttribute('translate') === 'no' || el.isContentEditable;

  function remember(key, tr) {
    const { form, order, args } = shape(tr);
    if (!order.length || order.includes(null)) { // "3 lần" is only the English of "3 times", not of "2 times"
      if (!seen.has(tr) || tr === key) seen.set(tr, { src: key, order: [] });
      if (order.every((slot) => slot === null)) return;
    }
    if (!seen.has(form) || tr === key) seen.set(form, { src: key, order, args });
  }
  function lookup(key) {
    english.add(key);
    const fixed = fixedFor(lang, key);
    if (fixed !== undefined) { remember(key, fixed); return fixed; }
    if (!translatable(key)) return undefined;
    const tr = dict.get(key);
    if (tr !== undefined) return tr;
    if (learn(key, raw.get(outgoing(key)))) return dict.get(key);
    want(key);
    return undefined;
  }
  // text found on the page: numbers in it become slots
  function render(src) {
    if (lang === 'en') return src;
    const key = norm(src);
    const n = fixedFor(lang, key) === undefined ? numbered(key) : null;
    const tr = n ? lookup(n.template) : lookup(key);
    return tr === undefined ? src : keepSpace(src, n ? fill(tr, n.args) : tr);
  }
  // a string from code
  function plain(s) {
    if (lang === 'en') { const key = norm(s); english.add(key); const n = numbered(key); if (n) english.add(n.template); return s; }
    return render(s);
  }
  const T = (s) => (typeof s === 'string' ? plain(s) : s);
  // a message that may be Eclipse's own (an error text) or somebody else's: only the first is translated
  const own = (s) => (typeof s === 'string' && WORDS.own.includes(norm(s)) ? Tm(norm(s)) : s);
  const Tf = (template, ...args) => fill(T(template), args.map((a) => (a == null ? a : String(own(a)))));
  // a message that remembers what it was made of: showToast and text() translate it when it is shown and again
  // when a missing translation comes in; as a string it is Tf's result
  const Tm = (template, ...args) => ({ i18n: String(template), args, toString() { return Tf(this.i18n, ...this.args); } });
  // for HTML built as a string: the translation is escaped, the {n} slots take HTML the caller built and escaped
  const escHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const Th = (template, ...argsHtml) => escHtml(T(String(template))).replace(/\{(\d)\}/g, (_, i) => (argsHtml[i] != null ? String(argsHtml[i]) : ''));

  // the first look at the page: index.html as it is, before app.js puts anything from the library in it.
  // Only noted here (a few ms); what is worth translating is worked out when there is something to translate.
  const BLANK = /^\s*$/;
  function capture() {
    if (!document.body) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 3) return BLANK.test(n.data) ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT;
        if ((SKIP.has(n.tagName) && n.tagName !== 'TEXTAREA') || optedOut(n)) return NodeFilter.FILTER_REJECT;
        if (n.hasAttribute('title') || n.hasAttribute('placeholder') || n.hasAttribute('aria-label')) {
          for (const a of ATTRS) {
            const v = n.getAttribute(a);
            if (v && !n.hasAttribute('data-i18n-attr')) staticAttrs.push({ el: n, a, src: v, cur: v });
          }
        }
        if (n.tagName === 'TEXTAREA') return NodeFilter.FILTER_REJECT; // its text is typed by someone
        // [data-i18n] elements look after their own text (also when app.js changes it)
        return n.hasAttribute('data-i18n') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      },
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) statics.push({ n, src: n.data, cur: n.data });
  }

  function applyStatics(visibleFirst) {
    // what is on screen goes into the first request, so a language switch shows there first
    let order = statics.keys();
    if (visibleFirst) { const vis = statics.map(visible); order = [...statics.keys()].sort((a, b) => vis[b] - vis[a]); }
    for (const i of order) {
      const r = statics[i];
      if (!r) continue;
      if (r.n.data !== r.cur) { statics[i] = null; continue; } // app.js took this one over
      const v = render(r.src);
      if (v !== r.cur) { r.n.data = v; r.cur = v; mark(r.n.parentElement); }
    }
    for (let i = 0; i < staticAttrs.length; i++) {
      const r = staticAttrs[i];
      if (!r) continue;
      if (r.el.getAttribute(r.a) !== r.cur) { staticAttrs[i] = null; continue; }
      const v = render(r.src);
      if (v !== r.cur) { r.el.setAttribute(r.a, v); r.cur = v; }
    }
  }
  function visible(r) {
    const el = r && r.n.parentElement;
    if (!el) return 0;
    try { return el.checkVisibility ? (el.checkVisibility() ? 1 : 0) : (el.offsetParent ? 1 : 0); } catch (e) { return 0; }
  }
  // right to left: the element's text runs that way, the layout around it stays
  function mark(el) { if (el && isRtl(lang) && !el.hasAttribute('data-i18n-bidi')) el.setAttribute('data-i18n-bidi', ''); }

  // the English of a text that is English, or a translation (of any language shown before) code put in itself
  function englishOf(text) {
    const key = norm(text);
    if (english.has(key)) return text;
    const n = numbered(key);
    if (n && english.has(n.template)) return text;
    const { form, args } = shape(key);
    const hit = seen.get(key) || seen.get(form);
    if (!hit || hit.order.some((slot, i) => slot === null && hit.args[i] !== args[i])) return undefined;
    const mine = [];
    hit.order.forEach((slot, i) => { if (slot !== null) mine[slot] = args[i]; });
    return keepSpace(text, fill(hit.src, mine));
  }
  function sourceOf(text, rec) {
    if (rec && text === rec.cur) return rec.src;
    const en = englishOf(text);
    return en === undefined ? text : en;
  }

  // On a switch: labels code filled in without telling (a picked option copied into its button, a menu built once).
  // Only inside Eclipse's own controls, never where a song, an artist or a playlist is written.
  const CONTROLS = '#view-settings, .modal, .modal-backdrop, [role="dialog"], [role="menu"], .m3-dropdown, .m3-dropdown-menu, button, label, nav';
  const CONTENT = '[data-no-i18n], [translate="no"], [class*="track-"], [class*="artist"], [class*="album"], [class*="playlist-"], [class*="lyric-line"], [class*="song"], [id*="track"], [contenteditable="true"]';
  function adopt() {
    if (!document.body) return;
    const mine = new Set(statics.filter(Boolean).filter((r) => r.n.data === r.cur).map((r) => r.n));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 3) return BLANK.test(n.data) || mine.has(n) ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT;
        if (SKIP.has(n.tagName) || optedOut(n)) return NodeFilter.FILTER_REJECT;
        const live = liveRec.get(n);
        return n.hasAttribute('data-i18n') || (live && live.cur === n.textContent) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      },
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const src = englishOf(n.data);
      if (src === undefined || !n.parentElement.closest(CONTROLS) || n.parentElement.closest(CONTENT)) continue;
      statics.push({ n, src, cur: n.data });
    }
    const taken = new Map();
    for (const r of staticAttrs) if (r && r.el.getAttribute(r.a) === r.cur) taken.set(r.el, `${taken.get(r.el) || ''} ${r.a}`);
    for (const el of document.body.querySelectorAll('[title], [placeholder], [aria-label]')) {
      if (el.hasAttribute('data-i18n-attr') || SKIP.has(el.tagName) || el.closest('[data-no-i18n]')) continue;
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (!v || (taken.get(el) || '').includes(a) || ((liveAttrs.get(el) || {}).of || {})[a]) continue;
        const src = englishOf(v);
        if (src !== undefined) staticAttrs.push({ el, a, src, cur: v });
      }
    }
  }
  function doText(n) {
    if (!n.data.trim()) return;
    const rec = nodeRec.get(n);
    const src = sourceOf(n.data, rec);
    const v = render(src);
    if (v !== n.data) { n.data = v; mark(n.parentElement); }
    nodeRec.set(n, { src, cur: v });
  }
  function doAttrs(el) {
    const names = (el.getAttribute('data-i18n-attr') || 'title').split(/[\s,]+/).filter(Boolean);
    let recs = attrRec.get(el);
    if (!recs) attrRec.set(el, (recs = {}));
    for (const a of names) {
      const cur = el.getAttribute(a);
      if (!cur) continue;
      const src = sourceOf(cur, recs[a]);
      const v = render(src);
      if (v !== cur) el.setAttribute(a, v);
      recs[a] = { src, cur: v };
    }
  }
  function doEl(el) {
    if (el.hasAttribute('data-i18n')) for (const n of el.childNodes) if (n.nodeType === 3) doText(n);
    if (el.hasAttribute('data-i18n-attr')) doAttrs(el);
  }
  const doAll = (rootEl) => { if (rootEl && rootEl.querySelectorAll) for (const el of rootEl.querySelectorAll('[data-i18n],[data-i18n-attr]')) doEl(el); };

  // text set from code with text(): kept translated, also after a language switch
  function text(el, template, ...args) {
    if (!el) return;
    if (template && typeof template === 'object' && template.i18n) { args = template.args || []; template = template.i18n; }
    const v = Tf(String(template), ...args);
    el.textContent = v;
    if (lang !== 'en') mark(el);
    if (typeof WeakRef !== 'function') return;
    let rec = liveRec.get(el);
    if (!rec) liveRec.set(el, (rec = { ref: new WeakRef(el) }));
    Object.assign(rec, { template: String(template), args, cur: v });
    liveRefs.add(rec.ref);
  }
  // a text that may be Eclipse's own (Tm(), a known error) or somebody else's (a server's answer, a name)
  function message(el, s) {
    if (!el) return;
    const m = own(s);
    if (m && m.i18n) text(el, m); else el.textContent = m == null ? '' : String(m);
  }
  // the same for an attribute (title, placeholder, aria-label)
  function attr(el, name, template, ...args) {
    if (!el) return;
    const v = Tf(String(template), ...args);
    el.setAttribute(name, v);
    if (typeof WeakRef !== 'function') return;
    let rec = liveAttrs.get(el);
    if (!rec) liveAttrs.set(el, (rec = { ref: new WeakRef(el), of: {} }));
    rec.of[name] = { template: String(template), args, cur: v };
    liveAttrRefs.add(rec.ref);
  }
  function applyLiveAttrs() {
    for (const ref of liveAttrRefs) {
      const el = ref.deref();
      const rec = el && liveAttrs.get(el);
      if (!rec || !el.isConnected) { liveAttrRefs.delete(ref); continue; }
      for (const [name, r] of Object.entries(rec.of)) {
        if (el.getAttribute(name) !== r.cur) { delete rec.of[name]; continue; }
        const v = Tf(r.template, ...r.args);
        if (v !== r.cur) { el.setAttribute(name, v); r.cur = v; }
      }
    }
  }
  function applyLive() {
    applyLiveAttrs();
    for (const ref of liveRefs) {
      const el = ref.deref();
      const rec = el && liveRec.get(el);
      // gone, or app.js wrote something else there since
      if (!rec || !el.isConnected || el.textContent !== rec.cur) { liveRefs.delete(ref); continue; }
      const v = Tf(rec.template, ...rec.args);
      if (v !== rec.cur) { el.textContent = v; rec.cur = v; mark(el); }
    }
  }

  function refresh(visibleFirst) {
    applyStatics(visibleFirst);
    doAll(document.body);
    applyLive();
    try { root.dispatchEvent(new CustomEvent('eclipse:i18n', { detail: { lang } })); } catch (e) {}
  }

  // ---------- watching the page (other languages only) ----------
  function onMutations(list) {
    for (const m of list) {
      const tg = m.target;
      if (m.type === 'characterData') { const p = tg.parentElement; if (p && p.hasAttribute('data-i18n')) doText(tg); continue; }
      if (m.type === 'attributes') { if (tg.hasAttribute('data-i18n-attr')) doAttrs(tg); continue; }
      if (tg.nodeType === 1 && tg.hasAttribute('data-i18n')) doEl(tg);
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.hasAttribute('data-i18n') || n.hasAttribute('data-i18n-attr')) doEl(n);
        if (n.firstElementChild) doAll(n);
      }
    }
  }
  function watch(on) {
    if (on && !observer && typeof MutationObserver === 'function' && document.body) {
      observer = new MutationObserver(onMutations);
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    } else if (!on && observer) { observer.disconnect(); observer = null; }
  }

  // ---------- asking the server ----------
  function want(key) {
    if (asked.has(key) || queue.has(key)) return;
    queue.add(key);
    schedule(40);
  }
  function schedule(ms) {
    if (flushTimer || busy || !base) return;
    flushTimer = setTimeout(flush, Math.max(ms, failUntil - Date.now()));
  }
  function settle() {
    if ((queue.size || busy) && base && Date.now() >= failUntil) return;
    while (settled.length) settled.shift()();
  }
  function learn(key, answer) {
    const ok = incoming(key, answer, lang);
    if (!ok) return false;
    dict.set(key, ok);
    remember(key, ok);
    return true;
  }
  async function flush() {
    flushTimer = null;
    if (!base || lang === 'en' || !queue.size) return settle();
    if (Date.now() < failUntil) { schedule(0); return settle(); }
    busy = true;
    const forLang = lang;
    const texts = [...queue].slice(0, 250);
    texts.forEach((s) => { queue.delete(s); asked.add(s); });
    let got = 0, failed = false;
    try {
      const res = await fetch(`${base}/api/i18n-batch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target: forLang, texts: texts.map(outgoing) }) });
      const data = await res.json();
      if (!data || !data.success || !Array.isArray(data.translations)) throw new Error((data && data.error) || `HTTP ${res.status}`);
      if (forLang === lang) {
        failed = data.complete === false;
        // not answered: asked again later; answered with nothing usable: not again this session
        texts.forEach((s, i) => { if (learn(s, data.translations[i])) got++; else if (failed && data.translations[i] == null) asked.delete(s); });
      }
    } catch (e) {
      failed = true;
      if (forLang === lang) texts.forEach((s) => asked.delete(s));
      console.warn('[i18n]', e && e.message ? e.message : e);
    }
    busy = false;
    if (forLang !== lang) { schedule(0); return settle(); } // switched meanwhile: the server kept them anyway
    // the service did not answer: English for now, again in a minute (or when the network is back)
    if (failed) failUntil = Date.now() + 60000;
    if (got) { refresh(false); saveSnapSoon(); }
    if (failed) { while (settled.length) settled.shift()(); }
    if (queue.size) schedule(0);
    settle();
  }

  // everything this device translated before, in one go: the server's copy of the disk cache
  async function loadAll(forLang) {
    if (!base) return;
    try {
      const res = await fetch(`${base}/api/i18n-batch?target=${encodeURIComponent(forLang)}`);
      const data = await res.json();
      if (forLang !== lang || !data || !data.success || !data.translations || typeof data.translations !== 'object') return;
      raw = new Map(Object.entries(data.translations));
    } catch (e) {}
  }

  let snapTimer = null;
  function saveSnapSoon() {
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => {
      if (lang === 'en' || !dict.size) return;
      try {
        const s = JSON.stringify({ v: 2, lang, dict: Object.fromEntries(dict) });
        // a rebuildable copy: never worth crowding out the library (app.js drops it first when storage is full)
        if (s.length < 600000) localStorage.setItem(SNAP, s);
      } catch (e) {}
    }, 1500);
  }
  function loadSnap() {
    try {
      const s = JSON.parse(read(SNAP) || 'null');
      // v: copies from before the names and short words were looked after are not used
      if (!s || s.v !== 2 || s.lang !== lang || !s.dict || typeof s.dict !== 'object') return;
      for (const [src, tr] of Object.entries(s.dict)) if (typeof tr === 'string') { dict.set(src, tr); remember(src, tr); }
    } catch (e) {}
  }

  function setRootAttrs() {
    const html = document.documentElement;
    html.lang = lang;
    html.classList.toggle('ui-rtl', isRtl(lang));
  }

  // ---------- switching ----------
  // resolves once what was missing has come in, or the service gave up for now
  async function setLang(code) {
    code = normLang(code);
    try { localStorage.setItem(KEY, code); localStorage.setItem(LEGACY_KEY, code); } catch (e) {}
    if (code === lang && (code === 'en' || dict.size)) return true;
    adopt(); // while the page still has the words of the language it leaves
    lang = code;
    dict = new Map(); raw = new Map(); asked.clear(); queue.clear(); failUntil = 0;
    clearTimeout(flushTimer); flushTimer = null;
    setRootAttrs();
    if (lang === 'en') { watch(false); refresh(false); return true; }
    loadSnap();
    await loadAll(lang);
    if (lang !== code) return false;
    const done = new Promise((resolve) => settled.push(resolve));
    refresh(true);
    saveSnapSoon();
    for (const k of known) lookup(norm(k));
    watch(true);
    schedule(0);
    settle();
    await done;
    return failUntil === 0;
  }

  // app.js tells where the server is (its port is known only after startup); until then nothing is asked
  async function connect(url) {
    if (!url || base) return;
    base = String(url).replace(/\/+$/, '');
    if (lang === 'en') return;
    await loadAll(lang);
    if ([...queue].some((k) => raw.has(outgoing(k)))) { refresh(false); saveSnapSoon(); }
    for (const k of known) if (!dict.has(norm(k))) lookup(norm(k));
    // what the first pass found missing, minus what the server had
    for (const s of [...queue]) if (dict.has(s)) queue.delete(s);
    if (queue.size) schedule(0);
  }

  // a toast can wait a moment for its words instead of showing English
  function ready(template, ms = 700) {
    if (lang === 'en' || !base || Date.now() < failUntil) return Promise.resolve();
    if (plain(template) !== template || !queue.size) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      settled.push(() => { clearTimeout(timer); resolve(); });
    });
  }

  if (root.addEventListener) root.addEventListener('online', () => { if (failUntil) { failUntil = 0; asked.clear(); refresh(false); } });

  // ---------- start: before app.js, so the first paint is already in the right language ----------
  setRootAttrs();
  capture();
  if (lang !== 'en') {
    loadSnap();
    refresh(false);
    watch(true);
  }

  // the getter is defined, not copied: Object.assign would read it once and freeze the language at startup, so
  // the language picker thought English was still on and ignored picking it again (#20)
  root.EclipseI18n = Object.defineProperty(Object.assign({}, core, {
    T, Tf, Tm, Th, own, message, englishOf, text, attr, setLang, connect, ready,
    known: (list) => { for (const k of list || []) if (typeof k === 'string') known.add(k); },
    refresh: () => refresh(false),
    // the page's own words as index.html has them (what a switch asks for), for checking what is sent
    strings: () => [...new Set(statics.filter(Boolean).map((r) => norm(r.src)).concat(staticAttrs.filter(Boolean).map((r) => norm(r.src)))
      .map((s) => { const n = numbered(s); return n ? n.template : s; }))].filter(translatable),
  }), 'lang', { get: () => lang, enumerable: true });
})(typeof window !== 'undefined' ? window : globalThis);
