const test=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),vm=require('node:vm')
const {EventEmitter}=require('node:events')
const {pathToFileURL}=require('node:url')
const dir=path.resolve(__dirname,'../src')
test('Electron simulado: IPC, troca sem recarga, permissões, exclusão e bloqueio de energia',async t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'idledeck-ui-'))
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
  const app=new EventEmitter(),sessions=new Map(),loads=[],views=[],closed=[],cleared=[]
  let sends=0,metricPeriod=0,startup,handle,ui,state,confirm=0,blocked=false
  let time=0,report,window,hidden=false,interval,scheduled,writes=0,resizes=0,reads=0
  const registry=require('../src/registry')
  const tracked={...registry,save(...args){writes++;return registry.save(...args)}}
  Object.assign(app,{getPath:()=>folder,requestSingleInstanceLock:()=>true,getAppMetrics:()=>{reads++;return []},
    whenReady:()=>({then:fn=>startup=fn()}),quit:()=>app.emit('before-quit')})
  class Contents extends EventEmitter{
    constructor(){super();this.navigationHistory={canGoBack:()=>false,canGoForward:()=>false}}
    isCrashed(){return false}
    getOSProcessId(){return 1}
    isDestroyed(){return false}
    setWindowOpenHandler(fn){this.popup=fn}
    loadURL(url){loads.push(url);return Promise.resolve()}
    send(k,v){if(k==='state'){sends++;state=v}}
    close(){closed.push(this)}
    setBackgroundThrottling(v){this.throttle=v}
  }
  class Window extends EventEmitter{
    constructor(){super();window=this;this.webContents=ui=new Contents();this.contentView={addChildView(){},removeChildView(){}}}
    isMinimized(){return false}
    isVisible(){return !hidden}
    hide(){hidden=true;this.emit('hide')}
    show(){hidden=false;this.emit('show')}
    isDestroyed(){return false}
    getContentBounds(){return {width:1100,height:700}}
    removeMenu(){} focus(){}
    loadFile(f){ui.mainFrame={url:pathToFileURL(f).href}}
  }
  class View{
    constructor({webPreferences:w}){this.webContents=new Contents();this.webContents.session=w.session;views.push(w); w.mock=this.webContents}
    setBounds(rect){this.webContents.bounds=rect;resizes++}setBackgroundColor(){}
  }
  class Tray extends EventEmitter{setToolTip(){}setContextMenu(){}destroy(){}}
  const electron={app,BrowserWindow:Window,WebContentsView:View,Tray,ipcMain:{handle:(k,fn)=>handle=fn},
    Menu:{buildFromTemplate(){}},nativeImage:{createFromBitmap(){}},
    dialog:{showSaveDialog:async()=>({filePath:path.join(folder,'out.csv')}),showMessageBox:async(_w,d)=>{report=d.detail;return {response:confirm}},showErrorBox:(title,msg)=>assert.fail(msg)},
    powerSaveBlocker:{start(){blocked=true;return 0},stop(){blocked=false},isStarted:()=>blocked},
    session:{fromPartition:key=>{
      if(!sessions.has(key))sessions.set(key,Object.assign(new EventEmitter(),{
        setPermissionRequestHandler(fn){this.ask=fn},setPermissionCheckHandler(fn){this.check=fn},
        webRequest:{onBeforeRequest(filter,fn){this.filter=filter;this.fn=fn}},flushStorageData(){},clearData(){cleared.push(key)},clearAuthCache(){}
      }))
      return sessions.get(key)
    }}}
  const boot=()=>vm.runInNewContext(fs.readFileSync(path.join(dir,'desktop.js'),'utf8'),{
    require:id=>id==='electron'?electron:id==='./registry'?tracked:id.startsWith('.')?require(path.join(dir,id)):require(id),
    __dirname:dir,Buffer,Date:{now:()=>time},setInterval:(fn,ms)=>{metricPeriod=ms;return interval=fn},clearInterval(){interval=null},
    setTimeout:fn=>scheduled=fn,clearTimeout(){scheduled=null}})
  boot()
  await startup
  const act=(cmd,data)=>handle({sender:ui,senderFrame:ui.mainFrame},cmd,data)
  assert.equal(await handle({sender:{},senderFrame:ui.mainFrame},'quit'),false)
  await act('game',{name:'Teste',label:'Primeira',url:'https://jogo.example/'})
  const a=state.active
  await act('add',{id:state.games[0].id,name:'Segunda'})
  const b=state.active
  assert.equal(sessions.size,2)
  for(const w of views){
    assert.ok(w.sandbox&&w.contextIsolation&&w.webSecurity&&!w.nodeIntegration&&!w.preload)
    assert.equal(w.session.check(),false)
    const gate=w.session.webRequest
    assert.equal(gate.filter.types.join(','),'mainFrame')
    for(const [url,blocked] of [['https://jogo.example/play',false],['https://fora.example/',true]]){
      gate.fn({resourceType:'mainFrame',url},result=>assert.equal(result.cancel,blocked))
    }
    assert.equal(w.backgroundThrottling,false)
  }
  const initialWrites=writes,initialResizes=resizes
  for(let i=0;i<100;i++)await act('open',{id:i%2?b:a})
  scheduled?.()
  t.diagnostic(JSON.stringify({writes:writes-initialWrites,resizes:resizes-initialResizes}))
  assert.equal(writes-initialWrites,1)
  assert.equal(resizes-initialResizes,0)
  await act('limited')
  assert.equal(state.limited,true)
  await act('limited')
  assert.equal(loads.length,2)
  await act('compact')
  const beforeHide=resizes
  await act('open',{id:a})
  await act('tray')
  assert.equal(resizes-beforeHide,2)
  assert.equal(registry.load(path.join(folder,'deck-v1.json')).active,a)
  const before=reads
  for(let i=0;i<20;i++)interval?.()
  assert.equal(reads,before)
  window.show()
  assert.equal(resizes-beforeHide,4)
  assert.equal(reads,before+1)
  assert.equal(state.active,a)
  assert.equal(loads.length,2)
  assert.equal(closed.length,0)
  for(const v of views)v.mock.emit('did-finish-load')
  await act('compare')
  assert.equal(hidden,true)
  for(let i=0;i<40;i++){time+=3000;interval()}
  assert.equal(hidden,false)
  assert.match(report,/Econômico/)
  assert.equal(state.compact,true)
  assert.equal(loads.length,2)
  assert.equal(fs.readFileSync(path.join(folder,'ultima-comparacao.txt'),'utf8'),report)
  await act('compactOthers')
  const startSwitch=resizes
  await act('open',{id:b})
  assert.equal(resizes-startSwitch,2)
  await act('open',{id:a})
  await act('track')
  const prevReads=reads
  await act('tray')
  time+=30000;interval()
  assert.equal(reads,prevReads+1)
  window.show()
  assert.ok((await act('history',{minutes:15})).count>=1)
  assert.equal(await act('export'),true)
  const csv=fs.readFileSync(path.join(folder,'out.csv'),'utf8')
  assert.match(csv,/economico;Total/)
  assert.equal([a,b,'Primeira','Segunda','jogo.example'].some(item=>csv.includes(item)),false)
  assert.equal(loads.length,2)
  assert.equal(metricPeriod,10000)
  const beforeRoute=sends
  for(let i=0;i<100;i++)views[0].mock.emit('did-navigate-in-page',{},'https://jogo.example/a',true)
  assert.equal(sends,beforeRoute)
  views[0].mock.navigationHistory.canGoBack=()=>true
  views[0].mock.emit('did-navigate-in-page',{},'https://jogo.example/b',true)
  assert.equal(sends,beforeRoute+1)
  assert.equal(state.back,true)
  await act('limited')
  await act('keep')
  await act('quality')
  assert.equal(state.keep,true)
  assert.ok(!state.track&&!state.limited&&!state.compact&&!state.compactOthers)
  assert.equal(loads.length,2)
  assert.equal(closed.length,0)
  assert.ok(views.every(v=>v.mock.throttle===false))
  const beforeQuality=resizes
  await act('open',{id:b})
  await act('open',{id:a})
  await act('tray')
  window.show()
  assert.equal(resizes,beforeQuality)
  await act('energy')
  assert.equal(blocked,true)
  for(const v of views)v.mock.emit('did-finish-load')
  const original=views[0].mock.bounds
  const cycle=n=>{for(let i=0;i<n;i++){time+=10000;interval()}}
  assert.equal(await act('graphics'),true)
  assert.equal(await act('longMeasure'),false)
  cycle(8)
  assert.equal(views[0].mock.bounds,original)
  assert.ok(views[1].mock.bounds.width<=640)
  cycle(14)
  assert.equal(views[1].mock.bounds.width,original.width)
  cycle(8)
  assert.equal(state.testing,false)
  assert.equal(await act('graphicsReport'),true)
  assert.match(report,/Diferença B/)
  assert.equal([a,b,'Primeira','Segunda','jogo.example'].some(v=>report.includes(v)),false)
  assert.equal(await act('graphics'),true)
  cycle(8)
  await act('tray')
  window.show()
  assert.equal(state.testing,false)
  assert.equal(views[1].mock.bounds.width,original.width)
  await act('compactOthers')
  await act('graphics')
  assert.equal(views[1].mock.bounds.width,original.width)
  await act('open',{id:b})
  assert.equal(state.testing,false)
  assert.equal(state.compactOthers,true)
  assert.ok(views[0].mock.bounds.width<=640)
  assert.equal(views[1].mock.bounds.width,original.width)
  await act('quality')
  await act('open',{id:a})
  assert.equal(await act('longMeasure'),true)
  cycle(179)
  assert.equal(state.measuring,true)
  cycle(1)
  assert.equal(state.measuring,false)
  await act('measurement')
  assert.match(report,/1800 s/)
  const afterGraphics=resizes
  const baseline=reads
  assert.equal(await act('processes'),true)
  assert.match(report,/Memória|Total/)
  assert.equal(reads,baseline)
  assert.equal(await act('measure'),true)
  assert.equal(state.measuring,true)
  assert.equal(await act('compare'),false)
  const tick=interval
  await act('tray')
  for(let i=0;i<15;i++){time+=10000;tick()}
  window.show()
  await act('open',{id:b})
  await act('open',{id:a})
  for(let i=0;i<15;i++){time+=10000;tick()}
  assert.equal(reads-baseline,31)
  assert.equal(state.measuring,false)
  assert.equal(resizes,afterGraphics)
  assert.equal(loads.length,2)
  await act('measurement')
  assert.match(report,/Janela aberta/)
  assert.match(report,/Minimizado ou bandeja/)
  assert.match(report,/30 leituras .15 em segundo plano/)
  assert.ok(![a,b,'Primeira','Segunda','jogo.example'].some(item=>report.includes(item)))
  await act('measure')
  await act('measure')
  assert.equal(state.measuring,false)
  await act('measure')
  time+=20000;interval()
  assert.equal(state.measuring,false)
  assert.equal(fs.readFileSync(path.join(folder,'ultima-medicao.txt'),'utf8'),report)
  await act('measure')
  await act('remove',{id:a})
  assert.equal(cleared.length,0)
  confirm=1
  await act('remove',{id:a})
  assert.deepEqual(cleared,['persist:idledeck-'+a])
  assert.equal(state.active,b)
  await act('close',{id:b})
  assert.equal(blocked,false)
  assert.equal(closed.length,2)
  assert.equal(await act('processes'),false)
  app.quit()
  app.removeAllListeners()
  let saved=registry.initial()
  for(let i=0;i<5;i++)saved=registry.update(saved,'game',{name:'Teste '+i,label:'Perfil',url:'https://teste'+i+'.example/'})
  const ids=saved.opened
  registry.save(path.join(folder,'deck-v1.json'),saved)
  loads.length=0
  boot()
  await startup
  assert.deepEqual(loads,['https://teste4.example/'])
  assert.equal(state.states[ids[0]],'Na fila')
  const next=scheduled
  await act('open',{id:ids[2]})
  await act('close',{id:ids[1]})
  next()
  assert.deepEqual(loads,['https://teste4.example/','https://teste2.example/','https://teste0.example/'])
  assert.equal(state.active,ids[2])
  const stale=scheduled
  if(global.gc){
    closed.length=0
    for(let i=0;i<20;i++){
      await act('add',{id:state.games[0].id,name:'Temporário '+i})
      await act('close',{id:state.active})
    }
    assert.equal(closed.length,20)
    const weak=closed.map(wc=>new WeakRef(wc))
    closed.length=views.length=0
    for(let i=0;i<4;i++){
      await new Promise(resolve=>setImmediate(resolve))
      global.gc()
    }
    const retained=weak.filter(ref=>ref.deref()).length
    t.diagnostic('Abas simuladas retidas: '+retained+' de '+weak.length)
    assert.equal(retained,0)
  }
  app.quit()
  stale()
  assert.equal(loads.length,global.gc?23:3)
})






