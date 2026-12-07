import { createMatch, throwDart, submitVisit, bustVisit, nextLeg, undoAction, checkoutRoutes, hitValue, hitLabel } from './engine.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const STORAGE = 'dart501.match.v1';
const escape = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let match = null;
let mode = 'total';
let multiplier = 'S';
let input = '';
let routeIndex = 0;
let toastTimer;
let installPrompt;
let storageWorks = true;

function validMatch(value) {
  return value && Array.isArray(value.players) && value.players.length === 2 &&
    value.players.every(player => typeof player.name === 'string' && ['score','legs','points','darts','best','visits'].every(key => Number.isInteger(player[key]) && player[key]>=0) && player.score<=501) &&
    [0,1].includes(value.active) && [0,1].includes(value.starter) && Number.isInteger(value.leg) && [1,2,3,5].includes(value.firstTo) &&
    ['playing','leg-won','match-won'].includes(value.status) && (value.winner===null || [0,1].includes(value.winner)) &&
    Array.isArray(value.history) && value.history.every(visit=>[0,1].includes(visit.player)) && Array.isArray(value.undo) &&
    value.turn && Number.isInteger(value.turn.start) && Array.isArray(value.turn.hits) && value.turn.hits.length<=2 && value.turn.hits.every(code=>{try{hitValue(code);return true;}catch{return false;}});
}
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE) || 'null');
  if(saved?.version === 1 && validMatch(saved.match)) { match=saved.match; mode=saved.mode==='dart' || match.turn.hits.length ? 'dart':'total'; }
  else if(saved) toast('Den sparade matchen kunde inte läsas. Starta en ny match.');
} catch { storageWorks=false; }

function persist() {
  try { localStorage.setItem(STORAGE,JSON.stringify({version:1,match,mode})); storageWorks=true; }
  catch { storageWorks=false; }
  $('#save-note').textContent=storageWorks?'Matchen sparas på din enhet':'Lagring är avstängd. Håll sidan öppen för att behålla matchen.';
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent=message;
  $('#toast').classList.add('visible');
  toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3200);
}
function error(message='') {
  $('#input-error').textContent=message;
  $('#input-error').hidden=!message;
}
function showModal(content,eyebrow='DART 501') {
  $('#modal-content').innerHTML=content;
  $('#modal-eyebrow').textContent=eyebrow;
  if(!$('#modal').open) $('#modal').showModal();
}
function closeModal(){ $('#modal').close(); }
$('#close-modal').addEventListener('click',closeModal);
$('#modal').addEventListener('click',event=>{if(event.target===$('#modal')) {const box=$('#modal').getBoundingClientRect(); if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom) closeModal();}});

