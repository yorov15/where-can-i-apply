// Несохранённый ввод переживает служебную перерисовку, но не перезагрузку.
export const drafts = new Map();
export const openSections = new Set();
export function clearPortfolioForm() { drafts.clear(); openSections.clear(); }
export const el = (tag,cls,text) => { const node=document.createElement(tag); if(cls)node.className=cls; if(text!=null)node.textContent=text; return node; };
export const button = (text,run) => { const node=el('button','button button-quiet',text); node.type='button'; node.addEventListener('click',run); return node; };
export const status = () => { const node=el('p','route-status'); node.setAttribute('role','status'); return node; };
export function rememberOpen(node,key,opened=false) {
  node.open=openSections.has(key)||opened;
  node.addEventListener('toggle',()=>{
    if(!node.isConnected)return;
    if(node.open)openSections.add(key);else openSections.delete(key);
  });
}

export function field(form,title,name,value,{max=2000,rows=3,type='textarea',required=false}={}) {
  const label=el('label',null,title), input=el(type==='textarea'?'textarea':'input');
  input.name=name; input.value=value??''; input.maxLength=max; input.required=required;
  if(type==='textarea')input.rows=rows; else input.type=type;
  label.append(input); form.append(label); return input;
}

export function selectField(form,title,name,options,value) {
  const label=el('label',null,title), select=el('select'); select.name=name;
  for(const [id,text] of options){const option=el('option',null,text);option.value=id;select.append(option);}
  select.value=value??''; label.append(select);form.append(label);return select;
}

export function readFields(form) {
  const data=new FormData(form);
  return Object.fromEntries([...data].filter(([name])=>!name.startsWith('goal:')&&!name.startsWith('why:')&&name!=='skill'&&name!=='grade'));
}
