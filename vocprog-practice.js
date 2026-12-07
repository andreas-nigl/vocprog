(function(root){
  "use strict";
  function create(items){
    const initialCount=items.length,answers=new Map(),shown=new Set(),skipped=new Set();
    // A retry is an attempt at the same original card, not a new learning card.
    const origins=items.map((_,index)=>index),resolved=new Set(),skippedOrigins=new Set();
    let spoken=0;
    const valid=index=>Number.isInteger(index)&&index>=0&&index<items.length;
    return {items,answers,shown,skipped,initialCount,
      grade(index,correct,answer){
        if(!valid(index)||answers.has(index)||resolved.has(origins[index]))return false;
        const origin=origins[index];
        skipped.delete(index);skippedOrigins.delete(origin);
        answers.set(index,{correct:correct===true,answer});
        if(correct===true)resolved.add(origin);
        else{items.push({...items[index]});origins.push(origin);}
        return true;
      },
      skip(index){
        if(!valid(index)||answers.has(index)||resolved.has(origins[index]))return false;
        skipped.add(index);skippedOrigins.add(origins[index]);return true;
      },
      progress(){
        return {current:resolved.size+skippedOrigins.size,total:initialCount,correct:resolved.size,skipped:skippedOrigins.size};
      },
      pendingIndex(){
        return items.findIndex((_,index)=>!answers.has(index)&&!skipped.has(index)&&!resolved.has(origins[index])&&!skippedOrigins.has(origins[index]));
      },
      speak(){spoken++;},
      complete(){return initialCount>0&&resolved.size+skippedOrigins.size===initialCount;},
      statistics(){
        const asked=answers.size,correct=resolved.size;
        return {initialCount,asked,correct,spoken,percent:asked?100*correct/asked:0,...(skippedOrigins.size?{skipped:skippedOrigins.size}:{})};
      }
    };
  }
  const api={create};root.VOCPractice=api;
  if(typeof module!=="undefined")module.exports=api;
})(typeof globalThis!=="undefined"?globalThis:this);
