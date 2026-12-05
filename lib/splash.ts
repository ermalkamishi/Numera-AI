// Shared by the root layout (server) and components/SplashIntro.tsx (client).
export const SPLASH_STORAGE_KEY = "numera-intro-seen";

/**
 * Runs inline in <head> before the page is painted and decides whether the intro plays, so the app
 * never flashes before the splash and refreshes don't replay it. Plays once per browser tab session;
 * `?intro` in the URL forces a replay.
 */
export const splashBootScript = `try{var q=new URLSearchParams(location.search);if(q.has('intro')||!sessionStorage.getItem('${SPLASH_STORAGE_KEY}')){document.documentElement.setAttribute('data-intro','');sessionStorage.setItem('${SPLASH_STORAGE_KEY}','1')}}catch(e){}`;
