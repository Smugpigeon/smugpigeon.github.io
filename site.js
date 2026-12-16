'use strict';
const $ = s => document.querySelector(s);
const zh = document.documentElement.lang.startsWith('zh');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const choose = (en, cn) => zh ? cn : en;
$('.lang').addEventListener('click', function () {
  this.hash = ['#about','#work','#research'].includes(location.hash) ? location.hash : '';
});
for(let r=124;r<258;r+=5.2){
  let circle = document.createElementNS('http://www.w3.org/2000/svg','circle');
  circle.setAttribute('cx',329);
  circle.setAttribute('cy',312);
  circle.setAttribute('r',r);
  $('#grooves').append(circle);
}

// The phrase revisits its first four notes after a short answer.
function piano(){
  const AC = window.AudioContext || window.webkitAudioContext;
  if(!AC) return;
  const root = $('.keys'), play = $('.play'), status = $('#sound-status');
  const notes = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
  const filenames = ['C4','Ds4','Fs4','A4','C5','Ds5','Fs5','A5','C6'];
  const tune = [[0,0,1.5],[2,4,1],[3,7,1],[4,9,2.7],[4,0,3,.48],[7,7,1],[8,5,1.7],[8,2,3,.5],[10,4,1.2],[12,2,2.8],[12,7,2,.45],[16,0,1.5],[18,4,1],[19,7,1],[20,9,2],[20,4,3,.45],[22,12,1],[24,11,1],[25,7,1],[26,4,1.6],[28,0,4,.75],[28,7,4,.6],[28,12,5]];
  const letters='awsedftgyhujkolp';
  let ac,bus,playing=false,generation=0,whiteCount=0;
  const samples=new Map(), voices=new Set(), timers=new Set(), keys=[], fingers=new Map();
  // Only pitches and intervals in the current tab, never an audio recording.
  const replay=$('.replay'), listen=$('.listen'), score=$('#score'), needle=$('.needle');
  const scoreHeads = new Map();
  let take=[], lastHit=0, session='idle', spinTimer, animation;
  const svgNode=(name,attrs,parent)=>{
    const node=document.createElementNS('http://www.w3.org/2000/svg',name);
    for(const [key,val] of Object.entries(attrs))node.setAttribute(key,val);
    parent.append(node);return node;
  };
  const barX=t=>t*18.125+13;
  for(const [tick,n] of tune){
    const x=barX(tick), y=96-7*[0,2,4,5,7,9,11,12].indexOf(n);
    const g=svgNode('g',{},$('.notation'));
    if(n===0)svgNode('path',{d:'M'+(x-12)+' 96h24','stroke-width':1.5},g);
    svgNode('ellipse',{cx:x,cy:y,rx:8,ry:5.4,transform:'rotate(-18 '+x+' '+y+')'},g);
    if(!scoreHeads.has(tick)){
      scoreHeads.set(tick,[]);
      const pitches=tune.filter(e=>e[0]===tick).map(e=>[0,2,4,5,7,9,11,12].indexOf(e[1]));
      const bottom=96-7*Math.min(...pitches),top=96-7*Math.max(...pitches);
      svgNode('path',{d:'M'+(x+7)+' '+bottom+'V'+(top-31),'stroke-width':1.8},g);
    }
    scoreHeads.get(tick).push(g);
  }
  function accent(n) {
    if(reduced.matches||!Element.prototype.animate)return;
    $('.poster').classList.add('struck');
    clearTimeout(spinTimer);spinTimer=setTimeout(()=>$('.poster').classList.remove('struck'),800);
    const r=svgNode('circle',{cx:329,cy:312,r:255,fill:'none',stroke:'#ff5934','stroke-width':1.8},$('#ripples'));
    r.style.transformOrigin='329px 312px';
    r.animate([{transform:'scale(.98)',opacity:.7},{transform:'scale(1.14)',opacity:0}],{duration:760,easing:'ease-out'}).onfinish=()=>r.remove();
    const outer=n%3===0?-1:1,x=outer<0?99:548,y=270-(n%6)*24;
    const star=svgNode('use',{href:'#star',x,y,width:14+n%14,height:14+n%14},$('#trail'));
    star.style.transformOrigin='center';star.style.transformBox='fill-box';
    star.animate([{opacity:0,transform:'translateY(22px) scale(.4)'},{opacity:.98,offset:.23},{opacity:0,transform:'translate('+outer*48+'px,-80px) scale(.42) rotate(80deg)'}],{duration:850,easing:'ease-out'}).onfinish=()=>star.remove();
  }
  const indicate = (n,length) => {
    const key=keys[n];
    clearTimeout(key.off);
    key.classList.add('lit');
    key.off=setTimeout(()=>key.classList.remove('lit'),length);
    accent(n);
  };
  function begin(){
    if(!ac){
      ac=new AC();
      bus=ac.createGain();bus.gain.value=.74;bus.connect(ac.destination);
    }
    return ac.state==='running' ? Promise.resolve() : ac.resume();
  }
  function sample(n){
    const id=Math.round(n/3);
    if(!samples.has(id)){
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),8000);
      const promise=fetch('/assets/sound/'+filenames[id]+'.mp3',{signal:controller.signal})
        .then(response=>{
          if(!response.ok)throw new Error('sample');
          return response.arrayBuffer();
        }).then(bytes=>ac.decodeAudioData(bytes)).catch(error=>{
          if(samples.get(id)===promise)samples.delete(id);
          throw error;
        }).finally(()=>clearTimeout(timeout));
      samples.set(id,promise);
    }
    return samples.get(id);
  }
  function voice(n,buffer,when,seconds,volume){
    const src=ac.createBufferSource(),envelope=ac.createGain();
    src.buffer=buffer;
    src.playbackRate.value=2**((n-Math.round(n/3)*3)/12);
    envelope.gain.setValueAtTime(volume,when);
    envelope.gain.setTargetAtTime(.0001,when+seconds,.155);
    src.connect(envelope);envelope.connect(bus);
    voices.add(src);
    src.onended=()=>{voices.delete(src);envelope.disconnect();src.disconnect();};
    src.start(when);src.stop(when+seconds+1);
  }
  function stop(silence=true){
    generation++;playing=false;session='idle';
    play.setAttribute('aria-pressed','false');
    listen.setAttribute('aria-pressed','false');
    listen.setAttribute('aria-label',choose('Play the opening melody','播放开头的旋律'));
    $('.play-text').textContent=choose('Play a tune','听一段旋律');
    $('.replay span').textContent=choose('Play mine','回放琴音');
    $('.poster').classList.remove('playing','struck');
    clearTimeout(spinTimer);
    timers.forEach(t=>clearTimeout(t));timers.clear();
    if(silence)voices.forEach(v=>v.stop());
    keys.forEach(k=>{clearTimeout(k.off);k.classList.remove('lit');});
    status.textContent='';
    score.classList.remove('playing');
    score.querySelectorAll('.lit').forEach(g=>g.classList.remove('lit'));
    animation?.cancel();
    $('#trail').replaceChildren();$('#ripples').replaceChildren();
  }
  function later(fn,t){timers.add(setTimeout(fn,t));}
  function failed(){
    stop();
    $('.play-text').textContent=choose('Retry audio','重试音频');
    status.textContent=choose('Piano unavailable. Tap again to retry.','钢琴音频加载失败，请重试。');
  }
  async function hit(n){
    if(playing){stop();take=[];lastHit=0;}
    const now=generation, stamp=performance.now();
    const dt=Math.min(1200,stamp-lastHit)/1000;
    lastHit=stamp;
    take.push([(take.at(-1)?.[0]??-dt)+dt,n,.55]);
    if(take.length>48)take.shift();
    $('.replay-controls').hidden=take.length<2;
    indicate(n,280);
    try{
      await begin();const buffer=await sample(n);
      if(now===generation&&performance.now()-stamp<2000){
        voice(n,buffer,ac.currentTime,.62,.88);
        $('.play-text').textContent=choose('Play a tune','听一段旋律');status.textContent='';
      }
    }catch{if(now===generation)failed();}
  }
  for(let i=0;i<=24;i++){
    const name=notes[i%12]+(4+Math.floor(i/12));
    const b=document.createElement('button');
    b.type='button';b.dataset.n=i;b.setAttribute('aria-label',name);
    b.tabIndex=i===0?0:-1;
    if(name.includes('♯')){b.className='black';b.style.left=(whiteCount*100/15)+'%';}
    else whiteCount++;
    b.addEventListener('click',event=>{if(event.detail===0)hit(i);});
    b.addEventListener('keydown',e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();b.tabIndex=-1;
        const next=keys[(i+(e.key==='ArrowLeft'?24:1))%25];
        next.tabIndex=0;next.focus();
      }
    });
    b.addEventListener('focus',()=>keys.forEach(k=>{k.tabIndex=k===b?0:-1;}));
    keys.push(b);root.append(b);
  }
  function pointerKey(e){
    const target=document.elementFromPoint(e.clientX,e.clientY);
    if(!target||!root.contains(target)||!target.dataset.n)return;
    const n=Number(target.dataset.n);
    if(fingers.get(e.pointerId)!==n){fingers.set(e.pointerId,n);hit(n);}
  }
  root.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    root.setPointerCapture(e.pointerId);pointerKey(e);
  });
  root.addEventListener('pointermove',e=>{if(root.hasPointerCapture(e.pointerId))pointerKey(e);});
  root.addEventListener('lostpointercapture',e=>fingers.delete(e.pointerId));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')stop();
    if(e.ctrlKey||e.altKey||e.metaKey||e.repeat||e.isComposing||!root.contains(document.activeElement))return;
    const n=letters.indexOf(e.key.toLowerCase());
    if(n!==-1&&e.key.length===1){e.preventDefault();hit(n);}
  });
  async function perform(kind){
    if(session===kind){stop();return;}
    const mine=kind==='mine';
    if(mine&&!take.length)return;
    stop();playing=true;session=kind;const now=generation;
    const label=mine?$('.replay span'):$('.play-text');
    if(!mine){
      play.setAttribute('aria-pressed','true');
      listen.setAttribute('aria-pressed','true');
      listen.setAttribute('aria-label',choose('Stop tune','停止播放'));
    }
    label.textContent=choose('Loading…','加载中…');
    const events=mine?take.map(([t,n,d])=>[t-take[0][0],n,d]):tune;
    later(()=>{if(now===generation){samples.clear();failed();}},10000);
    try{
      await begin();
      const sound=await Promise.all(events.map(x=>sample(x[1])));
      if(now!==generation)return;
      timers.forEach(t=>clearTimeout(t));timers.clear();
      label.textContent=mine?choose('Stop','停止'):choose('Stop tune','停止播放');
      $('.poster').classList.add('playing');
      const start=ac.currentTime+.05, beat=mine?1:.204;
      if(!mine&&!reduced.matches&&needle.animate){
        score.classList.add('playing');
        animation=needle.animate([{transform:'translateX(13px)'},{transform:'translateX(579px)'}],{duration:beat*1000*566/18.125,delay:50,fill:'both'});
      }
      events.forEach(([offset,n,duration,gain=.91],i)=>{
        voice(n,sound[i],start+offset*beat,duration*beat,gain);
        later(()=>{
          if(now!==generation)return;
          indicate(n,duration*beat*900);
          if(!mine)scoreHeads.get(offset).forEach(g=>g.classList.add('lit'));
        },50+offset*beat*1000);
      });
      later(()=>stop(false),mine?events.at(-1)[0]*1000+1100:7200);
    }catch{if(now===generation)failed();}
  }
  for(const btn of [play,listen])btn.addEventListener('click',()=>perform('tune'));
  replay.addEventListener('click',()=>perform('mine'));
  $('.clear').addEventListener('click',()=>{
    stop();take=[];lastHit=0;$('.replay-controls').hidden=true;
    keys.find(b=>b.tabIndex===0).focus({preventScroll:true});
  });
  $('.reprise').hidden=false;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.addEventListener('pagehide',()=>stop());
  $('.instrument').hidden=play.hidden=false;
}

