import { formatDate } from '../lib/format.js';

const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const button=(title,run,primary=false)=>{const n=el('button',primary?'button':'button button-quiet',title);n.type='button';n.addEventListener('click',run);return n;};
const nameOf=(programs,id)=>{const name=programs.find(item=>item.id===id)?.name;return typeof name==='string'?name:name?.ru??id;};

export function renderOfferActions(actions,props){
  if(!actions.length)return null;const box=el('section','journey-panel');box.dataset.offerActions='';
  const header=el('header','journey-head');header.append(el('p','journey-kicker','По твоим записям'),el('h3',null,'После ответа'));box.append(header);
  for(const item of actions.slice(0,5)){const row=el('article','journey-action');row.dataset.state=item.state;
    row.append(el('p','journey-meta',nameOf(props.programs,item.goalId)),el('h4',null,item.title),
      el('p','journey-meta',!item.dueOn?'Срок не указан':`${item.state==='overdue'?'Просрочено · ':'До '}${formatDate(item.dueOn)}`),
      button('Открыть материалы и ответ',()=>props.handlers.onOpenApplication(item.goalId)));box.append(row);
  }
  if(actions.length>5)box.append(el('p','journey-meta',`Ещё действий: ${actions.length-5}. Полный список условий — в материалах и ответах по целям.`));
  return box;
}
