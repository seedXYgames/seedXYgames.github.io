// Arrows of the places in the valley.
const slides=document.querySelector('#slides'),prev=document.querySelector('#prev'),next=document.querySelector('#next');
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const step=()=>slides.children[1].offsetLeft-slides.children[0].offsetLeft;
const go=dir=>slides.scrollBy({left:dir*step(),behavior:calm.matches?'auto':'smooth'});
const ends=()=>{prev.disabled=slides.scrollLeft<8;next.disabled=slides.scrollLeft>slides.scrollWidth-slides.clientWidth-8};
prev.addEventListener('click',()=>go(-1));next.addEventListener('click',()=>go(1));
slides.addEventListener('scroll',ends,{passive:true});addEventListener('resize',ends);ends();