function graph(){
  let step=0;
  const questions=[2,-1,1,-2];
  const answer=$('.answers'),repeat=$('.repeat'),message=$('#q');
  const prompt=message.textContent,title=$('#chart-title'),initial=title.textContent;
  $('.quiz').hidden=false;
  answer.querySelectorAll('button').forEach(b=>b.addEventListener('click',e=>{
    const x=-questions[step];
    const right=Number(b.dataset.dir)===Math.sign(x);
    const word=x<0?choose('left','左'):choose('right','右');
    const result=choose('Vertex ('+x+', 0), '+Math.abs(x)+' '+word+'.','向'+word+'移 '+Math.abs(x)+'，顶点 ('+x+', 0)。');
    message.textContent=(right?choose('Yes! ','对了！'):choose('Look again. ','再看一眼。'))+result;
    title.textContent=initial+'. '+result;
    $('.math').style.setProperty('--offset',(x*47)+'px');
    $('.shift-path').setAttribute('d','M250 181h'+(x*47));
    $('.math').classList.add('done');answer.hidden=true;repeat.hidden=false;
    if(e.detail===0)repeat.focus({preventScroll:true});
  }));
  repeat.addEventListener('click',e=>{
    step=(step+1)%questions.length;
    $('#shift').textContent=(questions[step]<0?'− ':'+ ')+Math.abs(questions[step]);
    $('.math').classList.remove('done');
    title.textContent=initial;message.textContent=prompt;
    answer.hidden=false;repeat.hidden=true;
    if(e.detail===0)answer.querySelector('button').focus({preventScroll:true});
  });
}
piano();graph();

