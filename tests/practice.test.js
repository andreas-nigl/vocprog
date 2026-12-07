"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const api=require('../vocprog-practice.js');
test('Errors append in occurrence order, repeat errors append again, completion requires the full queue',()=>{
 const s=api.create([{target:'A'},{target:'B'},{target:'C'}]);
 s.grade(0,false,'x');s.grade(1,false,'x');s.grade(2,true,'C');
 assert.deepEqual(s.items.map(x=>x.target),['A','B','C','A','B']);assert.equal(s.complete(),false);
 s.grade(3,true,'A');s.grade(4,false,'x');assert.equal(s.items[5].target,'B');
 s.grade(5,true,'B');assert.equal(s.complete(),true);
 assert.deepEqual(s.statistics(),{initialCount:3,asked:6,correct:3,spoken:0,percent:50});
 assert.equal(s.grade(4,true,'B'),false);assert.equal(s.statistics().asked,6);
});
const source=fs.readFileSync(path.join(__dirname,'../vocprog-enhancements.js'),'utf8');
function harness(kind='words',failStorage=false,items=null,failEvents=false){
 const state={history:[],exits:0,storageFailures:0},elements=new Map();
 const get=key=>{if(!elements.has(key)){const classes=new Set();elements.set(key,{textContent:'',value:'',className:'',style:{},classList:{add(c){classes.add(c);},remove(c){classes.delete(c);},toggle(c,on){on?classes.add(c):classes.delete(c);},contains(c){return classes.has(c);}},focus(){},showModal(){this.open=true;}});}return elements.get(key);};
 const fragment=source.slice(source.indexOf('  function logEvent('),source.indexOf('  // Original nextCard and prevCard'));
 const run=new Function('state','get','api','kind','failStorage','items','failEvents',`
 const window={VOCPractice:api,matchMedia:()=>({matches:false})},document={body:{classList:{add(){},remove(){}}}};
 const history=state.history,save=()=>{if(failStorage){state.storageFailures++;throw Error('QuotaExceededError');}},scheduleSync=()=>{if(failEvents)throw Error('schedule error');},id=()=>{if(failEvents)throw Error('event ID error');return String(history.length);},STORE='test',chosenBook='book',console={warn(){}};
 const cleanSpokenText=x=>String(x),cancelSentenceGeneration=()=>{},updateVerbReadiness=()=>{};
 let analyzedThisCard=false,lastShownEvent=null,currentIndex=0,isMasked=true;
 const trainingItems=items||[{kind,target:'A',bookId:'book'},{kind,target:'B',bookId:'book'}];
 let showCard=()=>{isMasked=true;get('targetText').classList.add('masked');},nextCard=()=>{if(currentIndex<trainingItems.length-1){currentIndex++;showCard();}},exitTrainer=()=>state.exits++;
 ${fragment}
 showCard();
 return {answer:value=>{get('answerInput').value=value;window.gradeCurrentAnswer();},next:()=>nextCard(),
 back:()=>{if(currentIndex){currentIndex--;showCard();}},spoken:()=>logEvent('spoken',trainingItems[currentIndex]),exit:()=>exitTrainer(),index:()=>currentIndex,task:()=>trainingItems[currentIndex],queue:()=>trainingItems.slice()};`);
 return {...run(state,get,api,kind,failStorage,items,failEvents),get,state};
}
test('Actual grading/navigation/result flow counts retries, correct attempts and per-click audio',()=>{
 const h=harness();h.spoken();h.answer('wrong');h.next();h.answer('B');h.next();h.spoken();h.answer('A');
 assert.equal(h.get('practiceResultDialog').open,true);
 assert.equal(h.get('practiceResultTitle').textContent,'Vokabeln');
 assert.equal(h.get('practiceResultPercent').textContent,'66,7 %');
 assert.equal(h.get('practiceResultAskedValue').textContent,'3');
 assert.equal(h.get('practiceResultCorrectValue').textContent,'66,7 %');
 assert.equal(h.get('practiceResultSpokenValue').textContent,'2');
 assert.equal(h.state.exits,1);
});
test('Back navigation cannot regrade or enqueue an already answered attempt',()=>{
 const h=harness();
 h.answer('wrong');h.next();h.back();h.answer('A');h.next();
 assert.equal(h.state.history.filter(e=>e.action==='graded').length,1);
 h.answer('B');h.next();h.answer('A');
 assert.equal(h.get('practiceResultAskedValue').textContent,'3');
});
test('Manual exit does not show success and completion titles follow the current practice mode',()=>{
 const stopped=harness();stopped.exit();assert.notEqual(stopped.get('practiceResultDialog').open,true);
 for(const [kind,title] of [['verbs','Verben'],['sentences','Einfache Sätze'],['special','KI-Spezialsätze']]){
 const h=harness(kind);h.answer('A');h.next();h.answer('B');
 assert.equal(h.get('practiceResultTitle').textContent,title);assert.equal(h.get('practiceResultPercent').textContent,'100 %');
 }
 assert.equal(api.create([]).complete(),false);
});

