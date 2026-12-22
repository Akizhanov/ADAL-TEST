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
 if(path==='/api/create'&&post){
 let data=await read(req)
 if(!data)return fail('Нужен PDF до 30 МБ')
 const code=Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v%32]).join('')
 const key=crypto.randomUUID(),minutes=Number(req.headers.get('minutes'))
 if(!Number.isInteger(minutes)||minutes<1||minutes>600)return fail('Укажите время от 1 до 600 минут')
 const created=await b.put(code+'/task',data,{onlyIf:{etagDoesNotMatch:'*'},customMetadata:{key,minutes:String(minutes)}})
 return created?json({code,key,minutes}):fail('Попробуйте ещё раз',409)
 }
 const match=path.match(/^\/api\/([A-Z2-9]{8})\/(task|send|list|close|work)(?:\/([a-f0-9-]{36}))?$/)
 if(!match)return fail('Проверьте код')
 const [,code,op,id]=match,p=code+'/',task=await b.head(p+'task')
 if(!task)return fail('Работа не найдена',404)
 if(op==='task'||op==='send'){
 if(await b.head(p+'closed'))return fail('Учитель закрыл приём работ',403)
 if(op==='task'&&!post){let r=file(await b.get(p+'task'));r.headers.set('minutes',task.customMetadata.minutes);return r}
 if(!post||!id)return fail('Нет номера попытки')
 const name=decodeURIComponent(req.headers.get('student')||'').trim()
 if(!name||name.length>80)return fail('Укажите имя или псевдоним')
 const data=await read(req)
 if(!data)return fail('Ответ должен быть в PDF до 30 МБ')
 await b.put(p+'answers/'+id,data,{onlyIf:{etagDoesNotMatch:'*'},customMetadata:{name:encodeURIComponent(name)}})
 return json({ok:true})
 }
 if(!task.customMetadata.key||req.headers.get('teacher')!==task.customMetadata.key)return fail('Проверьте ключ учителя',403)
 if(op==='close'&&post){await b.put(p+'closed','1');return json({ok:true})}
 if(op==='list'){
 let items=[],cursor
 do{let batch=await b.list({prefix:p+'answers/',include:['customMetadata'],cursor});for(const o of batch.objects)items.push({id:o.key.split('/').pop(),name:decodeURIComponent(o.customMetadata.name),time:o.uploaded});cursor=batch.truncated?batch.cursor:null}while(cursor)
 return json({items,closed:!!await b.head(p+'closed')})
 }
 if(op==='work'&&id){let o=await b.get(p+'answers/'+id);if(o)return file(o)}
 return fail('Файл не найден',404)
}
export default {async fetch(req,env){try{return await run(req,env)}catch{return fail('Не удалось обратиться к хранилищу',503)}}}
