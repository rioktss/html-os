
let phNum='';
const phKeysData=[['1',''],['2','ABC'],['3','DEF'],['4','GHI'],['5','JKL'],['6','MNO'],['7','PQRS'],['8','TUV'],['9','WXYZ'],['*',''],['0','+'],['#','']];
const phKk=document.getElementById('ph-keys');
phKeysData.forEach((k,idx)=>{
  let b=document.createElement('button');b.className='ph-key';
  b.style.setProperty('--i',idx);
  b.innerHTML=`<span class="ph-num">${k[0]}</span><span class="ph-sub">${k[1]||'&nbsp;'}</span>`;
  b.onclick=()=>phPress(k[0]);phKk.appendChild(b);
});
const phContacts=[
{n:'Rio Pratama',p:'081234567890',c:'rgb(168,199,250)'},
{n:'Mama',p:'081298765432',c:'rgb(255,138,128)'},
{n:'Budi Santoso',p:'085712345678',c:'rgb(125,219,138)'},
{n:'Sinta Dewi',p:'082112233445',c:'rgb(232,168,240)'},
{n:'Kantor',p:'0221234567',c:'rgb(138,208,240)'},
{n:'Ayah',p:'081322334455',c:'rgb(240,200,136)'},
];
function phPress(d){
  if(phNum.length>18)return;
  phNum+=d;phUpd();
  const el=document.getElementById('ph-display');
  if(el&&el.animate)el.animate([{transform:'scale(.96)'},{transform:'scale(1)'}],{duration:220,easing:'cubic-bezier(.34,1.56,.64,1)'});
}
function phBackspace(){phNum=phNum.slice(0,-1);phUpd();}
function phClearAll(){phNum='';phUpd();}
function phUpd(){
  document.getElementById('ph-display').textContent=phNum;
  let sub=document.getElementById('ph-display-sub');
  let f=phContacts.find(c=>c.p.startsWith(phNum)&&phNum.length>=3);
  if(f){sub.textContent=f.n;sub.classList.add('show')}else{sub.classList.remove('show')}
  document.getElementById('ph-del').style.visibility=phNum.length?'visible':'hidden';
  if(navigator.vibrate)navigator.vibrate(8);
}
function phGo(id,btn,t){document.querySelectorAll('.ph-page').forEach(p=>p.classList.remove('active'));document.getElementById(id).classList.add('active');document.querySelectorAll('.ph-nav button').forEach(b=>b.classList.remove('active'));btn.classList.add('active');document.getElementById('ph-htitle').textContent=t;}
function phRenderContacts(filter=''){
  let w=document.getElementById('ph-contacts');w.innerHTML='';
  phContacts.filter(c=>c.n.toLowerCase().includes(filter.toLowerCase())||c.p.includes(filter)).forEach((c,idx)=>{
    let d=document.createElement('div');d.className='ph-contact';d.style.animationDelay=(idx*0.05)+'s';
    d.innerHTML=`<div class="ph-avatar" style="background:${c.c}33;color:${c.c}">${c.n[0]}</div><div class="ph-c-info"><div class="ph-c-name">${c.n}</div><div class="ph-c-sub">${c.p}</div></div><div class="ph-c-act"><span class="material-icons" onclick="event.stopPropagation();phCallTo('${c.n}','${c.p}','${c.c}')">videocam</span><span class="material-icons" onclick="event.stopPropagation();phCallTo('${c.n}','${c.p}','${c.c}')">call</span></div>`;
    d.onclick=()=>phCallTo(c.n,c.p,c.c);w.appendChild(d);
  });
}
function phRenderRecents(){
  let data=[{n:'Mama',t:'10 mnt lalu • Masuk',i:'call_received',c:'rgb(76,175,80)'},{n:'081234567890',t:'1 jam lalu • Keluar',i:'call_made',c:'rgb(138,145,143)'},{n:'Budi Santoso',t:'Kemarin • Tak terjawab',i:'call_missed',c:'rgb(229,57,53)'}];
  document.getElementById('ph-recents').innerHTML=data.map((c,i)=>`<div class="ph-contact" style="animation-delay:${i*0.07}s"><div class="ph-avatar" style="background:rgb(30,32,35);color:${c.c}"><span class="material-icons">${c.i}</span></div><div class="ph-c-info"><div class="ph-c-name">${c.n}</div><div class="ph-c-sub">${c.t}</div></div><div class="ph-c-act"><span class="material-icons">call</span></div></div>`).join('');
}
function phFilterC(v){phRenderContacts(v);}
function phCallTo(name,phone,color){document.getElementById('ph-cs-name').textContent=name;let av=document.getElementById('ph-cs-avatar');av.textContent=name[0].toUpperCase();av.style.background=color;av.style.color='rgb(0,0,0)';phShowCall();}
function phStartCall(){if(!phNum)return;let sub=document.getElementById('ph-display-sub');let name=sub.classList.contains('show')?sub.textContent:phNum;document.getElementById('ph-cs-name').textContent=name;document.getElementById('ph-cs-avatar').textContent=(name[0]||'#').toUpperCase();document.getElementById('ph-cs-avatar').style.background='rgb(168,199,250)';phShowCall();}
let phCallTimer=null,phSec=0;
function phShowCall(){const el=document.getElementById('ph-call-screen');el.classList.remove('closing');el.classList.add('show');document.getElementById('ph-cs-status').textContent='Memanggil...';phSec=0;clearInterval(phCallTimer);setTimeout(()=>{if(!el.classList.contains('show'))return;phCallTimer=setInterval(()=>{phSec++;let m=String(Math.floor(phSec/60)).padStart(2,'0'),s=String(phSec%60).padStart(2,'0');document.getElementById('ph-cs-status').textContent=m+':'+s;},1000);},1800);}
function phEndCall(){const el=document.getElementById('ph-call-screen');if(!el.classList.contains('show'))return;el.classList.remove('show');el.classList.add('closing');setTimeout(()=>el.classList.remove('closing'),560);clearInterval(phCallTimer);}
document.querySelectorAll('.ph-action').forEach(a=>a.onclick=()=>{a.style.background=a.style.background=='rgb(168, 199, 250)'?'':'rgb(168,199,250)';a.style.color=a.style.color=='rgb(6, 46, 111)'?'':'rgb(6,46,111)';});
phUpd();phRenderContacts();phRenderRecents();