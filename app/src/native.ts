import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

export const isAndroidApp = Capacitor.isNativePlatform();

/** In the Android app this opens a Chrome tab, since Google refuses to sign in inside a WebView. */
export function openExternalPage(url: string): void {
  if (isAndroidApp) void Browser.open({ url });
  else window.location.assign(url);
}
