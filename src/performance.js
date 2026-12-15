function powerControl(api){
  let id
  return (enabled,count)=>{
    if(enabled && count>0){
      if(id===undefined) id=api.start('prevent-app-suspension')
    } else if(id!==undefined){
      api.stop(id)
      id=undefined
    }
    return id!==undefined && api.isStarted(id)
  }
}
function gameBounds({width,height},collapsed,compact,limited=false){
  const x=collapsed?62:252
  const w=Math.max(1,width-x),h=Math.max(1,height-56)
  const scale=compact?Math.min(1,640/w,360/h):limited?Math.min(1,960/w,540/h):1
  const bw=Math.max(1,Math.round(w*scale)),bh=Math.max(1,Math.round(h*scale))
  return {x:x+Math.floor((w-bw)/2),y:56+Math.floor((h-bh)/2),width:bw,height:bh}
}
function category(m,games,panel){
  if(games.has(m.pid))return 'Jogos'
  if(m.pid===panel)return 'Painel'
  if(m.type==='GPU')return 'Gráficos'
  if(m.type==='Browser')return 'Principal'
  if(m.type==='Utility')return 'Serviços'
  return 'Outros'
}
function processList(metrics,pids,panel,opened){
  const owners=new Map()
  opened.forEach((id,i)=>{
    const pid=pids.get(id)
    if(pid)owners.set(pid,owners.has(pid)?'Jogos compartilhados':'Conta '+(i+1))
  })
  return metrics.map(m=>({
    label:owners.get(m.pid)??category(m,owners,panel),
    ram:Number.isFinite(m.memory.privateBytes)?Math.round(m.memory.privateBytes/1024):null,
    cpu:m.cpu.percentCPUUsage
  })).sort((a,b)=>(b.ram??-1)-(a.ram??-1))
}
function usage(metrics,games,panel){
  const parts={Jogos:0,Painel:0,Gráficos:0,Outros:0}
  const memory={Jogos:0,Painel:0,Gráficos:0,Outros:0,Principal:0,Serviços:0}
  let total=0,privateKB=0
  for(const m of metrics){
    const group=category(m,games,panel)
    parts[group]??=0
    memory[group]+=(m.memory.privateBytes??NaN)/1024
    const value=m.cpu.percentCPUUsage
    parts[group]+=value
    total+=value
    privateKB+=m.memory.privateBytes??NaN
  }
  for(const key in memory)if(!Number.isFinite(memory[key]))memory[key]=null
  const detail=Object.entries(parts).map(([label,value])=>label+' '+value.toFixed(1)+'%').join(' · ')
  return {cpu:total.toFixed(1),rawCPU:total,parts,memory,ram:Number.isFinite(privateKB)?Math.round(privateKB/1024):null,detail}
}
function compare(){
  const sets=[[],[]]
  let stage=0,elapsed=0
  return (sample,seconds)=>{
    if(seconds>6||seconds<=0)return {report:'Medição interrompida por atraso na coleta. Tente novamente.'}
    const before=elapsed
    elapsed+=seconds
    if(before>=9)sets[stage].push({...sample,seconds})
    if(elapsed<60)return {}
    if(stage===0){stage=1;elapsed=0;return {compact:true}}
    const lines=sets.map((rows,i)=>{
      const duration=rows.reduce((s,r)=>s+r.seconds,0)
      const avg=f=>rows.reduce((s,r)=>s+f(r)*r.seconds,0)/duration
      const ram=rows.some(r=>r.ram===null)?'indisponível':Math.round(avg(r=>r.ram))+' MiB'
      const parts=Object.keys(rows[0].parts).map(k=>k+' '+avg(r=>r.parts[k]).toFixed(2)+'%').join(' · ')
      return (i?'Econômico':'Normal')+' — CPU '+avg(r=>r.rawCPU).toFixed(2)+'% · RAM privada '+ram+'\n'+parts
    })
    return {report:lines.join('\n\n')+'\n\nConfira se a hunt progrediu. As preferências anteriores foram restauradas.'}
  }
}
// A renderer shared by multiple profiles cannot be attributed to one of them.
function accounts(metrics,pids){
  const rows=new Map(metrics.map(m=>[m.pid,m]))
  const counts=new Map()
  for(const pid of pids.values())counts.set(pid,(counts.get(pid)||0)+1)
  const result={}
  for(const [id,pid] of pids){
    const m=rows.get(pid)
    if(!pid||!m)continue
    if(counts.get(pid)>1){result[id]={shared:true};continue}
    result[id]={cpu:m.cpu.percentCPUUsage,ram:Number.isFinite(m.memory.privateBytes)?Math.round(m.memory.privateBytes/1024):null}
  }
  return result
}
const CAPACITY=2880
// Store each profile in small pages. Allocate only for intervals when it exists.
function history(){
  const pageSize=96
  const pages=new Array(CAPACITY/pageSize)
  let sequence=0,last=-Infinity
  function add(time,mode,metrics){
    if(time<last){pages.fill(undefined);sequence=0;last=-Infinity}
    if(time-last<30000)return
    const index=sequence%CAPACITY,offset=index%pageSize,pageIndex=Math.floor(index/pageSize)
    let page=pages[pageIndex]
    if(!page)page=pages[pageIndex]={times:new Float64Array(pageSize),modes:[],series:new Map(),order:[]}
    // Keep rows from the previous rotation until their own slot is overwritten.
    const old=page.order[offset]
    if(old)for(const id of old){
      const s=page.series.get(id)
      s.cpu[offset]=NaN
      if(--s.size===0)page.series.delete(id)
    }
    const order=[]
    function store(id,cpu,ram){
      let s=page.series.get(id)
      if(!s){
        s={cpu:new Float64Array(pageSize).fill(NaN),ram:new Float64Array(pageSize),size:0}
        page.series.set(id,s)
      }
      s.cpu[offset]=cpu
      s.ram[offset]=ram??NaN
      s.size++
      order.push(id)
    }
    page.times[offset]=time
    page.modes[offset]=mode
    store('',metrics.rawCPU,metrics.ram)
    for(const id in metrics.profiles){
      const v=metrics.profiles[id]
      if(!v.shared)store(id,v.cpu,v.ram)
    }
    const prior=page.order[offset-1]||old
    page.order[offset]=prior&&prior.length===order.length&&order.every((id,k)=>prior[k]===id)?prior:order
    sequence++
    last=time
  }
  function startAt(now,minutes){
    let lo=Math.max(0,sequence-CAPACITY),hi=sequence
    const cutoff=now-minutes*60000
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2),slot=mid%CAPACITY
      if(pages[Math.floor(slot/pageSize)].times[slot%pageSize]<=cutoff)lo=mid+1
      else hi=mid
    }
    return lo
  }
  function summary(now,minutes,id){
    let count=0,ramCount=0,sum=0,peak=-Infinity,first,end,ramSum=0,ramPeak=-Infinity,ramFirst,ramEnd
    const points=[]
    for(let i=startAt(now,minutes);i<sequence;){
      const slot=i%CAPACITY,page=pages[Math.floor(slot/pageSize)],offset=slot%pageSize
      const s=page.series.get(id||'')
      const stop=Math.min(pageSize,offset+sequence-i)
      i+=stop-offset
      if(!s)continue
      for(let j=offset;j<stop;j++){
        const cpu=s.cpu[j]
        if(page.times[j]>now||!Number.isFinite(cpu))continue
        if(!count)first=cpu
        end=cpu
        sum+=cpu
        peak=Math.max(peak,cpu)
        points[count++%60]=cpu
        const ram=s.ram[j]
        if(Number.isFinite(ram)){
          if(!ramCount)ramFirst=ram
          ramCount++;ramEnd=ram;ramSum+=ram;ramPeak=Math.max(ramPeak,ram)
        }
      }
    }
    const pivot=count%60
    return {count,cpu:count?{mean:sum/count,peak,delta:end-first}:null,ram:ramCount?{mean:ramSum/ramCount,peak:ramPeak,delta:ramEnd-ramFirst}:null,
      points:count>60?points.slice(pivot).concat(points.slice(0,pivot)):points}
  }
  function csv(now){
    const names=new Map()
    const lines=['minuto;modo;origem;cpu_pct;privada_MiB']
    let first
    for(let i=startAt(now,1440);i<sequence;i++){
      const slot=i%CAPACITY,page=pages[Math.floor(slot/pageSize)],j=slot%pageSize
      const time=page.times[j]
      if(time>now)break
      first??=time
      const elapsed=((time-first)/60000).toFixed(2).replace('.',',')
      for(const id of page.order[j]){
        if(id&&!names.has(id))names.set(id,'Conta '+(names.size+1))
        const s=page.series.get(id)
        lines.push([elapsed,page.modes[j],id?names.get(id):'Total',s.cpu[j].toFixed(3).replace('.',','),Number.isFinite(s.ram[j])?s.ram[j]:''].join(';'))
      }
    }
    return lines.join('\r\n')+'\r\n'
  }
  return {add,summary,csv}
}
// A/B/A: two warm-up readings per transition, then 6 + 12 + 6 readings.
function graphicsTest(start,count){
  let last=start,n=0
  const stages=[[],[],[]]
  const avg=(rows,key)=>rows.reduce((v,r)=>v+r[key]*r.dt,0)/rows.reduce((v,r)=>v+r.dt,0)
  function summary(rows){
    return {cpu:avg(rows,'cpu'),ram:avg(rows,'ram'),gpu:avg(rows,'gpu')}
  }
  function format(v){
    return v.cpu.toFixed(2)+'% • '+Math.round(v.ram)+' MiB • '+Math.round(v.gpu)+' MiB'
  }
  return (now,m)=>{
    const dt=now-last
    last=now
    if(dt<8000||dt>13000)return {error:'Teste cancelado por irregularidade na coleta.'}
    n++
    const stage=n<=8?0:n<=22?1:2
    if(n>[2,10,24][stage]){
      const row={dt,cpu:m.rawCPU,ram:m.ram,gpu:m.memory?.Gráficos}
      if(!Object.values(row).every(Number.isFinite))return {error:'Teste cancelado por métricas incompletas.'}
      stages[stage].push(row)
    }
    if(n===8||n===22)return {compact:n===8}
    if(n<30)return {}
    const a=summary([...stages[0],...stages[2]]),b=summary(stages[1])
    const signed=(v,d=0)=>Number(v.toFixed(d))>0?'+'+v.toFixed(d):Number(v.toFixed(d)).toFixed(d)
    const lines=[new Date(now).toLocaleString('pt-BR')+' • '+count+' contas • '+Math.round((now-start)/1000)+' s',
      'Médias • CPU total / memória privada total / gráficos',
      'A • Tamanho normal   '+format(a),'B • Outras reduzidas   '+format(b),
      'Diferença B − A',
      'CPU '+signed(b.cpu-a.cpu,2)+' p.p. • Total '+signed(b.ram-a.ram)+' MiB • Gráficos '+signed(b.gpu-a.gpu)+' MiB',
      'A inicial   '+format(summary(stages[0])),'A final   '+format(summary(stages[2])),
      'Confira o progresso das contas antes de ativar a redução.']
    return {report:lines.join('\n')}
  }
}
function measurement(ids,start,duration=300000){
  let last=start,count=0,hidden=0
  const rows=new Map()
  const first=[],recent=[]
  function add(label,cpu,ram,dt){
    if(!rows.has(label))rows.set(label,{cpu:0,ram:0,maxCPU:0,maxRAM:0,valid:true})
    const row=rows.get(label)
    if(row.missing)return
    row.duration=(row.duration||0)+dt
    row.cpu+=cpu*dt
    row.maxCPU=Math.max(row.maxCPU,cpu)
    if(!Number.isFinite(ram))row.valid=false
    else {row.ram+=ram*dt;row.maxRAM=Math.max(row.maxRAM,ram)}
  }
  return (now,m,paused)=>{
    const dt=now-last
    if(dt<=0||dt>16000)return {error:'Medição interrompida por atraso na coleta.'}
    last=now
    count++
    if(paused)hidden++
    add('Total',m.rawCPU,m.ram,dt)
    add(paused?'Minimizado ou bandeja':'Janela aberta',m.rawCPU,m.ram,dt)
    if(first.length<6)first.push(m.ram)
    recent.push(m.ram)
    if(recent.length>6)recent.shift()
    for(const label of new Set([...Object.keys(m.parts),...Object.keys(m.memory||{})])){
      add(label,m.parts[label]??0,m.memory?.[label],dt)
    }
    ids.forEach((id,i)=>{
      const p=m.profiles[id]
      if(p&&!p.shared)add('Conta '+(i+1),p.cpu,p.ram,dt)
      else rows.set('Conta '+(i+1),{missing:true})
    })
    const elapsed=now-start
    if(elapsed<duration)return {}
    const lines=[new Date(now).toLocaleString('pt-BR'),'IdleDeck • '+Math.round(elapsed/1000)+' s • '+count+' leituras ('+hidden+' em segundo plano)',
      'CPU e memória privada • média / pico observado']
    for(const [label,r] of rows){
      if(r.missing){lines.push(label+' • processo compartilhado ou indisponível');continue}
      const ram=r.valid?' • '+Math.round(r.ram/r.duration)+' / '+Math.round(r.maxRAM)+' MiB':' • RAM indisponível'
      lines.push(label+' • '+(r.cpu/r.duration).toFixed(2)+' / '+r.maxCPU.toFixed(2)+'%'+ram)
    }
    if(first.every(Number.isFinite)&&recent.every(Number.isFinite)){
      const mean=a=>Math.round(a.reduce((x,y)=>x+y,0)/a.length)
      const a=mean(first),b=mean(recent)
      lines.push('Total • 6 primeiras e 6 últimas leituras (média)',
        a+' → '+b+' MiB ('+(b>a?'+':'')+(b-a)+' MiB)')
    }
    return {report:lines.join('\n')}
  }
}
module.exports={graphicsTest,processList,measurement,powerControl,gameBounds,usage,compare,accounts,history}


