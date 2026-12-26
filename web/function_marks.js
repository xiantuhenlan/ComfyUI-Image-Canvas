import { editText } from "./model_studio.js";
import { app } from "../../scripts/app.js";
import { h3BranchNodeIds } from "./branch_scope.js";

const NODE = "XiantuMJAllInOneWorkbench";
const NODE_TAGS = "imageCanvasFunctionTags", GROUP_TAGS = "imageCanvasFunctionGroups";
const LABELS = {speed:"速度", optimization:"性能优化", sampling:"采样 SIGMAS", lora:"LoRA", model:"模型", custom:"自定义", groups:"工作流组"};
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pageOf = owner => owner.widgets?.find(w=>w.name==='page')?.value || 'MOSS';
const ownerKey = owner => `${owner.id}:${pageOf(owner)}`;
const graphOf = owner => owner.graph || app.graph;
const typeOf = node => String(node.comfyClass || node.type || "");
const owners = graph => (graph?._nodes || []).filter(node=>typeOf(node)===NODE);
const isDirector = node => /XiantuMJAllInOneWorkbench|XiantuDigitalHumanStudio|XiantuVideoEditorWorkbench|ComfyUIH3ImageWorkbench|FullDirector|MotionTransferDirector/.test(typeOf(node));
const changed = graph => {graph?.change?.();graph?.setDirtyCanvas?.(true,true);window.dispatchEvent(new CustomEvent("xiantu-image-canvas-function-tags-changed",{detail:graph}));};
const groupsOf = graph => graph?._groups || [];
const groupKey = group => group.id != null ? `id:${group.id}` : `group:${group.title}:${JSON.stringify(Array.from(group.pos || group._pos || [0,0]))}`;
function groupStore(owner, create=false) {
    const graph=graphOf(owner);
    if (create) {graph.extra??={};graph.extra[GROUP_TAGS]??={};graph.extra[GROUP_TAGS][ownerKey(owner)]??={};}
    return graph?.extra?.[GROUP_TAGS]?.[ownerKey(owner)] || {};
}
function resolveGroup(graph, key, record) {
    const groups=groupsOf(graph), exact=groups.find(group=>groupKey(group)===key);
    if(exact)return exact;
    const sameTitle=groups.filter(group=>String(group.title)===record.title);
    return sameTitle.length===1?sameTitle[0]:null;
}
export function readFunctionTag(node, owner) {
    const tags=node.properties?.[NODE_TAGS],key=ownerKey(owner);
    return tags && Object.hasOwn(tags,key) ? tags[key] : node.properties?.xiantuFunctionTag || null;
}
export function writeFunctionTag(node, owner, tag) {
    node.properties??={};node.properties[NODE_TAGS]??={};
    if(tag)node.properties[NODE_TAGS][ownerKey(owner)]={category:String(tag.category||"custom"),label:String(tag.label||""),note:String(tag.note||"")};
    else node.properties[NODE_TAGS][ownerKey(owner)]=null;
    changed(graphOf(owner));
}
export function markFunctionGroup(owner, group, marked=true) {
    const store=groupStore(owner,true), key=groupKey(group);
    if(marked)store[key]??={title:String(group.title||"未命名组"),note:""};else delete store[key];
    changed(graphOf(owner));
}
function membersOf(group, owner) {
    group.recomputeInsideNodes?.();
    const scope=graphScope(owner),raw=Array.from(group.children || group.nodes || group._nodes || []).map(item=>Array.isArray(item)?item[1]:item);
    const bounds=group._bounding||group.bounding;
    const members=raw.length?raw:(graphOf(owner)?._nodes||[]).filter(n=>{if(!bounds)return false;const x=Number(n.pos?.[0]||0)+Number(n.size?.[0]||0)/2,y=Number(n.pos?.[1]||0)+Number(n.size?.[1]||0)/2;return x>=bounds[0]&&x<=bounds[0]+bounds[2]&&y>=bounds[1]&&y<=bounds[1]+bounds[3];});
    return members.filter(node=>node&&!isDirector(node)&&node!==owner&&scope.has(String(node.id)));
}
function changeMode(nodes, owner, mode) {
    const graph=graphOf(owner);graph.beforeChange?.();
    for(const node of nodes)node.mode=mode;
    graph.afterChange?.();changed(graph);
}
function chooseTag(node,owner,category) {
    const current=readFunctionTag(node,owner);
    const set=label=>writeFunctionTag(node,owner,{category,label,note:current?.note||""});
    if(category!=="custom"){set("");return;}
    document.querySelector(".xt-tag-edit")?.remove();
    const host=document.createElement("div");
    host.className="xt-tag-edit";
    document.body.append(host);
    editText(host,"标注名称",current?.label||"",set);
    const observer=new MutationObserver(()=>{if(!host.childElementCount){observer.disconnect();host.remove();}});
    observer.observe(host,{childList:true});
}
function nodeMenu(node,owner) {
    const current=readFunctionTag(node,owner);
    const entries=Object.entries(LABELS).filter(([key])=>key!=="groups").map(([category,label])=>({content:`${current?.category===category?"✓ ":""}${label}`,callback:()=>chooseTag(node,owner,category)}));
    if(current)entries.push(null,{content:"取消标注",callback:()=>writeFunctionTag(node,owner,null)});
    return entries;
}
function menuForOwners(graph, build) {
    const list=owners(graph);
    if(list.length===1)return build(list[0]);
    return list.map(owner=>({content:`${owner.title||"图片画布"} #${owner.id}`,has_submenu:true,submenu:{options:build(owner)}}));
}
app.registerExtension({
    name:"Xiantu.ImageCanvas.FunctionMarks",
    beforeRegisterNodeDef(nodeType) {
        const prototype=nodeType.prototype;
        if(Object.hasOwn(prototype,"__imageCanvasMarksInstalled"))return;
        Object.defineProperty(prototype,"__imageCanvasMarksInstalled",{value:true});
        const previousMenu=prototype.getExtraMenuOptions;
        prototype.getExtraMenuOptions=function(canvas,options){
            const result=previousMenu?.apply(this,arguments), graph=this.graph||app.graph;
            if(Array.isArray(options)&&!isDirector(this)&&owners(graph).some(owner=>graphScope(owner).has(String(this.id))))options.unshift({content:"图片画布 功能标注",has_submenu:true,submenu:{options:menuForOwners(graph,owner=>graphScope(owner).has(String(this.id))?nodeMenu(this,owner):[])}});
            return result;
        };
        const previousDraw=prototype.onDrawForeground;
        prototype.onDrawForeground=function(context){
            previousDraw?.apply(this,arguments);
            if(this.flags?.collapsed)return;
            const owner=owners(this.graph||app.graph).find(item=>readFunctionTag(this,item));
            if(!owner)return;
            const tag=readFunctionTag(this,owner), label=`图片 · ${tag.label||LABELS[tag.category]||"标注"}`;
            context.save();context.font='12px "Microsoft YaHei",sans-serif';
            const width=Math.min(Number(this.size?.[0]||180),context.measureText(label).width+16);
            context.fillStyle="#10333b";context.strokeStyle="#2bbabf";context.lineWidth=1;context.fillRect(0,-46,width,18);context.strokeRect(0,-46,width,18);context.fillStyle="#a2eded";context.fillText(label,7,-33,width-12);context.restore();
        };
    },
    getCanvasMenuItems(canvas){
        canvas=canvas?.graph?canvas:app.canvas;
        const graph=canvas?.graph||app.graph;
        if(!owners(graph).length)return [];
        const point=canvas?.graph_mouse,group=(point&&graph.getGroupOnPos?.(point[0],point[1]))||canvas?.selected_group||canvas?.selectedGroup;
        if(!group||!owners(graph).some(owner=>membersOf(group,owner).length))return [];
        return [{content:"图片画布：标注此组",has_submenu:true,submenu:{options:menuForOwners(graph,owner=>[{content:groupStore(owner)[groupKey(group)]?"取消组标注":"标注此组",callback:()=>markFunctionGroup(owner,group,!groupStore(owner)[groupKey(group)])}])}}];
    },
});


