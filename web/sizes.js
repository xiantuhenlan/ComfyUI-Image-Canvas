const typeOf=n=>n?.comfyClass||n?.type;
export function dimensionTarget(owner){
    const graph=owner.graph,scope=new Set((owner.properties?.xiantuMJBranches?.mossNodeIds||[]).map(String));
    const nodes=(graph?._nodes||[]).filter(n=>scope.has(String(n.id)));
    const parent=(n,name)=>{const id=n?.inputs?.find(p=>p.name===name)?.link;const e=graph?.getLink?.(id)??(graph?.links instanceof Map?graph.links.get(id):graph?.links?.[id]);return nodes.find(n=>String(n.id)===String(Array.isArray(e)?e[1]:e?.origin_id));};
    const sampler=nodes.find(n=>typeOf(n)==='KSampler'),input=parent(sampler,'latent_image');
    const empty=typeOf(input)==='ComfySwitchNode'?parent(input,'on_false'):input;
    return typeOf(empty)==='EmptyLatentImage'?empty:null;
}
export function connectWorkbenchSize(owner,page){
    if(page!=='MOSS')return;
    const target=dimensionTarget(owner);if(!target)return;
    for(const [slot,name] of [[2,'width'],[3,'height']]){
        const index=target.inputs?.findIndex(p=>p.name===name);if(index>=0)owner.connect?.(slot,target,index);
    }
}
export function routeWorkbenchSize(result,owner,page){
    if(page!=='MOSS')return;
    const target=dimensionTarget(owner),record=result.output?.[String(target?.id)];if(!record)return;
    record.inputs.width=[String(owner.id),2];record.inputs.height=[String(owner.id),3];
}
