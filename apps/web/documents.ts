import {unzipSync} from 'fflate';

export type DocumentFile = {
  file: File;
  path: string;
  type: string;
  text?: string;
  issue?: string;
};
export type Match = {
  doc: DocumentFile;
  score: number;
  excerpt: string;
  semantic?: number;
};

const types = new Set(['pdf','docx','md','txt','csv']);
const sensitive = /(?:password|passwd|secret|credential|private[-_ ]?key|recovery[-_ ]?code|token|aether-(chat|memories)-)/i;
export const maxFiles = 100;
export const maxBytes = 32 * 1024 * 1024;
export type Proposal = {from:string; to:string; conflict:boolean};
const folders:Record<string,string> = {
  pdf:'PDFs',docx:'Word documents',csv:'Spreadsheets',md:'Notes',txt:'Notes'
};

// Proposals describe relative destinations. Unselected items are never enumerated.
export function organize(docs:DocumentFile[],byYear:boolean):Proposal[] {
  const canonical=(s:string)=>s.normalize('NFC').toLowerCase();
  const occupied=new Set(docs.map(doc=>canonical(doc.path)));
  const counts=new Map<string,number>();
  const plans=docs.map(doc=>{
    const root=doc.file.webkitRelativePath ? doc.path.split('/')[0]+'/' : '';
    const folder=byYear ? new Date(doc.file.lastModified).getFullYear().toString() : folders[doc.type];
    const to=root+folder+'/'+doc.file.name;
    const key=canonical(to);
    counts.set(key,(counts.get(key)||0)+1);
    return {from:doc.path,to,conflict:false};
  });
  for(const plan of plans) {
    const key=canonical(plan.to);
    plan.conflict=plan.from!==plan.to && (occupied.has(key) || (counts.get(key)||0)>1);
  }
  return plans.sort((a,b)=>a.to.localeCompare(b.to));
}
const maxChars = 32000;

export function eligible(file: File): DocumentFile | undefined {
  const path=file.webkitRelativePath || file.name;
  const type=file.name.split('.').pop()?.toLowerCase() || '';
  if (!types.has(type) || !file.name.includes('.') || sensitive.test(path)) return;
  if (path.split(/[\\/]/).some(s=>!s || /^[.~]/.test(s) || s==='node_modules')) return;
  return {file,path,type};
}

async function word(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let found=false;
  const xml=unzipSync(bytes,{filter: entry=>{
    if (entry.name!=='word/document.xml' || found || entry.originalSize>4*1024*1024) return false;
    found=true;
    return true;
  }})['word/document.xml'];
  if (!xml || xml.length>4*1024*1024) throw Error();
  const raw=new TextDecoder().decode(xml);
  if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw Error();
  const tree=new DOMParser().parseFromString(raw,'application/xml');
  if (tree.querySelector('parsererror')) throw Error();
  return Array.from(tree.getElementsByTagNameNS('*','t'), e=>e.textContent).join(' ');
}

async function pdf(file:File, signal:AbortSignal) {
  const moduleUrl='/pdf.min.mjs';
  const reader=await import(moduleUrl);
  reader.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs';
  const task=reader.getDocument({
    data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
    disableFontFace:true,useWorkerFetch:false,stopAtErrors:true
  });
  const stop=()=>{void task.destroy();};
  signal.addEventListener('abort',stop,{once:true});
  const timer=setTimeout(stop,12000);
  try {
    const doc=await task.promise;
    let text='';
    for(let i=1;i<=Math.min(15,doc.numPages) && text.length<maxChars;i++) {
      signal.throwIfAborted();
      const page=await doc.getPage(i);
      const content=await page.getTextContent();
      text+=' '+content.items.map((part:{str?:string})=>part.str||'').join(' ');
      page.cleanup();
    }
    return text;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort',stop);
    await task.destroy();
  }
}

export async function readDocument(doc:DocumentFile,signal:AbortSignal) {
  signal.throwIfAborted();
  try {
    const text=doc.type==='pdf' ? await pdf(doc.file,signal)
      :doc.type==='docx'?await word(doc.file):await doc.file.slice(0,128000).text();
    signal.throwIfAborted();
    doc.text=text.slice(0,maxChars).replace(/\s+/g,' ').trim();
    if (!doc.text || doc.text.includes('\0')) {
      doc.text='';
      doc.issue='No readable text';
    }
  } catch {
    signal.throwIfAborted();
    doc.issue='Could not read text';
  }
}

