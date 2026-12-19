const assert=require('node:assert/strict');
const {reviewProjects,localDate}=require('./review.js');

const today='2026-03-30';
const item=(id,due,fields={})=>({id,title:id,priority:'normal',kind:'task',status:'todo',
  updated_at:'2026-03-16T12:00:00Z',due,...fields});
const a={id:'a',items:[
  item('old','2026-03-29',{kind:'goal'}),
  item('today',today,{priority:'high'}),
  item('next','2026-04-06'),
  item('later','2026-04-07'),
  item('quiet',null,{kind:'goal'}),
  item('fresh',null,{kind:'goal',updated_at:'2026-03-17T00:00:00Z'}),
  item('closed','2026-03-01',{status:'done',kind:'goal'}),
  item('undated',null)
]};
const b={id:'b',items:[item('important','2026-03-29',{priority:'high'})]};
const snapshot=JSON.stringify([a,b]);
const result=reviewProjects([a,b],today);
assert.equal(result.first.project.id,'b');
assert.equal(result.count,5);
assert.deepEqual(result.groups.map(g=>g.rows.map(r=>r.item.id)),[['important','old'],['today'],['next'],['quiet']]);
assert.equal(result.groups[0].rows[1].reason,'1 day overdue · Goal unchanged for 14 days');
assert.equal(reviewProjects([a],today).count,4);
assert.equal(reviewProjects([],today).count,0);
assert.equal(JSON.stringify([a,b]),snapshot);
assert.equal(localDate(new Date(2028,1,29,23,59)),'2028-02-29');
console.log('Project review calendar boundaries, ranking and isolation passed');
