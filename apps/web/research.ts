import {askDocuments, Evidence, Source} from './documents';

export type ResearchPlan={searches:string[]};
export type ResearchHit={id:string;name:string;part:number;excerpt:string};
export type Step={label:string;result:string;ms:number};
type ResearchInput={question:string;searches:string[];document:string|null};
type ResearchResult={answers:Evidence[];sources:Source[]};

export function phrases(items:string[]) {
  const cleaned=items.map(s=>s.trim().replace(/\s+/gu,' ')).filter(Boolean);
  return cleaned.filter((item,i)=>cleaned.findIndex(s=>s.toLowerCase()===item.toLowerCase())===i);
}

async function post(path:'research/plan'|'library/search',body:object,signal:AbortSignal) {
  signal.throwIfAborted();
  const response=await fetch('/api/v1/'+path,{
    method:'POST',signal,cache:'no-store',redirect:'error',
    headers:{'X-Aether':'local','Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const result=await response.json();
  signal.throwIfAborted();
  if(!response.ok) throw Error(typeof result.detail==='string'?result.detail:'Check the search phrases.');
  return result;
}

export async function planResearch(question:string,signal:AbortSignal):Promise<ResearchPlan> {
  const {searches}=await post('research/plan',{question},signal);
  if(!Array.isArray(searches) || !searches.length || searches.length>3 ||
     !searches.every(s=>typeof s==='string' && s.trim() && s.length<=120)) throw Error('Invalid search plan.');
  return {searches:phrases(searches)};
}

// Interleave result ranks so the first search cannot consume the entire context.
// Prefer distinct documents, then fill remaining slots with other unique passages.
function selectSources(groups:ResearchHit[][]):Source[] {
  const seen=new Set<string>(),documents=new Set<string>();
  const first:Source[]=[],rest:Source[]=[];
  for(let rank=0;rank<4;rank++) {
    for(const group of groups) {
      const hit=group[rank];
      if(!hit) continue;
      const key=hit.id+'/'+hit.part;
      if(seen.has(key)) continue;
      seen.add(key);
      const source={doc:{path:hit.name},part:hit.part,excerpt:hit.excerpt,score:1};
      (documents.has(hit.id)?rest:first).push(source);
      documents.add(hit.id);
    }
  }
  return [...first,...rest].slice(0,4);
}

export async function runResearch(input:ResearchInput,signal:AbortSignal,
    progress:(label:string,completed?:Step)=>void):Promise<ResearchResult> {
  const queries=phrases(input.searches);
  if(!queries.length || queries.length>3 || queries.some(q=>q.length>120)) throw Error('Check the search phrases.');
  const groups:ResearchHit[][]=[];
  for(const [i,query] of queries.entries()) {
    const label='Search '+(i+1)+' · '+query;
    progress(label);
    const start=performance.now();
    const group:ResearchHit[]=await post('library/search',{query,document:input.document,semantic:false},signal);
    signal.throwIfAborted();
    groups.push(group);
    progress(label,{label,result:group.length+(group.length===1?' passage':' passages'),ms:Math.round(performance.now()-start)});
  }
  const sources=selectSources(groups);
  if(!sources.length) return {sources,answers:[]};
  const label='Answer from '+sources.length+(sources.length===1?' passage':' passages');
  progress(label);
  const start=performance.now();
  signal.throwIfAborted();
  const answers=await askDocuments(sources,input.question,signal);
  signal.throwIfAborted();
  progress(label,{label,result:answers.length+(answers.length===1?' citation':' citations'),ms:Math.round(performance.now()-start)});
  return {answers,sources};
}
