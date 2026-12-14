const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {initial,update,address,allowed,check,save,load}=require('../src/registry')
const add=(c,i=1)=>update(c,'game',{name:'Jogo '+i,url:'https://jogo'+i+'.example',label:'Principal'})
test('Exemplo migra para o login preservando perfis e sessões da 0.2.0',t=>{
  const f=file(t),c=add(initial())
  c.games[0].url='https://tibialegends.net/'
  c.profiles[0].name='Exemplo'
  save(f,c)
  const expected=structuredClone(c)
  expected.games[0].url='https://play.tibialegends.net/'
  assert.deepEqual(load(f),expected)
  assert.deepEqual(load(f),expected)
  assert.deepEqual(JSON.parse(fs.readFileSync(f+'.bak','utf8')),c)
})
test('atalho manual vai direto ao jogo e mantém bloqueio de outras origens',()=>{
  const c=update(initial(),'game',{name:'Tibia',label:'Exemplo',url:'https://tibialegends.net'})
  const base=c.games[0].url
  assert.equal(base,'https://play.tibialegends.net/')
  assert.ok(allowed(base,base))
  assert.equal(allowed('https://outro.tibialegends.net/',base),false)
})
function file(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'idledeck-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return path.join(dir,'deck.json')
}
test('três jogos e cinco perfis, 100 trocas sem duplicação, fechamento e restauração',t=>{
  const f=file(t)
  let c=add(add(add(initial()),2),3)
  for(const name of ['QA','Secundária'])c=update(c,'add',{id:c.games[0].id,name})
  const ids=c.profiles.map(p=>p.id)
  for(let i=0;i<100;i++)c=update(c,'open',{id:ids[i%5]})
  assert.deepEqual(c.opened,ids)
  c=update(c,'close',{id:c.active})
  save(f,c)
  const r=load(f)
  assert.equal(r.profiles.length,5)
  assert.deepEqual(r.opened,ids.slice(0,4))
  assert.equal(r.active,ids[3])
  assert.equal(update(r,'open',{id:ids[4]}).active,ids[4])
})
test('renomear mantém UUID e impede duplicados no mesmo jogo',()=>{
  const c=add(initial()),id=c.active
  const result=update(c,'rename',{id,name:'Teste'})
  assert.equal(result.profiles[0].id,id)
  assert.throws(()=>update(result,'add',{id:c.games[0].id,name:' teste '}))
  assert.throws(()=>update(c,'rename',{id,name:' '}))
  assert.throws(()=>update(c,'open',{id:'desconhecido'}))
})
test('URLs de cadastro e navegação validam origem, credenciais e protocolos',()=>{
  for(const u of ['http://jogo.example','https://'+['a','b'].join(':')+'@jogo.example','file:///etc','javascript:alert(1)','https://127.0.0.1','https://jogo.example/?q=1','https://jogo.example/#inicio'])assert.throws(()=>address(u))
  const base=address('https://jogo.example/jogar')
  assert.ok(allowed('https://jogo.example/login?q=1',base))
  for(const u of ['https://jogo.example.evil.org','https://outro.example','https://'+ 'x' + '@jogo.example','http://jogo.example','data:text/plain,teste','https://jogo.example:123'])assert.equal(allowed(u,base),false)
})
test('mudança de domínio exige novo cadastro',()=>{
  const c=add(initial()),id=c.games[0].id
  assert.throws(()=>update(c,'edit',{id,url:'https://outro.example',name:'Novo'}))
  assert.equal(update(c,'edit',{id,url:'https://jogo1.example/play',name:'Atual'}).games[0].name,'Atual')
})
test('exclusão de jogo mantém perfis de outros jogos',()=>{
  let c=add(add(initial()),2)
  c=update(c,'delete',{id:c.games[1].id})
  assert.equal(c.profiles.length,1)
  assert.equal(c.active,c.profiles[0].id)
  c=update(c,'remove',{id:c.active})
  assert.equal(c.active,null)
  assert.equal(c.games.length,1)
})
test('configuração inválida é preservada e última cópia válida é recuperada',t=>{
  const f=file(t),c=add(initial())
  save(f,c);save(f,update(c,'keep'))
  fs.writeFileSync(f,'{')
  assert.deepEqual(load(f),c)
  assert.ok(fs.readdirSync(path.dirname(f)).some(s=>s.includes('.invalid-')))
  assert.throws(()=>check({...c,opened:['x']}))
})
test('sem backup válido o arquivo original fica intacto',t=>{
  const f=file(t)
  fs.writeFileSync(f,'quebrado')
  assert.throws(()=>load(f))
  assert.equal(fs.readFileSync(f,'utf8'),'quebrado')
})