test('Counter keeps original total and advances only after a correct answer, including repeated errors',()=>{
 const h=harness();assert.equal(h.get('counter').textContent,'0 / 2');
 h.answer('wrong');assert.equal(h.get('counter').textContent,'0 / 2');
 h.next();assert.equal(h.get('counter').textContent,'0 / 2');
 h.answer('B');assert.equal(h.get('counter').textContent,'1 / 2');h.next();assert.equal(h.get('counter').textContent,'1 / 2');
 h.answer('wrong again');h.next();assert.equal(h.get('counter').textContent,'1 / 2');
 h.answer('A');assert.equal(h.get('practiceResultAskedValue').textContent,'4');
 assert.equal(h.get('practiceResultPercent').textContent,'50 %');
});

test('Blank or whitespace-only next skips without grading or adding a retry and permits final completion',()=>{
 const h=harness();h.get('answerInput').value='  ';h.next();
 assert.equal(h.index(),1);assert.equal(h.get('counter').textContent,'1 / 2');assert.match(h.get('counter').title,/1 übersprungen/);
 assert.equal(h.state.history.filter(event=>event.action==='graded').length,0);
 h.next();assert.equal(h.get('practiceResultDialog').open,true);
 assert.equal(h.get('practiceResultAskedValue').textContent,'0');
 assert.equal(h.get('practiceResultDetail').textContent,'Keine Antworten bewertet. 2 Karten übersprungen.');
});
test('A skipped card can be answered after navigating back; wrong answers still append in order',()=>{
 const h=harness();h.next();h.back();h.answer('wrong');h.next();h.answer('B');h.next();h.answer('A');
 assert.equal(h.get('practiceResultAskedValue').textContent,'3');assert.equal(h.get('practiceResultPercent').textContent,'66,7 %');
 assert.doesNotMatch(h.get('practiceResultDetail').textContent,/übersprungen/);
});
test('Skipping a repeated error finishes without treating the blank as correct or another error',()=>{
 const h=harness();h.answer('wrong');h.next();h.answer('B');h.next();h.next();
 assert.equal(h.get('practiceResultAskedValue').textContent,'2');assert.equal(h.get('practiceResultPercent').textContent,'50 %');
 assert.match(h.get('practiceResultDetail').textContent,/1 Karte übersprungen/);
});

