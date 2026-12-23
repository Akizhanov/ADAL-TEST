import {zipSync,strToU8} from './zip.js'
import {tr,lang,language,translate} from './lang.js'
let liveTimer,watchTimer,paused=false,busy=false,finished=false,account=sessionStorage.getItem('staff')||'',lastSeen='',syncing=false
const tracked=()=>session&&['standard','plus'].includes(session.mode)
const fullscreen=()=>!session||tracked()
import * as pdf from './pdf.min.mjs'
pdf.GlobalWorkerOptions.workerSrc='./pdf.worker.min.mjs'
const $=id=>document.getElementById(id), dlg=document.querySelector('dialog'),ink=$('ink'),video=document.querySelector('video')
lucide.createIcons()
let session=null,editor=null;let demoMode=false,doc,bytes,key,state,index,seq=0,z=1,mode='pen',stroke,history=[],future=[],notice
function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(notice);notice=setTimeout(()=>$('toast').hidden=true,4500)}
function modal(title,html,label,fn){
 dlg.innerHTML='<h2>'+title+'</h2>'+html+'<div class=row><button>Отмена</button><button class=solid>'+label+'</button></div>'
 dlg.querySelector('button').onclick=()=>dlg.close()
 dlg.querySelector('.solid').onclick=()=>{if(fn()!==false)dlg.close()}
 dlg.showModal()
}
function save(){
 try{localStorage.setItem(key,JSON.stringify(state));$('saved').textContent='✓  Сохранено на устройстве'}catch{$('saved').textContent='Не сохранено';toast('Не удалось сохранить в браузере. Скачайте PDF.')}
}
async function render(n,c,scale=2){
 let page=await doc.getPage(n+1),v=page.getViewport({scale})
 c.width=Math.ceil(v.width);c.height=Math.ceil(v.height)
 await page.render({canvasContext:c.getContext('2d'),viewport:v}).promise
}
function draw(c,arr,clear=false){
 let g=c.getContext('2d'),w=c.width,h=c.height
 if(clear)g.clearRect(0,0,w,h)
 g.fillStyle=g.strokeStyle='#1447bb';g.lineCap=g.lineJoin='round';g.lineWidth=w*.0028;g.font=w*.024+'px Arial';g.textBaseline='top'
 for(let a of arr){
 if(a.p){g.beginPath();for(let [x,y] of a.p)g.lineTo(x*w,y*h);g.stroke()}
 else a.t.split('\n').forEach((s,i)=>g.fillText(s,w*a.x,h*a.y+i*w*.029))
 }
}
function stamp(c){
 if(!tracked())return
 const g=c.getContext('2d');g.save();g.fillStyle='#00544c65';g.font=c.width*.012+'px Arial';g.textAlign='center';g.fillText(session.code+' · '+session.id.slice(0,8).toUpperCase(),c.width/2,c.height*.988);g.restore()
}
function paint(){draw(ink,state.pages[index],true);$('undo').disabled=!history.length;$('redo').disabled=!future.length}
function zoom(v){editor?.blur();z=Math.max(.5,Math.min(3,v));$('zoom').textContent=Math.round(z*100)+'%';$('paper').style.width=z*100+'%';$('paper').style.maxWidth=z*830+'px'}
async function show(n){
 editor?.blur()
 if(!doc||n<0||n>=doc.numPages)return
 let s=++seq,c=document.createElement('canvas');ink.style.pointerEvents='none';stroke=null
 await render(n,c);if(s!==seq)return
 index=n;stamp(c);c.id='base';$('base').replaceWith(c);ink.width=c.width;ink.height=c.height;ink.style.pointerEvents='auto';paint()
 $('scroll').scrollTo(0,0);$('num').textContent='Страница '+(n+1)+' из '+doc.numPages;$('prev').disabled=!n;$('next').disabled=n===doc.numPages-1
 Array.from($('pages').children).forEach((b,i)=>b.classList.toggle('on',i===n))
 $('pages').children[n]?.scrollIntoView({block:'nearest'})
}
async function openPDF(data,name,demo=false){
 try{
 let loaded=await pdf.getDocument({data:data.slice(),isEvalSupported:false}).promise
 stop();demoMode=demo;doc=loaded;bytes=data;key='adal:'+(session?.id||'local')+':'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).join('-')
 state=JSON.parse(localStorage.getItem(key)||'null')||{pages:Array.from({length:doc.numPages},()=>[]),logs:[],end:0}
 history=[];future=[];$('name').textContent=name;$('count').textContent=doc.numPages;$('pages').replaceChildren()
 for(let i=0;i<doc.numPages;i++){
 let b=document.createElement('button');b.append(document.createElement('canvas'),String(i+1));b.onclick=()=>show(i);$('pages').append(b)
 }
 zoom(1);save();logs();tick();checkScreen();await show(0)
 for(let i=0;i<loaded.numPages&&doc===loaded;i++)await render(i,$('pages').children[i].firstChild,.22)
 }catch(e){console.error(e);toast('Не удалось открыть PDF. Проверьте файл и защиту паролем.')}
}
$('upload').onclick=()=>$('file').click()
$('file').onchange=async e=>{let f=e.target.files[0];if(f)await openPDF(new Uint8Array(await f.arrayBuffer()),f.name);e.target.value=''}
$('prev').onclick=()=>show(index-1);$('next').onclick=()=>show(index+1)
$('minus').onclick=()=>zoom(z-.25);$('plus').onclick=()=>zoom(z+.25);$('fit').onclick=()=>zoom(1)
$('mobile').onclick=()=>document.querySelector('address').classList.toggle('show')
for(let id of ['pen','type','erase'])$(id).onclick=()=>{mode=id;marker.hidden=true;ink.classList.toggle('rubber',id==='erase');ink.style.cursor=id==='pen'?'crosshair':'text';for(let j of ['pen','type','erase'])$(j).classList.toggle('on',id===j)}
function point(e){let r=ink.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]}
function track(i,next){
 if(!tracked()||!state.end)return
 let before=state.pages[i],at=0
 while(at<before.length&&at<next.length&&before[at]===next[at])at++
 ;(state.events??=[]).push({i,at,add:next.slice(at),t:Date.now()})
}
function change(next){track(index,next);history.push([index,state.pages[index]]);future=[];state.pages[index]=next;paint();save()}
function move(a,b){if(paused||state.end&&state.end<=Date.now()||!a.length)return;let [i,p]=a.pop();b.push([i,state.pages[i]]);track(i,p);state.pages[i]=p;save();show(i)}
$('undo').onclick=()=>move(history,future);$('redo').onclick=()=>move(future,history)
let erasing=null
// Cut each polyline at the two intersections with the eraser circle.
function eraseAt(items,x,y,w,h,r,measure){
 const kept=[]
 for(const item of items){
  if(item.t){
   const hit=item.t.split('\n').some((line,i)=>{
    const dx=(x-item.x)*w,dy=(y-item.y)*h-i*w*.029
    return line.length&&dx>=-2&&dx<=measure(line)+2&&dy>=-1&&dy<=w*.026
   })
   if(!hit)kept.push(item)
   continue
  }
  let p=item.p,parts=[],line=[p[0]],cut=false
  for(let i=1;i<p.length;i++){
   const a=p[i-1],b=p[i],u=(a[0]-x)*w,v=(a[1]-y)*h,dx=(b[0]-a[0])*w,dy=(b[1]-a[1])*h
   const d=dx*dx+dy*dy,q=u*dx+v*dy,k=u*u+v*v-r*r,disc=q*q-d*k
   if(!d||disc<=0){line.push(b);continue}
   let lo=Math.max(0,(-q-Math.sqrt(disc))/d),hi=Math.min(1,(-q+Math.sqrt(disc))/d)
   if(lo>=hi){line.push(b);continue}
   const at=t=>[a[0]+dx*t/w,a[1]+dy*t/h]
   cut=true
   if(lo>0)line.push(at(lo))
   if(line.length>1)parts.push({p:line})
   line=hi<1?[at(hi),b]:[]
  }
  if(!cut)kept.push(item)
  else{kept.push(...parts);if(line.length>1)kept.push({p:line})}
 }
 return kept.length===items.length&&kept.every((a,i)=>a===items[i])?items:kept
}
function rub(e){
 const op=erasing
 if(!op||op.id!==e.pointerId||op.page!==index)return
 const [x,y]=point(e),[a,b]=op.last,w=ink.clientWidth,h=ink.clientHeight
 const n=Math.max(1,Math.ceil(Math.hypot((x-a)*w,(y-b)*h)/5))
 let next=op.items,g=ink.getContext('2d')
 for(let i=1;i<=n;i++)next=eraseAt(next,a+(x-a)*i/n,b+(y-b)*i/n,w,h,10,s=>g.measureText(s).width*w/ink.width)
 op.last=[x,y]
 if(next!==op.items){op.items=next;draw(ink,next,true)}
}
ink.onpointerdown=e=>{
 if(paused||state?.end&&state.end<=Date.now())return; if(!e.isPrimary||e.button)return
 if(!state.end&&!demoMode){toast('Нажмите «Начать тест», чтобы отвечать');return}
 editor?.blur();let [x,y]=point(e),arr=state.pages[index]
 if(mode==='erase'){ink.setPointerCapture(e.pointerId);erasing={items:arr,page:index,id:e.pointerId,last:[x,y]};rub(e);return}
 if(mode==='pen'){ink.setPointerCapture(e.pointerId);stroke={p:[[x,y],[x+.0001,y]]};return}
 let g=ink.getContext('2d'),old=arr.findLast(a=>a.t&&a.t.split('\n').some((s,i)=>x>=a.x-.005&&x<a.x+g.measureText(s).width/ink.width+.005&&(y-a.y)*ink.height/ink.width>=i*.029-.004&&(y-a.y)*ink.height/ink.width<(i+1)*.029))
 if(old)({x,y}=old)
 e.preventDefault()
 editor?.blur()
 marker.hidden=true
 const a=document.createElement('textarea'),w=ink.clientWidth,h=ink.clientHeight
 editor=a;a.id='inline';a.setAttribute('aria-label','Текст на листе');a.spellcheck=false
 x=Math.min(x,.97);y=Math.min(y,1-.03*w/h)
 Object.assign(a.style,{left:x*100+'%',top:y*100+'%',width:(1-x)*100+'%',font:w*.024+'px/'+w*.029+'px Arial'})
 a.value=old?.t||''
 $('paper').append(a)
 draw(ink,arr.filter(t=>t!==old),true)
 let last=a.value
 function fit(){
 let lines=['']
 for(let ch of a.value){if(ch==='\n'){lines.push('');continue}if(g.measureText(lines.at(-1)+ch).width>(1-x)*ink.width-2)lines.push('');lines[lines.length-1]+=ch}
 if(lines.length*.029*w>(1-y)*h){a.value=last;toast('На листе нет места для следующей строки');return}
 let pos=a.selectionStart,delta=lines.join('\n').length-a.value.length
 if(delta){a.value=lines.join('\n');a.setSelectionRange(pos+delta,pos+delta)}
 last=a.value;a.style.height=(lines.length*.029*w+1)+'px'
 }
 a.oninput=fit;fit();a.focus({preventScroll:true})
 a.onkeydown=ev=>{if(ev.key==='Escape'){a.value=old?.t||'';a.blur()}if(ev.key==='Enter'&&ev.ctrlKey)a.blur()}
 a.onblur=()=>{let t=a.value;a.remove();editor=null;if(t===(old?.t||'')){paint();return}let next=arr.filter(z=>z!==old);if(t.trim())next.push({x,y,t});change(next)}
}
const marker=document.createElement('div');marker.id='marker';marker.hidden=true;$('paper').append(marker)
ink.onpointerleave=()=>marker.hidden=true
ink.onpointermove=e=>{if(erasing)return rub(e);marker.hidden=mode!=='type'||!!editor;if(!marker.hidden){let [x,y]=point(e);Object.assign(marker.style,{left:x*100+'%',top:y*100+'%',height:ink.clientWidth*.026+'px'})}if(stroke&&e.isPrimary){stroke.p.push(point(e));draw(ink,[{p:stroke.p.slice(-2)}])}}
ink.onpointerup=rub
ink.onlostpointercapture=e=>{
 if(erasing&&erasing.id===e.pointerId){
  const op=erasing;erasing=null
  if(op.page===index&&op.items!==state.pages[index])change(op.items)
  return
 }
 if(stroke){change([...state.pages[index],stroke]);stroke=null}}
