// iPhones have no equalizer or effects (Web Audio stops in the background there): mobile.css hides their tabs by this
// class. Android plays them through audio/phone-audio.js. Android's own equalizer is not used: a WebView doesn't tell
// its audio session, and session 0 would change the sound of every app on the phone.
module.exports = function iosAudioEffects() {
  if (window.Capacitor?.getPlatform?.() === 'ios') document.documentElement.classList.add('is-ios');
};
