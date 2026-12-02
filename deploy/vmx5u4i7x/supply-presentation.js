// Presentation only: rewards have already been committed by the caller.
export function createSupplyPresentation({rewards,onFrame,onCue,onComplete,onReady=()=>{},reducedMotion=false,schedule=setTimeout,cancel=clearTimeout,now=()=>performance.now()}){
  let index=0,started=false,finished=false,paused=false,ready=false,timer=null,next=null,remaining=0,deadline=0;
  const emit=phase=>onFrame({phase,index,total:rewards.length,reward:phase==='revealed'?rewards[index]:null});
  function arm(){
    deadline=now()+remaining;
    timer=schedule(()=>{timer=null;const action=next;next=null;action?.();},remaining);
  }
  function wait(ms,action){remaining=ms;next=action;if(!paused)arm();}
  function complete(){if(finished)return;finished=true;if(timer!==null)cancel(timer);timer=null;next=null;onComplete();}
  function advance(){ready=false;index++;if(index===rewards.length)complete();else turn();}
  function turn(){
    if(finished)return;
    ready=false;
    emit('turning');
    wait(reducedMotion?0:300,()=>{
      emit('revealed');onCue(rewards[index].kind==='card'?'card':'shards');
      if(rewards[index].kind==='card')wait(reducedMotion?0:300,()=>{ready=true;onReady();});
      else wait(reducedMotion?300:420,advance);
    });
  }
  return {
    start(){if(started||finished)return;started=true;if(!rewards.length)return complete();emit('sealed');onCue('open');wait(reducedMotion?100:400,turn);},
    skip:complete,
    next(){if(!finished&&!paused&&ready)advance();},
    pause(){if(finished||paused)return;paused=true;if(timer!==null){remaining=Math.max(0,deadline-now());cancel(timer);timer=null;}},
    resume(){if(finished||!paused)return;paused=false;if(next)arm();},
    dispose(){finished=true;if(timer!==null)cancel(timer);timer=null;next=null;},
  };
}
