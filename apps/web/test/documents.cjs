const assert=require('node:assert/strict');
const {rank,passages,askDocuments,readDocument}=require('./documents.js');

const {folderReport,selectDocuments}=require('./documents.js');
const files=[{name:'credentials.txt'},{name:'photo.jpg'},{name:'public.txt',webkitRelativePath:'.private/public.txt'},
  ...Array.from({length:100},(_,i)=>({name:i+'.md'}))];
Object.defineProperty(files,files.length,{get(){throw Error('Inspected past the file limit')}});
const picked=selectDocuments(files);
assert.equal(picked.docs.length,100);
assert.deepEqual(picked.skipped,{filtered:2,unsupported:1,unchecked:1});
assert.doesNotMatch(JSON.stringify(picked),/credentials|photo|private/);
const metadata=(path,size)=>({path,file:{name:path.split('/').pop(),size,
  get text(){throw Error('Unexpected text access')},get arrayBuffer(){throw Error('Unexpected binary access')}}});
const selection=[metadata('A/Note.txt',5),metadata('B/note.txt',5),metadata('note.txt',7),metadata('other.txt',5)];
const summary=folderReport(selection);
assert.equal(summary.bytes,22);
assert.deepEqual(summary.possible,[[selection[0],selection[1]]]);
assert.equal(summary.rows[0].path,'note.txt');
assert.equal(selection[0].path,'A/Note.txt');
assert.deepEqual(folderReport([]),{bytes:0,rows:[],possible:[]});

const fixtures=[
  ['annexe.txt','Atlas. '+ 'Introduction. '.repeat(95)+'Atlas invoice for the telescope. Total 840 EUR.'],
  ['archive.md','La facture de réparation du vélo indique 72 euros.'],
  ['scan.txt','The apartment lease ends in September.'],
  ['copie.txt','Le bail du studio expire en novembre.'],
  ['travel.csv','Oslo,train,ticket,42 EUR'],
  ['note.md','Le billet pour Lyon coûte 31 euros.'],
  ['office.txt','The printer warranty lasts two years.'],
  ['achat.txt','La garantie du réfrigérateur prend fin en juin.'],
  ['reference.md','The passport expires in 2031.'],
  ['dossier.md','Le passeport doit être renouvelé en 2028.'],
  ['payroll.txt','The payslip lists a bonus of 210 euros.'],
  ['resume.md','Le bulletin de paie mentionne 90 euros.'],
  ['old.txt','The artist painted a carpet beside the hotel.'],
  ['minutes.md','Atlas telescope meeting scheduled Monday.'],
  ['invoice.txt','Office stationery order.'],
  ['atlas.md','Atlas launch postponed.']
];
const docs=fixtures.map(([path,text],i)=>({path,text,file:{name:path,lastModified:i}}));
const questions=[
  ['Find my Atlas telescope invoice','annexe.txt','840 EUR'],
  ['Combien indique la facture du vélo ?','archive.md','72 euros'],
  ['When does the apartment rental agreement end?','scan.txt','September'],
  ['Le contrat de location du studio','copie.txt','novembre'],
  ['billet Oslo','travel.csv','42 EUR'],
  ['ticket Lyon','note.md','31 euros'],
  ['garantie printer','office.txt','two years'],
  ['warranty refrigerateur','achat.txt','juin'],
  ['passport 2031','reference.md','2031'],
  ['passeport 2028','dossier.md','2028'],
  ['pay stub bonus','payroll.txt','210 euros'],
  ['fiche de paie','resume.md','90 euros'],
  ['refrigerateur','achat.txt','juin'],
  ['bike invoice','archive.md','72 euros'],
  ['Oslo train','travel.csv','42 EUR'],
  ['bicycle repair bill','archive.md','72 euros'],
];
const unrelated=['car','art','Où est l’assurance du yacht ?','What is the glacier altitude?',
  'Quand est-ce que le volcan entre en éruption ?','VAT 203'];
let previews=0,sources=0,empty=0;
for(const [query,path,quote] of questions) {
  const found=rank(docs,query,true)[0];
  const first=passages(docs,query)[0];
  const correct=hit=>hit.score>0 && hit.doc.path===path;
  if(correct(found) && found.excerpt.slice(0,320).includes(quote)) previews++;
  else console.log('Preview miss',query);
  if(correct(first) && first.excerpt.includes(quote)) sources++;
  else console.log('Source miss',query);
}
for(const query of unrelated) {
  if(!rank(docs,query,true)[0].score && !passages(docs,query)[0].score) empty++;
  else console.log('Unrelated match',query);
}
console.log({previews,sources,empty});
assert.deepEqual([previews,sources,empty],[questions.length,questions.length,unrelated.length]);

// Exact matches win over translated equivalents for an ambiguous one-word query.
assert.equal(passages(docs,'invoice')[0].doc.path,'annexe.txt');
assert.equal(passages(docs,'facture')[0].doc.path,'archive.md');
assert.equal(rank(docs,'annex',false)[0].doc.path,'annexe.txt');
assert.ok(rank(docs,'vélo',false).every(hit=>!hit.score && !hit.excerpt));
assert.equal(rank(docs,'passport passeport',true)[0].score,2);
assert.equal(passages(docs,'stationery')[0].doc.path,'invoice.txt');

async function citations() {
  const signal=new AbortController().signal;
  const sample={file:new File(['Shop A\r\n \n Price   98'],'quote.txt'),type:'txt'};
  await readDocument(sample,signal);
  assert.equal(sample.text,'Shop A\nPrice 98');
  const question='Atlas telescope invoice';
  const chunks=passages(docs,question);
  let calls=0;
  global.fetch=async (url,options)=>{
    calls++;
    const payload=JSON.parse(options.body);
    assert.deepEqual(Object.keys(payload).sort(),['passages','question']);
    assert.ok(payload.passages.length<=4 && payload.passages[0].includes('840 EUR'));
    assert.ok(!payload.passages.some(text=>text.includes('annexe.txt')));
    const valid={source:1,answer:'840 euros',quote:'840 EUR'};
    return Response.json({points:[
      valid,valid,{...valid,source:2},{...valid,source:0},{...valid,source:'1'},
      {...valid,quote:'840 USD'},{...valid,answer:' '},{...valid,quote:' '}
    ]});
  };
  const points=await askDocuments(chunks,question,signal);
  assert.equal(points.length,1);
  assert.equal(points[0].passage.doc.path,'annexe.txt');
  assert.equal(points[0].passage.part,3);
  assert.equal(points[0].quote,'840 EUR');
  for(const query of [...unrelated,'annexe']) {
    assert.deepEqual(await askDocuments(passages(docs,query),query,signal),[]);
  }
  assert.equal(calls,1);
}
citations().catch(error=>{console.error(error);process.exitCode=1;});
