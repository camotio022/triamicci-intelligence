export function hasRecipeCycle(recipes){
 const graph=new Map();
 for(const recipe of recipes){
  if(!recipe.outputProductId)continue;
  for(const output of [recipe.outputProductId,...(recipe.preparationConfig?.extraOutputProductIds||[])]){
  const edges=graph.get(output)||new Set();
  for(const line of recipe.lines||[])for(const id of [line.productId,...(line.substitutes||[])])edges.add(id);
  graph.set(output,edges);
  }
 }
 const active=new Set(),done=new Set();
 const visit=id=>{if(active.has(id))return true;if(done.has(id))return false;active.add(id);for(const next of graph.get(id)||[])if(visit(next))return true;active.delete(id);done.add(id);return false;};
 return [...graph.keys()].some(visit);
}
