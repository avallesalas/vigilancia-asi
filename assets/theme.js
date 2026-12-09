// Tema claro/oscuro: sigue al sistema y recuerda la elección manual.
(function(){
  var KEY='mapa-tema', root=document.documentElement;
  try{var saved=localStorage.getItem(KEY); if(saved==='light'||saved==='dark') root.setAttribute('data-theme',saved);}catch(e){}
  function current(){
    var t=root.getAttribute('data-theme');
    if(t) return t;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark':'light';
  }
  document.addEventListener('DOMContentLoaded',function(){
    var b=document.createElement('button'); b.className='theme-toggle'; b.type='button';
    function paint(){ b.textContent = current()==='dark' ? 'Modo claro' : 'Modo oscuro'; }
    b.addEventListener('click',function(){
      var n=current()==='dark'?'light':'dark'; root.setAttribute('data-theme',n);
      try{localStorage.setItem(KEY,n);}catch(e){} paint();
    });
    paint(); document.body.appendChild(b);
  });
})();
