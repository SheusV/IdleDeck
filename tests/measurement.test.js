const test=require('node:test')
const assert=require('node:assert/strict')
const {measurement}=require('../src/performance')
test('Médias ponderadas, picos e processos compartilhados',()=>{
  const tick=measurement(['secret','other'],0)
  let result
  for(let i=1;i<=30;i++){
    result=tick(i*10000-(i%2?1000:0),{rawCPU:i%2?1:3,ram:400,parts:{Jogos:1},
      profiles:{secret:{cpu:1,ram:120},other:i===2?{shared:true}:{cpu:2,ram:200}}},false)
  }
  assert.match(result.report,/Total • 2.10 . 3.00% • 400 . 400 MiB/)
  assert.match(result.report,/Conta 1 • 1.00 . 1.00% • 120 . 120 MiB/)
  assert.match(result.report,/Conta 2 • processo compartilhado/)
  assert.doesNotMatch(result.report,/secret|other|NaN/)
})

const {usage,processList}=require('../src/performance')
const sample=()=>['Browser','GPU','Tab','Tab','Tab','Utility','Unknown'].map((type,i)=>({
  pid:i+101,type,name:'secret',memory:{privateBytes:[120,301,50,213,252,60,8][i]*1024},cpu:{percentCPUUsage:0.1}
}))
test('Memória por grupo e por processo fecha com o total, sem nomes ou identificadores',()=>{
  const data=sample(),pids=new Map([['foo',104],['bar',105]])
  const m=usage(data,new Set(pids.values()),103)
  assert.equal(m.ram,1004)
  assert.deepEqual(m.memory,{Principal:120,Gráficos:301,Painel:50,Jogos:465,Serviços:60,Outros:8})
  const rows=processList(data,pids,103,['bar','foo'])
  assert.equal(rows[0].label,'Gráficos')
  assert.equal(rows[1].label,'Conta 1')
  assert.equal(rows.reduce((sum,r)=>sum+r.ram,0),1004)
  assert.doesNotMatch(JSON.stringify(rows),/pid|secret|foo|bar/)
  pids.set('bar',104)
  assert.equal(processList(data,pids,103,['bar','foo']).filter(r=>r.label==='Jogos compartilhados').length,1)
})
test('Compara as médias das seis primeiras e últimas leituras, sem imputar memória ausente',()=>{
  const tick=measurement([],0),data=sample()
  let result
  for(let i=1;i<=30;i++){
    data[0].memory.privateBytes=(i<=6?120:i>24?145:300)*1024
    result=tick(i*10000,usage(data,new Set([104,105]),103),false)
  }
  assert.ok(result.report.includes('1004 → 1029 MiB (+25 MiB)'))
  assert.match(result.report,/Gráficos .*301 . 301 MiB/)
  delete data[1].memory.privateBytes
  const m=usage(data,new Set(),103)
  assert.equal(m.ram,null)
  assert.equal(m.memory.Gráficos,null)
  assert.equal(m.memory.Principal,145)
})
