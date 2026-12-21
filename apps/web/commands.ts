// Only a submitted composer draft can become a local request. No model output is parsed.
export type MoveDraft = {src:string;folder:string;name:string};
type Request =
  | {kind:'briefing';label:string}
  | {kind:'workspace';label:string;today:boolean;planner?:boolean;review?:boolean}
  | {kind:'find';label:string;query:string}
  | {kind:'report';label:string;choose:boolean}
  | {kind:'library';label:string;query:string;ask:boolean}
  | {kind:'research';label:string;query:string}
  | {kind:'preview';label:string;group:'year'|'format';choose?:boolean}
  | {kind:'organizer';label:string;draft?:MoveDraft}
  | {kind:'invalid';label:string};

function unquote(value:string) {
  const clean=value.trim();
  return clean.startsWith('"') && clean.endsWith('"') ? clean.slice(1,-1) : clean;
}
const documentName=/^[\p{L}\p{N}_(][\p{L}\p{N}_ .'()-]{0,148}\.(?:pdf|txt|docx|md|csv)$/iu;
const directoryName=/^[\p{L}\p{N}_(][\p{L}\p{N}_ .'()-]{0,149}$/u;

function draftMove(verb:string,args:string):Request {
  const invalid:Request={kind:'invalid',label:'Use move notes.txt to Notes or rename notes.txt to ideas.txt'};
  const parts=args.match(/^("[^"]+"|.+?\.(?:pdf|txt|docx|md|csv))\s+(?:to|into|as)\s+(.+)$/i);
  if(!parts) return invalid;
  const src=unquote(parts[1]);
  const target=unquote(parts[2].replace(/\.$/,''));
  if(!documentName.test(src) || src.length>150 || !target) return invalid;
  const rename=verb.toLowerCase()==='rename';
  const hasName=documentName.test(target);
  const slash=target.indexOf('/');
  const folder=rename?'':slash>=0?target.slice(0,slash):target;
  const name=rename?target:slash>=0?target.slice(slash+1):src;
  if((!rename && hasName) || slash===0 || (!rename && (!directoryName.test(folder) || /[. ]$/.test(folder))) ||
     !documentName.test(name) || name.length>150 || !src.toLowerCase().endsWith(name.slice(name.lastIndexOf('.')).toLowerCase())) {
    return invalid;
  }
  return {kind:'organizer',label:rename?'Review rename':'Review move',draft:{src,folder,name}};
}

export function localRequest(input:string):Request|undefined {
  const value=input.trim().replace(/^aether[ ,]+/i,'').replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/i,'');
  if(/^(?:organi[sz]e|range|trie) (?:my |mes |les |le )?(?:dossier )?(?:downloads(?: folder)?|téléchargements)[.?]?$/iu.test(value))
    return {kind:'preview',label:'Choose files for a read-only preview',group:'format',choose:true};
  const report=value.match(/^(?:\/(?:report|duplicates)|(?:show(?: me)?|find|list) (?:my |the |a )?(?:folder report|duplicates|duplicate files|largest files)|(?:montre(?:-moi)?|trouve|liste) (?:mes |les |le )?(?:doublons|fichiers en double|plus gros fichiers|rapport du dossier))(?:(?: in | dans )(.+?))?[.?]?$/iu);
  if(report) return {kind:'report',label:'Open read-only folder report',choose:!!report[1]};
  if(/^(?:\/briefing|(?:show me |give me )?my daily briefing)[.?]?$/i.test(value))
    return {kind:'briefing',label:'Open daily briefing'};
  if(/^(?:\/review|review my projects|what needs my attention)[.?]?$/i.test(value))
    return {kind:'workspace',label:'Review projects',today:false,review:true};
  if(/^(?:\/planner|plan my day|help me plan my day)[.?]?$/i.test(value))
    return {kind:'workspace',label:'Open AI planner',today:true,planner:true};
  if(/^(?:\/today|what should i (?:work on|focus on) today\??|show my tasks for today)$/i.test(value))
    return {kind:'workspace',label:'Open Today',today:true};
  if(/^(?:\/workspace|\/projects|show my projects|open my workspace)$/i.test(value))
    return {kind:'workspace',label:'Open workspace',today:false};
  const research=value.match(/^(?:\/research|research (?:my |the )?library)(?:\s*:\s*|\s+|$)([\s\S]*)$/i);
  if(research) {
    const query=research[1].trim();
    if(!query || query.length>300 || /[\r\n]/.test(query)) return {kind:'invalid',label:'Enter a research question on one line, up to 300 characters'};
    return {kind:'research',label:'Plan library research',query};
  }
  const move=value.match(/^\/?(move|rename)(?:\s+([\s\S]*))?$/i);
  if(move && (value.startsWith('/') || /\.(?:pdf|txt|docx|md|csv)\b/i.test(value))) {
    return draftMove(move[1],(move[2]||'').replace(/\?$/,''));
  }
  if(/^(?:\/organize|organize (?:my |the )?(?:files|documents))[.?]?$/i.test(value)) {
    return {kind:'organizer',label:'Open organizer'};
  }
  const plan=value.match(/^(?:\/organize|organize (?:my |the )?(?:files|documents)) by (year|type|format)[.?]?$/i);
  if(plan) return {kind:'preview',label:'Preview organization',group:plan[1].toLowerCase()==='year'?'year':'format'};
  if(/^\/organize\s/i.test(value)) return {kind:'invalid',label:'Use /organize by year or /organize by type'};

  const finder=value.match(/^(?:\/find|(?:find|search) (?:me )?(?:my |the |a )?(?:files?|documents?)(?: (?:about|for|containing))?)(?:\s+([\s\S]*))?$/i)
    ?? value.match(/^(?:find|locate|retrouve|cherche|trouve)(?:-moi)?\s+([^\r\n]*\b(?:invoices?|quotes?|receipts?|contracts?|factures?|devis|contrats?|fichiers?|documents?|reçus?)\b[^\r\n]*)$/iu);
  const library=value.match(/^(\/(?:ask|library)|(?:ask|search) (?:my |the )?(?:document )?library)(?:\s*:\s*|\s+|$)([\s\S]*)$/i);
  if(!finder && !library) return;
  let query=(finder?finder[1]||'':library![2]).trim();
  if(library && /^search /i.test(library[1])) query=query.replace(/^for\s+/i,'');
  if(query.length>300 || /[\r\n]/.test(query)) return {kind:'invalid',label:'Use one line of up to 300 characters'};
  if(finder) return {kind:'find',label:'Find files',query};
  const ask=/^\/?ask/i.test(library![1]);
  return {kind:'library',label:!query?'Open document library':ask?'Ask library':'Search library',query,ask};
}
