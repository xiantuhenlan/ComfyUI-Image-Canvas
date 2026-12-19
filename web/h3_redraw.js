import { h3BranchNodeIds } from "./branch_scope.js";
export const H3_REDRAW_RESOLUTIONS = [4, 8, 12, 16, 20, 24, 32, 40];

export function normalizeRedrawSettings(value) {
    const pixels=Number(value?.megapixels),seed=Number(value?.seed);
    return {enabled:value?.enabled===true,megapixels:Number.isFinite(pixels)&&pixels>0?pixels:16,
        seed:Number.isSafeInteger(seed)&&seed>=0?seed:42};
}

export function redrawConfig(node, state) {
    const plan=node.properties?.xiantuH3Redraw;
    if(plan?.version!==1)return null;
    if(!state){try{state=JSON.parse(node.widgets?.find(w=>w.name==='workbench_state')?.value || '{}');}catch{state={};}}
    const settings=normalizeRedrawSettings(state?.h3Redraw);
    if([plan.conditioningNodeId,plan.samplerNodeId,plan.outputNodeId].some(id=>node.__imageCanvasMarkedDisabled?.has(String(id))))settings.enabled=false;
    return {...plan,...settings};
}

export function activeH3Nodes(node,page) {
    const plan=redrawConfig(node);
    if(page!=='H3-IMAGE'&&!plan?.enabled)return [];
    return h3BranchNodeIds(node).filter(id=>
        page==='H3-IMAGE'?String(id)!==String(plan?.conditioningNodeId):String(id)!==String(plan?.optimizerNodeId));
}

export function routeH3Redraw(result,node,page) {
    const plan=redrawConfig(node);
    if(!plan)return;
    const output=result.output;
    const sampler=output[String(plan.samplerNodeId)],negative=output[String(plan.negativeNodeId)],save=output[String(plan.outputNodeId)];
    if(page==='H3-IMAGE'){
        delete output[String(plan.conditioningNodeId)];
        if(sampler){sampler.inputs.positive=[String(node.id),5];sampler.inputs.latent_image=[String(node.id),6];}
        if(negative)negative.inputs.conditioning=[String(node.id),5];
        if(save)save.inputs.filename_prefix=[String(node.id),7];
        return;
    }
    if(!plan.enabled)return;
    const condition=output[String(plan.conditioningNodeId)];
    if(!condition||!sampler||!save)throw new Error('请加载带 H3 高清重绘分支的配套工作流');
    condition.inputs.megapixels=plan.megapixels;
    if (!Array.isArray(sampler.inputs.seed)) sampler.inputs.seed=plan.seed;
    // The native H3 edit path starts from its empty image latent and anchors
    // the source through minimax_refs, rather than a low-denoise img2img pass.
    sampler.inputs.positive=[String(plan.conditioningNodeId),0];
    sampler.inputs.latent_image=[String(plan.conditioningNodeId),1];
    if(negative)negative.inputs.conditioning=[String(plan.conditioningNodeId),0];
    save.inputs.filename_prefix='图片画布/放大/放大';
    delete output[String(plan.optimizerNodeId)];
    const serialized=result.workflow?.nodes?.find(n=>String(n.id)===String(plan.samplerNodeId));
    if(serialized?.widgets_values && !Array.isArray(sampler.inputs.seed)){serialized.widgets_values[0]=plan.seed;serialized.widgets_values[1]='fixed';}
    const referenceNode=result.workflow?.nodes?.find(n=>String(n.id)===String(plan.conditioningNodeId));
    if(referenceNode?.widgets_values)referenceNode.widgets_values[0]=plan.megapixels;
}
