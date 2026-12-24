// Injects the no-flash theme script as the very first thing in <head>.
// Single source of truth for both apps. Keep STORAGE KEY in sync with src/theme/theme.ts.
const BOOT = `(function(){try{var p=localStorage.getItem('ks-pref');if(p!=='light'&&p!=='dark')p='system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);var e=document.documentElement;e.dataset.theme=d?'dark':'light';e.dataset.pref=p}catch(_){}})();`;

export default function themeBoot() {
  return {
    name: 'ks-theme-boot',
    transformIndexHtml() {
      return [{ tag: 'script', children: BOOT, injectTo: 'head-prepend' }];
    },
  };
}
