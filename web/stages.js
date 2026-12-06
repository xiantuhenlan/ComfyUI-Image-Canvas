import { h3BranchNodeIds } from "./branch_scope.js";
const readState=owner=>{try{return JSON.parse(owner.widgets?.find(w=>w.name==='workbench_state')?.value||'{}');}catch{return {};}};
export function stageSettings(owner,state=readState(owner)){
    const p=owner.properties?.xiantuImageCanvasStages;if(p?.version!==1)return null;
    return {...p,upscaleNodeIds:h3BranchNodeIds(owner),secondEnabled:typeof state.secondPass==='boolean'?state.secondPass:p.defaultSecondPass===true,upscaleEnabled:state.h3Redraw?.enabled===true};
}
export function syncStageModes(owner,state,page='MOSS'){
    const p=stageSettings(owner,state);if(!p||page!=='MOSS')return;
    const nodes=owner.graph?._nodes||[];
    for(const [ids,enabled] of [[p.secondNodeIds,p.secondEnabled],[p.upscaleNodeIds,p.upscaleEnabled]])for(const id of ids||[]){
        const n=nodes.find(n=>String(n.id)===String(id));if(!n)continue;
        if(!enabled)n.mode=4;
        else if(!owner.__imageCanvasMarkedDisabled?.has(String(id)))n.mode=Number(p.activeModes?.[String(id)]??0);
    }
    owner.graph?.setDirtyCanvas?.(true,true);
}
export function setStageEnabled(owner,state,kind,value){
    const p=stageSettings(owner,state);if(!p)return;
    if(kind==='second')state.secondPass=Boolean(value);else state.h3Redraw.enabled=Boolean(value);
    const groups=owner.graph?.extra?.imageCanvasFunctionGroups?.[`${owner.id}:MOSS`];
    const ids=kind==='second'?p.secondGroupIds:p.upscaleGroupIds;
    for(const id of ids||[])if(groups?.[`id:${id}`])groups[`id:${id}`].mode=value?0:4;
    syncStageModes(owner,state);
}
export function activeSecondNodes(owner,page){const p=stageSettings(owner);return page==='MOSS'&&p?.secondEnabled?p.secondNodeIds||[]:[];}
export function routeStages(result,owner,page){
    const p=stageSettings(owner);if(!p||page!=='MOSS')return;
    if(!p.secondEnabled)for(const id of p.secondNodeIds||[])delete result.output[String(id)];
    const hd=result.output[String(owner.properties?.xiantuH3Redraw?.conditioningNodeId)];
    if(hd)hd.inputs.image=[String(p.secondEnabled?p.secondImageNodeId:p.firstImageNodeId),0];
}
