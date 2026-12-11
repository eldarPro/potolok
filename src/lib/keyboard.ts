import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';

// Publishes how much of the screen bottom the on-screen keyboard covers as the CSS variable
// --kb-height on <html>. Bottom sheets and popups lift themselves by it (see theme/global.css),
// so their buttons stay above the keyboard.
//
// Only the part the WebView did NOT already shrink by is counted: if the OS resizes the
// WebView (iOS «native» resize, Android adjustResize) the variable stays ~0 and nothing
// is shifted twice.

const setKb = (px: number) =>
  document.documentElement.style.setProperty('--kb-height', `${Math.max(0, Math.round(px))}px`);

export function initKeyboardInset() {
  setKb(0);

  if (Capacitor.isNativePlatform()) {
    // WebView height with the keyboard hidden. The tallest height seen at this width: on Android
    // the WebView may shrink BEFORE keyboardWillShow arrives, so the height at that moment is
    // already the shrunk one — taking it as the base would lift sheets twice.
    let baseWidth = window.innerWidth;
    let baseHeight = window.innerHeight;
    let kbHeight = 0;
    const track = () => {
      if (window.innerWidth !== baseWidth) { baseWidth = window.innerWidth; baseHeight = window.innerHeight; }
      else if (!kbHeight) baseHeight = Math.max(baseHeight, window.innerHeight);
    };
    const update = () => setKb(kbHeight ? kbHeight - (baseHeight - window.innerHeight) : 0);

    Keyboard.addListener('keyboardWillShow', info => { kbHeight = info.keyboardHeight; update(); });
    Keyboard.addListener('keyboardDidShow', info => { kbHeight = info.keyboardHeight; update(); });
    Keyboard.addListener('keyboardWillHide', () => { kbHeight = 0; update(); });
    Keyboard.addListener('keyboardDidHide', () => {
      kbHeight = 0;
      // the keyboard is gone: the current height is the real one (e.g. after a system bar change)
      if (window.innerWidth === baseWidth) baseHeight = window.innerHeight;
      update();
    });
    // the WebView may get resized after keyboardWillShow — recompute the remaining overlap
    window.addEventListener('resize', () => { track(); update(); });
    return;
  }

  // Mobile browser: the visual viewport shrinks while the layout viewport stays put
  const vv = window.visualViewport;
  if (!vv) return;
  const update = () => setKb(window.innerHeight - vv.height - vv.offsetTop);
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
}
