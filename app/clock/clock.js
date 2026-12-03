const dlg=document.getElementById('dlg');
let cur='p-clock';
let navTimer=null;
function navTo(id,title,btn){
if(id===cur) return;
const prev=document.getElementById(cur);
const next=document.getElementById(id);
const titleEl=document.getElementById('title');
cur=id;
prev.classList.remove('active');
prev.classList.add('clk-exit-left');
clearTimeout(prev._exitT);
prev._exitT=setTimeout(()=>prev.classList.remove('clk-exit-left'),460);
next.classList.remove('clk-exit-left');
next.classList.add('active');
document.querySelectorAll('.clk-nav button').forEach(b=>b.classList.remove('active'));
btn.classList.add('active');
if(titleEl){
titleEl.style.opacity='0';
titleEl.style.transform='translateY(-6px)';
clearTimeout(navTimer);
navTimer=setTimeout(()=>{titleEl.textContent=title;titleEl.style.opacity='1';titleEl.style.transform='translateY(0)'},120);
}
}
function tickClock(){
let d=new Date();
document.getElementById('clock').textContent=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')+':'+String(d.getSeconds()).padStart(2,'0');
document.getElementById('date').textContent=d.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long'});
let s=d.getSeconds()*6, m=d.getMinutes()*6 + d.getSeconds()*0.1, h=(d.getHours()%12)*30 + d.getMinutes()*0.5;
document.getElementById('h-s').style.transform=`rotate(${s}deg)`;
document.getElementById('h-m').style.transform=`rotate(${m}deg)`;
document.getElementById('h-h').style.transform=`rotate(${h}deg)`;
}
setInterval(tickClock,1000);tickClock();
let alarms=[{t:'07:00',l:'Bangun pagi',on:true},{t:'12:30',l:'Makan siang',on:false},{t:'21:00',l:'Tidur',on:true}];
function renderAlarms(){let w=document.getElementById('alarms');w.innerHTML='';alarms.forEach((a,i)=>{let d=document.createElement('div');d.className='clk-alarm-item';d.style.animationDelay=(i*0.08)+'s';d.innerHTML=`<div><div class="clk-alarm-time">${a.t}</div><div style="color:#8a918f;font-size:13px;margin-top:4px">${a.l}</div></div><div class="clk-switch ${a.on?'on':''}" onclick="alarms[${i}].on=!alarms[${i}].on;renderAlarms()"></div>`;w.appendChild(d);});}
function addAlarm(){alarms.push({t:document.getElementById('a-time').value,l:document.getElementById('a-label').value||'Alarm',on:true});renderAlarms();dlg.close();}
renderAlarms();
let tTotal=300,tSec=300,tInt=null;
function setTimer(s){tTotal=s;tSec=s;updT();}
function updT(){let m=Math.floor(tSec/60),s=tSec%60;document.getElementById('t-display').textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');let off=691-(tSec/tTotal)*691;document.getElementById('ring-fg').style.strokeDashoffset=off;}
function toggleTimer(){let b=document.getElementById('t-start');if(tInt){clearInterval(tInt);tInt=null;b.textContent='Mulai';}else{b.textContent='Jeda';tInt=setInterval(()=>{if(tSec>0){tSec--;updT();}else{clearInterval(tInt);tInt=null;b.textContent='Mulai';}},1000);}}
function resetTimer(){clearInterval(tInt);tInt=null;tSec=tTotal;updT();document.getElementById('t-start').textContent='Mulai';}
updT();
let swMs=0,swInt=null,lapN=1;
function toggleSW(){let b=document.getElementById('s-start');if(swInt){clearInterval(swInt);swInt=null;b.textContent='Mulai';b.classList.add('clk-primary');}else{b.textContent='Jeda';b.classList.remove('clk-primary');let last=Date.now();swInt=setInterval(()=>{let n=Date.now();swMs+=n-last;last=n;let m=Math.floor(swMs/60000),s=Math.floor(swMs/1000)%60,ms=Math.floor(swMs%1000/10);document.getElementById('s-display').textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+String(ms).padStart(2,'0');},33);}}
function lap(){if(!swInt)return;let d=document.createElement('div');d.className='clk-lap';d.innerHTML=`<span>Putaran ${lapN++}</span><span>${document.getElementById('s-display').textContent}</span>`;document.getElementById('laps').prepend(d);}