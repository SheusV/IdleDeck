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
function gameBounds({width,height},collapsed,compact){
  const x=collapsed?62:252
  const w=Math.max(1,width-x),h=Math.max(1,height-56)
  const scale=compact?Math.min(1,640/w,360/h):1
  return {x,y:56,width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))}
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
  return {cpu:total.toFixed(1),ram:Number.isFinite(privateKB)?Math.round(privateKB/1024):null,detail}
}
module.exports={powerControl,gameBounds,usage}
