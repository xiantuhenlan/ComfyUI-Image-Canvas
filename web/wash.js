const typeOf=node=>String(node?.comfyClass || node?.type || '');
export function discoverWashPlan(controller){
    const graph=controller.graph;if(!graph)return null;
    const scope=new Set((controller.properties?.xiantuMJBranches?.mossNodeIds||[]).map(String));
    const nodes=(graph._nodes||[]).filter(n=>scope.has(String(n.id))||n===controller);
    const link=id=>graph.getLink?.(id)??(graph.links instanceof Map?graph.links.get(id):graph.links?.[id]);
    const parent=(node,name)=>{const p=node?.inputs?.find(i=>i.name===name),e=p?.link!=null?link(p.link):null;return nodes.find(n=>String(n.id)===String(Array.isArray(e)?e[1]:e?.origin_id));};
    const sampler=nodes.find(n=>typeOf(n)==='KSampler'),latentSwitch=parent(sampler,'latent_image');
    if(typeOf(latentSwitch)!=='ComfySwitchNode')return null;
    const encoder=parent(latentSwitch,'on_true'),resize=parent(encoder,'pixels'),image=parent(resize,'image');
    if(typeOf(encoder)!=='VAEEncode'||!resize)return null;
    const direct=image===controller;
    if(direct)return {direct:true,nodeIds:[resize.id,encoder.id].map(String),imageId:String(controller.id),resizeId:String(resize.id),encoderId:String(encoder.id),samplerId:String(sampler.id),latentSwitchId:String(latentSwitch.id),booleanIds:[]};
    // Previously saved workflows can still be read; updated workflows use the direct path.
    if(typeOf(image)!=='LoadImage')return null;
    const denoiseSwitch=parent(sampler,'denoise'),denoise=parent(denoiseSwitch,'on_true'),boolean=parent(latentSwitch,'switch');
    if(!denoise||typeOf(boolean)!=='PrimitiveBoolean')return null;
    return {direct:false,nodeIds:[image.id,resize.id,encoder.id].map(String),imageId:String(image.id),resizeId:String(resize.id),encoderId:String(encoder.id),samplerId:String(sampler.id),latentSwitchId:String(latentSwitch.id),denoiseId:String(denoise.id),booleanIds:[String(boolean.id)]};
}
export function activeWashNodes(node,page){return page==='MOSS'&&node.__imageCanvasWash?(discoverWashPlan(node)?.nodeIds||[]):[];}
export function applyWashInputs(result,node,page){
    if(page!=='MOSS')return;
    const plan=discoverWashPlan(node),request=node.__imageCanvasWash,own=result.output?.[String(node.id)];
    if(!own)return;
    let state={};try{state=JSON.parse(own.inputs.workbench_state||'{}');}catch{}
    delete state.imageCanvasWash;
    state.normalDenoise=Number(node.properties?.xiantuImageCanvasWash?.normalDenoise??1);
    if(request)state.imageCanvasWash={record:{...request.record},denoise:Number(request.denoise)};
    own.inputs.workbench_state=JSON.stringify(state);
    if(!plan){if(request)throw new Error('工作流没有完整的洗图输入链，请打开更新后的工作流');return;}
    for(const id of plan.booleanIds){if(result.output[id])result.output[id].inputs.value=Boolean(request);}
    if(!request){
        for(const id of plan.nodeIds)delete result.output[id];
        if(result.output[plan.latentSwitchId])delete result.output[plan.latentSwitchId].inputs.on_true;
        return;
    }
    const {record,denoise}=request;
    if(!record?.name&&!record?.filename)throw new Error('请先选择已生成的图片');
    const output=result.output;
    if(!output[plan.resizeId]||!output[plan.encoderId])throw new Error('洗图输入被关闭，请在标记功能中启用洗图组');
    if(plan.direct){
        output[plan.resizeId].inputs.image=[String(node.id),4];
        output[plan.latentSwitchId].inputs.switch=[String(node.id),8];
        output[plan.samplerId].inputs.denoise=[String(node.id),9];
    }else{
        const filename=[record.subfolder,record.name||record.filename].filter(Boolean).join('/')+(record.type&&record.type!=='input'?` [${record.type}]`:'');
        if(!output[plan.imageId]||!output[plan.denoiseId])throw new Error('旧工作流洗图输入缺失，请打开更新后的工作流');
        output[plan.imageId].inputs.image=filename;output[plan.denoiseId].inputs.value=Number(denoise);
    }
    const resize=output[plan.resizeId].inputs,width=Number(state.width)||1024,height=Number(state.height)||1024,original=request.framing==='original';
    Object.assign(resize,{aspect_ratio:original?'original':'custom',proportional_width:width,proportional_height:height,fit:original?'letterbox':'crop',scale_to_side:'longest',scale_to_length:Math.max(width,height)});
    const saved=result.workflow?.nodes?.find(n=>String(n.id)===plan.resizeId);
    if(saved?.widgets_values){const v=saved.widgets_values;v[0]=resize.aspect_ratio;v[1]=width;v[2]=height;v[3]=resize.fit;v[6]='longest';v[7]=Math.max(width,height);}
    const metadata=result.workflow?.nodes?.find(n=>String(n.id)===String(node.id));
    if(metadata){if(metadata.widgets_values)metadata.widgets_values[2]=own.inputs.workbench_state;if(metadata.widgets_values_named)metadata.widgets_values_named.workbench_state=own.inputs.workbench_state;}
}
