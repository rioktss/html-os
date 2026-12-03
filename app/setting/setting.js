function openPage(id){
  const el = document.getElementById(id);
  el.classList.remove('closing');
  // force reflow biar animasi jalan
  void el.offsetWidth;
  el.classList.add('active');
}
function closePage(id){
  const el = document.getElementById(id);
  el.classList.remove('active');
  el.classList.add('closing');
  setTimeout(()=> el.classList.remove('closing'), 460);
}

document.getElementById('search').addEventListener('input',e=>{
  let q=e.target.value.toLowerCase();
  document.querySelectorAll('#main-list .set-item').forEach(i=>{
    i.style.display=i.innerText.toLowerCase().includes(q)?'flex':'none';
  });
});