import { app } from "../../scripts/app.js";
import { createWorkbench as mossPage } from "./moss_page.js";
import { createWorkbench as h3Page } from "./h3_page.js";
import { prepareMJPrompt } from "./queue.js";
import { activeH3Nodes } from "./h3_redraw.js";
import { activeWashNodes } from "./wash.js";
import { labelStageNodes } from "./output_stages.js";
import { connectWorkbenchSize } from "./sizes.js";
import { activeSecondNodes, syncStageModes, stageSettings } from "./stages.js";
const TYPE = "XiantuMJAllInOneWorkbench";
const widget = (node, name) => node.widgets?.find(w => w.name === name);

function openPage(node, page) {
    if (node._mjPage?.root?.isConnected) return;
    if (node._mjPage?.root?.dataset.imageCanvasRunning === "true") {
        document.body.append(node._mjPage.root);
        node._mjPage.resume?.();
        return;
    }
    const mode = widget(node,"page");
    if (mode) mode.value = page;
    connectWorkbenchSize(node,page);
    labelStageNodes(node,page);
    node.properties ||= {};
    node.properties.h3ImageCanvas = true;
    const view = page === "H3-IMAGE" ? h3Page(node,"H3-IMAGE",p => openPage(node,p)) : {root:mossPage(node)};
    node._mjPage = view;
    const root=view.root;
    // Keep this full-screen workbench above the canvas toolbar without
    // modifying another plugin's monitor visibility or styles.
    root.style.zIndex = "100003";
    const selector=root.querySelector("[data-model-profile]") || document.createElement("select");
    selector.setAttribute("aria-label","工作台功能");
    selector.innerHTML='<option value="MOSS">MOSS + Krea2 双采</option><option value="H3-IMAGE">H3-IMAGE 编辑</option>';
    selector.value=page;
    selector.style.cssText="width:190px;flex:none;margin:0 10px";
    if(!selector.parentElement)root.querySelector("[data-close]").before(selector);
    selector.onchange=()=>{
        if (/停止/.test(root.querySelector("[data-generate]")?.textContent || "")) {
            selector.value=page;
            const status=root.querySelector("[data-status]");
            if(status)status.textContent="请先停止当前任务，再切换工作台页面";
            return;
        }
        const next=selector.value;
        root.querySelector("[data-close]").click();
        openPage(node,next);
    };
    document.body.append(root);
    view.resume?.();
}

app.registerExtension({
    name:"Xiantu.MJAllInOneWorkbench",
    setup(){
        const original=app.graphToPrompt;
        app.graphToPrompt=async function(...args){
            const controllers=(app.graph?._nodes || []).filter(n=>(n.comfyClass || n.type)===TYPE);
            const changed=[];
            // The H3 page activates its original editing chain only while serializing.
            // Canvas modes and MOSS/Krea sampling settings are restored verbatim.
            for (const node of controllers) {
                const page=widget(node,"page")?.value || "MOSS";
                let state;try{state=JSON.parse(widget(node,"workbench_state")?.value||'{}');}catch{}
                syncStageModes(node,state,page);
                const stages=stageSettings(node,state);
                if(page==='MOSS'&&stages)for(const [ids,enabled] of [[stages.secondNodeIds,stages.secondEnabled],[stages.upscaleNodeIds,stages.upscaleEnabled]]){
                    if(enabled)continue;
                    for(const branch of app.graph?._nodes||[])if((ids||[]).map(String).includes(String(branch.id))&&branch.mode!==2){changed.push([branch,branch.mode]);branch.mode=2;}
                }
                const ids=new Set([...activeH3Nodes(node,page),...activeWashNodes(node,page),...activeSecondNodes(node,page)].map(String));
                for (const branch of app.graph?._nodes || []) {
                    if (!ids.has(String(branch.id)) || (branch.mode!==2 && !(page==='H3-IMAGE' && branch.mode===4)) || node.__imageCanvasMarkedDisabled?.has(String(branch.id))) continue;
                    changed.push([branch,branch.mode]);branch.mode=0;
                }
            }
            let result;
            try { result=await original.apply(this,args); }
            finally { for (const [node,mode] of changed) node.mode=mode; }
            for (const node of controllers) {
                if (!result.output?.[String(node.id)]) continue;
                prepareMJPrompt(result,node,widget(node,"page")?.value || "MOSS");
            }
            return result;
        };
    },
    nodeCreated(node){
        if ((node.comfyClass || node.type)!==TYPE) return;
        for (const w of node.widgets || []) {
            if (!["project_name","workbench_state","h3_image_state"].includes(w.name)) continue;
            w.hidden=true; w.type="converted-widget"; w.computeSize=()=>[0,-4];
            w.draw=()=>{}; w.mouse=()=>false; w.serialize=true;
            w.serializeValue=async()=>w.value;
            if(w.element)w.element.style.display="none";
        }
        node.addWidget("button","打开闲兔moss+kr2工作台",null,()=>openPage(node,widget(node,"page")?.value || "MOSS"),{serialize:false});
        node.setSize?.([470,Math.max(240,(node.outputs?.length||0)*20+64)]);
    },
});
