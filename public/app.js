(() => {
  const key='ncit-portal-theme';
  const stored=localStorage.getItem(key);
  const prefersDark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme=stored||(prefersDark?'dark':'light');
  function setTheme(theme){document.documentElement.dataset.theme=theme;localStorage.setItem(key,theme);window.dispatchEvent(new Event('themechange'));document.dispatchEvent(new Event('ncit-theme-changed'));}
  document.querySelectorAll('[data-theme-toggle]').forEach(btn=>btn.addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark')));
  const menu=document.getElementById('menuToggle'),sidebar=document.getElementById('sidebar'),scrim=document.getElementById('mobileScrim');
  function closeMenu(){sidebar?.classList.remove('open');scrim?.classList.remove('visible');}
  menu?.addEventListener('click',()=>{sidebar?.classList.toggle('open');scrim?.classList.toggle('visible');});scrim?.addEventListener('click',closeMenu);
})();
