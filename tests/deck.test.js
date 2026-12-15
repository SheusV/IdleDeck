const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const {initial,update}=require('../src/registry')
const read=f=>fs.readFileSync(path.join(__dirname,'../src',f),'utf8')
test('Painel em DOM simulado: atalhos, formulário, conta extra e barra recolhida',async()=>{
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.classList={toggle(){}}}
    append(...nodes){this.children.push(...nodes)}
    replaceChildren(...nodes){this.children=nodes}
    setAttribute(){}
    getContext(){return {clearRect(){},fillRect(){}}} focus(){}
    select(){}
    closest(){return this}
    scrollIntoView(){}
    find(tag){return this.tag===tag?this:this.children.map(n=>n.find(tag)).find(Boolean)}
  }
  const nodes=Object.fromEntries([...read('deck.html').matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element(m[1])]))
  const document={body:new Element('body'),getElementById:id=>nodes[id],createElement:tag=>new Element(tag),
    querySelector:()=>nodes.list.find('input')}
  const handlers={}
  let state=initial()
  const emit=()=>handlers.state({...state,states:Object.fromEntries(state.opened.map(id=>[id,'Aberto']))})
  const deck={on:(key,fn)=>handlers[key]=fn,run:async(cmd,data)=>{
    if(cmd==='history')return {count:1,points:[1.2]}
    state=update(state,cmd,data);emit();return true
  }}
  vm.runInNewContext(read('deck.js'),{document,deck,URL,setTimeout,clearTimeout})
  emit()
  assert.equal(nodes.picks.children.length,3)
  nodes.picks.children[0].onclick()
  const submit=()=>nodes.list.find('form').onsubmit({preventDefault(){}})
  await submit()
  assert.equal(state.games[0].url,'https://play.tibialegends.net/')
  assert.equal(state.profiles[0].name,'Principal')
  nodes.list.find('section').children.at(-1).onclick()
  nodes.list.find('input').value='QA'
  await submit()
  assert.equal(state.profiles.length,2)
  assert.equal(state.opened.length,2)
  const group=nodes.list.find('section')
  const first=group.children[1],second=group.children[2]
  await first.children[0].onclick()
  assert.equal(nodes.list.find('section'),group)
  assert.equal(first.className,'row active')
  assert.equal(second.className,'row')
  await nodes.collapse.onclick()
  assert.equal(nodes.list.find('section').children.length,2)
  await nodes.new.onclick()
  assert.equal(state.collapsed,false)
  const selector=nodes.list.find('select')
  selector.selectedIndex=2;selector.onchange()
  await submit()
  assert.equal(state.games[1].url,'https://luxidle.com.br/jogar')
  handlers.meters({ram:302,cpu:'0.2'})
  assert.match(nodes.meters.textContent,/302 MiB/)
  await nodes.monitor.onclick()
  const canvas=nodes.list.find('canvas')
  assert.equal(canvas.width,408)
  assert.equal(nodes.list.find('select').children.length,4)
  await nodes.monitor.onclick()
  assert.equal(canvas.width,0)
  assert.ok(nodes.list.find('section'))
})

