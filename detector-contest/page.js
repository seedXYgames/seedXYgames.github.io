// Arrows of the places in the valley.
const slides=document.querySelector('#slides'),prev=document.querySelector('#prev'),next=document.querySelector('#next');
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const step=()=>slides.children[1].offsetLeft-slides.children[0].offsetLeft;
const go=dir=>slides.scrollBy({left:dir*step(),behavior:calm.matches?'auto':'smooth'});
const ends=()=>{prev.disabled=slides.scrollLeft<8;next.disabled=slides.scrollLeft>slides.scrollWidth-slides.clientWidth-8};
prev.addEventListener('click',()=>go(-1));next.addEventListener('click',()=>go(1));
slides.addEventListener('scroll',ends,{passive:true});addEventListener('resize',ends);ends();

// The seeker and the items: lists and 3D shapes come from the game (viewer/), the 3D is loaded only when it is near.
import { cloth, detectors, items, piece, suits } from './app/catalogue.js';
const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const near = (el, then) => { const o = new IntersectionObserver((l) => { if (l.some((e) => e.isIntersecting)) { o.disconnect(); then(); } }, { rootMargin: '500px' }); o.observe(el); };
const stage = () => import('./app/stage.js');
const press = (box, on) => { for (const b of box.children) b.setAttribute('aria-pressed', String(b === on)); };

{
  const look = { suit: 'tiger', plus: 0, color: 0, detector: 'volpe', act: 'search' };
  let live = null;
  const set = (v) => { Object.assign(look, v); live?.set(v); };
  const note = (s) => { $('suit-note').textContent = `${s.pieces.join(', ')}. From level ${s.level}, ${s.price.toLocaleString('en-US')} coins the set.`; };
  for (const s of suits) { const b = make('button', { type: 'button', textContent: s.name }); b.onclick = () => { set({ suit: s.style }); press($('suits'), b); note(s); }; $('suits').append(b); if (s.style === look.suit) { press($('suits'), b); note(s); } }
  cloth.forEach((c, i) => { const b = make('button', { type: 'button', ariaLabel: `Colour ${i + 1}` }); b.style.background = c; b.onclick = () => { set({ color: i }); press($('cloth'), b); }; $('cloth').append(b); if (!i) press($('cloth'), b); });
  for (const [act, name] of [['search', 'Search'], ['dig', 'Dig'], ['pinpoint', 'Pinpoint'], ['run', 'Run'], ['jump', 'Jump'], ['cheer', 'Cheer']]) { const b = make('button', { type: 'button', textContent: name }); b.onclick = () => { set({ act }); press($('acts'), b); }; $('acts').append(b); if (act === 'search') press($('acts'), b); }
  $('plus').oninput = (e) => { $('plus-out').textContent = `+${e.target.value}`; set({ plus: +e.target.value }); };
  for (const d of detectors) $('det').append(make('option', { value: d.key, textContent: d.name, selected: d.key === look.detector }));
  $('det').onchange = (e) => set({ detector: e.target.value });
  $('stranger').onclick = () => live?.stranger();
  near($('seeker-view'), async () => { try { live = (await stage()).seeker($('seeker-view'), { ...look }, () => { $('seeker-wait').hidden = true; }); live.set(look); } catch { $('seeker-wait').textContent = 'This browser cannot show 3D.'; } });
}

{
  const RARE = { junk: 'Junk', common: 'Common', uncommon: 'Uncommon', rare: 'Rare', exceptional: 'Exceptional', unique: 'Unique' };
  const TABS = [['unique', 'Unique'], ['exceptional', 'Exceptional'], ['rare', 'Rare'], ['uncommon', 'Uncommon'], ['common', 'Common'], ['junk', 'Junk'], ['detector', 'Metal detectors'], ['digger', 'Digging tools'], ['pinpointer', 'Pinpointers'], ['magnet', 'Fishing magnets']];
  let view = null, now = null, serial;
  const draw = () => view?.show(now.key, now.group, serial);
  const describe = () => { const p = piece(now.key, serial); $('i-piece').textContent = serial ? `${serial}: ${p.condition}, colour ${p.colour}` : ''; };
  const choose = (it) => {
    now = it; serial = undefined; $('case').dataset.rarity = it.rarity;
    $('i-rarity').textContent = RARE[it.rarity]; $('i-name').textContent = it.name; $('i-text').textContent = it.text;
    $('i-facts').replaceChildren(...it.facts.map(([a, b]) => make('div', {}, make('dt', { textContent: a }), make('dd', { textContent: b }))));
    $('dig').hidden = it.group !== 'finds'; if (it.group === 'finds') describe();
    for (const li of $('grid').children) li.firstChild.setAttribute('aria-pressed', String(li.dataset.key === it.key)); draw();
  };
  const open = (id, b) => {
    press($('tabs'), b); const list = items.filter((i) => (i.group === 'finds' ? i.rarity : i.group) === id);
    $('grid').replaceChildren(...list.map((it) => {
      const c = make('button', { type: 'button' }, make('img', { src: `../assets/detector/items/${it.key}.webp`, width: 168, height: 168, alt: '', loading: 'lazy' }), make('span', { textContent: it.name }));
      c.onclick = () => choose(it); const li = make('li', {}, c); li.dataset.key = it.key; li.dataset.rarity = it.rarity; return li;
    }));
    choose(list[0]);
  };
  TABS.forEach(([id, name], i) => { const b = make('button', { type: 'button', textContent: name }); b.onclick = () => open(id, b); $('tabs').append(b); if (!i) open(id, b); });
  $('another').onclick = () => { serial = '#' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0'); describe(); draw(); };
  near($('item-view'), async () => { try { view = (await stage()).vitrine($('item-view')); draw(); } catch { $('item-view').hidden = true; } });
}
