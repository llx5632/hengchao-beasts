export const MAP_ROW_HEIGHT=128;
export const MAP_HEIGHT=MAP_ROW_HEIGHT*12;
export const mapPosition=node=>({x:node.floor>=11?300:node.column*200+100,y:(node.floor-1)*MAP_ROW_HEIGHT+64});

// Preview is read-only and describes possible next layers, never a guaranteed path or event outcome.
export function routeBranch(map,id,depth=2){
  const byId=new Map(map.flat().map(n=>[n.id,n])),node=byId.get(id),nodeIds=new Set(),edgeIds=new Set(),layers=[];
  if(!node)return {node:null,nodeIds,edgeIds,layers};
  nodeIds.add(node.id);let frontier=[node];
  for(let step=0;step<depth&&frontier.length;step++){
    const next=new Map();
    for(const from of frontier)for(const target of from.next){const to=byId.get(target);if(!to)continue;next.set(to.id,to);nodeIds.add(to.id);edgeIds.add(`${from.id}>${to.id}`);}
    frontier=[...next.values()];if(frontier.length)layers.push(frontier);
  }
  return {node,nodeIds,edgeIds,layers};
}
export function mapLinks(run,previewId){
  const nodes=run.map.flat(),byId=new Map(nodes.map(n=>[n.id,n])),branch=routeBranch(run.map,previewId),visited=new Set(run.completed);
  return nodes.flatMap(from=>from.next.map(id=>{
    const to=byId.get(id),start=mapPosition(from),end=mapPosition(to);
    const travelled=visited.has(from.id)&&visited.has(to.id),next=run.position===from.id;
    const preview=branch.edgeIds.has(`${from.id}>${id}`)||(next&&id===previewId);
    const kind=travelled?'travelled':preview?'preview-route':next?'next-route':'future-route';
    const a=start.y+44,b=end.y-46,middle=(a+b)/2;
    return {from:from.id,to:id,kind,path:`M${start.x} ${a} C${start.x} ${middle},${end.x} ${middle},${end.x} ${b}`};
  }));
}