const PANEL_LABELS={speed:'速度',optimization:'性能优化',sampling:'采样 SIGMAS',lora:'LoRA',model:'模型',custom:'自定义',groups:'工作流组'};
const nodeId=node=>String(node?.id??'');
const modeOf=value=>[0,2,4].includes(Number(value))?Number(value):0;
function graphScope(owner){
    const branch=owner.properties?.xiantuMJBranches;
    if(!branch)return new Set();
    const page=pageOf(owner),redraw=owner.properties?.xiantuH3Redraw;
    const h3=h3BranchNodeIds(owner);
    const ids=page==='H3-IMAGE'?h3.filter(id=>String(id)!==String(redraw?.conditioningNodeId)):
        [...(branch.mossNodeIds||[]),...h3];
    return new Set(ids.map(String));
}
function ensureMarkStyle(){
    if(document.querySelector('link[data-image-canvas-marks]'))return;
    const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./function_marks.css?v=0.1.5',import.meta.url).href;style.dataset.imageCanvasMarks='1';document.head.append(style);
}
export function createFunctionSelections(owner,{getState=()=>null,getScene=()=>null,save=()=>{},isBusy=()=>false}={}){
    const graph=graphOf(owner),local={},project=()=>getState()||local;
    const scenes=()=>(project().shots||[]).flatMap(shot=>shot.images||[]);
    const ownNodes=category=>(graph?._nodes||[]).filter(node=>node!==owner&&!isDirector(node)&&readFunctionTag(node,owner)?.category===category);
    const nodes=category=>{const scope=graphScope(owner);return ownNodes(category).filter(node=>scope.has(nodeId(node)));};
    const config=()=>{const state=project(),c=state.imageCanvasFunctionSelections??={};c.defaults??={};c.scopes??={};c.scopes.speedOptimizationGlobal??=true;c.scopes.samplingGlobal??=false;c.scopes.loraGlobalByNode??={};c.pairs??={};return c;};
    const sceneConfig=()=>{const scene=getScene();return scene?(scene.imageCanvasFunctionSelection??={}):{};};
    const defaults=()=>{const d=config().defaults;for(const category of Object.keys(LABELS).filter(k=>k!=='groups'))d[category+'NodeModes']??={};return d;};
    const globalFor=(category,id)=>category==='lora'?Boolean(config().scopes.loraGlobalByNode[id]):category==='sampling'?config().scopes.samplingGlobal:config().scopes.speedOptimizationGlobal;
    const commit=(node,mode)=>{
        if(Number(node.mode||0)===mode)return;
        owner.__imageCanvasAppliedMarks.set(nodeId(node),{node,before:Number(node.mode||0),applied:mode});
        node.mode=mode;graph?.change?.();graph?.setDirtyCanvas?.(true,true);
    };
    const apply=({force=false}={})=>{
        if(isBusy()&&!force)return;
        for(const {node,before,applied} of owner.__imageCanvasAppliedMarks?.values()||[])if(Number(node.mode||0)===applied)node.mode=before;
        owner.__imageCanvasAppliedMarks=new Map();
        owner.__imageCanvasMarkedDisabled=new Set();
        const d=defaults(),s=sceneConfig();
        for(const category of Object.keys(LABELS).filter(k=>k!=='groups'))for(const node of nodes(category)){
            const id=nodeId(node),key=category+'NodeModes',mode=globalFor(category,id)?d[key]?.[id]:s[key]?.[id]??d[key]?.[id];
            if(mode===undefined)continue;commit(node,modeOf(mode));if(Number(mode)!==0)owner.__imageCanvasMarkedDisabled.add(id);
        }
        for(const [key,record] of Object.entries(groupStore(owner))){
            if(![0,4].includes(record.mode))continue;
            const group=resolveGroup(graph,key,record);if(!group)continue;
            for(const node of membersOf(group,owner)){commit(node,record.mode);if(record.mode!==0)owner.__imageCanvasMarkedDisabled.add(nodeId(node));else owner.__imageCanvasMarkedDisabled.delete(nodeId(node));}
        }
    };
    const api={config,defaults,nodes,ownNodes,apply,
        modes:category=>Object.fromEntries(nodes(category).map(n=>[nodeId(n),modeOf(n.mode)])),
        candidates:()=>[],samplerName:node=>String(node.widgets?.find(w=>w.name==='sampler_name')?.value||''),pairMappings:()=>[],syncPair:()=>({all:[]}),setPair(){},
        setNodeMode(node,category,mode){if(isBusy()||!nodes(category).includes(node))return;const id=nodeId(node),key=category+'NodeModes';
            const target=globalFor(category,id)?defaults():sceneConfig();(target[key]??={})[id]=modeOf(mode);
            if(globalFor(category,id))for(const scene of scenes())if(scene.imageCanvasFunctionSelection?.[key])delete scene.imageCanvasFunctionSelection[key][id];
            apply();save();},
        setGlobal(category,enabled,node=null){if(isBusy())return;const c=config(),d=defaults(),key=category+'NodeModes';
            if(category==='lora')c.scopes.loraGlobalByNode[nodeId(node)]=enabled;else if(category==='sampling')c.scopes.samplingGlobal=enabled;else c.scopes.speedOptimizationGlobal=enabled;
            if(enabled){for(const target of node?[node]:nodes(category)){(d[key]??={})[nodeId(target)]=modeOf(target.mode);for(const scene of scenes())if(scene.imageCanvasFunctionSelection?.[key])delete scene.imageCanvasFunctionSelection[key][nodeId(target)];}}
            else for(const target of node?[node]:nodes(category))(sceneConfig()[key]??={})[nodeId(target)]=modeOf(target.mode);
            save();},
        useDefault(category){if(isBusy())return;delete sceneConfig()[category+'NodeModes'];apply();save();},
        hasOverride:category=>Object.keys(sceneConfig()[category+'NodeModes']||{}).length>0,
        setGroupMode(key,record,mode){if(isBusy())return;record.mode=mode;groupStore(owner,true)[key]=record;graph.beforeChange?.();apply();graph.afterChange?.();changed(graph);save();},
    };return api;
}

