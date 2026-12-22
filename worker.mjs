const uid=s=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s)
async function all(b,prefix){
 let cursor,items=[]
 do{let batch=await b.list({prefix,include:['customMetadata'],cursor});items.push(...batch.objects);cursor=batch.truncated?batch.cursor:null}while(cursor)
 return items
}
async function body(req,max=16384){
 const text=await req.text()
 if(text.length>max)throw Error()
 return JSON.parse(text)
}
const nameOf=req=>decodeURIComponent(req.headers.get('student')||'').trim().slice(0,80)
const getJSON=async(b,k)=>(await b.get(k))?.json()
const putJSON=(b,k,obj,meta={})=>b.put(k,JSON.stringify(obj),{customMetadata:meta})
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
const fail=(msg,status=400)=>json({error:msg},status)
const file=o=>new Response(o.body,{headers:{'Content-Type':'application/pdf','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'attachment; filename="work.pdf"'}})
async function read(req){
 const buf=await req.arrayBuffer()
 if(buf.byteLength>30*1024*1024||new TextDecoder().decode(buf.slice(0,5))!=='%PDF-')return null
 return buf
}
async function run(req,{BUCKET:b}){
 const url=new URL(req.url),path=url.pathname
 if(!path.startsWith('/api/'))return new Response('Не найдено',{status:404})
 if(req.headers.get('Origin')&&req.headers.get('Origin')!==url.origin)return fail('Доступ закрыт',403)
 if(!b)return fail('Хранилище не подключено',503)
 const post=req.method==='POST'
 const account=req.headers.get('account')
 const home=uid(account)?'staff/'+account+'/':null
 if(path==='/api/profile'&&post){
 const token=crypto.randomUUID()
 await b.put('staff/'+token+'/profile','1')
 return json({token})
 }
 if(path==='/api/history'){
 if(!home||!await b.head(home+'profile'))return fail('Проверьте ключ кабинета',403)
 const rooms=await all(b,home+'rooms/')
 return json(rooms.map(o=>({...JSON.parse(decodeURIComponent(o.customMetadata.room)),time:o.uploaded})).sort((a,b)=>new Date(b.time)-new Date(a.time)))
 }
 if(path==='/api/create'&&post){
 const multi=req.headers.get('content-type')?.includes('multipart/form-data')
 let files=multi?(await req.formData()).getAll('pdf'):[req]
 if(!files.length||files.length>8||files.reduce((s,f)=>s+(f.size||0),0)>31457280)return fail('До 8 файлов, суммарно до 30 МБ')
 const code=Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v%32]).join('')
 const key=crypto.randomUUID(),minutes=Number(req.headers.get('minutes'))
 const mode=req.headers.get('mode')||'standard'
 if(!['basic','standard','plus','adapt'].includes(mode)||!Number.isInteger(minutes)||minutes<1||minutes>600)return fail('Проверьте настройки')
 if(home&&!await b.head(home+'profile'))return fail('Проверьте ключ кабинета',403)
 const title=decodeURIComponent(req.headers.get('title')||'').slice(0,100)||code
 const room={code,key,minutes,title,mode,count:files.length}
 for(let i=files.length-1;i>=0;i--){
 let data=await read(files[i]);if(!data)return fail('Нужен PDF до 30 МБ')
 const created=await b.put(code+'/'+(i?'v'+i:'task'),data,{onlyIf:{etagDoesNotMatch:'*'},customMetadata:{key,mode,count:String(files.length),minutes:String(minutes)}})
 if(!created)return fail('Попробуйте ещё раз',409)
 }
 if(home)await putJSON(b,home+'rooms/'+code,room,{room:encodeURIComponent(JSON.stringify(room))})
 return json(room)
 }
 const match=path.match(/^\/api\/([A-Z2-9]{8})\/(info|task|send|list|close|work|pulse|record|control|source)(?:\/([a-f0-9-]{36}))?$/)
 if(!match)return fail('Проверьте код')
 const [,code,op,id]=match,p=code+'/',task=await b.head(p+'task')
 if(!task||id&&!uid(id))return fail('Работа не найдена',404)
 let {mode='standard',count='1',minutes}=task.customMetadata
 const teacher=!!task.customMetadata.key&&req.headers.get('teacher')===task.customMetadata.key
 const live=p+'live/'+id,control=p+'control/'+id,record=p+'record/'+id
 if(op==='info'||op==='task'||op==='send'||op==='pulse'||(op==='record'&&post)){
 if(await b.head(p+'closed'))return fail('Учитель закрыл приём работ',403)
 if(op==='info')return json({mode,count,minutes})
 if(op==='task'&&!post){
 let v=0
 if(id){
 let obj=await b.head(live)
 if(!obj){
 let name=nameOf(req);if(!name)return fail('Укажите имя или псевдоним')
 v=crypto.getRandomValues(new Uint32Array(1))[0]%Number(count)
 await putJSON(b,live,{}, {name:encodeURIComponent(name),v:String(v),status:'ready'})
 }else v=Number(obj.customMetadata.v)
 }
 let r=file(await b.get(p+(v?'v'+v:'task')));r.headers.set('minutes',minutes);r.headers.set('variant',v);r.headers.set('mode',mode);return r
 }
 if(!post||!id)return fail('Нет номера попытки')
 const info=(await b.head(live))?.customMetadata
 if(op==='pulse'||op==='record'){
 if(!info||await b.head(p+'answers/'+id))return fail('Попытка завершена',409)
 const x=await body(req,op==='pulse'?48000:12000000)
 if(op==='record'){
 if(!Array.isArray(x.events)||!Array.isArray(x.logs))return fail('Ошибка журнала')
 await putJSON(b,record,x);return json({ok:true})
 }
 const logs=Array.isArray(x.logs)?x.logs.slice(-100).map(t=>String(t).slice(0,160)):[]
 let meta={...info,status:['ready','active','away','paused','expired'].includes(x.status)?x.status:'ready',av:x.av?'1':'0',warnings:String(logs.length),latest:encodeURIComponent((logs.at(-1)||'').slice(0,100)),page:String(Number(x.page)||1)}
 await putJSON(b,live,{logs},meta)
 return json(await getJSON(b,control)||{})
 }
 const name=info?decodeURIComponent(info.name):nameOf(req)
 if(!name)return fail('Укажите имя или псевдоним')
 const data=await read(req)
 if(!data)return fail('Ответ должен быть в PDF до 30 МБ')
 await b.put(p+'answers/'+id,data,{onlyIf:{etagDoesNotMatch:'*'},customMetadata:{name:encodeURIComponent(name)}})
 return json({ok:true})
 }
 if(!teacher)return fail('Проверьте ключ учителя',403)
 if(op==='close'&&post){await b.put(p+'closed','1');return json({ok:true})}
 if(op==='list'){
 const [answers,students,closed]=await Promise.all([all(b,p+'answers/'),all(b,p+'live/'),b.head(p+'closed')])
 const rows=new Map()
 for(let o of students){let m=o.customMetadata,id=o.key.split('/').pop();rows.set(id,{...m,id,name:decodeURIComponent(m.name),latest:decodeURIComponent(m.latest||''),seen:o.uploaded})}
 for(let o of answers){let id=o.key.split('/').pop();rows.set(id,{...rows.get(id),id,name:decodeURIComponent(o.customMetadata.name),time:o.uploaded,status:'sent'})}
 return json({items:[...rows.values()],closed:!!closed,mode,minutes,count})
 }
 if(op==='control'&&post&&id){
 let x=await body(req),c=await getJSON(b,control)||{}
 if(x.text)c.message={text:String(x.text).slice(0,240),id:crypto.randomUUID()}
 if(typeof x.paused==='boolean')c.paused=x.paused
 if(Number.isInteger(x.add)&&x.add>0&&x.add<=120)c.extra=(c.extra||0)+x.add
 await putJSON(b,control,c);return json(c)
 }
 if(op==='record'&&id)return json(await getJSON(b,record)||await getJSON(b,live)||{})
 if(op==='source'&&id){let v=Number((await b.head(live))?.customMetadata.v||0);return file(await b.get(p+(v?'v'+v:'task')))}
 if(op==='work'&&id){let o=await b.get(p+'answers/'+id);if(o)return file(o)}
 return fail('Файл не найден',404)
}
export default {async fetch(req,env){try{return await run(req,env)}catch{return fail('Не удалось обратиться к хранилищу',503)}}}
