"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict"),http=require("node:http"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,"..");
const server=http.createServer((req,res)=>{const file=path.resolve(root,"."+new URL(req.url,"http://localhost").pathname.replace(/\/$/,"/index.html"));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}fs.readFile(file,(error,data)=>{if(error){res.writeHead(404).end();return;}res.setHeader("Content-Type",file.endsWith(".html")?"text/html":file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":file.endsWith(".wasm")?"application/wasm":"application/json");res.end(data);});});
(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const browser=await chromium.launch({headless:true,executablePath:process.env.VOC_CHROMIUM_PATH});
 try{for(const mobile of [false,true])for(const failStorage of [false,true]){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,serviceWorkers:"block"});
  await context.route("https://**/*",route=>route.fulfill({status:503,contentType:"application/json",body:"{}"}));
  await context.addInitScript(({failStorage})=>{
   const books=[{id:"b",name:"Navigation",kind:"vocab",lang:"en-US"}],entries=[{id:"a",bookId:"b",lang:"en-US",kind:"words",page:"1",foreign:"cat",german:"Katze"},{id:"b2",bookId:"b",lang:"en-US",kind:"words",page:"1",foreign:"dog",german:"Hund"}];
   localStorage.setItem("vocprog_v2_books",JSON.stringify(books));localStorage.setItem("vocprog_v2_book","b");localStorage.setItem("vocab_trainer_data_en-US",JSON.stringify(entries));
  },{failStorage});
  const page=await context.newPage(),errors=[];page.on("pageerror",error=>errors.push(error.message));await page.goto("http://127.0.0.1:"+server.address().port+"/");
  if(failStorage)await page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==="vocprog_v2_events")throw new DOMException("Test quota","QuotaExceededError");return original.call(this,key,value);};});
  await page.locator("#randomize").uncheck();await page.locator("#startTrainingBtn").click();
  const input=page.locator("#answerInput"),feedback=page.locator("#answerFeedback"),target=page.locator("#targetText");
  await input.fill("wrong");await input.press("Enter");await page.getByRole("button",{name:"Weiter",exact:true}).click();
  await input.fill("dog");await input.press("Enter");await page.getByRole("button",{name:"Zurück",exact:true}).click();
  assert.equal(await input.inputValue(),"wrong");assert.match(await input.getAttribute("class"),/answer-wrong/);assert.match(await feedback.textContent(),/Nicht richtig/);assert.doesNotMatch(await target.getAttribute("class"),/masked/);
  await page.getByRole("button",{name:"Weiter",exact:true}).click();assert.equal(await input.inputValue(),"dog");assert.match(await input.getAttribute("class"),/answer-correct/);assert.equal(await feedback.textContent(),"Richtig");
  await page.getByRole("button",{name:"Weiter",exact:true}).click();assert.equal(await input.inputValue(),"");assert.equal(await input.evaluate(el=>el.readOnly),false);assert.match(await target.getAttribute("class"),/masked/);
  await input.fill("cat");await input.press("Enter");await page.locator("#practiceResultDialog[open]").waitFor();assert.equal(await page.locator("#practiceResultAskedValue").textContent(),"3");assert.deepEqual(errors,[]);await context.close();
 }
 for(const mobile of [false,true])for(const reverse of [false,true]){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,serviceWorkers:"block"});
  await context.route("https://**/*",route=>route.fulfill({status:503,contentType:"application/json",body:"{}"}));
  await context.addInitScript(()=>{
   const books=[{id:"b",name:"Progress",kind:"vocab",lang:"en-US"}],entries=Array.from({length:150},(_,i)=>({id:"v"+i,bookId:"b",lang:"en-US",kind:"words",page:"1",foreign:"word "+i,german:"Wort "+i}));
   localStorage.setItem("vocprog_v2_books",JSON.stringify(books));localStorage.setItem("vocprog_v2_book","b");localStorage.setItem("vocab_trainer_data_en-US",JSON.stringify(entries));
  });
  const page=await context.newPage(),errors=[];page.on("pageerror",error=>errors.push(error.message));await page.goto("http://127.0.0.1:"+server.address().port+"/");
  await page.locator("#direction").selectOption(reverse?"foreign_to_de":"de_to_foreign");await page.locator("#randomize").check();await page.locator("#startTrainingBtn").click();
  const result=await page.evaluate(()=>{
   const done=new Set(),firstFailures=new Set();let attempts=0;
   while(!document.getElementById("practiceResultDialog").open&&attempts<191){
    const task=trainingItems[currentIndex],key=task.sourceId;
    if(done.has(key))throw Error("Already resolved card: "+key);
    const wrong=attempts<30||(attempts>=150&&attempts<160);
    if(wrong){if(attempts<30)firstFailures.add(key);else if(!firstFailures.has(key))throw Error("Unexpected retry");}
    else done.add(key);
    document.getElementById("answerInput").value=wrong?"wrong":task.target;
    window.gradeCurrentAnswer();attempts++;
    if(document.getElementById("counter").textContent!==done.size+" / 150")throw Error("Counter mismatch");
    if(!document.getElementById("practiceResultDialog").open)window.advanceOrGrade();
   }
   return {attempts,done:done.size,queue:trainingItems.length,open:document.getElementById("practiceResultDialog").open,asked:document.getElementById("practiceResultAskedValue").textContent};
  });
  assert.deepEqual(result,{attempts:190,done:150,queue:190,open:true,asked:"190"});assert.deepEqual(errors,[]);await context.close();
 }
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
