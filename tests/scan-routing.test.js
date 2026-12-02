"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
require("../vocprog-scan-routing.js");
require("../vocprog-english-verbs.js");
const routing=globalThis.VOCScanRouting,english=globalThis.VOCEnglishVerbs;
const app=fs.readFileSync(path.join(__dirname,"../vocprog-enhancements.js"),"utf8");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const frag=(code,start,end)=>{const a=code.indexOf(start),b=code.indexOf(end,a);assert.ok(a>=0&&b>a);return code.slice(a,b);};
const word=(page,foreign,german,bookId)=>({page:String(page),foreign,german,bookId});
const verb=(page,infinitive,german,bookId)=>({page:String(page),infinitive,foreign:infinitive,german,bookId,kind:"verb-infinitive"});
const fixture=()=>({
 books:[{id:"v",name:"Access 4",lang:"en-US",kind:"vocab"},{id:"b",name:"Access 4",lang:"en-US",kind:"verbs"},{id:"other",name:"Other",lang:"en-US",kind:"verbs",sourceBookId:"v"},{id:"fr",name:"Access 4",lang:"fr-FR",kind:"verbs"}],
 entries:[word(300,"(to) take","nehmen","v"),word(300,"word","Wort","v"),verb(300,"(to) take","nehmen","b"),verb(299,"(to) go","gehen","b")].map((r,i)=>({...r,id:"old"+i,updatedAt:"old"}))
});
const scan={detected_language_code:"en-US",items:[word(301,"(to) go","gehen"),word(301,"new","neu")],verbs:[{page:"301",infinitive:"go",german:"gehen"}]};
function plan(state,parsed,source="v",choose){return routing.plan({source:state.books.find(b=>b.id===source),books:state.books,entries:state.entries,language:"en-US",parsed,choose});}
test("One scan uses existing same-name, same-language verb book even if not source-linked",()=>{
 const s=fixture(),p=plan(s,scan);
 assert.equal(p.destination.id,"v");assert.equal(p.verbDestination.id,"b");assert.equal(p.words.length,2);assert.equal(p.verbs.length,1);assert.deepEqual(p.notices,[]);
});
test("Missing companion book is created once with matching name",()=>{
 const s=fixture();s.books=s.books.filter(b=>b.id!=="b");const p=plan(s,scan);
 assert.equal(p.verbDestination.name,"Access 4");assert.equal(p.verbDestination.kind,"verbs");assert.ok(p.verbDestination.newBook);
});
test("Identical pages, order and repeated OCR rows do not generate duplicates",()=>{
 const s=fixture(),p=plan(s,{items:[s.entries[1],s.entries[0],s.entries[0]],verbs:[{page:"0300",infinitive:"take",german:"nehmen"},{page:"300",infinitive:"(to) take",german:"nehmen"}]});
 assert.equal(p.words.length,0);assert.equal(p.verbs.length,0);assert.equal(p.notices.length,2);
});
test("Identical existing page is skipped while new pages are appended",()=>{
 const s=fixture(),p=plan(s,{items:[...s.entries.slice(0,2),...scan.items],verbs:[{page:"300",infinitive:"take",german:"nehmen"},...scan.verbs]});
 assert.equal(p.destination.id,"v");assert.equal(p.verbDestination.id,"b");assert.ok(p.words.every(v=>v.page==="301"));assert.ok(p.verbs.every(v=>v.page==="301"));
});
test("Partial overlap and wholly different pages isolate entire scan without mutating either old book",()=>{
 for(const items of [[word(300,"(to) take","nehmen"),word(300,"different","anders")],[word(300,"unrelated","fremd")],[word(300,"(to) take","nehmen")]]){
   const s=fixture(),before=JSON.stringify(s),p=plan(s,{items:[...items,...scan.items],verbs:scan.verbs});
   assert.ok(p.destination.newBook);assert.equal(p.destination.name,"Access 4 (Scan 2)");assert.ok(p.verbDestination.newBook);assert.equal(p.verbDestination.name,p.destination.name);assert.match(p.notices[0],/Access 4 – Vokabeln.*300/);assert.equal(JSON.stringify(s),before);
 }
});
test("Verb page conflict creates separate verb book; vocabulary book stays intact",()=>{
 const s=fixture(),p=plan(s,{items:scan.items,verbs:[{page:"300",infinitive:"run",german:"laufen"}]});
 assert.equal(p.destination.id,"v");assert.ok(p.verbDestination.newBook);assert.match(p.notices[0],/Access 4 – Verben.*300/);
 const direct=plan(s,{verbs:[{page:"300",infinitive:"run",german:"laufen"}]},"b");
 assert.equal(direct.destination,direct.verbDestination);assert.ok(direct.destination.newBook);
});
test("Multiple matching books require explicit choice or cancel; unique suffixes are allocated",()=>{
 const s=fixture();s.books.push({...s.books[1],id:"b2"},{...s.books[1],id:"split",name:"Access 4 (Scan 2)"});
 assert.throws(()=>plan(s,scan),/Mehrere/);assert.throws(()=>plan(s,scan,"v",()=>null),/abgebrochen/);
 assert.equal(plan(s,scan,"v",()=> "b2").verbDestination.id,"b2");
 assert.equal(plan(s,scan,"v",()=> "new").verbDestination.name,"Access 4 (Scan 3)");
});
test("Unknown page, empty scan, invalid language and missing verb extraction fail safely",()=>{
 const s=fixture();assert.throws(()=>plan(s,{items:[word("?","new","neu")]}),/Seitenzahl/);
 assert.throws(()=>plan(s,{}),/Keine vollständigen/);
 assert.throws(()=>plan(s,{items:scan.items},"b"),/Keine Verben/);
 assert.throws(()=>routing.plan({source:s.books[0],books:s.books,entries:s.entries,language:"fr-FR",parsed:scan}),/Sprache/);
});
test("Printed forms use the same conflict plan; generated reference rows alone do not add false conflicts",()=>{
 const s=fixture(),g={page:"302",infinitive:"aller",tense:"présent",forms:[{person:"je",foreign:"je vais",german:"ich gehe"}]};
 const book={id:"f",name:"French",kind:"verbs",lang:"fr-FR"};
 const r=()=>routing.plan({source:book,books:[book],entries:s.entries,language:"fr-FR",parsed:{conjugations:[g]}});
 s.entries.push({bookId:"f",page:"302",kind:"verb-form",infinitive:"aller",tense:"présent",person:"je",foreign:"je vais",german:"ich gehe"});
 assert.equal(r().conjugations.length,1);
 s.entries.push({...s.entries.at(-1),kind:"conjugation",scanEvidence:{page:"302"}});
 assert.equal(r().conjugations.length,0);
 s.entries.at(-1).foreign="je vas";assert.ok(r().destination.newBook);
});
test("Legacy merger used by actual scan import keeps same verb on different pages, dedups same page, and preserves explicit source link",()=>{
 const memory=[{...verb(299,"(to) go","gehen","b"),id:"old",updatedAt:"old"}],w={VOCScanCorrected:0};
 const merge=new Function("vocabList","window","rebuildReferences","document",frag(html,"  function mergeVocabularies(","  function rebuildReferences()")+"return mergeVocabularies;")(memory,w,()=>{},{getElementById:()=>({value:"en-US"})});
 const incoming={...verb(301,"go","gehen","b"),id:"new",lang:"en-US",scanPageScoped:true,sourceBookId:"v",scanEvidence:{page:"301"}};
 assert.equal(merge([incoming]),1);assert.equal(merge([{...incoming,id:"duplicate",infinitive:"(to) go",foreign:"(to) go"}]),0);
 assert.equal(memory[0].updatedAt,"old");assert.equal(memory[1].sourceBookId,"v");assert.deepEqual(memory.map(v=>v.page),["299","301"]);
});
test("Explicit per-entry source link prevents lookup against a differently linked vocabulary book",()=>{
 const entry={...verb(301,"contact","Kontakt aufnehmen","b"),sourceBookId:"v"};
 const book={id:"b",kind:"verbs",lang:"en-US",sourceBookId:"other"};
 const all=[word(301,"(to) contact sb.","jemanden kontaktieren","v"),word(301,"(to) contact sth.","falsche Zuordnung","other")];
 assert.equal(english.restoreEntry(entry,book,all).german,"jemanden kontaktieren");
 assert.equal(english.restoreEntry({...entry,sourceBookId:""},book,all).german,"Kontakt aufnehmen");
});
test("Production scan integration routes before any vocabulary merge and uses stable targets",()=>{
 const prepare=html.indexOf("await window.prepareScannedImport();"),route=html.indexOf("const route=window.routeScannedPages(parsedResponse);"),merge=html.indexOf("mergeVocabularies(route.words.map");
 assert.ok(prepare>=0&&route>prepare&&merge>route);
 assert.match(html,/ingestVerbInfinitives\(route\.verbs,parsedResponse\.detected_language_code,route\.verbBook\)/);
 assert.match(html,/ingestConjugations\(route\.conjugations, parsedResponse\.detected_language_code,route\.verbBook\)/);
 assert.match(app,/pendingScanBook=\{kind:"existing",bookId:book.id\}/);
 assert.match(app,/chooseBook\(pendingScanBook.bookId\)/);
 assert.match(app,/if\(!await syncNow\(\)\)throw Error/);
});