// PubChem CID 2519, 3D conformer. Atom ids in PubChem bonds start at one.
const caffeine={"atoms":[[8,0.47,2.5688,0.0006],[8,-3.1271,-0.4436,-0.0003],[7,-0.9686,-1.3125,0],[7,2.2182,0.1412,-0.0003],[7,-1.3477,1.0797,-0.0001],[7,1.4119,-1.9372,0.0002],[6,0.8579,0.2592,-0.0008],[6,0.3897,-1.0264,-0.0004],[6,0.0307,1.422,-0.0006],[6,-1.9061,-0.2495,-0.0004],[6,2.5032,-1.1998,0.0003],[6,-1.4276,-2.696,0.0008],[6,3.1926,1.2061,0.0003],[6,-2.2969,2.1881,0.0007],[1,3.5163,-1.5787,0.0008],[1,-1.0451,-3.1973,-0.8937],[1,-2.5186,-2.7596,0.0011],[1,-1.0447,-3.1963,0.8957],[1,4.1992,0.7801,0.0002],[1,3.0468,1.8092,-0.8992],[1,3.0466,1.8083,0.9004],[1,-1.8087,3.1651,-0.0003],[1,-2.9322,2.1027,0.8881],[1,-2.9346,2.1021,-0.8849]],"bonds":[[1,9,2],[2,10,2],[3,8,1],[3,10,1],[3,12,1],[4,7,1],[4,11,1],[4,13,1],[5,9,1],[5,10,1],[5,14,1],[6,8,1],[6,11,2],[7,8,2],[7,9,1],[11,15,1],[12,16,1],[12,17,1],[12,18,1],[13,19,1],[13,20,1],[13,21,1],[14,22,1],[14,23,1],[14,24,1]]};

if('IntersectionObserver' in window && !reduced.matches){
  const reveal=new IntersectionObserver(entries=>{
    for(const item of entries)if(item.isIntersecting){
      item.target.classList.add('in');
      reveal.unobserve(item.target);
    }
  },{threshold:.08});
  document.querySelectorAll('.chapter-title,.projects article,.papers article,.life>*,.reprise').forEach(el=>reveal.observe(el));
}
