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
function paint(){draw(ink,state.pages[index],true);$('undo').disabled=!history.length;$('redo').disabled=!future.length}
function zoom(v){editor?.blur();z=Math.max(.5,Math.min(3,v));$('zoom').textContent=Math.round(z*100)+'%';$('paper').style.width=z*100+'%';$('paper').style.maxWidth=z*830+'px'}
async function show(n){
 editor?.blur()
 if(!doc||n<0||n>=doc.numPages)return
 let s=++seq,c=document.createElement('canvas');ink.style.pointerEvents='none';stroke=null
 await render(n,c);if(s!==seq)return
 index=n;c.id='base';$('base').replaceWith(c);ink.width=c.width;ink.height=c.height;ink.style.pointerEvents='auto';paint()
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
for(let id of ['pen','type'])$(id).onclick=()=>{mode=id;ink.style.cursor=id==='pen'?'crosshair':'text';for(let j of ['pen','type'])$(j).classList.toggle('on',id===j)}
function point(e){let r=ink.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]}
function change(next){history.push([index,state.pages[index]]);future=[];state.pages[index]=next;paint();save()}
function move(a,b){if(!a.length)return;let [i,p]=a.pop();b.push([i,state.pages[i]]);state.pages[i]=p;save();show(i)}
$('undo').onclick=()=>move(history,future);$('redo').onclick=()=>move(future,history)
ink.onpointerdown=e=>{
 if(!e.isPrimary||e.button)return
 if(!state.end&&!demoMode){toast('Нажмите «Начать тест», чтобы отвечать');return}
 editor?.blur();let [x,y]=point(e),arr=state.pages[index]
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
ink.onpointermove=e=>{marker.hidden=mode!=='type'||!!editor;if(!marker.hidden){let [x,y]=point(e);Object.assign(marker.style,{left:x*100+'%',top:y*100+'%',height:ink.clientWidth*.026+'px'})}if(stroke&&e.isPrimary){stroke.p.push(point(e));draw(ink,[{p:stroke.p.slice(-2)}])}}
ink.onlostpointercapture=()=>{if(stroke){change([...state.pages[index],stroke]);stroke=null}}
$('finish').onclick=()=>session?modal('Сдать работу?','<p>Учитель получит ваш PDF. После отправки изменить его нельзя.</p>','Отправить учителю',asyncExport):modal('Завершить работу?','<p>Скачается PDF со всеми ответами. Передайте его учителю самостоятельно. Контроль остановится.</p><label><input style="width:auto" type=checkbox id=clear> Удалить черновик после скачивания</label>','Скачать PDF',asyncExport)
function asyncExport(){
 let clear=$('clear')?.checked;stop();state.end=0;tick();save();checkScreen();if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
 let cover=document.createElement('dialog');cover.textContent='Подготовка PDF…';document.body.append(cover);cover.oncancel=e=>e.preventDefault();cover.showModal()
 ;(async()=>{try{
 let result=await PDFLib.PDFDocument.create()
 for(let i=0;i<doc.numPages;i++){
 let c=document.createElement('canvas');await render(i,c);draw(c,state.pages[i])
 let img=await result.embedJpg(c.toDataURL('image/jpeg',.96)),width=c.width/2,height=c.height/2
 result.addPage([width,height]).drawImage(img,{width,height})
 }
 if(session){
 let data=await result.save()
 try{
 await api('/api/'+session.code+'/send/'+session.id,{method:'POST',body:data,headers:{student:encodeURIComponent(session.name)}})
 localStorage.removeItem(key);sessionStorage.removeItem('attempt')
 cover.remove();panel('<h2>Работа сдана</h2><p>Учитель получил ваш PDF.</p><button class=solid id=home>Готово</button>');entry.oncancel=e=>e.preventDefault();$('home').onclick=()=>location.reload();return
 }catch(e){download(new Blob([data],{type:'application/pdf'}),'Резервная копия.pdf');toast(e.message+' Скачана резервная копия. Повторите отправку.');return}
 }
 let link=document.createElement('a');link.href=URL.createObjectURL(new Blob([await result.save()],{type:'application/pdf'}));link.download='Ответы_'+$('name').textContent;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
 if(clear){localStorage.removeItem(key);await openPDF(bytes,$('name').textContent,demoMode)}
 }catch{toast('Ошибка экспорта. Черновик оставлен.')}finally{cover.remove()}})()
}
function tick(){
 if(!state)return
 let active=!!state.end
 let t=active?Math.max(0,Math.ceil((state.end-Date.now())/1000)):Math.min(600,Math.max(0,Number($('minutes').value)||0))*60
 $('clock').textContent=new Date(t*1000).toISOString().slice(11,19)
 $('start').disabled=active;$('minutes').disabled=!!session;$('rooms').disabled=active;$('upload').disabled=active||!!session;$('minutes').parentNode.style.display=active?'none':'flex'
 $('start').textContent=active?(t?'Тест идёт':'Время вышло'):'Начать тест'
}
setInterval(tick,1000)
$('minutes').oninput=tick
const lock=$('lock')
lock.oncancel=e=>e.preventDefault()
function checkScreen(){
 let blocked=!!state?.end&&!document.fullscreenElement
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
 await document.documentElement.requestFullscreen()
 if(!state.end){state.end=Date.now()+60000*Number($('minutes').value);save();tick()}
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
function logs(){$('total').textContent=state.logs.length;$('log').textContent=state.logs.slice().reverse().join('\n')||'Событий пока нет'}
function warn(msg,on,delay){
 let now=Date.now()
 if(!on){delete conditions[msg];return}
 conditions[msg]??=now
 if(now-conditions[msg]>=delay&&now-(last[msg]||0)>18000){last[msg]=now;toast(msg);state.logs.push(new Date().toTimeString().slice(0,8)+' '+msg);logs();save()}
}
document.addEventListener('visibilitychange',()=>{if(stream)warn('Вкладка скрыта',document.hidden,0)})
function stop(){
 generation++;clearInterval(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;ctx?.close();ctx=null;video.srcObject=null;$('off').style.display='grid';$('vs').textContent=$('ms').textContent='Выкл.';$('monitor').textContent='Включить контроль';$('monitor').disabled=false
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
 entry.innerHTML=html+'<p id=msg role=alert></p>'
 if(!entry.open)entry.showModal()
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
 await join(prev?.name===name&&prev.code===code?prev:{code,name,id:crypto.randomUUID()})
 })
}
async function join(attempt){
 let r=await api('/api/'+attempt.code+'/task')
 session=attempt;sessionStorage.setItem('attempt',JSON.stringify(session))
 $('minutes').value=r.headers.get('minutes');$('upload').hidden=true;$('rooms').hidden=true
 $('finish').innerHTML='Сдать работу'
 entry.close()
 await openPDF(new Uint8Array(await r.arrayBuffer()),session.name+' · '+session.code)
}
function teacher(){
 panel('<h2>Кабинет учителя</h2><div class=row><button id=back>Ученик</button><button class=on>Учитель</button></div><label>Задание в PDF до 30 МБ<input id=task type=file accept="application/pdf"></label><label>Время в минутах<input id=duration type=number min=1 max=600 value=45></label><button id=create class=solid>Создать код работы</button><h3 style="margin:22px 0 10px">Мои работы</h3><div id=recent></div><details><summary>Открыть по ключу учителя</summary><input id=secret placeholder="Код и ключ через точку"><button id=restore class=border>Открыть</button></details><small>На общем компьютере не сохраняйте ключ. Перед передачей компьютера ученику закройте кабинет.</small>')
 bind('back',menu)
 let saved=JSON.parse(localStorage.getItem('myrooms')||'[]')
 for(let item of saved){let b=document.createElement('button');b.textContent=item.code+' · '+item.title.slice(0,35);b.onclick=()=>dashboard(item);$('recent').append(b)}
 bind('restore',()=>{let [code,key]=$('secret').value.trim().split('.');if(!/^[A-Z2-9]{8}$/.test(code)||!key)throw Error('Проверьте ключ');dashboard({code,key,title:'Контрольная работа'})})
 bind('create',async()=>{
 let f=$('task').files[0];if(!f||f.size>31457280||!$('duration').reportValidity())throw Error('Выберите PDF и проверьте время')
 let data=await f.arrayBuffer();let check=await pdf.getDocument({data:data.slice(0),isEvalSupported:false}).promise;await check.destroy()
 let room=await (await api('/api/create',{method:'POST',headers:{minutes:$('duration').value},body:data})).json()
 dashboard({...room,title:f.name})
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
 bind('close',async()=>{if(confirm('Закрыть доступ к заданию и остановить приём ответов?')){await api(base+'close',{headers,method:'POST'});$('refresh').click()}})
 bind('refresh',async()=>{
 let list=$('received'),{items,closed}=await (await api(base+'list',{headers})).json()
 if(!list.isConnected)return
 $('amount').textContent='Ответы · '+items.length;$('close').hidden=closed
 list.textContent=(closed?'Приём завершён. ':'')+(items.length?'':'Пока нет сданных работ.')
 for(let item of items.sort((a,b)=>b.time.localeCompare(a.time))){
 let row=document.createElement('div');row.className='row';row.innerHTML='<b></b><button class=border>Просмотр</button><button>Скачать</button>'
 row.firstChild.textContent=item.name+' · '+new Date(item.time).toLocaleString('ru-RU')
 let [view,save]=row.querySelectorAll('button')
 async function load(){return (await api(base+'work/'+item.id,{headers})).blob()}
 save.onclick=async()=>{try{download(await load(),item.name+'.pdf')}catch(e){$('msg').textContent=e.message}}
 view.onclick=async()=>{try{
 let blob=await load(),d=await pdf.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false}).promise
 panel('<div class=row><button id=back>← Ответы</button><b id=who></b><button id=save>Скачать</button></div><div id=sheets></div>')
 $('who').textContent=item.name;bind('back',()=>{d.destroy();dashboard(room)});bind('save',()=>download(blob,item.name+'.pdf'))
 let sheets=$('sheets')
 for(let n=1;n<=d.numPages&&sheets.isConnected;n++){let p=await d.getPage(n),c=document.createElement('canvas'),v=p.getViewport({scale:1100/p.getViewport({scale:1}).width});c.width=v.width;c.height=v.height;sheets.append(c);await p.render({viewport:v,canvasContext:c.getContext('2d')}).promise}
 }catch(e){if($('msg'))$('msg').textContent=e.message}}
 list.append(row)
 }
 })
 $('refresh').click()
}
$('rooms').onclick=menu
const localOnly=new URL(import.meta.url).searchParams.has('demo')||location.hostname.endsWith('.github.io')
if(localOnly){$('rooms').hidden=true;let note=document.createElement('small');note.textContent='Демо · без отправки учителю';$('upload').before(note)}
let attempt=!localOnly&&JSON.parse(sessionStorage.getItem('attempt')||'null')
if(attempt){try{await join(attempt)}catch{sessionStorage.removeItem('attempt');location.reload()}}
else{await openPDF(new Uint8Array(await (await fetch('./demo.pdf')).arrayBuffer()),'Алгебра · 8 класс.pdf',true);if(!state.end&&!localOnly)menu()}