function fullScan(state,parsed,choice=null,syncOK=true){
 const actual=frag(html,"  async function analyzePages()","  function mergeVocabularies(")+frag(html,"  function mergeVocabularies(","  function rebuildReferences()")+
   frag(app,"  window.acceptScannedLanguage=","  window.isSelectedVerbBook=")+
   'window.isSelectedVerbBook=()=>bookKind(books.find(b=>b.id===chosenBook))==="verbs";'+
   frag(app,"  function verbBookForSource(","  window.pickLearningBook=");
 const create=new Function("state","routing","parsed","choice","syncOK","\n let books=state.books,vocabList=state.entries,chosenBook=\"other\",pendingScanBook={kind:\"existing\",bookId:\"v\"},rawImages=[\"data:image/jpeg;base64,abc\"],serial=0;\n const window={VOCScanRouting:routing,describeVOCScan:()=> \"Scan abgeschlossen.\"},STORE=\"vocprog_v2\",LANGS={\"en-US\":\"Englisch\"},fields={apiKey:{value:\"fixture\"},targetLang:{value:\"en-US\",options:[{text:\"English\"}],selectedIndex:0},scanStatus:{innerText:\"\",classList:{add(){},remove(){}}},rangeCard:{classList:{remove(){}}}};\n const document={getElementById:name=>fields[name]},get=name=>fields[name],localStorage={setItem(){},removeItem(){}};\n const save=()=>{},persistMetadata=()=>{},refreshBookChoices=()=>{},loadFromLocalStorage=()=>{},scheduleVerbPreparation=async()=>{},saveToLocalStorage=()=>{},rebuildReferences=()=>{},persistFrenchReference=()=>{},updateScannedPagesUI=()=>{},initPageInputAndSelectors=()=>{},renderGallery=()=>{},alert=()=>{};\n const allVocab=()=>vocabList,read=()=>vocabList,syncNow=async()=>syncOK,bookKind=routing.bookKind,bookText=b=>b.name,chooseBook=id=>{chosenBook=id};\n const addBook=(lang,name,kind,sourceBookId)=>{const b={id:\"newbook\"+(++serial),lang,name,kind,sourceBookId};books.push(b);return b;};\n const fetch=async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(parsed)}]}}]})});\n const prompt=()=>choice;\n const console={error(){}};\n"+actual+"\n const legacy=mergeVocabularies;\n mergeVocabularies=incoming=>legacy(incoming.map(v=>({...v,id:v.id||\"newentry\"+(++serial),bookId:v.bookId||chosenBook,lang:v.lang||\"en-US\",updatedAt:v.updatedAt||\"new\"})));\n const {acceptScannedLanguage,isSelectedVerbBook,ingestVerbInfinitives,ingestConjugations}=window;\n return {run:analyzePages,result:()=>({books,vocabList,chosenBook,rawImages,status:fields.scanStatus.innerText}),retry:()=>{rawImages=[\"data:image/jpeg;base64,abc\"];pendingScanBook={kind:\"existing\",bookId:\"v\"};}};\n");
 return create(state,routing,parsed,choice,syncOK);
}
test("Full OCR response path saves both books, preserves existing records and repeats without additions",async()=>{
 const state=fixture(),original=JSON.stringify(state.entries),run=fullScan(state,scan);
 await run.run();let result=run.result();
 assert.equal(result.rawImages.length,0);assert.equal(result.chosenBook,"v");assert.equal(result.vocabList.filter(v=>v.page==="301"&&v.bookId==="v").length,2);assert.equal(result.vocabList.filter(v=>v.page==="301"&&v.bookId==="b").length,1);assert.equal(JSON.stringify(result.vocabList.slice(0,4)),original);
 const count=result.vocabList.length;run.retry();await run.run();result=run.result();assert.equal(result.vocabList.length,count);assert.match(result.status,/Keine Duplikate/);
});
test("Full OCR path isolates conflicting page, and cancellation or sync failure retain images and old data",async()=>{
 const state=fixture(),original=JSON.stringify(state.entries),run=fullScan(state,{...scan,items:[word(300,"another","anders"),...scan.items]});
 await run.run();const result=run.result(),added=result.books.filter(b=>b.id.startsWith("newbook"));
 assert.equal(added.length,2);assert.equal(added[0].name,"Access 4 (Scan 2)");assert.equal(added[1].sourceBookId,added[0].id);assert.equal(JSON.stringify(result.vocabList.slice(0,4)),original);assert.match(result.status,/Seitenkonflikt.*300/);assert.equal(result.rawImages.length,0);
 const ambiguous=fixture();ambiguous.books.push({...ambiguous.books[1],id:"b2"});const before=JSON.stringify(ambiguous);const cancel=fullScan(ambiguous,scan);
 await cancel.run();assert.equal(JSON.stringify(ambiguous),before);assert.equal(cancel.result().rawImages.length,1);assert.match(cancel.result().status,/abgebrochen/);
 const offline=fixture(),old=JSON.stringify(offline),failed=fullScan(offline,scan,null,false);await failed.run();assert.equal(JSON.stringify(offline),old);assert.equal(failed.result().rawImages.length,1);assert.match(failed.result().status,/abgeglichen/);
});
