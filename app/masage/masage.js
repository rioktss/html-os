const msg_chats=[
{id:1,name:'Mama',color:'#ff9e99',time:'09:16',unread:2,msgs:[{t:'Nak udah makan?',me:false,ti:'09:12'},{t:'Udah ma',me:true,ti:'09:15'}]},
{id:2,name:'Rio Pratama',color:'#a8c7fa',time:'08:32',unread:0,msgs:[{t:'Besok futsal jam 4',me:false,ti:'08:30'}]},
{id:3,name:'Tim Kantor',color:'#8ce99a',time:'Kemarin',unread:1,msgs:[{t:'Deploy jam 2 ya',me:false,ti:'Kemarin'}]},
{id:4,name:'Sinta Dewi',color:'#e599f7',time:'Kemarin',unread:0,msgs:[{t:'Makasih ya!',me:false,ti:'Kemarin'}]},
];
let msg_cur=null;
function renderList(f=''){
  const w=document.getElementById('msg-convList');w.innerHTML='';
  msg_chats.filter(c=>c.name.toLowerCase().includes(f.toLowerCase())).forEach(c=>{
    const last=c.msgs[c.msgs.length-1];
    const el=document.createElement('div');el.className='msg-conv';
    el.innerHTML='<div class="msg-avatar" style="background:'+c.color+'22;color:'+c.color+'">'+c.name[0]+'</div><div class="msg-c-main"><div class="msg-c-top"><div class="msg-c-name">'+c.name+'</div><div class="msg-c-right"><span class="msg-c-time">'+c.time+'</span>'+(c.unread?'<span class="msg-badge">'+c.unread+'</span>':'')+'</div></div><div class="msg-c-msg '+(c.unread?'unread':'')+'">'+last.t+'</div></div>';
    el.onclick=()=>openChat(c.id);w.appendChild(el);
  });
}
function openChat(id){
  msg_cur=msg_chats.find(c=>c.id===id);msg_cur.unread=0;
  document.getElementById('msg-ch-name').textContent=msg_cur.name;
  const av=document.getElementById('msg-ch-av');av.textContent=msg_cur.name[0];av.style.background=msg_cur.color+'22';av.style.color=msg_cur.color;
  const list=document.getElementById('msg-p-list');
  list.classList.remove('active');
  list.classList.add('msg-left');
  document.getElementById('msg-p-chat').classList.add('active');
  renderMsgs();renderList(document.getElementById('msg-q').value);
  if(navigator.vibrate)navigator.vibrate(6);
}
function backList(){
  document.getElementById('msg-p-chat').classList.remove('active');
  const list=document.getElementById('msg-p-list');
  list.classList.remove('msg-left');
  list.classList.add('active');
}
function bubbleEl(m){
  const d=document.createElement('div');
  d.className='msg-bubble '+(m.me?'msg-me':'msg-them');
  d.innerHTML=m.t+'<div class="msg-mt">'+m.ti+'</div>';
  return d;
}
function renderMsgs(){
  const w=document.getElementById('msg-msgs');
  w.innerHTML='<div class="msg-chip">Hari ini</div>';
  msg_cur.msgs.forEach((m,i)=>{
    const b=bubbleEl(m);
    b.style.animationDelay=Math.min(i*40,280)+'ms';
    w.appendChild(b);
  });
  w.scrollTop=w.scrollHeight;
}
function appendMsg(m){
  const w=document.getElementById('msg-msgs');
  w.appendChild(bubbleEl(m));
  w.scrollTop=w.scrollHeight;
}
function sendMsg(){
  const i=document.getElementById('msg-inp');const t=i.value.trim();if(!t||!msg_cur)return;
  const s=new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});
  msg_cur.msgs.push({t:t,me:true,ti:s});msg_cur.time=s;i.value='';
  appendMsg(msg_cur.msgs[msg_cur.msgs.length-1]);
  renderList(document.getElementById('msg-q').value);
  const w=document.getElementById('msg-msgs');const tp=document.createElement('div');tp.className='msg-typing';tp.id='msg-tp';tp.innerHTML='<i></i><i></i><i></i>';
  setTimeout(()=>{w.appendChild(tp);w.scrollTop=w.scrollHeight;},400);
  setTimeout(()=>{document.getElementById('msg-tp')?.remove();const r={t:'Oke siap!',me:false,ti:s};msg_cur.msgs.push(r);appendMsg(r);renderList(document.getElementById('msg-q').value);},1500);
}
document.getElementById('msg-q').addEventListener('input',e=>renderList(e.target.value));
document.getElementById('msg-inp').addEventListener('keydown',e=>{if(e.key==='Enter')sendMsg()});
renderList();