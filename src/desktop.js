const {app,BrowserWindow,WebContentsView,session,ipcMain,Tray,Menu,nativeImage,powerSaveBlocker,dialog}=require('electron')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {load,save,update,allowed}=require('./registry')
const {powerControl,usage,gameBounds}=require('./performance')
const {accounts,history,processList}=require('./performance')
const fs=require('node:fs')
const log=history()
let hiddenTimer,lastReport='',snapshot
const power=powerControl(powerSaveBlocker)
const ui=path.join(__dirname,'deck.html')
const views=new Map(),secured=new WeakSet()
let win,tray,file,c,quitting=false,busy=false,timer
let pending,paused=false,frontId
let trial,diagnostic,restoreTimer,graphics
const queue=new Set()
function scheduleRestore(){
  if(quitting||!queue.size||restoreTimer!==undefined)return
  restoreTimer=setTimeout(()=>{
    restoreTimer=undefined
    if(quitting||!queue.size)return
    if(busy)return scheduleRestore()
    queue.delete(queue.values().next().value)
    reconcile(c)
  },1500)
}
function flushSelection(){
  if(pending===undefined)return
  clearTimeout(pending)
  pending=undefined
  try{save(file,c)}catch{send('notice','Não foi possível salvar a conta selecionada.')}
}
function select(id){
  if(c.active===id){publish();return}
  c.active=id
  if(c.compactOthers)layout()
  else bringToFront()
  publish()
  clearTimeout(pending)
  pending=setTimeout(flushSelection,800)
}
function bringToFront(){
  const front=views.get(c.active)
  if(front&&frontId!==c.active){
    win.contentView.addChildView(front.view)
    frontId=c.active
  }
}
function send(channel,data){
  if(!quitting&&win&&!win.isDestroyed())win.webContents.send(channel,data)
}
function profile(id){return c.profiles.find(p=>p.id===id)}
function game(id){return c.games.find(g=>g.id===profile(id)?.gameId)}
function group(id){return session.fromPartition('persist:idledeck-'+id)}
let lastNavigation=''
function publish(onlyNavigation=false){
  if(quitting)return
  const wc=views.get(c.active)?.view.webContents
  const nav=wc&&!wc.isDestroyed()&&!wc.isCrashed()?wc.navigationHistory:null
  const back=!!nav?.canGoBack(),forward=!!nav?.canGoForward()
  const navigation=c.active+'|'+back+'|'+forward
  if(onlyNavigation===true&&navigation===lastNavigation)return
  lastNavigation=navigation
  const blocked=power(c.energy,views.size)
  if(paused)return
  send('state',{...c,measuring:!!diagnostic,testing:!!graphics,blocked,back,forward,
    states:Object.fromEntries(c.opened.map(id=>[id,views.get(id)?.status??'Na fila']))})
}
function layout(){
  if(quitting||!win||win.isDestroyed())return
  const size=win.getContentBounds()
  let normal,reduced
  for(const [id,entry] of views){
    const small=paused?(trial?.compact??c.compact):((graphics?.compact??c.compactOthers)&&id!==c.active)
    const bounds=small?(reduced??=gameBounds(size,c.collapsed,true)):
      (normal??=gameBounds(size,c.collapsed,false,!paused&&c.limited))
    const old=entry.bounds
    if(old&&old.x===bounds.x&&old.y===bounds.y&&old.width===bounds.width&&old.height===bounds.height)continue
    entry.view.setBounds(bounds)
    entry.bounds=bounds
  }
  bringToFront()
}
function dispose(id){
  const entry=views.get(id)
  if(!entry)return
  snapshot=null
  views.delete(id)
  if(frontId===id)frontId=undefined
  const wc=entry.view.webContents
  if(!win.isDestroyed())win.contentView.removeChildView(entry.view)
  if(!wc.isDestroyed()){
    wc.session.flushStorageData()
    wc.close()
  }
}
function secureSession(ses,base){
  if(!secured.has(ses)){
    secured.add(ses)
    ses.setPermissionRequestHandler((_w,_p,reply)=>reply(false))
    ses.setPermissionCheckHandler(()=>false)
    ses.on('will-download',e=>e.preventDefault())
    ses.webRequest.onBeforeRequest({urls:['<all_urls>'],types:['mainFrame']},(d,done)=>done({cancel:d.resourceType==='mainFrame'&&!allowed(d.url,base)}))
  }
}
// Session handlers outlive the view. Keep their scope independent of its contents.
function create(id){
  snapshot=null
  const ses=group(id),base=game(id).url
  secureSession(ses,base)
  const view=new WebContentsView({webPreferences:{session:ses,backgroundThrottling:!c.keep,contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false,disableDialogs:true,navigateOnDragDrop:false}})
  const wc=view.webContents,entry={view,status:'Carregando'}
  views.set(id,entry)
  const set=status=>{
    if(views.get(id)!==entry||entry.status===status)return
    entry.status=status
    if(graphics&&status!=='Aberto')endGraphics('Teste interrompido por mudança na sessão.')
    if(diagnostic&&status!=='Aberto')stopMeasurement('Medição interrompida por mudança no estado da sessão.')
    publish()
  }
  const warn=()=>{if(c.active===id)send('notice','Janela ou navegação externa bloqueada. Use o login direto do jogo.') }
  wc.setWindowOpenHandler(()=>{warn();return {action:'deny'}})
  wc.on('will-attach-webview',e=>e.preventDefault())
  for(const key of ['will-navigate','will-redirect'])wc.on(key,(e,url,_inPlace,isMain)=>{
    if(isMain===false)return
    if(!allowed(e.url||url,base)){e.preventDefault();warn()}
  })
  wc.on('did-start-loading',()=>set('Carregando'))
  wc.on('did-finish-load',()=>set('Aberto'))
  wc.on('did-navigate-in-page',(_event,_url,main)=>{if(main!==false&&c.active===id&&!paused)publish(true)})
  wc.on('did-fail-load',(_e,code,_desc,_url,main)=>{if(main&&code!==-3)set('Erro')})
  wc.on('render-process-gone',()=>set('Interrompido'))
  wc.on('unresponsive',()=>set('Sem resposta'))
  wc.on('responsive',()=>{if(entry.status==='Sem resposta')set('Aberto')})
  wc.on('before-input-event',(event,input)=>{
    if(input.control&&['+','-','=','0'].includes(input.key))event.preventDefault()
  })
  if(id!==c.active&&views.has(c.active))win.contentView.addChildView(view,0)
  else {win.contentView.addChildView(view);frontId=id}
  view.setBackgroundColor('#10151d')
  wc.loadURL(base).catch(err=>{if(err.code!=='ERR_ABORTED')set('Erro')})
}
function reconcile(old){
  for(const id of queue)if(id===c.active||!c.opened.includes(id))queue.delete(id)
  scheduleRestore()
  if(diagnostic&&(old.opened.length!==c.opened.length||old.opened.some(id=>!c.opened.includes(id))))
    stopMeasurement('Medição interrompida porque as contas abertas mudaram.')
  for(const id of [...views.keys()])if(!c.opened.includes(id))dispose(id)
  for(const id of c.opened){
    if(queue.has(id))continue
    if(!views.has(id))create(id)
    else if(old?.keep!==c.keep)views.get(id).view.webContents.setBackgroundThrottling(!c.keep)
  }
  layout();publish()
}
function sample(){
  const metrics=app.getAppMetrics()
  const pids=new Map()
  for(const [id,{view}] of views){
    const wc=view.webContents
    if(!wc.isDestroyed()&&!wc.isCrashed())pids.set(id,wc.getOSProcessId())
  }
  const panel=win.webContents.getOSProcessId()
  const result=usage(metrics,new Set(pids.values()),panel)
  if(!paused)snapshot={time:Date.now(),ram:result.ram,rows:processList(metrics,pids,panel,c.opened)}
  if(!trial)result.profiles=accounts(metrics,pids)
  if(!trial&&!graphics&&views.size)log.add(Date.now(),paused?(c.compact?'economico':'bandeja'):'janela',result)
  return result
}
function meters(){
  if(quitting||(paused&&!diagnostic))return
  let m
  try{m=sample()}catch{
    if(graphics)return endGraphics('Teste cancelado por falha na leitura.')
    if(diagnostic)return stopMeasurement('Medição cancelada por falha na leitura.')
    return
  }
  if(!paused)send('meters',m)
  if(graphics){
    try{
      const result=graphics.read(Date.now(),m)
      if(result.error)return endGraphics(result.error)
      if(result.compact!==undefined){
        graphics.compact=result.compact
        layout()
      }
      if(result.report){
        fs.writeFileSync(path.join(app.getPath('userData'),'teste-grafico.txt'),result.report,'utf8')
        endGraphics('Teste concluído. Consulte Desempenho → Resultado gráfico.')
      }
    }catch{endGraphics('Falha no teste gráfico. Tamanhos restaurados.')}
    return
  }
  if(!diagnostic)return
  const {error,report}=diagnostic(Date.now(),m,paused)
  if(error)return stopMeasurement(error)
  if(report){
    try{fs.writeFileSync(path.join(app.getPath('userData'),'ultima-medicao.txt'),report,'utf8')}
    catch{return stopMeasurement('Falha ao salvar a medição.')}
    stopMeasurement('Medição concluída. Consulte Desempenho → Última medição.')
  }
}
function endGraphics(message){
  graphics=null
  layout()
  publish()
  send('notice',message)
}
function stopMeasurement(message){
  diagnostic=null
  if(paused)updateVisibility()
  publish()
  send('notice',message)
}
function finish(detail){
  clearInterval(trial.timer)
  trial=null
  lastReport=detail
  try{fs.writeFileSync(path.join(app.getPath('userData'),'ultima-comparacao.txt'),detail,'utf8')}
  catch{detail+='\nNão foi possível salvar o resumo local.'}
  restore()
  layout()
  dialog.showMessageBox(win,{message:'Comparação na bandeja',detail,buttons:['Fechar']})
}
function begin(){
  if(queue.size||!views.size||[...views.values()].some(v=>v.status!=='Aberto')){
    send('notice','Aguarde o carregamento dos perfis antes de medir.');return
  }
  const read=require('./performance').compare()
  trial={compact:false}
  win.hide()
  updateVisibility()
  app.getAppMetrics()
  let last=Date.now()
  trial.timer=setInterval(()=>{
    if(!trial||quitting)return
    if(!paused||[...views.values()].some(v=>v.status!=='Aberto'))return finish('Coleta interrompida. Verifique a janela e as sessões.')
    const now=Date.now(),r=read(sample(),(now-last)/1000)
    last=now
    if(r.compact){trial.compact=true;layout()}
    if(r.report)finish(r.report)
  },3000)
}
function updateVisibility(){
  if(quitting)return
  clearInterval(hiddenTimer)
  hiddenTimer=undefined
  paused=win.isMinimized()||!win.isVisible()
  if(paused&&graphics)endGraphics('Teste cancelado ao minimizar ou recolher a janela.')
  if(trial&&!paused){clearInterval(trial.timer);trial=null;send('notice','Teste interrompido ao restaurar a janela.')}
  layout()
  if(diagnostic){
    if(paused)flushSelection()
    else publish()
    return
  }
  if(paused){
    clearInterval(timer)
    timer=undefined
    flushSelection()
    if(c.track&&!trial&&views.size)hiddenTimer=setInterval(()=>{if(paused&&!quitting&&!trial)sample()},30000)
  }else if(timer===undefined){
    publish()
    meters()
    timer=setInterval(meters,10000)
  }
}
function restore(){if(!win||quitting)return;win.show();if(win.isMinimized())win.restore();win.focus()}
async function control(cmd,data){
  if(cmd==='quit'){app.quit();return}
  if(trial)return false
  if(cmd==='graphics'){
    if(graphics){endGraphics('Teste gráfico cancelado.');return true}
    if(diagnostic||paused||queue.size||views.size<2||!c.keep||c.limited||[...views.values()].some(v=>v.status!=='Aberto')){
      send('notice','Conclua outras medições, use qualidade original e abra pelo menos duas contas.');return false
    }
    clearInterval(timer)
    app.getAppMetrics()
    graphics={compact:false,read:require('./performance').graphicsTest(Date.now(),views.size)}
    timer=setInterval(meters,10000)
    layout()
    publish()
    send('notice','Teste iniciado. Mantenha a mesma conta e o tamanho da janela por 5 min.')
    return true
  }
  if(cmd==='graphicsReport'){
    let detail
    try{detail=fs.readFileSync(path.join(app.getPath('userData'),'teste-grafico.txt'),'utf8')}
    catch{send('notice','Conclua primeiro o teste gráfico.');return false}
    dialog.showMessageBox(win,{message:'Último teste gráfico concluído',detail,buttons:['Fechar']})
    return true
  }
  if(graphics&&!['history','processes','measurement','report','export'].includes(cmd)){
    if(['measure','longMeasure','compare'].includes(cmd)){
      send('notice','Conclua ou cancele o teste gráfico primeiro.');return false
    }
    endGraphics('Teste gráfico interrompido. Tamanhos restaurados.')
  }
  if(cmd==='history'){
    const id=data?.id||null
    if(id&&!views.has(id))return false
    return log.summary(Date.now(),[15,60,1440].includes(data?.minutes)?data.minutes:60,id)
  }
  if(cmd==='report'){
    if(!lastReport){
      try{lastReport=fs.readFileSync(path.join(app.getPath('userData'),'ultima-comparacao.txt'),'utf8').slice(0,2500)}
      catch{send('notice','Execute Comparar CPU e RAM primeiro.');return false}
    }
    dialog.showMessageBox(win,{message:'Última comparação',detail:lastReport,buttons:['Fechar']})
    return true
  }
  if(cmd==='export'){
    const result=await dialog.showSaveDialog(win,{title:'Exportar histórico sem nomes ou URLs',defaultPath:'IdleDeck-consumo.csv',filters:[{name:'CSV',extensions:['csv']}]})
    if(result.canceled||!result.filePath)return false
    await fs.promises.writeFile(result.filePath,log.csv(Date.now()),'utf8')
    send('notice','Histórico exportado sem nomes ou endereços.')
    return true
  }
  if(cmd==='processes'){
    if(!snapshot||Date.now()-snapshot.time>15000){
      send('notice','Aguarde a próxima leitura de desempenho (até 10 s).')
      return false
    }
    const lines=snapshot.rows.map((r,i)=>(i+1)+'. '+r.label+' • '+(r.ram??'—')+' MiB • '+r.cpu.toFixed(2)+'%')
    dialog.showMessageBox(win,{message:'Memória privada por processo',detail:[
      'Total '+(snapshot.ram??'—')+' MiB • leitura há '+Math.floor((Date.now()-snapshot.time)/1000)+' s',
      ...lines,'Contas na ordem do seletor. Gráficos inclui apenas a memória privada do processo.'
    ].join('\n'),buttons:['Fechar']})
    return true
  }
  if(cmd==='measurement'){
    let detail
    try{detail=fs.readFileSync(path.join(app.getPath('userData'),'ultima-medicao.txt'),'utf8')}
    catch{send('notice','Conclua uma medição primeiro.');return false}
    dialog.showMessageBox(win,{message:'Última medição concluída',detail,buttons:['Fechar']})
    return true
  }
  if(cmd==='measure'||cmd==='longMeasure'){
    if(diagnostic){stopMeasurement('Medição cancelada.');return true}
    if(paused||queue.size||!views.size||[...views.values()].some(v=>v.status!=='Aberto')){
      send('notice','Abra as contas e aguarde o carregamento.');return false
    }
    clearInterval(timer)
    app.getAppMetrics()
    diagnostic=require('./performance').measurement([...c.opened],Date.now(),cmd==='longMeasure'?1800000:300000)
    timer=setInterval(meters,10000)
    publish()
    send('notice','Medição iniciada. Continue jogando normalmente.')
    return true
  }
  if(cmd==='compare'){
    if(diagnostic){send('notice','Conclua ou cancele a medição primeiro.');return false}
    begin();return true
  }
  if(cmd==='tray'){win.hide();return}
  if(cmd==='open'&&views.has(data?.id)){select(data.id);return true}
  if(['back','forward','reload','home'].includes(cmd)){
    const entry=views.get(c.active)
    if(!entry)return
    const wc=entry.view.webContents
    if(wc.isCrashed()||entry.status==='Interrompido'){dispose(c.active);reconcile(c);return}
    const nav=wc.navigationHistory
    if(cmd==='back'&&nav.canGoBack())nav.goBack()
    if(cmd==='forward'&&nav.canGoForward())nav.goForward()
    if(cmd==='home'||(cmd==='reload'&&entry.status==='Erro')){
      wc.loadURL(game(c.active).url).catch(()=>{entry.status='Erro';publish()})
    }else if(cmd==='reload')wc.reload()
    return
  }
  const next=update(c,cmd,data)
  const removed=c.profiles.filter(p=>!next.profiles.some(q=>q.id===p.id))
  if(cmd==='delete'||cmd==='remove'){
    const item=(cmd==='delete'?c.games:c.profiles).find(x=>x.id===data.id)
    const result=await dialog.showMessageBox(win,{type:'warning',message:'Excluir “'+item.name+'”?',
      detail:'Perfis afetados: '+removed.length+'. O IdleDeck apagará os cookies e dados locais desses perfis. A conta no servidor do jogo será mantida. Esta ação não pode ser desfeita.',
      buttons:['Cancelar','Excluir dados locais'],defaultId:0,cancelId:0})
    if(result.response!==1)return false
    for(const p of removed)dispose(p.id)
    try{
      for(const p of removed){
        const ses=group(p.id)
        await ses.clearData()
        await ses.clearAuthCache()
      }
    }catch{reconcile(c);throw Error('Limpeza incompleta. Confira os perfis antes de repetir.')}
  }
  try{save(file,next)}catch{reconcile(c);throw Error('Não foi possível salvar as configurações.')}
  clearTimeout(pending)
  pending=undefined
  const old=c
  c=next
  reconcile(old)
  if(cmd==='edit'&&old.games.find(g=>g.id===data.id).url!==c.games.find(g=>g.id===data.id).url)
    send('notice','Endereço salvo. Use Início para acessar a nova página.')
  return true
}
function setupTray(){
  const pixels=Buffer.alloc(32*32*4)
  for(let y=3;y<29;y++)for(let x=3;x<29;x++){
    if(x<10||y<9||y>=23||x>=22)pixels.writeUInt32LE(0xff57dfbf,(32*y+x)*4)
  }
  tray=new Tray(nativeImage.createFromBitmap(pixels,{width:32,height:32}))
  tray.setToolTip('IdleDeck')
  tray.on('click',restore)
  tray.setContextMenu(Menu.buildFromTemplate([{label:'Abrir IdleDeck',click:restore},{label:'Sair',click:()=>app.quit()}]))
}
async function start(){
  file=path.join(app.getPath('userData'),'deck-v1.json')
  c=load(file)
  if(!c.restore){c.opened=[];c.active=null;save(file,c)}
  win=new BrowserWindow({width:1280,height:810,minWidth:850,minHeight:580,backgroundColor:'#10151d',autoHideMenuBar:true,
    webPreferences:{preload:path.join(__dirname,'bridge.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  win.removeMenu()
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.webContents.on('did-finish-load',publish)
  ipcMain.handle('control',async(e,cmd,data)=>{
    if(e.sender!==win.webContents||!e.senderFrame||e.senderFrame!==win.webContents.mainFrame||e.senderFrame.url!==pathToFileURL(ui).href)return false
    if(busy||quitting)return false
    busy=true
    try{return await control(cmd,data)}
    catch(err){send('notice',err.code?'Falha na operação local.':err.message);return false}
    finally{busy=false}
  })
  setupTray()
  let resizeTask
  win.on('resize',()=>{
    if(graphics&&!quitting)endGraphics('Teste interrompido ao redimensionar a janela.')
    if(resizeTask!==undefined||quitting)return
    resizeTask=setTimeout(()=>{resizeTask=undefined;layout()},16)
  })
  for(const event of ['minimize','restore','hide','show'])win.on(event,updateVisibility)
  win.on('close',e=>{if(!quitting){e.preventDefault();win.hide()}})
  for(const id of c.opened)if(id!==c.active)queue.add(id)
  await win.loadFile(ui)
  reconcile(c)
  updateVisibility()
}
app.on('before-quit',()=>{
  clearTimeout(restoreTimer)
  queue.clear()
  graphics=null
  diagnostic=null
  clearInterval(hiddenTimer)
  if(trial)clearInterval(trial.timer)
  flushSelection()
  quitting=true
  clearInterval(timer)
  power(false,0)
  for(const id of [...views.keys()])dispose(id)
  tray?.destroy()
})
if(!app.requestSingleInstanceLock())app.quit()
else{
  app.on('second-instance',restore)
  app.whenReady().then(start).catch(err=>{dialog.showErrorBox('IdleDeck',err.message);app.quit()})
}
