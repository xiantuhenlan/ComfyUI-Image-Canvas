import { discoverWashPlan } from "./wash.js";
const getNode=(owner,id)=>(owner.graph?._nodes||[]).find(n=>String(n.id)===String(id));
export function stageNames(owner){
    const ids=owner.properties?.xiantuMossKrea2StandaloneMaterials?.outputNodeIds||[];
    return {first:String(ids[0]??''),second:String(ids[1]??''),hd:String(owner.properties?.xiantuH3Redraw?.outputNodeId??'')};
}
export function outputStage(record){
    if(record?.stage)return String(record.stage);
    const path=[record?.subfolder,record?.name||record?.filename].filter(Boolean).join('/');
    if(/洗图/.test(path))return /放大|高清重绘/.test(path)?'洗图-放大':/二采/.test(path)?'洗图-二采':'洗图';
    if(/H3高清重绘|\/放大\/|放大_/.test(path))return '放大';
    if(/MODE02_|二采/.test(path))return '二采';
    if(/MODE01_|一采/.test(path))return '一采';
    return '';
}
export function historyStage(history,outputId,owner){
    const names=stageNames(owner),id=String(outputId),p=Array.isArray(history?.prompt)?history.prompt[2]:history?.prompt?.output;
    const washing=Object.values(p||{}).some(n=>n.class_type==='SaveImage'&&String(n.inputs?.filename_prefix||'').includes('/洗图/'));
    if(id===names.hd)return washing?'洗图-放大':'放大';
    if(id===names.second)return washing?'洗图-二采':'二采';
    if(id===names.first)return washing?'洗图':'一采';
    return '';
}
export function nameStageOutputs(result,owner,page){
    if(page!=='MOSS')return;
    const ids=stageNames(owner),wash=Boolean(owner.__imageCanvasWash);
    for(const [id,stage] of [[ids.first,wash?'洗图':'一采'],[ids.second,wash?'洗图-二采':'二采'],[ids.hd,wash?'洗图-放大':'放大']]){
        const n=result.output?.[id];if(n?.class_type!=='SaveImage')continue;
        const prefix=`图片画布/${wash?'洗图':stage}/${stage}`;
        n.inputs.filename_prefix=prefix;
        const saved=result.workflow?.nodes?.find(n=>String(n.id)===id);
        if(saved){saved.title=`${stage} · 保存图片`;if(saved.widgets_values)saved.widgets_values[0]=prefix;}
    }
}
export function labelStageNodes(owner,page='MOSS'){
    if(page!=='MOSS')return;
    const ids=stageNames(owner);
    const titles=[[ids.first,'一采 · 保存图片'],[ids.second,'二采 · 保存图片'],[ids.hd,'放大 · H3保存图片']];
    const scope=new Set((owner.properties?.xiantuMJBranches?.mossNodeIds||[]).map(String));
    const sampler=(owner.graph?._nodes||[]).find(n=>scope.has(String(n.id))&&(n.comfyClass||n.type)==='KSampler');
    if(sampler)titles.push([sampler.id,'一采 · MOSS采样']);
    for(const n of owner.graph?._nodes||[])if(scope.has(String(n.id))&&(n.comfyClass||n.type)==='KSamplerAdvanced')titles.push([n.id,'二采 · Krea2采样']);
    const hd=owner.properties?.xiantuH3Redraw;if(hd){titles.push([hd.samplerNodeId,'放大 · H3高清重绘'],[hd.conditioningNodeId,'放大 · H3参考条件']);}
    const wash=discoverWashPlan(owner);if(wash){if(!wash.direct)titles.push([wash.imageId,'洗图 · 输入图片']);titles.push([wash.resizeId,'洗图 · 画幅调整'],[wash.encoderId,'洗图 · VAE编码']);}
    for(const [id,title] of titles){const n=getNode(owner,id);if(n)n.title=title;}
    owner.graph?.setDirtyCanvas?.(true,true);
}
