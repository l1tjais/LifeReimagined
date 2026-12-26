// Which phone apps are feeds (social media, short videos) or web browsers.
// Kept here rather than in the Android code, so the list can grow with an
// ordinary app update instead of a new install.
import type { PauseApp } from '../../types';

const FEEDS = new Set([
  'com.instagram.android', 'com.instagram.barcelona', 'com.zhiliaoapp.musically', 'com.ss.android.ugc.trill',
  'com.ss.android.ugc.aweme', 'com.facebook.katana', 'com.facebook.lite', 'com.twitter.android',
  'com.reddit.frontpage', 'com.snapchat.android', 'com.pinterest', 'com.google.android.youtube',
  'tv.twitch.android.app', 'com.tumblr', 'com.bereal.ft', 'org.joinmastodon.android', 'xyz.blueskyweb.app',
  'com.vkontakte.android', 'com.linkedin.android', 'com.discord', 'com.kick.mobile', 'com.lemon.lvoverseas',
  'com.google.android.apps.youtube.creator', 'app.revanced.android.youtube', 'com.netflix.mediaclient',
]);

const BROWSERS = new Set([
  'com.android.chrome', 'com.chrome.beta', 'com.chrome.dev', 'org.mozilla.firefox', 'org.mozilla.firefox_beta',
  'org.mozilla.focus', 'com.sec.android.app.sbrowser', 'com.brave.browser', 'com.opera.browser',
  'com.opera.mini.native', 'com.opera.gx', 'com.microsoft.emmx', 'com.duckduckgo.mobile.android',
  'com.vivaldi.browser', 'com.kiwibrowser.browser', 'com.UCMobile.intl', 'com.mi.globalbrowser',
  'com.huawei.browser', 'com.heytap.browser', 'com.google.android.googlequicksearchbox', 'app.vanadium.browser',
]);

export type AppKind = 'game' | 'feed' | 'browser' | 'other';

export function appKind(app: { pkg: string; game?: boolean }): AppKind {
  if (app.game) return 'game';
  if (FEEDS.has(app.pkg)) return 'feed';
  if (BROWSERS.has(app.pkg)) return 'browser';
  return 'other';
}

/** True for social media, video and browser apps: the pause then says "The feed can wait." */
export function isFeedLike(app: Pick<PauseApp, 'pkg' | 'game'> | undefined): boolean {
  if (!app) return false;
  const k = appKind(app);
  return k === 'feed' || k === 'browser';
}

const ORDER: Record<AppKind, number> = { game: 0, feed: 1, browser: 2, other: 3 };
export const kindOrder = (k: AppKind) => ORDER[k];
export const KIND_LABEL: Record<AppKind, string | null> = { game: 'Game', feed: 'Social or video', browser: 'Browser, covers every website', other: null };