test('Back and forward restore exact graded answer, feedback, color and reveal, including storage failure',()=>{
 for(const failure of [false,true]){
  const h=harness('words',failure);
  h.answer('wrong');h.next();
  assert.equal(h.get('answerInput').value,'');assert.equal(h.get('answerInput').readOnly,false);assert.equal(h.get('targetText').classList.contains('masked'),true);
  h.answer('B');h.back();
  assert.equal(h.get('answerInput').value,'wrong');assert.equal(h.get('answerInput').className,'answer-wrong');assert.match(h.get('answerFeedback').textContent,/Nicht richtig/);assert.equal(h.get('answerInput').readOnly,true);assert.equal(h.get('targetText').classList.contains('masked'),false);
  h.next();assert.equal(h.get('answerInput').value,'B');assert.equal(h.get('answerInput').className,'answer-correct');assert.equal(h.get('answerFeedback').textContent,'Richtig');assert.equal(h.get('targetText').classList.contains('masked'),false);
  h.next();assert.equal(h.get('answerInput').value,'');assert.equal(h.get('answerInput').readOnly,false);assert.equal(h.get('targetText').classList.contains('masked'),true);
  assert.equal(h.state.history.filter(e=>e.action==='graded').length,2);
  h.answer('A');assert.equal(h.get('practiceResultAskedValue').textContent,'3');
  if(failure)assert.ok(h.state.storageFailures>0);
 }
});

test('150 randomly ordered original cards: 150 correct answers finish, no repeated correct card, counter advances immediately',()=>{
 const original=Array.from({length:150},(_,i)=>({kind:'words',target:'word '+i,bookId:'book',sourceId:String(i)}));
 for(let pass=0;pass<5;pass++){
  const order=original.slice().sort(()=>Math.random()-0.5),h=harness('words',false,order),seen=new Set();
  for(let i=0;i<150;i++){
   const item=h.task();assert.ok(!seen.has(item.sourceId));seen.add(item.sourceId);
   h.answer(item.target);assert.equal(h.get('counter').textContent,(i+1)+' / 150');
   if(i<149)h.next();
  }
  assert.equal(h.queue().length,150);assert.equal(h.state.exits,1);assert.equal(h.get('practiceResultAskedValue').textContent,'150');
 }
});
test('150 cards with 30 wrong, 10 repeated wrong, all remaining correct: exactly 190 attempts and completion',()=>{
 const items=Array.from({length:150},(_,i)=>({kind:'words',target:'word '+i,bookId:'book',sourceId:String(i)})).sort(()=>Math.random()-0.5);
 const h=harness('words',false,items),firstFailures=new Set(),retryFailures=new Set(),done=new Set();
 for(let i=0;i<190;i++){
  const task=h.task(),key=task.sourceId;assert.ok(!done.has(key));
  const fail=i<30||(i>=150&&i<160);
  if(fail){if(i<30)firstFailures.add(key);else{assert.ok(firstFailures.has(key));retryFailures.add(key);}h.answer('wrong');}
  else{h.answer(task.target);done.add(key);}
  assert.equal(h.get('counter').textContent,done.size+' / 150');
  if(i<189)h.next();
 }
 assert.equal(firstFailures.size,30);assert.equal(retryFailures.size,10);assert.equal(done.size,150);
 assert.equal(h.queue().length,190);assert.equal(h.state.exits,1);assert.equal(h.get('practiceResultAskedValue').textContent,'190');
});
test('Counter and completion do not depend on event IDs, persistence or sync scheduling',()=>{
 const items=Array.from({length:150},(_,i)=>({kind:'words',target:'word '+i,bookId:'book'}));
 for(const [storage,events] of [[true,false],[false,true]]){
  const h=harness('words',storage,items.slice(),events);
  for(let i=0;i<150;i++){h.answer(h.task().target);assert.equal(h.get('counter').textContent,(i+1)+' / 150');if(i<149)h.next();}
  assert.equal(h.state.exits,1);assert.equal(h.get('practiceResultAskedValue').textContent,'150');
 }
});
test('Identical text on two original cards is counted twice, retries only resolve their own original',()=>{
 const s=api.create([{target:'same'},{target:'same'}]);
 assert.equal(s.grade(0,false,'wrong'),true);assert.equal(s.grade(1,true,'same'),true);assert.equal(s.progress().current,1);
 assert.equal(s.grade(2,true,'same'),true);assert.equal(s.progress().current,2);assert.equal(s.complete(),true);
 assert.equal(s.grade(0,true,'same'),false);
});
