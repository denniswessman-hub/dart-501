import { createMatch, restartMatch, throwDart, submitVisit, bustVisit, nextLeg, undoAction, checkoutRoutes, hitValue, hitLabel } from './engine.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const STORAGE = 'dart501.match.v1';
const PLAYER_COLORS = ['lime','lavender','sky','peach','pink','mint'];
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
  const indexValid=index=>Number.isInteger(index)&&index>=0&&index<value?.players?.length;
  return value && Array.isArray(value.players) && value.players.length>=2 && value.players.length<=6 && [501,701,1001].includes(value.startScore??501) &&
    value.players.every(player => typeof player.name === 'string' && ['score','legs','points','darts','best','visits'].every(key => Number.isInteger(player[key]) && player[key]>=0) && player.score<=(value.startScore??501)) &&
    indexValid(value.active) && indexValid(value.starter) && Number.isInteger(value.leg) && value.leg>=1 && [1,2,3,5].includes(value.firstTo) &&
    ['playing','leg-won','match-won'].includes(value.status) && (value.status==='playing'?value.winner===null:indexValid(value.winner)) &&
    Array.isArray(value.history) && value.history.every(visit=>indexValid(visit.player)) && Array.isArray(value.undo) &&
    value.turn && Number.isInteger(value.turn.start) && value.turn.start>=0 && value.turn.start<=(value.startScore??501) && Array.isArray(value.turn.hits) && value.turn.hits.length<=2 && value.turn.hits.every(code=>{try{hitValue(code);return true;}catch{return false;}});
}
function readSavedMatch(saved) {
  if(![1,2].includes(saved?.version)||!validMatch(saved.match))return null;
  const restored=saved.match;
  restored.startScore??=501;
  restored.undo=restored.undo.map(snapshot=>({...snapshot,startScore:snapshot.startScore??501}));
  return restored;
}
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE) || 'null');
  const restored=readSavedMatch(saved);
  if(restored) { match=restored; mode=saved.mode==='dart' || match.turn.hits.length ? 'dart':'total'; }
  else if(saved) toast('Den sparade matchen kunde inte läsas. Starta en ny match.');
} catch { storageWorks=false; }

