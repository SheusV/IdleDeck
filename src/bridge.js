const {contextBridge,ipcRenderer}=require('electron')
const events=['state','notice','meters']
contextBridge.exposeInMainWorld('deck',{
  run:(operation,data)=>ipcRenderer.invoke('control',operation,data),
  on:(event,handler)=>{if(events.includes(event))ipcRenderer.on(event,(_e,data)=>handler(data))}
})