export function mountFunctionMarks(root,owner,{getState,getScene,save,isBusy}={}){
    const selections=createFunctionSelections(owner,{getState,getScene,save,isBusy});
    const button=document.createElement('button');button.type='button';button.textContent='标记功能';button.dataset.imageCanvasMarksOpen='';
    root.querySelector('[data-camera-control]').before(button);
    let panel=null;button.onclick=()=>{if(panel?.isConnected){panel.querySelector('[data-close-marks]')?.focus();return;}panel=openFunctionMarks(owner,{isBusy,selections});};
    const closeButton=root.querySelector('[data-close]'),originalClose=closeButton.onclick;
    closeButton.onclick=(...args)=>{panel?._close?.();return originalClose?.(...args);};
    const api={applyBeforeRun:()=>selections.apply({force:true}),sync:()=>{selections.apply();panel?._refresh?.();},close:()=>panel?._close?.()};root.imageCanvasMarks=api;selections.apply();return api;
}

export function openFunctionMarks(owner,{isBusy=()=>false,selections=createFunctionSelections(owner)}={}){
    ensureMarkStyle();const graph=graphOf(owner),root=document.createElement('div');root.className='icm-overlay';
    root.innerHTML=`<section class="icm-dialog" role="dialog" aria-modal="true" aria-label="标记功能"><header><b>标记功能</b><div class="icm-header-actions"><label><input type="checkbox" data-speed-optimization-global> 全局</label><label hidden><input type="checkbox" data-sampling-global> 全局</label><button type="button" data-close-marks data-placeholder-close aria-label="关闭">×</button></div></header><main class="icm-main"><nav class="icm-filters">${Object.entries(PANEL_LABELS).map(([key,label])=>`<button type="button" data-function-tag-filter="${key}">${label}</button>`).join('')}</nav><div class="icm-list" data-function-tag-list></div><div data-mark-tab="sampling" hidden><section class="icm-sigma-tagged"><div class="icm-config-head"><strong>采样标记节点</strong><span data-sampling-shot-state></span><button data-use-default="sampling">使用默认</button></div><div class="icm-list compact" data-sampling-tag-list></div></section><section class="icm-sampler-pairing"><strong>采样器选择（自动配对）</strong><div class="icm-pair-list" data-sampler-pair-list></div></section></div><div data-mark-tab="lora" hidden><div class="icm-config-head"><strong>LoRA 标记节点</strong><span data-lora-shot-state></span><button data-use-default="lora">使用默认</button></div><div class="icm-list" data-lora-tag-list></div></div></main><footer><button type="button" data-placeholder-close>关闭</button></footer></section>`;
    root.querySelector('.icm-sampler-pairing').hidden=true;const q=s=>root.querySelector(s),qa=s=>[...root.querySelectorAll(s)];let category='speed',closed=false;
    const refresh=event=>{if(event.detail===graph&&!closed)render();};
    const close=()=>{closed=true;window.removeEventListener('xiantu-image-canvas-function-tags-changed',refresh);document.removeEventListener('keydown',onKey,true);root.remove();};
    const onKey=event=>{if(event.key==='Escape'&&!event.target.matches('[data-note-input]')){event.preventDefault();event.stopImmediatePropagation();close();}};
    root._close=close;root._refresh=()=>{if(!closed)render();};qa('[data-placeholder-close]').forEach(b=>b.onclick=close);root.onclick=e=>{if(e.target===root)close();};
    qa('[data-function-tag-filter]').forEach(b=>b.onclick=()=>{category=b.dataset.functionTagFilter;render();});
    q('[data-speed-optimization-global]').onchange=e=>{selections.setGlobal(category,e.target.checked);render();};q('[data-sampling-global]').onchange=e=>{selections.setGlobal('sampling',e.target.checked);render();};
    qa('[data-use-default]').forEach(b=>b.onclick=()=>{selections.useDefault(b.dataset.useDefault);render();});
    function nodeRows(list,cat){
        list.replaceChildren();const tagged=selections.nodes(cat),c=selections.config();if(cat==='sampling')selections.pairMappings();
        for(const node of tagged){
            const tag=readFunctionTag(node,owner),row=document.createElement('article');row.className='icm-row'+(cat==='lora'?' has-row-global':cat==='sampling'?' has-sampling-pair':'');
            let note=String(tag?.note||'').trim(),editing=false;
            const extra=cat==='lora'?`<label class="icm-row-global"><input type="checkbox" data-lora-global ${c.scopes.loraGlobalByNode[nodeId(node)]?'checked':''}> 全局</label>`:cat==='sampling'&&selections.candidates().length?`<label class="icm-sampling-pair">搭配<select data-sampling-pair>${selections.candidates().map(n=>`<option value="${esc(nodeId(n))}" ${c.pairs[nodeId(node)]===nodeId(n)?'selected':''}>${esc(selections.samplerName(n))}</option>`).join('')}</select></label>`:'';
            row.innerHTML=`<div><b>${esc(node.title||typeOf(node)||'未命名节点')}</b><span>${esc(tag?.label||LABELS[tag?.category]||'已标记')} · 节点 ${esc(nodeId(node))}</span></div><div class="icm-note-box"><span class="icm-note-text${note?'':' empty'}" data-note-text>${esc(note||'暂无备注')}</span><input class="icm-note" type="text" data-note-input value="${esc(note)}" placeholder="备注这个节点的功能" hidden></div>${extra}<button type="button" class="icm-note-edit" data-note-edit>编辑</button><div class="icm-modes"><button type="button" data-node-mode="0">启用</button><button type="button" data-node-mode="4">忽略</button><button type="button" data-node-mode="2">关闭</button></div>`;
            const input=row.querySelector('[data-note-input]'),text=row.querySelector('[data-note-text]'),edit=row.querySelector('[data-note-edit]');
            const finish=commit=>{if(!editing)return;editing=false;const value=commit?input.value.trim():note;input.hidden=true;text.hidden=false;text.textContent=value||'暂无备注';text.classList.toggle('empty',!value);edit.textContent='编辑';if(commit&&value!==note){note=value;writeFunctionTag(node,owner,{...readFunctionTag(node,owner),note:value});}};
            edit.onclick=()=>{if(editing){finish(true);return;}editing=true;input.hidden=false;text.hidden=true;edit.textContent='保存';input.focus();input.select();};
            input.onkeydown=e=>{if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(e.key==='Enter');}};
            row.querySelectorAll('[data-node-mode]').forEach(b=>{const mode=Number(b.dataset.nodeMode);b.classList.toggle('active',Number(node.mode||0)===mode);b.disabled=isBusy();b.onclick=()=>{selections.setNodeMode(node,cat,mode);render();};});
            const global=row.querySelector('[data-lora-global]');if(global){global.disabled=isBusy();global.onchange=()=>{selections.setGlobal('lora',global.checked,node);render();};}
            const pair=row.querySelector('[data-sampling-pair]');if(pair){pair.disabled=isBusy();pair.onchange=()=>{selections.setPair(node,pair.value);render();};}
            list.append(row);
        }
        for(const node of selections.ownNodes(cat).filter(node=>!tagged.includes(node))){const row=document.createElement('article');row.className='icm-row';row.innerHTML=`<div><b>${esc(node.title||typeOf(node))}</b><span>未接入当前执行链 · #${esc(nodeId(node))}</span></div>`;list.append(row);}
        if(!list.children.length)list.innerHTML=`<div class="icm-empty">暂无“${esc(LABELS[cat])}”标记节点，请在节点右键菜单中添加功能标记。</div>`;
    }
    function render(){
        const c=selections.config();selections.defaults();qa('[data-function-tag-filter]').forEach(b=>b.classList.toggle('active',b.dataset.functionTagFilter===category));const specialized=category==='sampling'||category==='lora';q('[data-function-tag-list]').hidden=specialized;qa('[data-mark-tab]').forEach(p=>p.hidden=p.dataset.markTab!==category);
        q('[data-speed-optimization-global]').parentElement.hidden=!['speed','optimization'].includes(category);q('[data-speed-optimization-global]').checked=Boolean(c.scopes.speedOptimizationGlobal);q('[data-speed-optimization-global]').disabled=isBusy();q('[data-sampling-global]').parentElement.hidden=category!=='sampling';q('[data-sampling-global]').checked=Boolean(c.scopes.samplingGlobal);q('[data-sampling-global]').disabled=isBusy();
        if(category==='groups'){
            const list=q('[data-function-tag-list]');list.replaceChildren();
            for(const [key,record] of Object.entries(groupStore(owner))){const group=resolveGroup(graph,key,record);if(!group)continue;const nodes=membersOf(group,owner),modes=new Set(nodes.map(n=>Number(n.mode||0))),state=!nodes.length?'空组':modes.size===1?({0:'已启用',2:'已关闭',4:'已忽略'}[modes.values().next().value]||'自定义状态'):'混合状态',row=document.createElement('article');row.className='icm-row icm-group-row';row.innerHTML=`<div><b title="${esc(group.title)}">${esc(group.title||'未命名组')}</b><span>组 · ${nodes.length} 个节点 · ${state}</span></div><div></div><div class="icm-modes"><button type="button" data-group-mode="0">启用</button><button type="button" data-group-mode="4">忽略</button></div>`;row.querySelectorAll('[data-group-mode]').forEach(b=>{const mode=Number(b.dataset.groupMode);b.classList.toggle('active',modes.size===1&&modes.has(mode));b.disabled=!nodes.length||isBusy();b.onclick=()=>{selections.setGroupMode(key,record,mode);render();};});list.append(row);}
            if(!list.children.length)list.innerHTML='<div class="icm-empty">暂无标记组。右键画布上的组标题，选择「图片画布：标注此组」。</div>';
        }else if(specialized){
            nodeRows(q(category==='sampling'?'[data-sampling-tag-list]':'[data-lora-tag-list]'),category);
            if(category==='sampling'){const {all,paired}=selections.syncPair(),list=q('[data-sampler-pair-list]');list.innerHTML=all.map(node=>`<article class="icm-pair-row${node===paired?' active':''}"><div><b>${esc(selections.samplerName(node))}</b><span>${selections.samplerName(node)==='er_sde'?'上方 3 个 SIGMAS 专用':selections.samplerName(node)==='res_multistep'?'原最下方 SIGMAS 专用':'与新增 SIGMAS 动态配对'} · 节点 ${esc(nodeId(node))}</span></div><button disabled>${node===paired?'已自动匹配':'未匹配'}</button></article>`).join('')||'<div class="icm-empty">暂无接入采样器中转的采样器选择节点</div>';}
        }else nodeRows(q('[data-function-tag-list]'),category);
        const sigmaOverride=selections.hasOverride('sampling'),loraOverride=selections.hasOverride('lora');q('[data-sampling-shot-state]').textContent=c.scopes.samplingGlobal?'全局设置':sigmaOverride?'当前分镜：独立设置':'当前分镜：默认设置';q('[data-lora-shot-state]').textContent=loraOverride?'当前分镜含独立设置':'当前分镜：默认设置';q('[data-use-default=sampling]').disabled=isBusy()||c.scopes.samplingGlobal||!sigmaOverride;q('[data-use-default=lora]').disabled=isBusy()||!loraOverride;
    }
    document.body.append(root);window.addEventListener('xiantu-image-canvas-function-tags-changed',refresh);document.addEventListener('keydown',onKey,true);render();q('[data-close-marks]').focus();return root;
}

