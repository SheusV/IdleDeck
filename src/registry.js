const fs=require('node:fs')
const {randomUUID}=require('node:crypto')
function name(s){
  if(typeof s!=='string'||!s.trim()||s.trim().length>40||/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(s))throw Error('Use um nome de 1 a 40 caracteres.')
  return s.trim()
}
function address(s){
  if(typeof s!=='string'||!/^https:\/\//i.test(s.trim())||s.length>2048)throw Error('Informe um endereço https:// válido.')
  let u
  try{u=new URL(s)}catch{throw Error('Endereço inválido.')}
  if(u.username||u.password||u.search||u.hash||u.port||!u.hostname.includes('.')||u.hostname.endsWith('.localhost')||/^[\d.]+$/.test(u.hostname))throw Error('Use o endereço HTTPS público sem login, porta, parâmetros ou fragmentos.')
  return u.href
}
function allowed(url,base){
  try{
    const u=new URL(url)
    return u.protocol==='https:'&&!u.username&&!u.password&&u.origin===new URL(base).origin
  }catch{return false}
}
function gameAddress(url){
  const normalized=address(url)
  return normalized==='https://tibialegends.net/'?'https://play.tibialegends.net/':normalized
}
function initial(){
  return {schemaVersion:1,games:[],profiles:[],opened:[],active:null,collapsed:false,energy:false,keep:true,restore:true,compact:false,track:false,compactOthers:false,limited:false}
}
function check(c){
  for(const flag of ['track','compactOthers','limited']){
    if(c[flag]===undefined)c[flag]=false
    if(typeof c[flag]!=='boolean')throw Error('Preferência de desempenho inválida.')
  }
  if(c.compact===undefined)c.compact=false
  if(typeof c.compact!=='boolean')throw Error('Opção de exibição inválida.')
  const fail=()=>{throw Error('Configuração inconsistente.')}
  if(c.schemaVersion!==1||!['games','profiles','opened'].every(k=>Array.isArray(c[k]))||
    !['collapsed','keep','energy','restore'].every(k=>typeof c[k]==='boolean'))fail()
  const ids=new Set(),names=new Set()
  for(const row of [...c.games,...c.profiles]){
    if(typeof row.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.id)||ids.has(row.id))fail()
    ids.add(row.id)
    if(row.name!==name(row.name))fail()
    const key=(c.games.includes(row)?'game':row.gameId)+'/'+row.name.toLowerCase()
    if(names.has(key))throw Error('Esse nome já está em uso.')
    names.add(key)
  }
  for(const g of c.games)if(address(g.url)!==g.url)fail()
  for(const p of c.profiles)if(!c.games.some(g=>g.id===p.gameId))fail()
  if(new Set(c.opened).size!==c.opened.length||c.opened.some(id=>!c.profiles.some(p=>p.id===id)))fail()
  if(c.opened.length?!c.opened.includes(c.active):c.active!==null)fail()
  return c
}
function update(current,cmd,d={}){
  const c=structuredClone(current)
  const get=rows=>{const r=rows.find(r=>r.id===d.id);if(!r)throw Error('Item não encontrado.');return r}
  function open(id){if(!c.opened.includes(id))c.opened.push(id);c.active=id}
  function add(gameId,label){
    const id=randomUUID()
    c.profiles.push({id,gameId,name:name(label)})
    open(id)
  }
  function close(id){
    c.opened=c.opened.filter(x=>x!==id)
    if(c.active===id)c.active=c.opened.at(-1)??null
  }
  switch(cmd){
    case 'game':{
      const id=randomUUID()
      c.games.push({id,name:name(d.name),url:gameAddress(d.url)})
      add(id,d.label)
      break
    }
    case 'edit':{
      const g=get(c.games),url=gameAddress(d.url)
      if(!allowed(url,g.url))throw Error('Para outro domínio, adicione um novo jogo.')
      g.name=name(d.name);g.url=url;break
    }
    case 'add':add(get(c.games).id,d.name);break
    case 'rename':get(c.profiles).name=name(d.name);break
    case 'open':open(get(c.profiles).id);break
    case 'close':close(get(c.profiles).id);break
    case 'remove':case 'delete':{
      const game=cmd==='delete'
      get(game?c.games:c.profiles)
      if(game)c.games=c.games.filter(g=>g.id!==d.id)
      c.profiles=c.profiles.filter(p=>{
        if((game?p.gameId:p.id)!==d.id)return true
        close(p.id);return false
      })
      break
    }
    case 'quality':
      c.keep=true
      c.limited=false
      c.compact=false
      c.compactOthers=false
      c.track=false
      break
    case 'limited':case 'track':case 'compactOthers':case 'compact':case 'collapsed':case 'restore':case 'energy':case 'keep':c[cmd]=!c[cmd];break
    default:throw Error('Comando inválido.')
  }
  return check(c)
}
function save(file,c){
  const data=JSON.stringify(check(c),null,2)
  const tmp=file+'.tmp'
  fs.writeFileSync(tmp,data,{flush:true})
  if(fs.existsSync(file)){
    fs.copyFileSync(file,file+'.bak.tmp')
    fs.renameSync(file+'.bak.tmp',file+'.bak')
  }
  fs.renameSync(tmp,file)
}
function load(file){
  const read=f=>check(JSON.parse(fs.readFileSync(f,'utf8')))
  if(!fs.existsSync(file)&&!fs.existsSync(file+'.bak'))return initial()
  let c
  try{c=read(file)}catch{
    let backup
    try{backup=read(file+'.bak')}catch{throw Error('Configuração ilegível. Os arquivos foram preservados.')}
    if(fs.existsSync(file))fs.renameSync(file,file+'.invalid-'+Date.now())
    c=backup
  }
  let changed=!fs.existsSync(file)
  for(const game of c.games){
    const url=gameAddress(game.url)
    if(url!==game.url){game.url=url;changed=true}
  }
  if(changed)save(file,c)
  return c
}
module.exports={initial,update,check,save,load,address,allowed}

