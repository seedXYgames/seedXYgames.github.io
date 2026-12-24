// Slides, plus a small playable version of the detector: same ID scale (0-99) and pieces as the game.
const slides=document.querySelector('#slides'),prev=document.querySelector('#prev'),next=document.querySelector('#next');
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const step=()=>slides.children[1].offsetLeft-slides.children[0].offsetLeft;
const go=dir=>slides.scrollBy({left:dir*step(),behavior:calm.matches?'auto':'smooth'});
const ends=()=>{prev.disabled=slides.scrollLeft<8;next.disabled=slides.scrollLeft>slides.scrollWidth-slides.clientWidth-8};
prev.addEventListener('click',()=>go(-1));next.addEventListener('click',()=>go(1));
slides.addEventListener('scroll',ends,{passive:true});addEventListener('resize',ends);ends();

const IRON=35;
const PIECES=[
 ['iron-nail','an iron nail. It used to hold something together',14],['rusty-cap','a rusty bottle cap. Lemonade, a long time ago',27],
 ['copper-coin','a copper coin, worn on one side only',64],['silver-coin','a silver mill coin',80],
 ['goat-bell','a goat bell, wrapped in cloth',68],['silver-whistle','the Stationmaster’s whistle. It still works',75],
 ['copper-ring','a braided copper ring',49],['iron-scrap','an iron scrap. It would rather not say what it was',20]];
const $=id=>document.getElementById(id);
const ground=$('ground'),coil=$('coil'),idBox=$('sig-id'),kind=$('sig-kind'),found=$('found'),soundBtn=$('sound'),trace=$('trace'),pen=trace.getContext('2d');
let buried=[],pos={x:.5,y:.55},samples=[],audio=null,tone=null,gain=null,running=false;

function bury(){
 ground.querySelectorAll('.dug').forEach(e=>e.remove());
 const pick=[...PIECES].sort(()=>Math.random()-.5).slice(0,6);
 // one piece per column, so that two signals never overlap completely
 buried=pick.map(([key,text,id],i)=>({key,text,id,x:(i+.25+Math.random()*.5)/6,y:.28+Math.random()*.5,taken:false}));
 samples=[];found.textContent='Nothing dug up yet.';place(pos.x,pos.y);
}
/** Strongest piece under the coil: strength falls with distance, the ID wobbles at the edges. */
function read(){
 const w=ground.clientWidth,h=ground.clientHeight;let best=null,s=0;
 for(const b of buried){if(b.taken)continue;const v=1-Math.hypot((b.x-pos.x)*w,(b.y-pos.y)*h)/62;if(v>s){s=v;best=b}}
 if(!best)return{id:0,s:0};
 const wobble=Math.round((Math.random()-.5)*(1-s)*22);
 return{id:Math.max(1,Math.min(99,best.id+wobble)),s,best};
}
const colour=id=>id<=IRON?'#a04a2e':id<60?'#b98518':'#2a7d68';
function sample(){
 const r=read();samples.push(r);if(samples.length>90)samples.shift();
 idBox.textContent=r.id||'--';idBox.style.color=r.id?colour(r.id):'';kind.textContent=!r.id?'silence':r.id<=IRON?'iron':r.id<60?'maybe':'clean tone';
 pen.clearRect(0,0,560,140);pen.fillStyle='#b0563c26';pen.fillRect(0,140-IRON/99*140,560,140);
 samples.forEach((q,i)=>{if(!q.id)return;pen.fillStyle=colour(q.id);pen.globalAlpha=.35+.65*q.s;pen.beginPath();pen.arc(560-(samples.length-i)*6.2,136-q.id/99*130,3+q.s*6,0,7);pen.fill()});pen.globalAlpha=1;
 if(tone){const t=audio.currentTime;tone.type=r.id&&r.id<=IRON?'sawtooth':'sine';tone.frequency.setTargetAtTime(r.id<=IRON?95+r.id*2:260+r.id*7,t,.015);gain.gain.setTargetAtTime(r.id?r.s*(r.id<=IRON?.06:.13):0,t,.02)}
}
function hush(){if(gain)gain.gain.setTargetAtTime(0,audio.currentTime,.03)}
// readings run only while the coil is over the ground
let timer=0,idle=0;
function run(){idle=0;if(running)return;running=true;timer=setInterval(()=>{if(++idle>24){stop();return}sample()},50)}
function stop(){running=false;clearInterval(timer);hush()}
function place(x,y){pos={x:Math.max(.02,Math.min(.98,x)),y:Math.max(.15,Math.min(.9,y))};coil.style.left=pos.x*100+'%';coil.style.top=pos.y*100+'%'}
function point(e){const r=ground.getBoundingClientRect();place((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);run()}
function dig(){
 const r=read(),hole=document.createElement('div');hole.className='dug';hole.style.left=(r.s>.35?r.best.x:pos.x)*100+'%';hole.style.top=(r.s>.35?r.best.y:pos.y)*100+'%';
 if(r.s>.35){r.best.taken=true;const img=new Image();img.src=`../assets/detector/finds/${r.best.key}.svg`;img.alt='';hole.append(img);
  const left=buried.filter(b=>!b.taken).length;found.textContent=`You dug up ${r.best.text}. ${left?`${left} left.`:'That was the last one.'}`;
 }else found.textContent=r.s?'Close, but the hole is empty. Find where the signal is strongest.':'Only soil here. Wait for a signal before you dig.';
 ground.insertBefore(hole,coil);run();
}
let down=null;
ground.addEventListener('pointermove',point);
ground.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];point(e)});
ground.addEventListener('pointerup',e=>{if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<9){point(e);dig()}down=null});
ground.addEventListener('pointerleave',stop);
ground.addEventListener('keydown',e=>{const d={ArrowLeft:[-.015,0],ArrowRight:[.015,0],ArrowUp:[0,-.05],ArrowDown:[0,.05]}[e.key];
 if(d){e.preventDefault();place(pos.x+d[0],pos.y+d[1]);run()}else if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)dig()}});
ground.addEventListener('blur',stop);
soundBtn.addEventListener('click',()=>{
 const on=soundBtn.getAttribute('aria-pressed')!=='true';soundBtn.setAttribute('aria-pressed',String(on));soundBtn.textContent=on?'Turn sound off':'Turn sound on';
 if(on){if(!audio)audio=new AudioContext();audio.resume();tone=audio.createOscillator();gain=audio.createGain();gain.gain.value=0;tone.connect(gain).connect(audio.destination);tone.start()}
 else if(tone){tone.stop();tone=gain=null}
});
$('again').addEventListener('click',bury);
bury();sample();