$('finish').onclick=()=>session?modal('Сдать работу?','<p>Учитель получит ваш PDF. После отправки изменить его нельзя.</p>','Отправить учителю',asyncExport):modal('Завершить работу?','<p>Скачается PDF со всеми ответами. Передайте его учителю самостоятельно. Контроль остановится.</p><label><input style="width:auto" type=checkbox id=clear> Удалить черновик после скачивания</label>','Скачать PDF',asyncExport)
function asyncExport(){
 editor?.blur();let clear=$('clear')?.checked;busy=true;let deadline=state.end;stop();state.end=0;tick();if(!session)save();checkScreen();if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
 let cover=document.createElement('dialog');cover.textContent='Подготовка PDF…';document.body.append(cover);cover.oncancel=e=>e.preventDefault();cover.showModal()
 ;(async()=>{try{
 let result=await PDFLib.PDFDocument.create()
 for(let i=0;i<doc.numPages;i++){
 let c=document.createElement('canvas');await render(i,c);stamp(c);draw(c,state.pages[i])
 let img=await result.embedJpg(c.toDataURL('image/jpeg',.96)),width=c.width/2,height=c.height/2
 result.addPage([width,height]).drawImage(img,{width,height})
 }
 if(session){
 let data=await result.save()
 try{
 try{await api('/api/'+session.code+'/record/'+session.id,{method:'POST',body:JSON.stringify({events:state.events||[],logs:state.logs,started:state.started,ended:Date.now()})})}catch{state.logs.push('Журнал не передан')}
 await api('/api/'+session.code+'/send/'+session.id,{method:'POST',body:data,headers:{student:encodeURIComponent(session.name)}})
 finished=true;clearInterval(liveTimer);localStorage.removeItem(key);sessionStorage.removeItem('attempt')
 cover.remove();panel('<h2>Работа сдана</h2><p>Учитель получил ваш PDF.</p><button class=solid id=home>Готово</button>');entry.oncancel=e=>e.preventDefault();$('home').onclick=()=>location.reload();return
 }catch(e){download(new Blob([data],{type:'application/pdf'}),'Резервная копия.pdf');toast(e.message+' Скачана резервная копия. Повторите отправку.');return}
 }
 let link=document.createElement('a');link.href=URL.createObjectURL(new Blob([await result.save()],{type:'application/pdf'}));link.download='Ответы_'+$('name').textContent;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
 if(clear){localStorage.removeItem(key);await openPDF(bytes,$('name').textContent,demoMode)}
 }catch{toast('Ошибка экспорта. Черновик оставлен.')}finally{busy=false;cover.remove();if(!finished&&session){state.end=deadline;save();tick();checkScreen()}}})()
}
function tick(){
 if(!state||finished)return
 let active=!!state.end; $('switch').disabled=active||busy
 let t=active?Math.max(0,Math.ceil((state.end-(state.pauseAt||Date.now()))/1000)):Math.min(600,Math.max(0,Number($('minutes').value)||0))*60
 $('paper').inert=paused||!!active&&!t;$('paper').style.visibility=session&&(!active||paused)?'hidden':'';$('pages').style.visibility=$('paper').style.visibility;$('finish').disabled=!!session&&!active;$('start').disabled=paused||active;
 $('clock').textContent=new Date(t*1000).toISOString().slice(11,19)
 $('minutes').disabled=!!session;$('rooms').disabled=active;$('upload').disabled=active||!!session;$('minutes').parentNode.style.display=active?'none':'flex'
 $('start').textContent=active?(t?'Тест идёт':'Время вышло'):'Начать тест'
}
setInterval(tick,1000)
$('minutes').oninput=tick
const lock=$('lock')
lock.oncancel=e=>e.preventDefault()
function checkScreen(){
 let blocked=!!state?.end&&fullscreen()&&!document.fullscreenElement
 document.body.classList.toggle('blocked',blocked)
 if(!blocked){lock.close();return}
 if(!lock.open){
 state.logs.push(new Date().toTimeString().slice(0,8)+' Выход из полного экрана')
 logs();save();lock.showModal()
 }
}
document.addEventListener('fullscreenchange',checkScreen)
async function enter(){
 try{
 if(fullscreen())await document.documentElement.requestFullscreen()
 if(!state.end){state.started=Date.now();state.end=Date.now()+60000*(Number($('minutes').value)+(state.extra||0));save();tick();pulse()}
 checkScreen()
 }catch{
 let msg='Браузер не разрешил полный экран. Откройте сайт в отдельной вкладке на компьютере.'
 if(lock.open)$('reason').textContent=msg;else toast(msg)
 }
}
$('start').onclick=()=>{if($('minutes').reportValidity())enter()}
$('resume').onclick=enter
$('endEarly').onclick=()=>{if(dlg.open)dlg.close();$('finish').click()}
let stream,ctx,model,timer,conditions={},last={},generation=0
function logs(){$('total').textContent=state.logs.length;$('log').textContent=state.logs.slice().reverse().map(logLine).join('\n')||'Событий пока нет'}
function warn(msg,on,delay){
 let now=Date.now()
 if(!on){delete conditions[msg];return}
 conditions[msg]??=now
 if(now-conditions[msg]>=delay&&now-(last[msg]||0)>18000){last[msg]=now;toast(msg);state.logs.push(new Date().toTimeString().slice(0,8)+' '+msg);logs();save()}
}
document.addEventListener('visibilitychange',()=>{if(state?.end&&(stream||tracked()))warn('Вкладка скрыта',document.hidden,0)})
function stop(){
 if(stream&&state?.end&&!busy&&tracked())warn('Контроль отключён',true,0)
 generation++;clearInterval(timer);timer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;ctx?.close();ctx=null;video.srcObject=null;$('off').style.display='grid';$('vs').textContent=$('ms').textContent='Выкл.';$('monitor').textContent='Включить контроль';$('monitor').disabled=false
}
window.addEventListener('pagehide',stop)
$('monitor').onclick=()=>stream?stop():modal('Камера и микрофон','<p>Браузер проверяет наличие лица, повороты головы, движения губ, громкость и смену вкладки. Аудио и видео не записываются. Время предупреждений сохраняется на устройстве.</p><p>Возможны ошибки. Уведомления не влияют на оценку. Контроль можно отключить.</p>','Включить',()=>{begin()})
async function begin(){
 let id=++generation;$('monitor').disabled=true;$('monitor').textContent='Подключение…'
 try{
 ctx=new AudioContext();await ctx.resume()
 let s=await navigator.mediaDevices.getUserMedia({video:{width:480},audio:true})
 if(id!==generation){s.getTracks().forEach(t=>t.stop());return}
 stream=s;video.srcObject=s;await video.play()
 let a=ctx.createAnalyser();ctx.createMediaStreamSource(s).connect(a);let samples=new Float32Array(a.fftSize)
 let {FilesetResolver,FaceLandmarker}=await import('./vision_bundle.mjs')
 model??=await FaceLandmarker.createFromOptions(await FilesetResolver.forVisionTasks('./wasm'),{baseOptions:{modelAssetPath:'./face.task'},runningMode:'VIDEO',numFaces:2})
 if(id!==generation)return
 $('off').style.display='none';$('vs').textContent='Вкл.';$('monitor').disabled=false;$('monitor').textContent='Отключить контроль'
 conditions={};last={};let mouth=[]
 timer=setInterval(()=>{
 try{
 if(s.getTracks().some(t=>t.readyState!=='live'))throw Error()
 a.getFloatTimeDomainData(samples);let rms=Math.sqrt(samples.reduce((v,x)=>v+x*x,0)/samples.length)
 $('ms').textContent=rms>.05?'Громко':'Вкл.';warn('Пожалуйста, соблюдайте тишину',rms>.05,1300)
 let faces=model.detectForVideo(video,performance.now()).faceLandmarks,f=faces[0]
 warn('Вернитесь в кадр',!f,3500);warn('В кадре несколько лиц',faces.length>1,2500)
 warn('Вернитесь к экрану',f&&Math.abs((f[1].x-f[33].x)/(f[263].x-f[33].x)-.5)>.33,5000)
 if(f){mouth.push(Math.abs(f[13].y-f[14].y)/Math.abs(f[152].y-f[10].y));if(mouth.length>14)mouth.shift()}else mouth=[]
 warn('Заметно движение губ. Пожалуйста, не разговаривайте',mouth.filter((x,i)=>i&&Math.abs(x-mouth[i-1])>.024).length>=5,1200)
 }catch{stop();toast('Контроль прерван. Проверьте устройства.')}
 },180)
 }catch(e){if(id===generation){stop();toast('Не удалось включить контроль. Проверьте разрешения камеры и микрофона.')}console.error(e)}
}

