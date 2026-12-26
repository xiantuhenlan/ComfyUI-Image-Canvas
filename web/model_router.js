// Only route workbenches that carry the merged workflow's role metadata.
export const profiles = {
    ideo: { name: "Ideogram 4.6", type: "XiantuIdeogram46Workbench", input: 55, seed: 11, save: 18, resolution: 16, limit: 50 },
    ming: { name: "Ming 0.2 Design", type: "XiantuMingWorkbench", input: 49, seed: 26, save: 344, resolution: 75, limit: 8 },
    sen: { name: "SenseNova U1.6", type: "XiantuSenseNovaWorkbench", input: 79, seed: 7, save: 24, resolution: 42, limit: 50 },
};
export const info = n => n?.properties?.xtCanvas;
export const widget = (n, key) => n?.widgets?.find(w => w.name === key);
export const peers = n => (n.graph?._nodes || []).filter(o => info(o)?.model === info(n)?.model);
export const part = (node, key) => peers(node).find(n => info(n).key === key);
export function controllers(graph) {
    return (graph?._nodes || []).filter(n => info(n)?.key === 0 &&
        profiles[info(n).model]?.type === (n.comfyClass || n.type));
}
export function activate(node) {
    if (!info(node)) return;
    for (const n of controllers(node.graph)) {
        info(n).active = n === node;
        const b = n.widgets?.find(w => w.xtSelect);
        if (b) b.name = n === node ? "✓ 当前工作台" : "设为当前工作台";
    }
    node.graph?.setDirtyCanvas(true, true);
}
function injectReferences(output, ids, refs, model) {
    const add = (key, name, link) => {
        const p = output[ids.get(key)];
        if (!p) return;
        if (p.inputs[name]?.[0] === link[0]) return;
        if (p.inputs[name]) throw Error("额外参考图端口已有连线，请保留一种输入方式。");
        p.inputs[name] = link;
    };
    for (let i = 1; i < refs.length; i++) {
        const id = "xt_" + ids.get(0) + "_ref_" + i;
        if (output[id] && (output[id].class_type !== "LoadImage" || output[id].inputs.image !== refs[i]))
            throw Error("参考图编号冲突，请重新打开工作流。");
        output[id] = { class_type: "LoadImage", inputs: {image: refs[i]} };
        const link = [id, 0];
        if (model === "ideo") {
            add(7, "images.image" + (i+1), link);
            add(59, "images.image" + i, link);
        } else if (model === "ming") {
            add(57, "images.image_" + (i+1), link);
        } else {
            add(29, "images.image_" + (i+1), link);
            add(57, "images.image" + (i+1), link);
        }
    }
}
// Match ComfyUI's ResolutionSelector, including rounding halfway values to even.
export function dimensions(ratio, mp, multiple) {
    const [x,y] = ratio.split(" ")[0].split(":").map(Number);
    const scale = Math.sqrt(mp * 1024 * 1024 / (x*y));
    return [x,y].map(v=>{
        const a = v * scale / multiple, low = Math.floor(a);
        return (a-low === .5 ? low + low%2 : Math.round(a)) * multiple;
    });
}
// Reference pixels and output dimensions are independent. Route references
// directly even when the server still has the previous Python class loaded.
function routeOriginal(output, ids, model, source, size, align) {
    const controller=ids.get(0);
    const resize=ids.get({ideo:56,ming:83,sen:80}[model]);
    for(const id of ids.values()){
        const inputs=output[id]?.inputs;
        if(!inputs)continue;
        for(const [name,link] of Object.entries(inputs)){
            if(!Array.isArray(link))continue;
            const from=String(link[0]);
            if((from===controller && link[1]===6) || (resize && from===resize && link[1]===0)){
                inputs[name]=[source,0];
            }else if(size && from===controller && (link[1]===4||link[1]===5)){
                inputs[name]=size[link[1]-4];
            }
        }
    }
    // Ideogram normally seeds the sampler with a latent matching the first
    // image. For explicit output sizes, reuse its text branch's empty latent.
    if(model==="ideo" && (size||align)){
        const latent=ids.get(17), selector=output[ids.get(73)];
        if(!output[latent] || !selector)throw Error("找不到输出画幅节点，请检查工作流连线。");
        selector.inputs.on_true=[latent,0];
    }
}
export function routeCanvas(result, graph, isolate = false) {
    const nodes = graph?._nodes || [], owners = controllers(graph);
    if (!owners.length) return result;
    const node = owners.find(n => info(n).active) || owners[0];
    const model = info(node).model, profile = profiles[model];
    const output = result.output, ids = new Map(), managed = new Set();
    for (const n of nodes) {
        const meta = info(n);
        if (!profiles[meta?.model]) continue;
        managed.add(String(n.id));
        if (meta.model !== model) continue;
        if (ids.has(meta.key)) throw Error("工作台分支重复。请在独立画布中打开合并工作流。");
        ids.set(meta.key, String(n.id));
    }
    const settings = output[ids.get(0)]?.inputs;
    if (!settings) throw Error("当前工作台已停用，请切换到可用的工作台。");
    const edit = settings.mode === "图生图", enhance = !!settings.enhance;
    const studio=node.properties.xtFrame;
    if (studio) {
        const props=node.properties, fit=edit && props.xtEditSize, frame=fit||studio;
        const [width,height]=dimensions(frame.ratio,frame.mp,frame.multiple);
        settings.canvas_data=JSON.stringify({width,height,output_only:!!fit,align:!fit&&!!props.xtAlign,
            system:props.xtSystem||"",negative:props.xtNegative||""});
        if(edit) {
            const first=props.xtReferences?.[0];
            if(!first)throw Error("图生图需要参考图，请打开工作台上传或从资产库选择。");
            const id="xt_"+node.id+"_first";
            output[id]={class_type:"LoadImage",inputs:{image:first}};
            settings.reference=[id,0];
            routeOriginal(output,ids,model,id,fit?[width,height]:null,props.xtAlign);
        }
    }
    const flags = {edit, enhance, self: !!output[ids.get(75)]?.inputs.value,
        turbo: !!output[ids.get(34)]?.inputs.value};
    // Unselected inputs are optional on ComfySwitchNode. Keep the actual switch
    // and its selected wire so the exported workflow remains fully editable.
    const rootIds = new Set();
    const owner = id => String(id).split(":")[0];
    const live = new Set();
    for (const [key, id] of ids) {
        const meta = info(graph.getNodeById(Number(id)));
        const p = output[id];
        if (p && meta.select && !Array.isArray(p.inputs.switch)) {
            const which = !!p.inputs.switch;
            delete p.inputs[which ? "on_false" : "on_true"];
        } else if (p && meta.select) {
            const origin = p.inputs.switch[0];
            if (String(origin) === ids.get(0) || String(origin) === ids.get(75) || String(origin) === ids.get(34))
                delete p.inputs[flags[meta.select] ? "on_false" : "on_true"];
        }
        if (p && meta.skipPE && !enhance) p.inputs.on_false = [ids.get(0), 0];
        if (p && !edit && meta.removeText)
            for (const k of Object.keys(p.inputs)) if (k.startsWith("images.")) delete p.inputs[k];
        if ({both:true, text:!edit, edit, layout:edit && enhance, pe:!edit && enhance}[meta.root])
            rootIds.add(id);
    }
    for (const id of Object.keys(output)) {
        if (rootIds.has(owner(id)) || (!isolate && !managed.has(owner(id)))) live.add(id);
    }
    if (edit) {
        const refs = node.properties.xtReferences || [];
        if (refs.length > profile.limit) throw Error("超过模型参考图数量上限");
        injectReferences(output, ids, refs, model);
        if(!studio && node.properties.xtEditSize){
            const {ratio,mp,multiple}=node.properties.xtEditSize;
            routeOriginal(output,ids,model,ids.get(profile.input),dimensions(ratio,mp,multiple),false);
        }
    }
    // Walk back from the selected outputs, including subgraph internals,
    // user-inserted upstream nodes and the independent workflows on this canvas.
    for (const id of live) {
        for (const v of Object.values(output[id]?.inputs || {})) {
            if (Array.isArray(v) && v.length === 2 && Number.isInteger(v[1]) && output[String(v[0])])
                live.add(String(v[0]));
        }
    }
    if (!live.has(ids.get(profile.save)) || !output[ids.get(profile.save)]) throw Error("请检查当前工作台的保存节点。");
    for (const id of Object.keys(output)) if (!live.has(id)) delete output[id];
    return result;
}
