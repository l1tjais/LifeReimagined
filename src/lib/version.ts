export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.2.11';

// Bump this integer only when adding/changing native Android plugins or manifest permissions.
export const NATIVE_SCHEMA = 5;

export const GITHUB_REPO = 'l1tjais/LifeReimagined';
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