const entry=$('entry')
function panel(html){
 clearInterval(watchTimer);entry.classList.remove('wide')
 entry.innerHTML='<div class="row brand"><b>ADAL TEST · №73</b><button id=swap>'+language+'</button></div>'+html+'<p id=msg role=alert></p>'
 $('swap').onclick=translate; entry.scrollTop=0;if(!entry.open)entry.showModal()
 entry.oncancel=null
}
function bind(id,fn){$(id).onclick=async e=>{
 let b=e.currentTarget;b.disabled=true
 try{$('msg').textContent='';await fn()}catch(err){$('msg').textContent=err.message}finally{b.disabled=false}
}}
async function api(url,opts={}){
 let r=await fetch(url,{...opts,cache:'no-store'})
 if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'Ошибка подключения')
 return r
}
function download(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function menu(){
 panel('<h2>Войти в класс</h2><div class=row><button class=on>Ученик</button><button id=teach>Учитель</button></div><label>Код работы<input id=code maxlength=8 placeholder="Введите 8 символов" autocomplete=off></label><label>Имя и класс или псевдоним<input id=student maxlength=80 placeholder="Например, Алия · 8А" autocomplete=off></label><button class=solid id=join>Открыть задание</button><small>Ответы поступят учителю после нажатия «Сдать работу».</small><button id=solo>Продолжить без кода</button>')
 bind('teach',teacher);bind('solo',()=>entry.close())
 bind('join',async()=>{
 let code=$('code').value.trim().toUpperCase(),name=$('student').value.trim()
 if(!/^[A-Z2-9]{8}$/.test(code)||!name)throw Error('Укажите код и имя')
 let prev=JSON.parse(sessionStorage.getItem('attempt')||'null')
 let {mode,minutes}=await (await api('/api/'+code+'/info')).json()
 panel('<h2>Правила работы</h2><b>'+modes[mode]+' · '+minutes+' '+tr('мин')+'</b><p>'+rules[mode]+'</p><p>Учитель увидит имя, статус, страницу и сданный PDF. Записи звука и видео не передаются.</p><label><input style="width:auto" type=checkbox id=agree> Я ознакомился с условиями и выполню работу самостоятельно, используя только разрешённые материалы.</label><div class=row><button id=back>Назад</button><button class=solid id=go>Продолжить</button></div>')
 bind('back',menu);bind('go',async()=>{if(!$('agree').checked)throw Error('Подтвердите ознакомление');await join(prev?.name===name&&prev.code===code?prev:{code,name,id:crypto.randomUUID()})})
 })
}
async function join(attempt){
 let r=await api('/api/'+attempt.code+'/task/'+attempt.id,{headers:{student:encodeURIComponent(attempt.name)}})
 attempt.mode=r.headers.get('mode');attempt.v=Number(r.headers.get('variant'))+1
 $('monitor').closest('section').hidden=attempt.mode!=='plus'
 $('start').closest('section').insertAdjacentHTML('beforeend','<p id=signal></p><b id=note></b>')
 session=attempt;sessionStorage.setItem('attempt',JSON.stringify(session))
 $('minutes').value=r.headers.get('minutes');$('upload').hidden=true;$('rooms').hidden=true
 $('finish').innerHTML='Сдать работу'
 entry.close()
 await openPDF(new Uint8Array(await r.arrayBuffer()),session.name+' · '+session.code+' · '+tr('Вариант')+' '+session.v)
 if(state.end&&tracked())warn('Повторный вход',true,0)
 liveTimer=setInterval(pulse,10000);pulse()
 if(session.mode==='plus'&&!state.end)$('monitor').click()
}
function teacher(){
 if(!account)return login()
 
 panel('<h2>Кабинет учителя</h2><div class=row><button id=back>Ученик</button><button class=on>Учитель</button></div><label>Название работы<input id=titleInput maxlength=100></label><label>Варианты PDF · до 8 файлов, всего до 30 МБ<input multiple id=task type=file accept="application/pdf"></label><label>Режим<select id=mode></select></label><small id=rule></small><label>Время в минутах<input id=duration type=number min=1 max=600 value=45></label><button id=create class=solid>Создать код работы</button><h3 style="margin:22px 0 10px">Мои работы</h3><div id=recent></div><details><summary>Открыть по ключу учителя</summary><input id=secret placeholder="Код и ключ через точку"><button id=restore class=border>Открыть</button></details><small>На общем компьютере не сохраняйте ключ. Перед передачей компьютера ученику закройте кабинет.</small>')
 $('back').textContent=tr('Выйти');bind('back',logout)
 for(let [k,v] of Object.entries(modes))$('mode').add(new Option(v,k))
 $('mode').value='standard';$('mode').onchange=()=>$('rule').textContent=rules[$('mode').value];$('mode').onchange()
 $('recent').insertAdjacentHTML('beforebegin','<details><summary>Ключ кабинета</summary><p id=access></p></details>')
 $('access').textContent=account
 let saved=JSON.parse(localStorage.getItem('myrooms')||'[]')
 let box=$('recent')
 api('/api/history',{headers:{account}}).then(r=>r.json()).then(items=>{
 for(let item of [...items,...saved.filter(x=>!items.some(y=>y.code===x.code))]){let b=document.createElement('button');b.textContent=item.code+' · '+item.title.slice(0,35);b.onclick=()=>dashboard(item);box.append(b)}}).catch(()=>{box.textContent=tr('Ошибка подключения')})
 bind('restore',()=>{let [code,key]=$('secret').value.trim().split('.');if(!/^[A-Z2-9]{8}$/.test(code)||!key)throw Error('Проверьте ключ');dashboard({code,key,title:'Контрольная работа'})})
 bind('create',async()=>{
 let files=[...$('task').files],f=files[0];if(!f||files.length>8||files.reduce((a,x)=>a+x.size,0)>31457280||!$('duration').reportValidity())throw Error('Выберите PDF и проверьте время')
 let form=new FormData();for(let file of files){form.append("pdf",file);let data=await file.arrayBuffer();let check=await pdf.getDocument({data:data.slice(0),isEvalSupported:false}).promise;await check.destroy()}
 let room=await (await api('/api/create',{method:'POST',headers:{account,title:encodeURIComponent($('titleInput').value.trim()||f.name),mode:$('mode').value,minutes:$('duration').value},body:form})).json()
 dashboard(room)
 })
}
function dashboard(room){
 let {code,key,title}=room,headers={teacher:key},base='/api/'+code+'/'
 panel('<div class=row><button id=back>← Мои работы</button></div><h3 id=title></h3><p>Код для учеников</p><code id=out></code><div class=row><button id=copy class=border>Копировать приглашение</button><button id=keep></button></div><details><summary>Личный ключ учителя</summary><p id=private></p></details><small>Сохраните ключ отдельно для доступа с другого устройства. Ученикам отправьте только ссылку и код.</small><div class=row><b id=amount>Ответы</b><button id=refresh class=border>Обновить</button></div><div id=received></div><button id=close>Закрыть приём работ</button>')
 $('title').textContent=title;$('out').textContent=code;$('private').textContent=code+'.'+key
 bind('back',teacher);bind('copy',async()=>{await navigator.clipboard.writeText(location.origin+'/ — код работы '+code);$('copy').textContent='Скопировано'})
 let saved=JSON.parse(localStorage.getItem('myrooms')||'[]')
 function label(){$('keep').textContent=saved.some(x=>x.code===code)?'Забыть на устройстве':'Сохранить на устройстве'}
 label();bind('keep',()=>{saved=saved.some(x=>x.code===code)?saved.filter(x=>x.code!==code):[room,...saved];localStorage.setItem('myrooms',JSON.stringify(saved));label()})
 bind('close',async()=>{if(confirm(lang==='kk'?'Жұмыс қабылдауды тоқтатасыз ба?':'Закрыть доступ к заданию и остановить приём ответов?')){await api(base+'close',{headers,method:'POST'});$('refresh').click()}})
 entry.classList.add('wide');$('keep').hidden=!!account
 $('received').insertAdjacentHTML('beforebegin','<div class=row><button class=border id=archive>Скачать ZIP</button><button class=border id=table>Таблица Excel</button><small id=updated></small></div><div id=alerts></div>')
 let items=[],box=$('received'),previous='',loading=false
 const get=async path=>(await api(base+path,{headers})).blob()
 const status=i=>tr(i.time?'Сдано':Date.now()-new Date(i.seen).getTime()>35000?'Нет связи':({active:'Выполняет',away:'Вне экрана',paused:'Пауза',expired:'Время вышло',ready:'Подключён'})[i.status]||'Подключён')
 const variant=i=>Number(i.v||0)+1
 const button=(row,label,fn)=>{let b=document.createElement('button');b.textContent=tr(label);b.className='border';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){if($('msg'))$('msg').textContent=e.message}finally{b.disabled=false}};row.append(b)}
 function details(i,html){
 panel('<div class=row><button id=return>← '+tr('Класс')+'</button><b id=person></b></div>'+html)
 $('person').textContent=i.name;bind('return',()=>dashboard(room))
 }
 async function inspect(i){
 let data=await (await api(base+'record/'+i.id,{headers})).json()
 details(i,'<h3>Журнал событий</h3><pre id=events></pre><div id=replay></div>')
 $('events').textContent=(data.logs||[]).map(logLine).join('\n')||tr('Событий пока нет')
 if(!data.events?.length)return
 let area=$('replay')
 area.innerHTML='<h3>История выполнения</h3><div class=row><button class=border id=play>Воспроизвести</button><span id=step></span></div><input type=range id=seek min=0 value=0><canvas id=frame></canvas>'
 const source=await pdf.getDocument({data:new Uint8Array(await (await get('source/'+i.id)).arrayBuffer()),isEvalSupported:false}).promise
 if(!area.isConnected)return
 let events=data.events,seek=$('seek'),running=false,version=0,lastPage=-1,bg
 seek.max=events.length
 async function frame(){
 let num=+seek.value,ev=events[num-1],n=ev?.i||0,token=++version,arr=[]
 for(let k=0;k<num;k++){let e=events[k];if(e.i===n){arr.length=Math.min(arr.length,e.at);arr.push(...e.add)}}
 if(lastPage!==n){
 let page=await source.getPage(n+1),v=page.getViewport({scale:1050/page.getViewport({scale:1}).width}),c=document.createElement('canvas')
 c.width=v.width;c.height=v.height;await page.render({canvasContext:c.getContext('2d'),viewport:v}).promise
 if(token!==version||!area.isConnected)return
 bg=c;lastPage=n
 }
 let c=$('frame');c.width=bg.width;c.height=bg.height;c.getContext('2d').drawImage(bg,0,0);draw(c,arr)
 $('step').textContent=num+' / '+events.length+' · '+tr('Страница')+' '+(n+1)+' · '+(ev?new Date(ev.t).toLocaleTimeString():'')
 }
 seek.oninput=frame
 $('play').onclick=async()=>{
 running=!running;if(!running){$('play').textContent=tr('Воспроизвести');return}
 $('play').textContent=tr('Пауза');if(+seek.value===events.length)seek.value=0
 while(running&&area.isConnected&&entry.open&&+seek.value<events.length){seek.value++;await frame();await new Promise(r=>setTimeout(r,260))}
 running=false;if(area.isConnected)$('play').textContent=tr('Воспроизвести')
 }
 await frame()
 }
 function rowFor(i){
 let row=document.createElement('section'),head=document.createElement('div');head.className='row';row.append(head)
 head.innerHTML='<b></b><em></em>';head.firstChild.textContent=i.name;head.lastChild.textContent=status(i)
 let info=document.createElement('small');info.textContent=[tr('Вариант')+' '+variant(i),tr('Страница')+' '+(i.page||1),tr('Камера и микрофон')+' '+tr(i.av==='1'?'Вкл.':'Выкл.'),tr('Предупреждения')+' '+(i.warnings||0),new Date(i.time||i.seen).toLocaleTimeString()].join(' · ');row.append(info)
 if(i.latest){let t=document.createElement('p');t.textContent=logLine(i.latest);row.append(t)}
 let actions=document.createElement('div');actions.className='row actions';row.append(actions)
 button(actions,'Журнал и повтор',()=>inspect(i))
 if(i.time){
 button(actions,'Просмотр',async()=>{
 let blob=await get('work/'+i.id),d=await pdf.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false}).promise
 details(i,'<button class=solid id=save>Скачать</button><div id=sheets></div>');bind('save',()=>download(blob,i.name+'.pdf'))
 let sheets=$('sheets')
 for(let n=1;n<=d.numPages&&sheets.isConnected;n++){let p=await d.getPage(n),c=document.createElement('canvas'),v=p.getViewport({scale:1100/p.getViewport({scale:1}).width});c.width=v.width;c.height=v.height;sheets.append(c);await p.render({viewport:v,canvasContext:c.getContext('2d')}).promise}
 })
 button(actions,'Скачать',async()=>download(await get('work/'+i.id),i.name+'.pdf'))
 }else{
 const send=async obj=>{await api(base+'control/'+i.id,{method:'POST',headers,body:JSON.stringify(obj)});$('alerts').textContent=tr('Команда отправлена')+' · '+i.name}
 button(actions,'Сообщение',()=>{let text=prompt(tr('Сообщение ученику'));if(text)return send({text})})
 button(actions,'+5 мин',()=>send({add:5}))
 button(actions,i.status==='paused'?'Продолжить':'Пауза',()=>send({paused:i.status!=='paused'}))
 }
 return row
 }
 async function update(){
 if(loading||!box.isConnected||!entry.open)return
 loading=true
 try{
 let result=await (await api(base+'list',{headers})).json()
 if(!box.isConnected)return
 items=result.items;let sent=items.filter(x=>x.time).length
 $('amount').textContent=tr('Сдано')+' '+sent+' / '+items.length;$('close').hidden=result.closed
 $('updated').textContent=(result.closed?tr('Приём завершён')+' · ':'')+new Date().toLocaleTimeString()
 $('archive').disabled=!sent;$('table').disabled=!items.length
 let hash=JSON.stringify(items.map(i=>[i,status(i)]))
 if(previous!==hash){previous=hash;box.replaceChildren(...items.map(rowFor));if(!items.length)box.textContent=tr('Ожидаем учеников')}
 }finally{loading=false}
 }
 bind('refresh',update)
 watchTimer=setInterval(()=>update().catch(()=>{if(box.isConnected)$('updated').textContent=tr('Нет связи')}),6000)
 bind('archive',async()=>{
 let files={},n=0
 for(let i of items.filter(x=>x.time)){let name=(++n)+'_'+i.name.replace(/[^\p{L}\p{N} _-]/gu,'_')
 files[name+'.pdf']=new Uint8Array(await (await get('work/'+i.id)).arrayBuffer())
 let data=await (await api(base+'record/'+i.id,{headers})).json()
 files[name+'.txt']=strToU8((data.logs||[]).map(logLine).join('\n')||tr('Событий пока нет'))
 }
 download(new Blob([zipSync(files,{level:0})],{type:'application/zip'}),code+'.zip')
 })
 bind('table',()=>excel(code,[['Ученик','Вариант','Статус','Предупреждения','Сдано'].map(tr),...items.map(i=>[i.name,variant(i),status(i),i.warnings||0,i.time?new Date(i.time).toLocaleString():''])]))
 $('refresh').click()
}
const modes={basic:tr('Обычный'),standard:tr('Стандартный'),plus:tr('Усиленный'),adapt:tr('Адаптированный')}
const rules={basic:tr('Таймер и статус работы. Без камеры и повтора.'),standard:tr('Полный экран, история правок, смена вкладок и вставка текста.'),plus:tr('Стандартный режим и добровольная проверка камеры и микрофона. Предупреждения видит учитель.'),adapt:tr('Без полного экрана, камеры и истории правок. Можно использовать вспомогательные средства.')}
const logLine=x=>String(x).replace(/^(\d\d:\d\d:\d\d )?(.*)$/,(_,t,s)=>(t||'')+tr(s))
function logout(){sessionStorage.removeItem('staff');account='';menu()}
function login(){
 panel('<h2>Кабинет учителя</h2><label>Ключ кабинета<input type=password id=token autocomplete=off></label><button class=solid id=accessIn>Войти</button><div class=row><button id=newStaff>Создать кабинет</button><button id=back>Назад</button></div><details><summary>Открыть по ключу учителя</summary><input id=legacy placeholder="Код и ключ через точку"><button id=openLegacy>Открыть</button><div id=oldRooms></div></details>')
 for(let room of JSON.parse(localStorage.getItem('myrooms')||'[]')){let b=document.createElement('button');b.textContent=room.code;b.onclick=()=>dashboard(room);$('oldRooms').append(b)}
 bind('openLegacy',()=>{let [code,key]=$('legacy').value.trim().split('.');if(!/^[A-Z2-9]{8}$/.test(code)||!key)throw Error('Проверьте ключ');dashboard({code,key,title:code})})
 bind('back',menu)
 const access=async token=>{await api('/api/history',{headers:{account:token}});sessionStorage.setItem('staff',token);account=token;teacher()}
 bind('accessIn',()=>access($('token').value.trim()))
 bind('newStaff',async()=>{
 let {token}=await (await api('/api/profile',{method:'POST'})).json()
 panel('<h2>Ключ кабинета</h2><p>Сохраните ключ в надёжном месте. Он открывает все ваши работы. Не передавайте его ученикам.</p><input id=token readonly><button class=border id=copyKey>Скопировать</button><button class=solid id=continue>Ключ сохранён. Войти</button>')
 $('token').value=token;bind('copyKey',async()=>{await navigator.clipboard.writeText(token);$('copyKey').textContent=tr('Скопировано')});bind('continue',()=>access(token))
 })
}
async function pulse(){
 if(!session||!state||finished||busy||syncing)return
 syncing=true
 try{
 let status=paused?'paused':!state.end?'ready':state.end<Date.now()?'expired':tracked()&&(!document.fullscreenElement||document.hidden)?'away':'active'
 let c=await (await api('/api/'+session.code+'/pulse/'+session.id,{method:'POST',body:JSON.stringify({status,av:!!stream&&!!timer,page:index+1,logs:state.logs.slice(-100)}),signal:AbortSignal.timeout(9000)})).json()
 if(busy||finished)return
 if(c.extra>(state.extra||0)){if(state.end)state.end+=(c.extra-(state.extra||0))*60000;state.extra=c.extra;save()}
 if(c.paused&&!state.pauseAt&&state.end){editor?.blur();state.pauseAt=Date.now();save()}
 if(!c.paused&&state.pauseAt){if(state.end)state.end+=Date.now()-state.pauseAt;delete state.pauseAt;save()}
 paused=!!c.paused
 $('signal').textContent=paused?tr('Учитель приостановил работу'):tr('Связь с учителем установлена')
 if(c.message&&lastSeen!==c.message.id){lastSeen=c.message.id;$('note').textContent=c.message.text;toast(c.message.text)}
 tick()
 }catch(e){if($('signal'))$('signal').textContent=tr(e.message.includes('закрыл')?e.message:'Нет связи')}finally{syncing=false}
}
document.addEventListener('paste',e=>{if(state?.end&&tracked()&&e.target===editor)warn('Вставка текста',true,0)})
window.addEventListener('offline',()=>{if(state?.end&&tracked())warn('Нет связи',true,0)})
window.addEventListener('online',()=>pulse())
entry.addEventListener('close',()=>{clearInterval(watchTimer);if(account){account='';sessionStorage.removeItem('staff')}})
function excel(code,rows){
 let f={},add=(k,v)=>f[k]=strToU8('<?xml version="1.0" encoding="UTF-8"?>'+v)
 let ns='http://schemas.openxmlformats.org/',rel=ns+'officeDocument/2006/relationships',sheet=ns+'spreadsheetml/2006/main'
 add('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
 const link=(kind,target)=>'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/'+kind+'" Target="'+target+'"/></Relationships>'
 add('_rels/.rels',link('officeDocument','xl/workbook.xml'));add('xl/_rels/workbook.xml.rels',link('worksheet','worksheets/sheet1.xml'))
 add('xl/workbook.xml','<workbook xmlns="'+sheet+'" xmlns:r="'+rel+'"><sheets><sheet name="ADAL TEST" sheetId="1" r:id="rId1"/></sheets></workbook>')
 add('xl/worksheets/sheet1.xml','<worksheet xmlns="'+sheet+'"><cols><col min="1" max="5" width="27" customWidth="1"/></cols><sheetData>'+rows.map(row=>'<row>'+row.map(v=>'<c t="inlineStr"><is><t>'+String(v).replace(/[\x00-\x1f]/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>')
 download(new Blob([zipSync(f)]),code+'.xlsx')
}
$('rooms').onclick=menu
const localOnly=new URL(import.meta.url).searchParams.has('demo')||location.hostname.endsWith('.github.io')
if(localOnly){$('rooms').hidden=true;let note=document.createElement('small');note.textContent='Демо · без отправки учителю';$('upload').before(note)}
let attempt=!localOnly&&JSON.parse(sessionStorage.getItem('attempt')||'null')
$('switch').textContent=language;$('switch').onclick=translate; if(!attempt&&account&&!localOnly){await openPDF(new Uint8Array(await (await fetch('./demo.pdf')).arrayBuffer()),'Алгебра · 8 класс.pdf',true);teacher()}else if(attempt){try{await join(attempt)}catch{sessionStorage.removeItem('attempt');location.reload()}}
else{await openPDF(new Uint8Array(await (await fetch('./demo.pdf')).arrayBuffer()),'Алгебра · 8 класс.pdf',true);if(!state.end&&!localOnly)menu()}