function persist() {
  try { localStorage.setItem(STORAGE,JSON.stringify({version:2,match,mode})); storageWorks=true; }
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
  if(code==='MISS')return 'Miss · 0 poäng';
  if(code==='D25')return 'Bull · 50 poäng';
  if(code==='S25')return 'Yttre bull · 25 poäng';
  return `${{S:'Enkel',D:'Dubbel',T:'Trippel'}[code[0]]} ${Number(code.slice(1))} · ${hitValue(code)} poäng`;
}
function render() {
  document.body.classList.toggle('is-playing',!!match);
  $('#welcome').hidden=!!match;
  $('#game').hidden=!match;
  $('#new-match').hidden=!match;
  $('.brand-number').textContent=match?.startScore||$('#start-score').value;
  if(!match) return;
  const playing=match.status==='playing';
  const activePlayer=match.players[match.active];
  $('#turn-heading').textContent=playing?`${activePlayer.name}, din tur.`:(match.status==='match-won'?'Matchen är avgjord.':'Leget är klart.');
  $('#leg-label').textContent=`Leg ${match.leg} · först till ${match.firstTo}`;
  $('#game-start-score').textContent=match.startScore??501;
  $('#scoreboard').classList.toggle('many-players',match.players.length>2);
  $('#scoreboard').innerHTML=match.players.map((player,index)=>`<article class="player-card ${index===match.active?'active':''} ${player.score>=1000?'four-digits':''}" aria-label="${escape(player.name)}, ${player.score} poäng kvar${index===match.active&&playing?', din tur':''}"><div class="player-top"><div class="player-identity"><span class="player-dot ${PLAYER_COLORS[index]}"></span><span class="player-name" title="${escape(player.name)}">${escape(player.name)}</span></div>${index===match.active?`<span class="turn-badge">${playing?'KASTAR':match.status==='match-won'?'VINNARE':'LEGSEGER'}</span>`:''}</div><div class="player-score">${player.score}</div><div class="player-bottom"><span class="legs-info"><b>${player.legs}</b>&nbsp;leg <span class="leg-dots">${Array.from({length:match.firstTo},(_,n)=>`<span class="leg-dot ${n<player.legs?'won':''}"></span>`).join('')}</span></span><span>Snitt <b>${average(player)}</b></span></div></article>`).join('');
  const latest=match.history.at(-1);
  $('#round-feedback').hidden=!(playing&&latest?.bust&&!match.turn.hits.length);
  if(!$('#round-feedback').hidden)$('#round-feedback').innerHTML=`<strong>Rundan sprack – matchen fortsätter.</strong><span>${escape(match.players[latest.player].name)} är tillbaka på ${latest.remaining}. Hela rundans poäng stryks. Nu kastar ${escape(activePlayer.name)}.</span>`;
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
    $('#checkout-content').innerHTML=`<div class="checkout-content-empty"><div><strong>${escape(match.players[match.winner].name)} tog ${match.status==='match-won'?'matchen':'leget'}!</strong><p>${match.players.map(player=>`${escape(player.name)}: ${player.legs}`).join(' · ')}</p></div><button class="primary" id="show-result">${match.status==='match-won'?'Resultat':'Nästa leg'}</button></div>`;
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
  const dartsLeft=3-match.turn.hits.length;
  const routes=checkoutRoutes(remaining,dartsLeft,5);
  const route=routes[routeIndex%Math.max(1,routes.length)];
  const playing=match.status==='playing';
  $('#checkout-live').hidden=!playing;
  $('#checkout-darts-left').textContent=`${dartsLeft} ${dartsLeft===1?'pil':'pilar'} kvar`;
  $('#record-checkout-dart').textContent=`Registrera pil ${match.turn.hits.length+1}`;
  $('#checkout-hit-summary').innerHTML=Array.from({length:3},(_,index)=>`<span class="checkout-hit ${match.turn.hits[index]?'filled':''}" aria-label="Pil ${index+1}: ${match.turn.hits[index]?fullHit(match.turn.hits[index]):'inte kastad'}"><small>${index+1}</small> ${match.turn.hits[index]?hitLabel(match.turn.hits[index]):'–'}</span>`).join('');
  $('#confirm-suggested-hit').hidden=!route||!playing;
  if(route){$('#confirm-suggested-hit').textContent=`Träffade ${hitLabel(route[0])}`;$('#confirm-suggested-hit').dataset.code=route[0];}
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
  $('#history-list').innerHTML=history.length?history.slice(-6).reverse().map(visit=>`<div class="history-row"><div class="history-name"><span class="player-dot ${PLAYER_COLORS[visit.player]}"></span><span>${escape(match.players[visit.player].name)}</span></div><span class="history-score ${visit.bust?'bust':''}">${visit.bust?'Sprack':visit.finish?'✓ '+visit.score:visit.score}</span><span class="history-remaining"><b>${visit.remaining}</b>kvar</span></div>`).join(''):'<div class="history-empty"><span aria-hidden="true">⌁</span><p>Första kastet väntar.<br>Era rundor dyker upp här.</p></div>';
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
    if(visit?.bust)toast(`Rundan sprack. Tillbaka på ${visit.remaining} – du är kvar i spelet.`);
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
  $('#continue-match').addEventListener('click',()=>{closeModal();if(over){match=restartMatch(match);input='';routeIndex=0;multiplier='S';error();render();toast('Ny match. Lycka till!');}else apply(()=>nextLeg(match));});
  $('#undo-win').addEventListener('click',()=>{closeModal();apply(()=>undoAction(match));});
}
function openSetup() {
  if(match){renderSetupPlayers(match.players.map(player=>player.name));$('#first-to').value=match.firstTo;$('#start-score').value=match.startScore??501;}
  match=null;input='';mode='total';error();
  try{localStorage.removeItem(STORAGE);}catch{}
  closeModal();render();window.scrollTo({top:0,behavior:'smooth'});$('#player-1').focus({preventScroll:true});
}
function renderSetupPlayers(names=['','']) {
  $('#setup-players').innerHTML=names.map((name,index)=>`<div class="setup-player"><div class="setup-player-label"><label for="player-${index+1}">Spelare ${index+1} <span class="player-dot ${PLAYER_COLORS[index]}"></span></label>${index>=2?`<button type="button" class="remove-player" data-remove-player="${index}" aria-label="Ta bort spelare ${index+1}">Ta bort</button>`:''}</div><input id="player-${index+1}" data-player-name name="player${index+1}" maxlength="24" placeholder="Spelare ${index+1}" value="${escape(name)}" autocomplete="off"></div>`).join('');
  $('#add-player').disabled=names.length>=6;
  $('#player-count').textContent=`${names.length} av 6 spelare`;
}
$('#setup-players').addEventListener('click',event=>{const button=event.target.closest('[data-remove-player]');if(!button)return;const names=$$('[data-player-name]').map(input=>input.value);names.splice(Number(button.dataset.removePlayer),1);renderSetupPlayers(names);});
$('#add-player').addEventListener('click',()=>{const names=$$('[data-player-name]').map(input=>input.value);if(names.length>=6)return;names.push('');renderSetupPlayers(names);$(`#player-${names.length}`).focus();});
$('#start-score').addEventListener('change',()=>{$('.brand-number').textContent=$('#start-score').value;});
$('#setup-form').addEventListener('submit',event=>{event.preventDefault();match=createMatch($$('[data-player-name]').map(input=>input.value),Number($('#first-to').value),Number($('#start-score').value));mode='total';input='';routeIndex=0;multiplier='S';error();render();document.activeElement?.blur();window.scrollTo({top:0,behavior:'smooth'});});
$('#restart-match').addEventListener('click',()=>{
  showModal(`<h2>Börja om matchen?</h2><p>Alla ${match.players.length} spelare börjar om på ${match.startScore??501}. Namn, startpoäng och matchlängd behålls. Leg, poäng och statistik nollställs.</p><button class="primary" id="confirm-restart">Ja, börja om</button><button class="secondary" id="cancel-restart">Fortsätt spela</button>`,'SAMMA SPELARE · NY START');
  $('#confirm-restart').addEventListener('click',()=>{closeModal();match=restartMatch(match);input='';routeIndex=0;multiplier='S';error();render();toast('Matchen har börjat om. Spelare 1 börjar.');window.scrollTo({top:0,behavior:'smooth'});});
  $('#cancel-restart').addEventListener('click',closeModal);
});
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
function registerCheckoutHit(code) {
  if(!match||match.status!=='playing')return;
  // Both entry points record the actual dart through the same rules engine.
  // Switching to dart mode prevents entering a full total for a partial visit.
  mode='dart';
  closeModal();
  apply(()=>throwDart(match,code));
}
function openCheckoutEditor() {
  if(!match||match.status!=='playing')return;
  const ordinal=match.turn.hits.length+1;
  const remaining=match.players[match.active].score;
  let selected='S';
  showModal(`<h2>Var träffade pil ${ordinal}?</h2><p class="checkout-editor-intro">${remaining} poäng kvar · ${4-ordinal} ${ordinal===3?'pil':'pilar'} kvar. Välj den faktiska träffen, så räknar vi om utgången.${input?' Den inmatade rundpoängen ersätts när du väljer en träff.':''}</p><div class="multiplier checkout-multiplier" aria-label="Träfftyp för pil ${ordinal}">${[['S','Enkel'],['D','Dubbel'],['T','Trippel']].map(([value,label])=>`<button data-checkout-mult="${value}" class="${value==='S'?'selected':''}" aria-pressed="${value==='S'}">${label}</button>`).join('')}</div><div class="number-grid checkout-number-grid">${Array.from({length:20},(_,index)=>`<button data-checkout-number="${index+1}" aria-label="Enkel ${index+1}">${index+1}</button>`).join('')}</div><div class="bull-buttons checkout-bull-buttons"><button data-checkout-hit="MISS">Miss <span>0</span></button><button data-checkout-hit="S25">Yttre bull <span>25</span></button><button data-checkout-hit="D25">Bull <span>50</span></button></div><p class="checkout-editor-note">En träff registreras när du trycker på siffran, bull eller miss.</p>`,'REGISTRERA VERKLIG TRÄFF');
  $$('[data-checkout-mult]').forEach(button=>button.addEventListener('click',()=>{selected=button.dataset.checkoutMult;$$('[data-checkout-mult]').forEach(item=>{item.classList.toggle('selected',item===button);item.setAttribute('aria-pressed',item===button);});$$('[data-checkout-number]').forEach(item=>item.setAttribute('aria-label',`${{S:'Enkel',D:'Dubbel',T:'Trippel'}[selected]} ${item.dataset.checkoutNumber}`));}));
  $$('[data-checkout-number]').forEach(button=>button.addEventListener('click',()=>registerCheckoutHit(selected+button.dataset.checkoutNumber)));
  $$('[data-checkout-hit]').forEach(button=>button.addEventListener('click',()=>registerCheckoutHit(button.dataset.checkoutHit)));
}
$('#record-checkout-dart').addEventListener('click',openCheckoutEditor);
$('#confirm-suggested-hit').addEventListener('click',()=>registerCheckoutHit($('#confirm-suggested-hit').dataset.code));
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
$('#help-button').addEventListener('click',()=>showModal(`<h2>Vägen till noll.</h2><ol class="rules-list"><li>Välj <b>501, 701 eller 1001</b> och lägg till 2–6 spelare före matchen. Varje runda har högst tre pilar, sedan går turen till nästa spelare.</li><li>Skriv in rundans summa, välj <b>Pil för pil</b> eller tryck <b>Registrera pil</b> direkt i Vägen till noll. Ange var pilen faktiskt träffade. Miss räknas som noll.</li><li>Efter varje pil får du ett nytt utgångsförslag för poängen och pilarna som återstår. Om ingen utgång är möjlig säger appen till.</li><li>Du måste nå exakt noll med en <b>dubbel</b> som sista pil. Inre bull (50) räknas som dubbel.</li><li><b>Du förlorar inte matchen om du spricker.</b> Under noll, en poäng kvar eller noll utan dubbel avslutar bara din runda. Alla poäng i den rundan stryks och turen går vidare. Började du på 32 står du kvar på 32, även om första pilen gav poäng.</li><li>Först till valt antal leg vinner. Startspelaren växlar i turordning varje nytt leg.</li><li><b>Börja om</b> startar om med samma spelare och inställningar. <b>Ny match</b> låter er byta startpoäng, ändra namn eller lägga till spelare.</li></ol><p>T = trippel, D = dubbel, Bull = 50. Utgångarna är förslag; ni kan välja en annan väg.</p><p>Snittet är poäng per tre pilar och räknas på avslutade rundor. En sprucken runda räknas som tre pilar och noll poäng.</p><p>Matchen sparas bara i den här webbläsaren. Rensad webbläsardata tar bort matchen.</p><p><a class="source-link" href="https://www.thedra.co.uk/dra-rulebook" target="_blank" rel="noopener noreferrer">DRA:s spelregler · bust i regel 6.3.3</a></p>`,'SÅ SPELAR NI'));
$('#install-button').addEventListener('click',async()=>{
  if(installPrompt){await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;return;}
  showModal('<h2>Dart, ett tryck bort.</h2><p>Öppna appen från hemskärmen så får spelet mer plats.</p><ol class="install-steps"><li><b>iPhone:</b> öppna sidan i Safari. Tryck på Dela och välj Lägg till på hemskärmen.</li><li><b>Samsung / Android:</b> öppna webbläsarens meny och välj Installera app eller Lägg till på startskärmen.</li></ol><p>När sidan har laddats online första gången kan appen även användas utan internet.</p>','LÄGG TILL APPEN');
});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;});
// Two open tabs must not silently overwrite each other's ongoing game.
window.addEventListener('storage',event=>{
  if(event.key!==STORAGE)return;
  try {const saved=JSON.parse(event.newValue||'null');const restored=readSavedMatch(saved);if(restored){match=restored;mode=match.turn.hits.length?'dart':saved.mode==='dart'?'dart':'total';input='';closeModal();render();toast('Matchen uppdaterades från en annan flik.');}else if(!saved){match=null;closeModal();render();}}catch{}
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
renderSetupPlayers();
render();
if(match?.status && match.status!=='playing')showWin();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
