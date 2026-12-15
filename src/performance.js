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
function usage(metrics,games,panel){
  const parts={Jogos:0,Painel:0,Gráficos:0,Outros:0}
  let total=0,privateKB=0
  for(const m of metrics){
    const group=games.has(m.pid)?'Jogos':m.pid===panel?'Painel':m.type==='GPU'?'Gráficos':'Outros'
    const value=m.cpu.percentCPUUsage
    parts[group]+=value
    total+=value
    privateKB+=m.memory.privateBytes??NaN
  }
  const detail=Object.entries(parts).map(([label,value])=>label+' '+value.toFixed(1)+'%').join(' · ')
  return {cpu:total.toFixed(1),rawCPU:total,parts,ram:Number.isFinite(privateKB)?Math.round(privateKB/1024):null,detail}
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
function history(){
  const slots=new Array(2880)
  let cursor=0,last=-Infinity
  const records=now=>slots.filter(r=>r&&r.time>now-86400000&&r.time<=now).sort((a,b)=>a.time-b.time)
  function add(time,mode,metrics){
    if(time<last){slots.fill(undefined);last=-Infinity;cursor=0}
    if(time-last<30000)return
    slots[cursor]={time,mode,cpu:metrics.rawCPU,ram:metrics.ram,profiles:metrics.profiles}
    cursor=(cursor+1)%slots.length
    last=time
  }
  function summary(now,minutes,id){
    const rows=records(now).filter(r=>r.time>now-minutes*60000)
    const values=rows.map(r=>id?r.profiles[id]:r).filter(v=>v&&!v.shared)
    function stats(key){
      const pts=values.map(v=>v[key]).filter(Number.isFinite)
      if(!pts.length)return null
      return {mean:pts.reduce((a,b)=>a+b,0)/pts.length,peak:Math.max(...pts),delta:pts.at(-1)-pts[0]}
    }
    return {count:values.length,cpu:stats('cpu'),ram:stats('ram'),points:values.slice(-60).map(v=>v.cpu)}
  }
  function csv(now){
    const names=new Map()
    const lines=['minuto;modo;origem;cpu_pct;privada_MiB']
    const rows=records(now)
    for(const r of rows){
      const elapsed=((r.time-rows[0].time)/60000).toFixed(2).replace('.',',')
      const line=(label,v)=>lines.push([elapsed,r.mode,label,v.cpu.toFixed(3).replace('.',','),v.ram??''].join(';'))
      line('Total',r)
      for(const [id,v] of Object.entries(r.profiles)){
        if(v.shared)continue
        if(!names.has(id))names.set(id,'Conta '+(names.size+1))
        line(names.get(id),v)
      }
    }
    return lines.join('\r\n')+'\r\n'
  }
  return {add,summary,csv}
}
module.exports={powerControl,gameBounds,usage,compare,accounts,history}
