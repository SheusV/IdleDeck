const test=require('node:test')
const assert=require('node:assert/strict')
const {graphicsTest}=require('../src/performance')
test('A/B/A descarta aquecimento, compara 12 leituras de cada modo e mantém o sinal',()=>{
  const tick=graphicsTest(0,3)
  let result
  for(let i=1;i<=30;i++){
    const warm=[1,2,9,10,23,24].includes(i)
    const ram=warm?5000:i<=8?900:i<=22?850:940
    result=tick(i*10000,{ram,rawCPU:i>8&&i<=22?1.2:1,memory:{Gráficos:ram-500}})
    if(i===8)assert.equal(result.compact,true)
    if(i===22)assert.equal(result.compact,false)
    if(i<30)assert.equal(result.report,undefined)
  }
  assert.ok(result.report.includes('CPU +0.20 p.p. • Total -70 MiB • Gráficos -70 MiB'))
})
test('Teste rejeita intervalos longos e leituras sem memória',()=>{
  assert.ok(graphicsTest(0,2)(18000,{}).error)
  const tick=graphicsTest(0,2)
  tick(10000,{});tick(20000,{})
  assert.ok(tick(30000,{ram:null,rawCPU:1,memory:{Gráficos:10}}).error)
})