const stopWords=new Set(('a an the are was is for and or with to me my that this of about on i in find show '+
  'looking document documents file files containing please where search can you which from '+
  'un une le la les dans des du de sur mon ma mes pour je cherche trouve moi qui que avec').split(' '));
function fold(text:string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
}
function keywords(query:string) {
  return [...new Set(fold(query).match(/[\p{L}\p{N}]+/gu) || [])].filter(w=>!stopWords.has(w));
}
export function rank(docs:DocumentFile[],query:string,includeText:boolean):Match[] {
  const terms=keywords(query);
  return docs.map(doc=>{
    const source=includeText ? doc.text || '' : '';
    const name=fold(doc.path);
    const text=fold(source);
    let first=-1;
    let score=0;
    for(const word of terms) {
      if(name.includes(word)) score+=3;
      const position=text.indexOf(word);
      if(position>=0) {
        score+=2;
        if(first<0) first=position;
      }
    }
    const start=Math.max(0,first-100);
    return {doc,score,excerpt:(start?'…':'')+source.slice(start,start+720)};
  }).sort((a,b)=>b.score-a.score || b.doc.file.lastModified-a.doc.file.lastModified);
}

export async function rerank(matches:Match[],query:string,signal:AbortSignal) {
  const top=matches.slice(0,12);
  const excerpts=top.map(({doc,excerpt})=>(doc.file.name.slice(0,160)+' '+excerpt).slice(0,900));
  const result=await fetch('/api/v1/skills/file-search/rank',{
    method:'POST',headers:{'X-Aether':'local','Content-Type':'application/json'},
    body:JSON.stringify({query,excerpts}),signal
  });
  if(!result.ok) throw Error('Ranking unavailable');
  const {scores}=await result.json();
  if(!Array.isArray(scores) || scores.length!==top.length || !scores.every(Number.isFinite)) throw Error();
  top.forEach((match,i)=>{
    match.semantic=scores[i];
    match.score+=Math.max(0,scores[i]-.46)*18;
  });
  matches.sort((a,b)=>b.score-a.score);
}

type Passage = Match & {part:number};
export type Source = {doc:{path:string};part:number;excerpt:string;score:number};
export type Evidence = {answer:string; quote:string; passage:Source};

// Keep provenance in the tab. Overlap allows answers that cross a chunk boundary.
export function passages(docs:DocumentFile[],question:string):Passage[] {
  const filler=new Set('what how when why does did who do many much has have were will quel quelle quand comment est sont'.split(' '));
  const terms=keywords(question).filter(word=>!filler.has(word));
  const chunks:Passage[]=[];
  for(const doc of docs) {
    if(!doc.text || doc.issue) continue;
    const chars=Array.from(doc.text);
    const path=fold(doc.path);
    const boost=terms.filter(t=>path.includes(t)).length;
    for(let start=0;start<chars.length;start+=480) {
      const excerpt=chars.slice(start,start+600).join('').trim();
      const text=fold(excerpt);
      const score=boost+2*terms.filter(t=>text.includes(t)).length;
      chunks.push({doc,score,excerpt,part:1+start/480});
      if(start+600>=chars.length) break;
    }
  }
  // Give each document a chance before filling the shortlist with adjacent passages.
  chunks.sort((a,b)=>b.score-a.score);
  const seen=new Set<DocumentFile>();
  const best:Passage[]=[], rest:Passage[]=[];
  for(const chunk of chunks) {
    (seen.has(chunk.doc)?rest:best).push(chunk);
    seen.add(chunk.doc);
  }
  const remaining=[...rest,...best.slice(4)].sort((a,b)=>b.score-a.score);
  return [...best.slice(0,4),...remaining].slice(0,12).sort((a,b)=>b.score-a.score);
}

export async function askDocuments(chunks:Source[],question:string,signal:AbortSignal):Promise<Evidence[]> {
  const selected=chunks.filter(c=>c.score>0).slice(0,4);
  if(!selected.length) return [];
  const response=await fetch('/api/v1/skills/file-search/answer',{
    method:'POST',headers:{'X-Aether':'local','Content-Type':'application/json'},
    body:JSON.stringify({question,passages:selected.map(c=>c.excerpt)}),signal
  });
  if(!response.ok) throw Error();
  const {points}=await response.json();
  const result:Evidence[]=[];
  for(const {answer,quote,source} of points) {
    const passage=selected[source-1];
    if(Number.isInteger(source) && passage && typeof answer==='string' && typeof quote==='string' &&
       quote.trim() && passage.excerpt.includes(quote)) result.push({answer,quote,passage});
  }
  return result;
}
