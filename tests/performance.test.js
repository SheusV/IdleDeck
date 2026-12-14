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
  assert.deepEqual(gameBounds(size,false,true),{x:252,y:56,width:640,height:360})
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