function average(player) { return player.darts ? (player.points / player.darts * 3).toLocaleString('sv-SE',{minimumFractionDigits:1,maximumFractionDigits:1}) : '–'; }
function fullHit(code) {
  if(code==='D25')return 'Bull · 50 poäng';
  if(code==='S25')return 'Yttre bull · 25 poäng';
  return `${{S:'Enkel',D:'Dubbel',T:'Trippel'}[code[0]]} ${Number(code.slice(1))} · ${hitValue(code)} poäng`;
}
function render() {
  document.body.classList.toggle('is-playing',!!match);
  $('#welcome').hidden=!!match;
  $('#game').hidden=!match;
  $('#new-match').hidden=!match;
  if(!match) return;
  const playing=match.status==='playing';
  const activePlayer=match.players[match.active];
  $('#turn-heading').textContent=playing?`${activePlayer.name}, din tur.`:(match.status==='match-won'?'Matchen är avgjord.':'Leget är klart.');
  $('#leg-label').textContent=`Leg ${match.leg} · först till ${match.firstTo}`;
  $('#scoreboard').innerHTML=match.players.map((player,index)=>`<article class="player-card ${index===match.active?'active':''}" aria-label="${escape(player.name)}, ${player.score} poäng kvar${index===match.active&&playing?', din tur':''}"><div class="player-top"><div class="player-identity"><span class="player-dot ${index===0?'lime':'lavender'}"></span><span class="player-name" title="${escape(player.name)}">${escape(player.name)}</span></div>${index===match.active?`<span class="turn-badge">${playing?'KASTAR':match.status==='match-won'?'VINNARE':'LEGSEGER'}</span>`:''}</div><div class="player-score">${player.score}</div><div class="player-bottom"><span class="legs-info"><b>${player.legs}</b>&nbsp;leg <span class="leg-dots">${Array.from({length:match.firstTo},(_,n)=>`<span class="leg-dot ${n<player.legs?'won':''}"></span>`).join('')}</span></span><span>Snitt <b>${average(player)}</b></span></div></article>`).join('');
  $$('[data-mode]').forEach(button=>{const selected=button.dataset.mode===mode;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',selected);button.disabled=!playing;});
  $('#total-controls').hidden=mode!=='total';
  $('#dart-controls').hidden=mode!=='dart';
  $('#undo-button').disabled=!match.undo.length;
  $$('#total-controls button, #dart-controls button').forEach(button=>button.disabled=!playing);
  $('#dart-instruction').textContent=`Vad träffade ${['första','andra','tredje'][match.turn.hits.length]} pilen?`;
  $('#dart-slots').innerHTML=Array.from({length:3},(_,n)=>`<span class="dart-slot ${match.turn.hits[n]?'filled':''}">${match.turn.hits[n]?hitLabel(match.turn.hits[n]):n+1}</span>`).join('');
  renderMultiplier();
  renderCheckout();
  renderHistory();
  renderInput();
  if(!playing) {
    $('#checkout-content').innerHTML=`<div class="checkout-content-empty"><div><strong>${escape(match.players[match.winner].name)} tog ${match.status==='match-won'?'matchen':'leget'}!</strong><p>${match.players[0].legs}–${match.players[1].legs} i leg</p></div><button class="primary" id="show-result">${match.status==='match-won'?'Resultat':'Nästa leg'}</button></div>`;
    $('#show-result').addEventListener('click',showWin);
  }
  persist();
}
function renderMultiplier() {
  $$('[data-mult]').forEach(button=>{const selected=button.dataset.mult===multiplier;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',selected);});
  $$('[data-number]').forEach(button=>button.setAttribute('aria-label',`${{S:'Enkel',D:'Dubbel',T:'Trippel'}[multiplier]} ${button.dataset.number}`));
}
function renderCheckout() {
  const remaining=match.players[match.active].score;
  const dartsLeft=mode==='dart'?3-match.turn.hits.length:3;
  const routes=checkoutRoutes(remaining,dartsLeft,5);
  const route=routes[routeIndex%Math.max(1,routes.length)];
  const playing=match.status==='playing';
  $('#alternate-route').hidden=routes.length<2 || !playing;
  if(route && playing) {
    $('#checkout-content').innerHTML=`<div class="route">${route.map(code=>`<span class="route-token" title="${fullHit(code)}">${hitLabel(code)}</span>`).join('<span class="route-separator" aria-hidden="true">·</span>')}<span class="route-description">${remaining} kvar<br>${route.length} ${route.length===1?'pil':'pilar'} till noll</span></div>`;
    $('#board-caption').textContent=`Nästa sikte: ${fullHit(route[0]).toLowerCase()}`;
    $('#board-target').textContent=hitLabel(route[0]);
    $('#dartboard').innerHTML=boardSVG(route[0]);
    $('#dartboard').setAttribute('aria-label',`Darttavla med ${fullHit(route[0]).toLowerCase()} markerad.`);
  } else {
    const high=remaining>170;
    $('#checkout-content').innerHTML=`<div class="checkout-content-empty"><div><strong>${high?'Sikta högt. Bygg din utgång.':'Ingen utgång på '+dartsLeft+' '+(dartsLeft===1?'pil':'pilar')+'.'}</strong><p>${high?'Utgångsförslag visas när du kan gå ut.':'Samla poäng och lämna en bra dubbel.'}</p></div><span class="empty-target" aria-hidden="true">◎</span></div>`;
    $('#board-caption').textContent='Sikta högt. Varje poäng räknas.';
    $('#board-target').textContent=playing?remaining:'KLART';
    $('#dartboard').innerHTML=boardSVG();
    $('#dartboard').setAttribute('aria-label','Darttavla med enkla fält, dubblar, tripplar och bull.');
  }
}
function renderHistory() {
  const history=match.history;
  $('#history-count').textContent=`${history.length} ${history.length===1?'runda':'rundor'}`;
  $('#history-list').innerHTML=history.length?history.slice(-6).reverse().map(visit=>`<div class="history-row"><div class="history-name"><span class="player-dot ${visit.player===0?'lime':'lavender'}"></span><span>${escape(match.players[visit.player].name)}</span></div><span class="history-score ${visit.bust?'bust':''}">${visit.bust?'Sprack':visit.finish?'✓ '+visit.score:visit.score}</span><span class="history-remaining"><b>${visit.remaining}</b>kvar</span></div>`).join(''):'<div class="history-empty"><span aria-hidden="true">⌁</span><p>Första kastet väntar.<br>Era rundor dyker upp här.</p></div>';
}
function renderInput() {
  $('#visit-score').value=input;
  if(!match)return;
  const remaining=match.players[match.active].score-Number(input);
  $('#score-preview').textContent=!input?'0–180 poäng':remaining<0||remaining===1?'Rundan spricker':remaining===0?'Utgång? Bekräfta sista dubbeln.':`${remaining} poäng kvar efter rundan`;
  $('#submit-score').textContent=input?`Registrera ${input} poäng`:'Registrera poäng';
  $('#submit-score').disabled=!input || match.status!=='playing';
}
function enterDigit(digit) {
  if(!match||match.status!=='playing')return;
  error();
  if(input.length>=3)return;
  const value=input==='0'?digit:input+digit;
  if(Number(value)>180){error('Högst 180 poäng på tre pilar.');return;}
  input=value;renderInput();
}
function apply(action) {
  try {
    const previous=match;
    match=action();input='';routeIndex=0;multiplier='S';error();render();
    const visit=match.history.length>previous.history.length?match.history.at(-1):null;
    if(visit?.bust)toast(`Sprack! ${match.players[visit.player].name} står kvar på ${visit.remaining}.`);
    else if(visit?.score===180)toast('180! Tre perfekta tripplar.');
    if(match.status!=='playing')showWin();
  } catch(err) { error(err.message || 'Inmatningen kunde inte registreras.'); }
}
function registerTotal() {
  if(!input||!match||match.status!=='playing')return;
  const total=Number(input);
  if(total===match.players[match.active].score) {
    const possible=[1,2,3].filter(count=>checkoutRoutes(total,count,1).length);
    showModal(`<h2>Satt sista dubbeln?</h2><p>${possible.length?'För att gå ut måste sista pilen vara en dubbel eller bull (50). Hur många pilar kastade du i rundan?':'Den här poängen går inte att avsluta med en dubbel på högst tre pilar. Noll utan dubbel betyder att rundan spricker.'}</p><div class="finish-choices">${possible.map(count=>`<button data-finish="${count}">${count} ${count===1?'pil':'pilar'}</button>`).join('')}</div><button class="secondary" id="finish-bust">Ingen dubbel · rundan sprack</button><button class="secondary" id="finish-cancel">Tillbaka</button>`,'BEKRÄFTA UTGÅNG');
    $$('[data-finish]').forEach(button=>button.addEventListener('click',()=>{closeModal();apply(()=>submitVisit(match,total,{finish:true,darts:Number(button.dataset.finish)}));}));
    $('#finish-bust').addEventListener('click',()=>{closeModal();apply(()=>bustVisit(match));});
    $('#finish-cancel').addEventListener('click',closeModal);
    return;
  }
  apply(()=>submitVisit(match,total));
}
function showWin() {
  const winner=match.players[match.winner];
  const over=match.status==='match-won';
  showModal(`<div class="win-content"><div class="win-symbol" aria-hidden="true">◎</div><h2>${escape(winner.name)} ${over?'vinner!':'tar leget!'}</h2><p>${match.players.map(player=>`${escape(player.name)} <b>${player.legs}</b>`).join(' &nbsp;·&nbsp; ')}</p><div class="win-stats"><div class="win-stat"><b>${average(winner)}</b><span>TREPILSSNITT</span></div><div class="win-stat"><b>${winner.best}</b><span>BÄSTA RUNDA</span></div></div><button class="primary" id="continue-match">${over?'Spela igen':'Starta leg '+(match.leg+1)}</button><button class="secondary" id="undo-win">Ångra sista kastet</button></div>`,over?'SNYGGT SPELAT':'ETT STEG NÄRMARE');
  $('#continue-match').addEventListener('click',()=>{closeModal();if(over){const names=match.players.map(player=>player.name);const length=match.firstTo;match=createMatch(names,length);input='';routeIndex=0;render();toast('Ny match. Lycka till!');}else apply(()=>nextLeg(match));});
  $('#undo-win').addEventListener('click',()=>{closeModal();apply(()=>undoAction(match));});
}
function openSetup() {
  if(match){$('#player-1').value=match.players[0].name;$('#player-2').value=match.players[1].name;$('#first-to').value=match.firstTo;}
  match=null;input='';mode='total';error();
  try{localStorage.removeItem(STORAGE);}catch{}
  closeModal();render();window.scrollTo({top:0,behavior:'smooth'});$('#player-1').focus({preventScroll:true});
}
$('#setup-form').addEventListener('submit',event=>{event.preventDefault();match=createMatch([$('#player-1').value,$('#player-2').value],Number($('#first-to').value));mode='total';input='';routeIndex=0;render();document.activeElement?.blur();window.scrollTo({top:0,behavior:'smooth'});});
$('#new-match').addEventListener('click',()=>{
  showModal('<h2>Börja en ny match?</h2><p>Den nuvarande matchen ersätts när du går vidare.</p><button class="primary" id="confirm-new">Ja, välj spelare</button><button class="secondary" id="cancel-new">Fortsätt spela</button>');
  $('#confirm-new').addEventListener('click',openSetup);$('#cancel-new').addEventListener('click',closeModal);
});
$$('[data-digit]').forEach(button=>button.addEventListener('click',()=>enterDigit(button.dataset.digit)));
$$('[data-quick]').forEach(button=>button.addEventListener('click',()=>{input=button.dataset.quick;error();renderInput();}));
$('#clear-score').addEventListener('click',()=>{input='';error();renderInput();});
$('#backspace').addEventListener('click',()=>{input=input.slice(0,-1);error();renderInput();});
$('#submit-score').addEventListener('click',registerTotal);
$('#undo-button').addEventListener('click',()=>{apply(()=>undoAction(match));if(match.turn.hits.length){mode='dart';render();}toast('Senaste inmatningen är ångrad.');});
$$('[data-mode]').forEach(button=>button.addEventListener('click',()=>{
  if(button.dataset.mode==='total' && match.turn.hits.length){toast('Avsluta rundan eller ångra pilarna innan du byter läge.');return;}
  mode=button.dataset.mode;input='';routeIndex=0;error();render();
}));
$('#alternate-route').addEventListener('click',()=>{routeIndex++;renderCheckout();});
$('#number-grid').innerHTML=Array.from({length:20},(_,n)=>`<button data-number="${n+1}">${n+1}</button>`).join('');
$$('[data-number]').forEach(button=>button.addEventListener('click',()=>apply(()=>throwDart(match,multiplier+button.dataset.number))));
$$('[data-hit]').forEach(button=>button.addEventListener('click',()=>apply(()=>throwDart(match,button.dataset.hit))));
$$('[data-mult]').forEach(button=>button.addEventListener('click',()=>{multiplier=button.dataset.mult;renderMultiplier();}));
const manualBust=document.createElement('button');manualBust.id='manual-bust';manualBust.className='subtle-btn manual-bust';manualBust.textContent='Rundan sprack';
$('#total-controls').append(manualBust);manualBust.addEventListener('click',()=>apply(()=>bustVisit(match)));
document.addEventListener('keydown',event=>{
  if(!match||mode!=='total'||match.status!=='playing'||$('#modal').open||event.ctrlKey||event.metaKey||event.altKey)return;
  if(/^[0-9]$/.test(event.key)){event.preventDefault();enterDigit(event.key);}
  else if(event.key==='Backspace'){event.preventDefault();input=input.slice(0,-1);error();renderInput();}
  else if(event.key==='Enter'&&(document.activeElement?.tagName!=='BUTTON')){event.preventDefault();registerTotal();}
  else if(event.key==='Escape'){input='';error();renderInput();}
});
$('#help-button').addEventListener('click',()=>showModal(`<h2>Från 501 till noll.</h2><ol class="rules-list"><li>Ni börjar på 501. Varje runda har högst tre pilar, sedan byter ni spelare.</li><li>Skriv in rundans summa eller välj <b>Pil för pil</b> och registrera varje träff. Miss räknas som noll.</li><li>Du måste nå exakt noll med en <b>dubbel</b> som sista pil. Inre bull (50) räknas som dubbel.</li><li>Under noll, en poäng kvar eller noll utan dubbel? Rundan spricker och du får tillbaka poängen du hade före rundan.</li><li>Utgångsförslagen visar möjliga vägar. I pil-för-pil-läget anpassas de efter varje kast. T = trippel, D = dubbel. Ni kan alltid välja en annan väg.</li><li>Vinn inställt antal leg för att ta matchen. Ni turas om att börja varje nytt leg.</li></ol><p>Snittet är poäng per tre pilar och räknas på avslutade rundor. En sprucken runda räknas som tre pilar och noll poäng.</p><p>Matchen sparas bara i den här webbläsaren. Rensad webbläsardata tar bort matchen.</p><p><a class="source-link" href="https://wwe.pdc.tv/play-darts/rules-of-darts" target="_blank" rel="noopener noreferrer">Spelregler hos PDC</a></p>`,'SÅ SPELAR NI'));
$('#install-button').addEventListener('click',async()=>{
  if(installPrompt){await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;return;}
  showModal('<h2>Dart, ett tryck bort.</h2><p>Öppna appen från hemskärmen så får spelet mer plats.</p><ol class="install-steps"><li><b>iPhone:</b> öppna sidan i Safari. Tryck på Dela och välj Lägg till på hemskärmen.</li><li><b>Samsung / Android:</b> öppna webbläsarens meny och välj Installera app eller Lägg till på startskärmen.</li></ol><p>När sidan har laddats online första gången kan appen även användas utan internet.</p>','LÄGG TILL APPEN');
});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;});
// Two open tabs must not silently overwrite each other's ongoing game.
window.addEventListener('storage',event=>{
  if(event.key!==STORAGE)return;
  try {const saved=JSON.parse(event.newValue||'null');if(saved?.version===1&&validMatch(saved.match)){match=saved.match;mode=match.turn.hits.length?'dart':saved.mode==='dart'?'dart':'total';input='';closeModal();render();toast('Matchen uppdaterades från en annan flik.');}else if(!saved){match=null;closeModal();render();}}catch{}
});

function boardSVG(target=null) {
  const order=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
  const point=(r,angle)=>[200+r*Math.sin(angle*Math.PI/180),200-r*Math.cos(angle*Math.PI/180)];
  const sector=(inner,outer,start,end)=>{
    const a=point(outer,start),b=point(outer,end),c=point(inner,end),d=point(inner,start);
    return `M${a}A${outer},${outer} 0 0 1 ${b}L${c}A${inner},${inner} 0 0 0 ${d}Z`;
  };
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><circle cx="200" cy="200" r="196" fill="#101612" stroke="#3d493e" stroke-width="2"/><circle cx="200" cy="200" r="169" fill="#333c32"/>';
  order.forEach((number,index)=>{
    const angle=index*18,light=index%2===1;
    [[16,94,'S'],[94,104,'T'],[104,156,'S'],[156,167,'D']].forEach(([inner,outer,type])=>{
      const selected=target===type+number;
      const fill=selected?'#d1f969':type==='S'?(light?'#d0d5c1':'#26312b'):(light?'#718752':'#984f46');
      svg+=`<path d="${sector(inner,outer,angle-9,angle+9)}" fill="${fill}" stroke="${selected?'#e6ffa6':'#66715e'}" stroke-width="${selected?1.8:.7}"/>`;
    });
    const position=point(182,angle);
    svg+=`<text x="${position[0]}" y="${position[1]+5}" fill="${target?.slice(1)===String(number)?'#d1f969':'#c3cdbf'}" font-family="Arial,sans-serif" font-size="16" font-weight="600" text-anchor="middle">${number}</text>`;
  });
  svg+=`<circle cx="200" cy="200" r="16" fill="${target==='S25'?'#d1f969':'#718752'}" stroke="#89927c"/><circle cx="200" cy="200" r="7" fill="${target==='D25'?'#d1f969':'#a45549'}" stroke="#b6b995" stroke-width=".8"/></svg>`;
  return svg;
}
$('#welcome-board').innerHTML=boardSVG();
render();
if(match?.status && match.status!=='playing')showWin();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
