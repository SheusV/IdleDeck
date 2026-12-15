const $=id=>document.getElementById(id)
const run=(cmd,data)=>deck.run(cmd,data)
const make=(tag,text,cls)=>{
  const node=document.createElement(tag)
  if(text!==undefined)node.textContent=text
  if(cls)node.className=cls
  return node
}
function button(text,fn,title,cls){
  const b=make('button',text,cls)
  b.type='button';b.title=title||text;b.onclick=fn
  return b
}
const shortcuts=[
  ['Tibia Legends Idle','https://play.tibialegends.net/','TL'],
  ['Lux Idle','https://luxidle.com.br/jogar','LX'],
  ['Baiak Idle','https://baiakidle.com/','BI']
]
let state,editing,timeout,signature
const profileRows=new Map()
const readouts=new Map()
let nextChart=0,latest,scope='',period=60,graph,statsBox,liveBox
function metric(v){
  if(!v)return 'Aguardando leitura'
  if(v.shared)return 'Processo compartilhado'
  return Number(v.cpu).toFixed(2)+'% · '+(v.ram===null?'—':v.ram+' MiB')
}
async function refreshMonitor(force=true){
  if(editing?.cmd!=='monitor')return
  const target=statsBox,selected=scope,minutes=period
  liveBox.textContent=metric(scope?latest?.profiles?.[scope]:latest)
  if(!force&&Date.now()<nextChart)return
  const result=await run('history',{id:scope,minutes:period})
  if(!result||editing?.cmd!=='monitor'||target!==statsBox||scope!==selected||period!==minutes)return
  nextChart=Date.now()+30000
  const value=(v,unit)=>Number.isFinite(v)?v.toFixed(unit==='%'?2:0)+unit:'—'
  target.replaceChildren()
  for(const [label,key,unit] of [['CPU','cpu','%'],['RAM','ram',' MiB']]){
    const row=make('div',undefined,'stat')
    row.append(make('b',label),make('span',value(result[key]?.mean,unit)),make('span',value(result[key]?.peak,unit)))
    target.append(row)
  }
  target.append(make('small',result.count+' amostras · a cada 30 s'))
  const ctx=graph.getContext('2d'),w=graph.width,h=graph.height
  ctx.clearRect(0,0,w,h)
  const points=result.points,top=Math.max(1,...points)
  ctx.fillStyle='#283947'
  for(const y of [0,h/2,h-1])ctx.fillRect(0,y,w,1)
  ctx.fillStyle='#67e3be'
  const unit=w/Math.max(1,points.length)
  points.forEach((y,i)=>{
    const height=Math.max(2,(h-4)*y/top)
    ctx.fillRect(i*unit,h-height,Math.min(10,unit-1),height)
  })
  graph.title='CPU · últimas '+points.length+' leituras · escala de 0 a '+top.toFixed(2)+'%'
}
function monitor(){
  const wrap=make('div',undefined,'performance')
  if(!state.opened.includes(scope))scope=''
  const picker=make('select')
  picker.setAttribute('aria-label','Perfil monitorado')
  const add=(id,label)=>{const o=make('option',label);o.value=id;picker.append(o)}
  add('','IdleDeck inteiro')
  for(const id of state.opened){
    const p=state.profiles.find(p=>p.id===id)
    add(id,state.games.find(g=>g.id===p.gameId).name+' / '+p.name)
  }
  picker.value=scope
  picker.onchange=()=>{scope=picker.value;refreshMonitor()}
  liveBox=make('strong','—')
  graph=make('canvas');graph.width=408;graph.height=98
  const times=make('div',undefined,'times')
  for(const [n,text] of [[15,'15 min'],[60,'1 h'],[1440,'24 h']]){
    times.append(button(text,()=>{period=n;draw()},text,n===period?'timeOn':''))
  }
  statsBox=make('div')
  const head=make('div',undefined,'stat')
  head.append(make('small',''),make('small','Média'),make('small','Pico'))
  const card=make('div',undefined,'meterCard')
  card.append(make('small','CPU E RAM AGORA'),liveBox,times,head,statsBox,make('small','CPU · até 60 leituras recentes'),graph)
  wrap.append(picker,card,
    button('RAM por processo',()=>run('processes'),'Ver a última leitura por processo'),
    button(state.measuring?'Cancelar medição':'Medir por 5 min',()=>run('measure'),'Medir sem alterar os jogos','primary'),
    ...(!state.measuring?[button('Medir por 30 min',()=>run('longMeasure'))]:[]),
    button('Última medição',()=>run('measurement')),
    button(state.testing?'Cancelar teste gráfico':'Teste gráfico • 5 min',()=>run('graphics'),null,state.testing?'teal':''),
    make('p','Reduz só as contas em segundo plano durante parte do teste. Alguns jogos podem pausar. Mantenha a janela aberta e a mesma conta selecionada.'),
    button('Resultado gráfico',()=>run('graphicsReport')),
    button((state.track?'✓ ':'○ ')+'Medir na bandeja',()=>run('track'),null,state.track?'teal':''),
    button('Exportar histórico CSV',()=>run('export')),button('Comparar CPU e RAM',()=>run('compare')),
    button('Última comparação',()=>run('report')),
    make('p','O histórico dura até 24 h nesta execução. O CSV inclui todas as contas sem os nomes. A comparação recolhe a janela por 2 min.'),
    button('Voltar',cancel,null,'primary'))
  refreshMonitor()
  return wrap
}
function notice(text){
  clearTimeout(timeout)
  $('notice').textContent=text
  $('notice').hidden=false
  timeout=setTimeout(()=>$('notice').hidden=true,6500)
}
$('notice').onclick=()=>$('notice').hidden=true
function cancel(){editing=null;draw()}
async function edit(cmd,item={}){
  if(state.collapsed){editing=null;await run('collapsed')}
  editing={cmd,item}
  draw()
  const input=document.querySelector('form input')
  if(input){input.focus();input.select();input.closest('form').scrollIntoView({block:'nearest'})}
}
function editor(){
  const {cmd,item}=editing
  const form=make('form')
  const fields={}
  if(cmd==='game'){
    const choices=make('select')
    choices.setAttribute('aria-label','Preencher com um jogo conhecido')
    choices.append(make('option','Escolher atalho…'))
    for(const [name] of shortcuts)choices.append(make('option',name))
    choices.onchange=()=>{
      const choice=shortcuts[choices.selectedIndex-1]
      if(choice){fields.name.value=choice[0];fields.url.value=choice[1]}
    }
    form.append(choices)
  }
  function field(key,label,defaultValue,limit=40){
    const l=make('label',label),input=make('input')
    input.value=defaultValue||''
    input.required=true;input.maxLength=limit;input.autocomplete='off'
    if(key==='url'){input.type='url';input.placeholder='https://…'}
    fields[key]=input
    l.append(input);form.append(l)
  }
  const game=cmd==='game'||cmd==='edit'
  field('name',game?'Nome do jogo':'Nome da conta',cmd==='add'?'':item.name)
  if(game)field('url','Endereço HTTPS',item.url,2048)
  if(cmd==='game')field('label','Primeira conta','Principal')
  const pair=make('div',undefined,'pair')
  const save=make('button',cmd==='game'||cmd==='add'?'Abrir':'Salvar','primary')
  save.type='submit'
  pair.append(save,button('Cancelar',cancel));form.append(pair)
  if(cmd==='edit'||cmd==='rename'){
    const isGame=cmd==='edit'
    form.append(button(isGame?'Excluir jogo e perfis':'Excluir perfil',async()=>{
      if(await run(isGame?'delete':'remove',{id:item.id}))cancel()
    },null,'danger'))
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    const data={id:item.id}
    for(const [key,input] of Object.entries(fields))data[key]=input.value
    save.disabled=true
    if(await run(cmd,data))cancel()
    else save.disabled=false
  }
  form.onkeydown=e=>{if(e.key==='Escape')cancel()}
  return form
}
function settings(){
  const box=make('div',undefined,'options')
  box.append(button('Usar qualidade original',()=>run('quality'),'Manter Keep Alive e a área completa','teal'),
    make('p','Liga Keep Alive e desliga as reduções de tamanho e a coleta na bandeja.'))
  box.append(button('Comparar CPU e RAM',()=>run('compare'),'Iniciar teste de dois minutos','primary'),
    make('p','2 min na bandeja. Restaurar a janela cancela o teste.'))
  for(const [key,name] of [['keep','Keep Alive'],['restore','Restaurar sessões'],['energy','Evitar suspensão']]){
    box.append(button((state[key]?'✓ ':'○ ')+name,()=>run(key),name,state[key]?'teal':''))
  }
  box.append(button((state.limited?'✓ ':'○ ')+'Jogo em 960 × 540',()=>run('limited'),'Limitar o tamanho do jogo visível',state.limited?'teal':''),
    make('p','Centraliza a página e limita seu tamanho com a janela aberta. Desative se os controles ficarem apertados.'),
    button((state.compact?'✓ ':'○ ')+'Modo econômico',()=>run('compact'),'Reduzir a área ao minimizar',state.compact?'teal':''),
    make('p','Experimental. Reduz a área de desenho ao minimizar ou recolher. Verifique o progresso do jogo antes de deixar ligado.'),
    button((state.compactOthers?'✓ ':'○ ')+'Reduzir outras contas',()=>run('compactOthers'),'Reduzir perfis atrás da conta selecionada',state.compactOthers?'teal':''),
    make('p','Com a janela aberta, reduz a área dos perfis em segundo plano. Pode alterar o layout dos jogos.'),
    make('p',state.blocked?'Bloqueio de suspensão ativo. Pode aumentar o consumo.':'O bloqueio só funciona com perfis abertos e pode aumentar o consumo.'),
    make('p','O X da janela recolhe para a bandeja. Use Sair para encerrar.'),
    button('Concluído',cancel,null,'primary'))
  return box
}
function listSignature(s){return JSON.stringify([s.games,s.profiles,s.states,s.collapsed])}
function draw(){
  if(graph){
    graph.width=0
    graph=statsBox=liveBox=undefined
  }
  signature=editing?null:listSignature(state)
  profileRows.clear()
  readouts.clear()
  const s=state,slim=s.collapsed,list=$('list'),prev=list.scrollTop
  document.body.classList.toggle('slim',slim)
  $('new').textContent=slim?'＋':'＋ Adicionar jogo'
  $('settings').textContent=slim?'⚙':'⚙　Configurações'
  list.replaceChildren(make('h3',editing?.cmd==='settings'?'CONFIGURAÇÕES':'MEUS JOGOS'))
  $('monitor').textContent=slim?'▥':'▥　Desempenho'
  if(editing?.cmd==='settings'){list.append(settings());return}
  if(editing?.cmd==='monitor'){list.replaceChildren(make('h3','DESEMPENHO'),monitor());return}
  if(editing?.cmd==='game')list.append(editor())
  if(!slim&&!s.games.length&&!editing)list.append(make('p','Seus jogos e contas vão aparecer aqui.'))
  let index=0
  for(const g of s.games){
    const section=make('section')
    if(!slim){
      const row=make('div',undefined,'row')
      row.append(make('b',g.name,'cut'),button('•••',()=>edit('edit',g),'Editar '+g.name))
      section.append(row)
      if(editing?.cmd==='edit'&&editing.item.id===g.id)section.append(editor())
    }
    for(const p of s.profiles.filter(p=>p.gameId===g.id)){
      index++
      const active=p.id===s.active,st=s.states[p.id]||'Fechado'
      const label=g.name+' / '+p.name+' · '+st
      const select=button(slim?String(index):'',()=>{editing=null;run('open',{id:p.id})},label)
      if(slim){select.className=active?'active':'';profileRows.set(p.id,select);section.append(select);continue}
      const row=make('div',undefined,'row'+(active?' active':''))
      profileRows.set(p.id,row)
      select.className='profile '+(st==='Aberto'?'live':st==='Fechado'?'':'warn')
      const info=make('em',st)
      if(st==='Aberto'){readouts.set(p.id,info);if(latest?.profiles?.[p.id])info.textContent=metric(latest.profiles[p.id])}
      select.append(make('span',p.name,'cut'),info)
      row.append(select,button('•••',()=>edit('rename',p),'Editar '+p.name))
      if(s.states[p.id])row.append(button('×',()=>{editing=null;run('close',{id:p.id})},'Fechar sem apagar dados'))
      section.append(row)
      if(editing?.cmd==='rename'&&editing.item.id===p.id)section.append(editor())
    }
    if(!slim)section.append(editing?.cmd==='add'&&editing.item.id===g.id?editor():button('＋ Nova conta',()=>edit('add',g),null,'newAccount'))
    list.append(section)
  }
  list.scrollTop=prev
}
function render(s){
  const previous=state?.active
  if(latest?.profiles)for(const id in latest.profiles)if(s.states[id]!=='Aberto')delete latest.profiles[id]
  state=s
  document.body.classList.toggle('playing',!!s.active)
  const p=s.profiles.find(p=>p.id===s.active),g=s.games.find(g=>g.id===p?.gameId)
  $('current').replaceChildren(make('b',p?g.name+' / '+p.name:'Biblioteca'),make('small',p?new URL(g.url).host+' · '+s.states[p.id]:'Jogos e contas'))
  $('count').textContent=s.opened.length+(s.opened.length===1?' sessão':' sessões')+' · Keep Alive '+(s.keep?'ON':'OFF')
  $('back').disabled=!s.back;$('forward').disabled=!s.forward
  $('reload').disabled=$('home').disabled=!p
  $('title').textContent=s.games.length?'Abra uma conta para jogar':'Escolha seu primeiro jogo'
  $('intro').textContent=s.games.length?'Selecione uma conta na barra lateral ou adicione um jogo.':'Cada perfil mantém o próprio login. Escolha um atalho ou adicione outro jogo pelo endereço.'
  if(editing?.cmd==='settings'||editing?.cmd==='monitor')draw()
  else if(editing)document.body.classList.toggle('slim',s.collapsed)
  else if(signature!==listSignature(s))draw()
  else if(previous!==s.active){
    for(const id of [previous,s.active]){
      const row=profileRows.get(id)
      if(row)row.className=((s.collapsed?'':'row ')+(id===s.active?'active':'')).trim()
    }
  }
}
for(const [name,url,badge] of shortcuts){
  const b=button('',()=>{
    const known=state.games.find(g=>g.url===url)
    if(known)edit('add',known)
    else edit('game',{name,url})
  },url)
  const desc=make('span',name)
  desc.append(make('small',new URL(url).hostname))
  b.append(make('b',badge),desc,make('em','→'))
  $('picks').append(b)
}
for(const id of ['tray','quit','back','forward','reload','home'])$(id).onclick=()=>run(id)
$('collapse').onclick=()=>{editing=null;run('collapsed')}
$('new').onclick=$('custom').onclick=()=>edit('game')
$('settings').onclick=()=>editing?.cmd==='settings'?cancel():edit('settings')
deck.on('state',render)
deck.on('notice',notice)
$('monitor').onclick=()=>editing?.cmd==='monitor'?cancel():edit('monitor')
deck.on('meters',m=>{
  latest=m
  for(const [id,el] of readouts){
    const label=m.profiles?.[id]?metric(m.profiles[id]):'Aberto'
    if(el.textContent!==label)el.textContent=label
  }
  refreshMonitor(false)
  const el=$('meters')
  const label='CPU '+m.cpu+'%　'+(m.ram===null?'RAM —':m.ram+' MiB privados')
  if(el.textContent!==label)el.textContent=label
  const title='CPU por processo · '+m.detail
  if(el.title!==title)el.title=title
})

