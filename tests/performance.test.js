const test=require('node:test')
const assert=require('node:assert/strict')
const {gameBounds,usage,powerControl}=require('../src/performance')
test('Compara duas etapas sem contar aquecimento e trata coleta incompleta',()=>{
  const read=require('../src/performance').compare()
  for(let i=0;i<40;i++){
    const v=i%20<3?99:i<20?2:1
    const result=read({rawCPU:v,ram:v*350,parts:{Jogos:v}},3)
    if(i===19)assert.equal(result.compact,true)
    if(i<39)assert.equal(result.report,undefined)
    else{
      assert.match(result.report,/Normal — CPU 2.00% · RAM privada 700 MiB/)
      assert.match(result.report,/Econômico — CPU 1.00% · RAM privada 350 MiB/)
    }
  }
  assert.match(require('../src/performance').compare()({},10).report,/interrompida/)
})
test('Modo econômico preserva a proporção e não amplia janelas pequenas',()=>{
  const size={width:1532,height:776}
  assert.deepEqual(gameBounds(size,false,true),{x:572,y:236,width:640,height:360})
  assert.deepEqual(gameBounds(size,false,false,true),{x:412,y:146,width:960,height:540})
  assert.deepEqual(gameBounds(size,false,false),{x:252,y:56,width:1280,height:720})
  assert.equal(gameBounds({width:450,height:200},true,true).width,388)
})
test('CPU por processo, sem dupla contagem e sem inventar memória ausente',()=>{
  const data=[1,2,3,4].map(pid=>({pid,type:pid===3?'GPU':'Tab',cpu:{percentCPUUsage:pid/10},memory:{privateBytes:1024}}))
  const result=usage(data,new Set([1]),2)
  assert.equal(result.cpu,'1.0')
  assert.equal(result.ram,4)
  assert.equal(result.detail,'Jogos 0.1% · Painel 0.2% · Gráficos 0.3% · Outros 0.4%')
  delete data[0].memory.privateBytes
  assert.equal(usage(data,new Set(),2).ram,null)
})
test('Bloqueio de suspensão somente com perfil aberto',()=>{
  let count=0
  const control=powerControl({start:()=>++count,stop:()=>--count,isStarted:()=>count>0})
  assert.equal(control(true,0),false)
  assert.equal(control(true,1),true)
  control(true,2)
  assert.equal(count,1)
  assert.equal(control(false,2),false)
})
const {accounts,history}=require('../src/performance')
test('Perfis distintos e processos compartilhados ficam separados',()=>{
  const data=[1,2].map(pid=>({pid,cpu:{percentCPUUsage:pid},memory:{privateBytes:pid*1024}}))
  const out=accounts(data,new Map([['a',1],['b',1],['c',2],['d',0]]))
  assert.deepEqual(out,{a:{shared:true},b:{shared:true},c:{cpu:2,ram:2}})
  delete data[1].memory.privateBytes
  assert.equal(accounts(data,new Map([['c',2]])).c.ram,null)
})
test('Médias e picos por conta respeitam os filtros e a privacidade',()=>{
  const h=history()
  for(const time of [0,1000,30000,930000]){
    const n=time/30000
    h.add(time,'janela',{rawCPU:n+1,ram:200,profiles:{privado:{cpu:n,ram:n||null},outro:{shared:true}}})
  }
  const stats=h.summary(930000,60,'privado')
  assert.equal(stats.count,3)
  assert.equal(stats.ram.mean,16)
  assert.equal(stats.cpu.peak,31)
  assert.equal(h.summary(930000,15,null).count,1)
  assert.equal(h.summary(930000,60,'outro').count,0)
  const csv=h.csv(930000)
  assert.equal(csv.includes('privado'),false)
  assert.equal(csv.includes('outro'),false)
  assert.equal(csv.includes('Conta 1'),true)
})
test('Histórico limitado a 24 horas e reinício de relógio',()=>{
  const h=history(),v={rawCPU:1,ram:256,profiles:{}}
  for(let i=0;i<=3000;i++)h.add(i*30000,'janela',v)
  assert.equal(h.summary(90000000,1440).count,2880)
  assert.equal(h.summary(90000000,1440).points.length,60)
  assert.equal(h.summary(180000000,1440).count,0)
  h.add(100,'janela',v)
  assert.equal(h.summary(100,1440).count,1)
})
test('Remoção, retorno e valores ausentes não reaproveitam dados antigos',()=>{
  const h=history()
  const log=(i,profiles)=>h.add(i*30000,'janela',{rawCPU:1,ram:256,profiles})
  for(let i=0;i<2880;i++)log(i,{p:{cpu:i,ram:i}})
  log(2880,{other:{cpu:0,ram:null}})
  log(2881,{p:{shared:true}})
  log(2882,{p:{cpu:0,ram:null}})
  const s=h.summary(2882*30000,1440,'p')
  assert.equal(s.count,2878)
  assert.equal(s.ram.peak,2879)
  assert.equal(s.cpu.delta,-3)
  assert.equal(s.points.at(-1),0)
  assert.equal(h.summary(2882*30000,15,'other').ram,null)
})
