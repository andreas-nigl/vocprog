/* Conservative page routing for photo imports. No storage or network side effects. */
(function(root){
 "use strict";
 const normal=value=>String(value??"").normalize("NFKC").replace(/\s+/g," ").trim().toLocaleLowerCase();
 const bookKind=book=>["verbs","conjugations"].includes(book?.kind)?"verbs":"vocab";
 const bookName=book=>String(book?.name||"Muster").replace(/\s*[–-]\s*(?:Konjugationen|Verben|Vokabeln)(?:\s*\([^)]*\))?$/i,"").trim();
 const page=value=>{const s=String(value??"").trim();return /^\d+$/.test(s)&&Number.isSafeInteger(Number(s))&&Number(s)>0?String(Number(s)):null;};
 const lemma=(value,language)=>language==="en-US"?normal(value).replace(/^(?:\(to\)|to)\s+/,""):normal(value);
 const identity=(entry,language)=>{
   const kind=entry.kind||"words";
   if(kind==="verb-infinitive")return JSON.stringify([kind,lemma(entry.infinitive||entry.foreign,language),normal(entry.german)]);
   if(kind==="conjugation"||(kind==="verb-form"&&entry.scanEvidence))return JSON.stringify(["conjugation",lemma(entry.infinitive||entry.verbId,language),normal(entry.tense),normal(entry.person),normal(entry.foreign),normal(entry.german)]);
   if(kind==="words")return JSON.stringify([kind,normal(entry.foreign),normal(entry.german)]);
   return null;
 };
 function group(rows,language){
   const map=new Map();
   for(const entry of rows){
     const key=identity(entry,language),number=page(entry.page);
     if(!key||!number)continue;
     if(!map.has(number))map.set(number,new Set());
     map.get(number).add(key);
   }
   return map;
 }
 function compare(book,rows,existing,language){
   const incoming=group(rows,language),stored=group(existing.filter(v=>v.bookId===book.id&&!v.deleted),language);
   const conflicts=[],identical=[];
   for(const [number,keys] of incoming){
     if(!stored.has(number))continue;
     const previous=stored.get(number);
     if(previous.size===keys.size&&[...keys].every(k=>previous.has(k)))identical.push(number);
     else conflicts.push(number);
   }
   return {conflicts,identical};
 }
 function uniqueRows(rows,language){
   const seen=new Set();
   return rows.filter(row=>{
     const number=page(row.page),key=identity(row,language);
     if(!number)throw Error("Seitenzahl fehlt oder ist nicht eindeutig. Bitte die Buchseite mit sichtbarer Seitenzahl erneut fotografieren. Die Bilder bleiben erhalten.");
     if(!key)return false;
     const compound=number+"|"+key;
     if(seen.has(compound))return false;
     seen.add(compound);return true;
   }).map(row=>({...row,page:page(row.page)}));
 }
 function scanContent(parsed,language){
   for(const key of ["items","verbs","conjugations"])if(parsed[key]!=null&&!Array.isArray(parsed[key]))throw Error("Ungültige Scanantwort: "+key+". Die Bilder bleiben erhalten.");
   const words=uniqueRows((parsed.items||[]).filter(v=>v&&normal(v.foreign)&&normal(v.german)).map(v=>({...v,kind:"words"})),language);
   const verbs=uniqueRows((parsed.verbs||[]).filter(v=>v&&normal(v.infinitive)&&normal(v.german)).map(v=>({...v,kind:"verb-infinitive",foreign:v.infinitive})),language);
   const printed=[];
   const people=new Set(["je","j'","tu","il/elle/on","nous","vous","ils/elles"]);
   for(const g of parsed.conjugations||[]){
     if(!g||!normal(g.infinitive)||!normal(g.tense)||!Array.isArray(g.forms))continue;
     for(const f of g.forms){
       if(!f||!people.has(normal(f.person))||!normal(f.foreign)||!normal(f.german))continue;
       printed.push({...g,...f,forms:undefined,kind:"conjugation",page:g.page,infinitive:g.infinitive,tense:g.tense});
     }
   }
   const conjugations=uniqueRows(printed,language).map(({forms,kind,foreign,german,person,...g})=>({...g,forms:[{foreign,german,person}]}));
   return {words,verbs,conjugations,verbRows:[...verbs,...uniqueRows(printed,language)]};
 }
 function nextName(name,books,language){
   const existing=new Set(books.filter(b=>b.lang===language&&!b.deleted).map(b=>normal(bookName(b))));
   let number=2;
   while(existing.has(normal(name+" (Scan "+number+")")))number++;
   return name+" (Scan "+number+")";
 }
 function plan({source,books,entries,language,parsed,choose}){
   if(!source||source.lang&&source.lang!==language)throw Error("Das ausgewählte Buch passt nicht zur erkannten Sprache.");
   const content=scanContent(parsed,language),notices=[],active=books.filter(b=>!b.deleted),kind=bookKind(source);
   if(!content.words.length&&!content.verbRows.length)throw Error("Keine vollständigen Vokabeln oder Verben erkannt. Die Scanbilder bleiben erhalten.");
   let destination=source,verbDestination=null,wordCheck={conflicts:[],identical:[]},verbCheck={conflicts:[],identical:[]};
   const describe=(book,check)=>"Seitenkonflikt: „"+bookName(book)+" – "+(bookKind(book)==="verbs"?"Verben":"Vokabeln")+"“, S. "+check.conflicts.join(", ")+".";
   const create=(name,type)=>({newBook:true,name,lang:language,kind:type});
   if(kind==="vocab"){
     wordCheck=compare(source,content.words,entries,language);
     if(wordCheck.conflicts.length){
       destination=create(nextName(bookName(source),active,language),"vocab");
       notices.push(describe(source,wordCheck)+" Der gesamte Scan wird separat in „"+destination.name+"“ gespeichert; das bisherige Buch bleibt unverändert.");
       wordCheck={conflicts:[],identical:[]};
     }
   }
   if(kind==="verbs"&&!content.verbRows.length)throw Error("Keine Verben erkannt. Die Scanbilder bleiben erhalten.");
   if(content.verbRows.length){
     if(kind==="verbs"){
       verbDestination=source;
     }else if(destination.newBook){
       verbDestination=create(destination.name,"verbs");
     }else{
       const candidates=active.filter(b=>bookKind(b)==="verbs"&&b.lang===language&&normal(bookName(b))===normal(bookName(source)));
       if(candidates.length===1)verbDestination=candidates[0];
       else if(candidates.length>1){
         if(typeof choose!=="function")throw Error("Mehrere gleichnamige Verbenbücher. Bitte Zielbuch auswählen.");
         const selected=choose(candidates);
         if(selected===null||selected===undefined)throw Error("Zuordnung abgebrochen. Die Scanbilder bleiben erhalten.");
         if(selected==="new")verbDestination=create(nextName(bookName(source),active,language),"verbs");
         else{
           verbDestination=candidates.find(b=>b.id===selected);
           if(!verbDestination)throw Error("Ungültige Buchauswahl. Die Scanbilder bleiben erhalten.");
         }
       }else verbDestination=create(bookName(source),"verbs");
     }
     if(!verbDestination.newBook){
       verbCheck=compare(verbDestination,content.verbRows,entries,language);
       if(verbCheck.conflicts.length){
         const previous=verbDestination;
         verbDestination=create(nextName(bookName(previous),active,language),"verbs");
         notices.push(describe(previous,verbCheck)+" Die Verben dieses Scans werden separat in „"+verbDestination.name+"“ gespeichert; das bisherige Verbenbuch bleibt unverändert.");
         if(kind==="verbs")destination=verbDestination;
         verbCheck={conflicts:[],identical:[]};
       }
     }
   }
   if(wordCheck.identical.length)notices.push("Bereits identische Vokabelseiten: "+wordCheck.identical.join(", ")+". Keine Duplikate.");
   if(verbCheck.identical.length)notices.push("Bereits identische Verbseiten: "+verbCheck.identical.join(", ")+". Keine Duplikate.");
   const skip=(rows,check)=>rows.filter(row=>!check.identical.includes(page(row.page)));
   return {destination,verbDestination,words:kind==="vocab"?skip(content.words,wordCheck):[],verbs:skip(content.verbs,verbCheck),conjugations:skip(content.conjugations,verbCheck),notices};
 }
 root.VOCScanRouting=Object.freeze({plan,compare,scanContent,bookName,bookKind,page,identity});
})(typeof window==="undefined"?globalThis:window);
