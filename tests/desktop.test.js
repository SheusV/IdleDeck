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
  let startup,handle,ui,state,confirm=0,blocked=false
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
    send(k,v){if(k==='state')state=v}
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
    setBounds(){resizes++}setBackgroundColor(){}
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
  vm.runInNewContext(fs.readFileSync(path.join(dir,'desktop.js'),'utf8'),{
    require:id=>id==='electron'?electron:id==='./registry'?tracked:id.startsWith('.')?require(path.join(dir,id)):require(id),
    __dirname:dir,Buffer,Date:{now:()=>time},setInterval:fn=>interval=fn,clearInterval(){interval=null},
    setTimeout:fn=>scheduled=fn,clearTimeout(){scheduled=null}})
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
  await act('energy')
  assert.equal(blocked,true)
  await act('remove',{id:a})
  assert.equal(cleared.length,0)
  confirm=1
  await act('remove',{id:a})
  assert.deepEqual(cleared,['persist:idledeck-'+a])
  assert.equal(state.active,b)
  await act('close',{id:b})
  assert.equal(blocked,false)
  assert.equal(closed.length,2)
  app.quit()
})





