const host=document.querySelector('#seed-render');
const output=document.querySelector('#seed-value');
const colors=['listen','explore','wait','mixed'];
let controller;
let seed=Number(output.textContent);
// The color follows from the seed, so the same number always looks the same.
const colorOf=value=>colors[value%colors.length];
function show(value){
 seed=value;
 output.textContent=String(seed);
 for(const [id,game] of [['seed-dark','the-dark-seed'],['seed-hospital','the-hospital-seed']]) document.getElementById(id).href=`https://seedxygames.github.io/${game}/?seed=${seed}`;
 controller?.setColor(colorOf(seed));
}
document.querySelector('#new-seed').addEventListener('click',()=>{
 let next;
 // The games accept 0 to 1,000,000. A new color every time shows that the seed changed.
 do next=Math.floor(Math.random()*1000001); while(colorOf(next)===colorOf(seed));
 show(next);
});
// The 3D seeds load on their own: if they fail, the button still works and a still image takes their place.
try {
 const {loadProduct}=await import('./assets/objects/product-render/build.js');
 const product=await loadProduct(host.dataset.product);
 controller=product.mount(host,{place:'stage',mode:'auto',color:colorOf(seed),params:{turn:1,interactive:0}});
} catch(error) {
 console.warn('Seed render:',error);
 host.innerHTML=host.querySelector('noscript')?.textContent??'';
}
