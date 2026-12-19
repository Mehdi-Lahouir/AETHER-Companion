import type {Project} from './workspace';

export function localDate(date=new Date()){
  return [String(date.getFullYear()).padStart(4,'0'),String(date.getMonth()+1).padStart(2,'0'),
    String(date.getDate()).padStart(2,'0')].join('-');
}

// Compare calendar labels, so a daylight saving transition still counts as one day.
function day(label:string){return Date.parse(label+'T00:00:00Z')/86400000;}
const priority={high:0,normal:1,low:2};

export function reviewProjects(projects:Project[],today:string){
  const now=day(today);
  const rows=projects.flatMap(project=>project.items.filter(item=>item.status!=='done').map(item=>{
    const due=item.due ? day(item.due)-now : Infinity;
    const age=now-day(localDate(new Date(item.updated_at)));
    const quiet=item.kind==='goal' && age>=14;
    const group=due<0?0:due===0?1:due<=7?2:quiet?3:4;
    const reasons=[];
    if(due<0) reasons.push(-due===1?'1 day overdue':(-due)+' days overdue');
    else if(due===0) reasons.push('Due today');
    else if(due<=7) reasons.push(due===1?'Due tomorrow':'Due in '+due+' days');
    if(quiet) reasons.push('Goal unchanged for '+age+' days');
    return {project,item,due,age,group,reason:reasons.join(' · ')};
  })).filter(row=>row.group<4);
  rows.sort((a,b)=>a.group-b.group || priority[a.item.priority]-priority[b.item.priority] ||
    (a.group===3?b.age-a.age:a.due-b.due) || a.item.title.localeCompare(b.item.title) ||
    a.item.id.localeCompare(b.item.id));
  const categories=['Overdue','Due today','Next 7 days','Goals to revisit'].map((title,index)=>
    ({title,rows:rows.filter(r=>r.group===index)}));
  const groups=categories.filter(g=>g.rows.length);
  const counts=categories.map(g=>({title:g.title,count:g.rows.length}));
  const first=rows[0];
  const action=!first?'':first.group===0?'Finish this item or choose a realistic deadline.':
    first.group===1?'Set aside time for this today.':first.group===2?'Check what needs to happen before the deadline.':
      'Choose a next step or update the goal’s status.';
  return {groups,first,action,count:rows.length,counts};
}
