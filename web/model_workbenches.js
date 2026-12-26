import {imageViewer,wipe,editText,showGuide,assets,preferences,popup,monitor,cleanup,cancelJob,jobActive} from "./model_studio.js";
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { profiles, dimensions, info, widget, controllers, part, activate, routeCanvas } from "./model_router.js";

const sheet = document.createElement("link");
sheet.rel = "stylesheet";
sheet.href = new URL("./model_workbenches.css", import.meta.url).href;
document.head.append(sheet);

const editMode = "图生图", textMode = "文生图";
const running = new WeakMap();
const field = (node, key, name) => widget(part(node, key), name);
const modeOf = node => widget(node, "mode").value;
const current = node => widget(node, modeOf(node) === editMode ? "edit_prompt" : "text_prompt");
const viewURL = file => api.apiURL("/view?" + new URLSearchParams({
    filename:file.filename, subfolder:file.subfolder || "", type:file.type || "input"
}));
function setValue(n, w, value) {
    if (!w || w.value === value) return;
    w.value = value;
    w.callback?.(value, app.canvas, n);
    n.graph?.setDirtyCanvas(true,true);
}
function seedWidgets(n) {
    const target = part(n, profiles[info(n).model].seed);
    return [widget(target,"noise_seed") || widget(target,"value"), widget(target,"control_after_generate")];
}
function switchMode(node, mode) {
    const s = node.properties, m = info(node).model, old = s.xtMode || textMode;
    if (old === mode) return;
    const [seed, behavior] = seedWidgets(node);
    const correct = m === "sen" && field(node,75,"value");
    const presets = s.xtModes ||= { [editMode]: {
        seed: {ideo:539463522881171,ming:247081603831298,sen:42}[m],
        behavior:"randomize", enhance:true, prefix:"", correct:true,
    }};
    presets[old] = {seed:seed?.value, behavior:behavior?.value, enhance:widget(node,"enhance").value,
        prefix:widget(node,"prefix").value, correct:correct?.value};
    const next = presets[mode] || {};
    for (const [w,k] of [[seed,"seed"],[behavior,"behavior"],[widget(node,"enhance"),"enhance"],[widget(node,"prefix"),"prefix"],[correct,"correct"]])
        if (w && next[k] != null) w.value = next[k];
    s.xtMode = mode;
    widget(node,"mode").value = mode;
    node.graph.setDirtyCanvas(true,true);
}
function el(tag, text, cls) {
    const e=document.createElement(tag);
    if (text != null) e.textContent=text;
    if (cls) e.className=cls;
    return e;
}
function button(text,fn,cls) {
    const b=el("button",text,cls);
    b.type="button"; b.onclick=fn;
    return b;
}
function preview(parent,src,caption) {
    const img=el("img");
    img.src=src;img.alt=caption;img.loading="lazy";
    img.onclick=()=>imageViewer(img.closest("dialog"),src,caption);
    parent.append(img);
    return img;
}
// Capture the first image from this exact submission, before queueing.
function originalFor(output,node,p) {
    const inputs=output[node.id]?.inputs;
    if(inputs?.mode!==editMode)return null;
    const loader=inputs.reference?.[0] ?? part(node,p.input)?.id;
    const source=output[loader],padded=source?.class_type==="ResizeAndPadImage";
    const path=padded?output[source.inputs.image[0]]?.inputs?.image:source?.inputs?.image;
    if(typeof path!=="string"||!path)return undefined;
    const parts=path.replaceAll("\\","/").split("/");
    const filename=parts.pop();
    return {filename,subfolder:parts.join("/"),type:"input",padded};
}

function open(node) {
    const m=info(node)?.model, p=profiles[m];
    if (!p || !part(node,p.save)) {
        const openButton=node.widgets?.find(w=>w.name.startsWith("打开"));
        if(openButton){
            const old=openButton.name;
            openButton.name="请打开对应模型的完整工作流";
            node.graph?.setDirtyCanvas(true,true);
            setTimeout(()=>{openButton.name=old;node.graph?.setDirtyCanvas(true,true);},3000);
        }
        return;
    }
    activate(node);
    if (node._xtPanel?.isConnected) {
        node._xtPanel.xtResume?.();
        return;
    }
    const graph=node.graph, props=node.properties;
    const input=part(node,p.input), first=widget(input,"image");
    const refs=props.xtReferences ||= [];
    const missingExample = () => !!first && first.value === props.xtDefaultImage &&
        Array.isArray(first.options?.values) && !first.options.values.includes(first.value);
    if (first?.value && !missingExample() && first.value !== refs[0]) refs[0]=first.value;
    if (missingExample() && refs[0]===first.value) refs.shift();

    const dialog=el("dialog",null,"xt-canvas3");
    node._xtPanel=dialog;
    dialog.innerHTML=`
    <header><b></b><div class="xt-modes"></div>
    <div class="xt-progress"><div><span data-running>等待生成</span><span data-percent>0%</span></div><progress max="100" value="0"></progress></div>
    <span data-clock>本图 00:00</span><span class="xt-hw">温度 --℃</span>
    <button data-batch>▶ 批量生成</button><button data-gear aria-label="工作台设置">⚙ 设置</button>
    <button data-help>说明</button><button data-close title="返回画布">关闭 ×</button></header>
    <section class="xt-grid">
    <aside><h3>画面尺寸</h3><div class="xt-settings"></div>
    <div class="xt-editor"><h3>参考图</h3><div class="xt-uploads"><button data-upload>＋ 上传图片</button></div>
    <input type="file" accept="image/*" multiple hidden><div class="xt-refs"></div><div class="xt-hint">支持拖放或粘贴，首图用于构图。</div>
    <button data-boxes>在画布编辑区域框</button></div><button data-library>▣　资产库</button></aside>
    <main><div class="xt-shotbar"><button data-shot>＋ 分镜</button><button data-copy>复制</button><button data-rename>改名</button><button data-delete>移除</button>
    <label><input type="checkbox" data-global>全局</label><label>抽卡次数 <select data-draws></select></label></div>
    <div class="xt-shots"></div>
    <div class="xt-caption"><b data-shotname></b><label class="xt-compare"><input type="checkbox" data-compare>原图对比</label><label class="xt-compare" title="左右移动鼠标查看原图和生成图"><input type="checkbox" data-wipe>叠加对比</label><span data-compare-hint role="status"></span><span class="xt-status" role="status"></span><span data-pixels></span></div><div class="xt-stage"></div></main>
    <aside class="xt-composer"><div class="xt-caption"><b>画面提示词</b><button data-example>载入示例</button></div>
    <textarea spellcheck="false" placeholder="输入画面描述或编辑指令"></textarea>
    <div class="xt-actions"><label><input type="checkbox" data-enhance><span></span></label></div>
    <button class="xt-start">生成当前分镜</button>
    <details class="xt-missing" hidden><summary></summary><div></div></details>
    </aside>
    <footer><div class="xt-caption"><b>候选图片</b><span data-count></span><button data-store>加入资产库</button><button data-clear>清空候选</button></div><div class="xt-results"></div></footer></section>`;
    const q=s=>dialog.querySelector(s), status=t=>q(".xt-status").textContent=t;
    const prompt=q("textarea"), stage=q(".xt-stage"), settings=q(".xt-settings");
    const graphOK=()=>node.graph===graph && graph===app.graph && graph.getNodeById(node.id)===node;
    const dirty=()=>graph.setDirtyCanvas(true,true);
    const shots=props.xtShots ||= [];
    if(!shots.length)shots.push({});
    let index=Math.min(props.xtIndex||0,shots.length-1),chosen=0;
    let history=shots[index].history ||= props.xtHistory || [];
    delete props.xtHistory;
    chosen=history[shots[index].selectedIndex]?shots[index].selectedIndex:0;
    const opts=props.xtOptions ||= {monitorHardware:true,every:1,cache:false,vram:false,models:false};
    const hw=monitor(dialog,opts);
    dialog.xtResume=()=>{if(!dialog.open){dialog.showModal();hw.sync();}};
    const close=()=>{
        if(running.has(node)){
            if(!running.get(node).batch && !running.get(node).cancelled){status("请先停止生成或等待任务完成");return;}
            hw.dispose();dialog.close();return;
        }
        save();hw.dispose();dialog.close();dialog.remove();node._xtPanel=null;
    };
    q("[data-close]").onclick=close;
    // File inputs also emit a bubbling cancel event when the picker is dismissed.
    dialog.oncancel=e=>{
        if(e.target!==dialog)return;
        e.preventDefault();e.stopPropagation();close();
    };
    dialog.addEventListener("keydown", e=>e.stopPropagation());
    dialog.addEventListener("pointerdown",e=>e.stopPropagation());
    function drawSize() {
        settings.replaceChildren();
        const target=part(node,p.resolution), frame=props.xtFrame;
        const ratio=frame?{value:frame.ratio,options:{values:["1:1","2:3","3:2","3:4","4:3","9:16","16:9","21:9","9:21"]}}:widget(target,"aspect_ratio");
        const pixels=frame?{value:frame.mp}:widget(target,"megapixels"), mult=frame?{value:frame.multiple}:widget(target,"multiple");
        const editing=modeOf(node)===editMode, custom=editing && props.xtEditSize;
        const follow=editing && !custom;
        const value=custom?.ratio || (frame ? ratio.value.split(" ")[0] : ratio.value), mp=custom?.mp || pixels.value;
        const multiple=custom?.multiple || mult.value;
        const choices=typeof ratio.options.values==="function"?ratio.options.values():ratio.options.values;
        function apply(r,amount) {
            if (editing) props.xtEditSize=r ? {ratio:r,mp:amount,multiple} : null;
            else if(frame)props.xtFrame={ratio:r,mp:amount,multiple};
            else { setValue(target,ratio,r); setValue(target,pixels,amount); }
            dirty();drawSize();showResults();
        }
        settings.append(el("div","宽高比","xt-label"));
        const ratios=el("select");
        ratios.setAttribute("aria-label","宽高比");
        if(editing)ratios.add(new Option("跟随首图",""));
        for (const option of choices) {
            const r=option.value || option;
            ratios.add(new Option(r.split(" ")[0],r));
        }
        ratios.value=follow?"":value;
        ratios.onchange=()=>apply(ratios.value,mp);
        settings.append(ratios,el("div","分辨率","xt-label"));
        const select=el("select");
        select.setAttribute("aria-label","分辨率");
        if(follow)select.add(new Option("跟随原工作流","auto"));
        for (const amount of [...new Set([...Array.from({length:160},(_,i)=>(i+1)/10),.25,.75,mp])].sort((a,b)=>a-b)) {
            select.add(new Option(amount+" MP   ·   "+dimensions(value,amount,multiple).join(" × "),amount));
        }
        select.value=follow?"auto":mp;
        select.onchange=()=>apply(value,Number(select.value));
        const output=follow?"跟随首图":dimensions(value,mp,multiple).join(" × ");
        q("[data-pixels]").textContent=output;
        settings.append(select);
        stage.dataset.ratio=follow?"":value.split(" ")[0];
    }
    const compare=q("[data-compare]");
    const overlay=q("[data-wipe]");
    overlay.checked=!!props.xtOverlay;
    compare.checked=!!props.xtCompare && !overlay.checked;
    for(const control of [compare,overlay]){
        control.onchange=()=>{
            if(control.checked)(control===overlay?compare:overlay).checked=false;
            props.xtCompare=compare.checked;
            props.xtOverlay=overlay.checked;
            dirty();drawPreview();
        };
    }
    function drawPreview(){
        stage.replaceChildren();
        const file=history[chosen]||history[0],hint=q("[data-compare-hint]");
        hint.textContent="";
        const comparing=compare.checked||overlay.checked;
        if(file){
            if(!comparing || !file.xtOriginal){
                if(comparing)hint.textContent=file.xtOriginal===null?"文生图无原图":"此图未记录原图";
                preview(stage,viewURL(file),"生成结果");
                return;
            }
            if(overlay.checked){
                wipe(stage,viewURL(file.xtOriginal),viewURL(file),false,file.xtOriginal.padded);
                return;
            }
            const pair=el("div",null,"xt-comparison");
            for(const [title,source] of [["原图",file.xtOriginal],["生成图",file]]){
                const panel=el("figure");
                const caption=el("figcaption",title);
                caption.title=source.filename;
                const img=preview(panel,viewURL(source),title);
                img.onerror=()=>img.replaceWith(el("span",title+"文件未找到","xt-hint"));
                panel.prepend(caption);pair.append(panel);
            }
            stage.append(pair);
            return;
        }
        if(comparing)hint.textContent=modeOf(node)===editMode?"生成后对比":"文生图无原图";
        const frame=el("div",null,"xt-frame"), ratio=stage.dataset.ratio;
        const [x,y]=(ratio||"1:1").split(":").map(Number);
        frame.style.width="min(82cqw,"+(82*x/y)+"cqh)";
        frame.style.aspectRatio=x+" / "+y;
        if(modeOf(node)===editMode && refs[0]) {
            const pieces=refs[0].split("/"),filename=pieces.pop();
            const img=preview(frame,viewURL({filename,subfolder:pieces.join("/")}),"首图预览");
            // Preview the original at its own aspect ratio, independent of the output.
            frame.style.width="82cqw";
            frame.style.aspectRatio="auto";
            frame.style.height="82cqh";
            frame.style.background="transparent";
            frame.style.outline="none";
            img.onload=()=>{
                const ar=img.naturalWidth/img.naturalHeight;
                frame.style.width="min(82cqw,"+(82*ar)+"cqh)";
                frame.style.height="auto";
                frame.style.aspectRatio=String(ar);
            };
        } else frame.append(el("strong",ratio||"参考图"),el("span",ratio?"等待生成":"拖入图片开始编辑"));
        stage.append(frame);
    }
    function showResults() {
        drawPreview();
        const strip=q(".xt-results");
        strip.replaceChildren();
        q("[data-count]").textContent=history.length+" 张";
        q("[data-store]").disabled=q("[data-clear]").disabled=!history.length;
        for(const [i,file] of history.entries()) {
            const b=button("",()=>{
                chosen=shots[index].selectedIndex=i;dirty();drawPreview();
                strip.querySelector(".selected")?.classList.remove("selected");b.classList.add("selected");
            },i===chosen?"selected":"");
            const img=el("img");img.src=viewURL(file);img.alt=file.filename;
            b.title=file.filename;b.append(img);strip.append(b);
        }
        if (!history.length)strip.append(el("span","生成后的图片会保存在这里。","xt-hint"));
    }
    function renderRefs() {
        const list=q(".xt-refs");list.replaceChildren();
        for (const [i,f] of refs.entries()) {
            const tile=el("div"),pieces=f.split("/"), filename=pieces.pop();
            preview(tile,viewURL({filename,subfolder:pieces.join("/")}),f);
            tile.append(button(i?"设为首图":"首图",()=>{[refs[0],refs[i]]=[f,refs[0]];updateRefs();}),
                button("×",()=>{refs.splice(i,1);updateRefs();}));
            list.append(tile);
        }
    }
    function updateRefs() {
        if(refs[0] && Array.isArray(first?.options?.values) && !first.options.values.includes(refs[0]))
            first.options.values.push(refs[0]);
        setValue(input,first,refs[0] || "");
        dirty();renderRefs();showResults();
    }
    function appendRef(f) {
        if (!graphOK()) return;
        if (refs.length>=p.limit) throw Error("该模型最多同时使用 "+p.limit+" 张参考图");
        if (refs[0]===props.xtDefaultImage && missingExample()) refs.shift();
        if (!refs.includes(f)) refs.push(f);
        updateRefs();
    }
    async function upload(files) {
        try {
            if (!graphOK()) throw Error("工作流已切换");
            for(const file of files) {
                if(!file.type.startsWith("image/"))continue;
                const body=new FormData();body.append("image",file,file.name);body.append("type","input");
                const res=await api.fetchApi("/upload/image",{method:"POST",body});
                if(!res.ok)throw Error("上传失败 "+res.status);
                const item=await res.json();
                appendRef([item.subfolder,item.name].filter(Boolean).join("/"));
            }
            status("参考图已更新");
        } catch(e){status(e.message);}
    }
    const fileInput=q('[type="file"]');
    q("[data-upload]").onclick=()=>fileInput.click();
    fileInput.onchange=()=>{upload([...fileInput.files]);fileInput.value="";};
    dialog.ondragover=e=>e.preventDefault();
    dialog.ondrop=e=>{e.preventDefault();if(modeOf(node)===editMode)upload([...e.dataTransfer.files]);};
    dialog.onpaste=e=>{if(modeOf(node)===editMode && e.clipboardData.files.length){e.preventDefault();upload([...e.clipboardData.files]);}};
    function library(source) {
        assets(dialog,names=>{
            if(modeOf(node)!==editMode){switchMode(node,editMode);render();}
            for(const f of names)appendRef(f);
        },p.limit-refs.length,source);
    }
    q("[data-library]").onclick=()=>library();
    q("[data-store]").onclick=()=>library(history[chosen]||history[0]);
    q("[data-boxes]").onclick=()=>{close();app.canvas.centerOnNode(part(node,91));app.canvas.selectNode(part(node,91));};
    q("[data-help]").onclick=()=>showGuide(dialog,m,modeOf(node)===editMode,peersForSettings());
    prompt.oninput=()=>{setValue(node,current(node),prompt.value);dirty();};
    q("[data-example]").onclick=()=>{prompt.value=props.xtExamples[modeOf(node)];prompt.oninput();};
    q("[data-enhance]").onchange=e=>setValue(node,widget(node,"enhance"),e.target.checked);
    function snapshot() {
        const values={};
        for(const n of peersForSettings()){
            values[info(n).key]=Object.fromEntries(n.widgets.filter(w=>["string","boolean","number"].includes(typeof w.value) && w.type!=="button" && !["upload","canvas_data"].includes(w.name)).map(w=>[w.name,w.value]));
        }
        return {mode:modeOf(node),refs:[...refs],values,frame:props.xtFrame && {...props.xtFrame},
            editSize:props.xtEditSize && {...props.xtEditSize},negative:props.xtNegative,system:props.xtSystem,
            align:props.xtAlign,modes:structuredCloneSafe(props.xtModes)};
    }
    function peersForSettings(){
        return graph._nodes.filter(o=>info(o)?.model===m && o.widgets?.length && !["PreviewAny","LoadImage","MarkdownNote"].includes(o.comfyClass));
    }
    function structuredCloneSafe(v){return v==null?v:JSON.parse(JSON.stringify(v));}
    function save(){
        Object.assign(shots[index],snapshot());dirty();
    }
    function load(i){
        index=props.xtIndex=i;
        const s=shots[i];
        switchMode(node,s.mode);
        if(s.values)for(const n of peersForSettings()) for(const [name,value] of Object.entries(s.values[info(n).key]||{})){
            const w=widget(n,name);
            if(w && name!=="mode" && typeof w.value===typeof value)setValue(n,w,value);
        }
        if(s.frame)props.xtFrame={...s.frame};
        props.xtEditSize=s.editSize?{...s.editSize}:null;
        props.xtAlign=!!s.align;props.xtNegative=s.negative||"";
        if(s.system!=null)props.xtSystem=s.system;
        props.xtModes=structuredCloneSafe(s.modes);
        refs.splice(0,refs.length,...(s.refs||[]));
        history=s.history ||= [];chosen=history[s.selectedIndex]?s.selectedIndex:0;
        updateRefs();render();recoverMing();
    }
    const label=i=>shots[i].title||"分镜 "+String(i+1).padStart(2,"0");
    function renderShots(){
        const list=q(".xt-shots");list.replaceChildren();
        shots.forEach((s,i)=>{
            const b=button("",()=>{save();load(i);},i===index?"selected":"");
            b.append(el("span",label(i)));
            b.title=label(i)+" · "+(s.mode||"")+" · "+(s.history?.length||0)+" 张候选";
            if(s.history?.length){const im=el("img");im.src=viewURL(s.history[0]);b.prepend(im);}
            list.append(b);
        });
        list.children[index]?.scrollIntoView({block:"nearest",inline:"nearest"});
        q("[data-delete]").disabled=shots.length===1;
        q("[data-draws]").value=shots[index].draws||1;
        q("[data-shotname]").textContent=label(index);
    }
    // A workflow snapshot is saved before the image exists. On reopening,
    // reconcile only this Ming shot with its own completed save node.
    let recoveryVersion=0;
    async function recoverMing(event){
        const shot=shots[index],pos=index,pending=shot.xtPending;
        if(m!=="ming" || running.has(node) || !graphOK() || !dialog.open ||
            (!pending && (history.length || shot.selectedIndex!=null || shot.xtNew)))return;
        const token=++recoveryVersion,saveId=part(node,p.save)?.id;
        const valid=()=>token===recoveryVersion && dialog.open && graphOK() && !running.has(node)
            && shots[index]===shot && pos===index && shot.xtPending===pending;
        const read=async path=>{
            const r=await api.fetchApi(path);
            return r.ok ? await r.json() : null;
        };
        const matches=(item)=>{
            const wf=item.prompt?.[3]?.extra_pnginfo?.workflow;
            const propsAtRun=wf?.nodes?.find(n=>String(n.id)===String(node.id) && n.type===p.type)?.properties;
            const saved=propsAtRun?.xtShots?.[pos],output=item.prompt?.[2],inputs=output?.[node.id]?.inputs;
            if(!saved || !wf.id || wf.id!==graph.id || (propsAtRun.xtIndex??0)!==pos ||
               output?.[node.id]?.class_type!==p.type || inputs?.mode!==modeOf(node) ||
               inputs.enhance!==widget(node,"enhance").value || (saved.title||"")!==(shot.title||""))return false;
            const edit=inputs.mode===editMode;
            const frame=edit?props.xtEditSize:props.xtFrame,prior=edit?saved.editSize:saved.frame;
            return inputs[edit?"edit_prompt":"text_prompt"]===prompt.value &&
                frame?.ratio===prior?.ratio && frame?.mp===prior?.mp &&
                (!edit || JSON.stringify(saved.refs||[])===JSON.stringify(refs));
        };
        try{
            const id=pending||event?.detail?.prompt_id;
            let ids=id?[id]:[];
            if(!id && graph.id){
                const list=await read("/jobs?status=completed&limit=12&workflow_id="+encodeURIComponent(graph.id));
                ids=(list?.jobs||[]).filter(j=>j.workflow_id===graph.id &&
                    j.preview_output?.type==="output" && String(j.preview_output.nodeId)===String(saveId)).map(j=>j.id);
            }
            for(const id of ids){
                if(!valid())return;
                const item=(await read("/history/"+encodeURIComponent(id)))?.[id];
                if(!item?.status?.completed || item.status.status_str!=="success" || !matches(item))continue;
                const images=item.outputs?.[saveId]?.images?.filter(f=>f.type==="output" && f.filename);
                if(!images?.length)continue;
                const original=originalFor(item.prompt[2],node,p);
                const probe=new Image();probe.src=viewURL(images[0]);
                await probe.decode();
                if(!valid()||!matches(item))return;
                delete shot.xtPending;
                const fresh=images.filter(f=>!history.some(h=>h.filename===f.filename&&(h.subfolder||"")===(f.subfolder||"")));
                if(!fresh.length)return;
                history.unshift(...fresh.map(f=>({...f,xtOriginal:original})));
                chosen=shot.selectedIndex=0;
                showResults();renderShots();dirty();progress("已完成",100);
                status("已从任务记录恢复 "+fresh.length+" 张候选图片");
                return;
            }
        }catch(e){console.warn("Ming 工作台读取生成结果失败",e);}
    }
    function addShot(copy){
        save();
        const item=snapshot();
        if(m==="ming")item.xtNew=true;
        item.history=[];item.draws=shots[index].draws||1;
        if(!copy){
            item.refs=[];
            item.values[0].text_prompt="";item.values[0].edit_prompt="";
        }
        shots.push(item);load(shots.length-1);prompt.focus();
    }
    q("[data-shot]").onclick=()=>addShot(false);
    q("[data-copy]").onclick=()=>addShot(true);
    q("[data-rename]").onclick=()=>{
        const shot=shots[index];
        editText(q(".xt-shotbar"),"分镜名称",label(index),title=>{shot.title=title;renderShots();dirty();},40);
    };
    q("[data-delete]").onclick=()=>{
        if(shots.length<2)return;
        q(".xt-shotbar .xt-field-edit")?.remove();
        const done=props.xtBatchDone||0;
        const before=shots.slice(0,index).reduce((sum,s)=>sum+(s.draws||1),0);
        if(done>before)props.xtBatchDone=Math.max(before,done-(shots[index].draws||1));
        shots.splice(index,1);load(Math.min(index,shots.length-1));refreshResume(done);dirty();
    };
    q("[data-draws]").onchange=e=>{
        const count=Number(e.target.value);
        const done=props.xtBatchDone||0;
        // Keep only the contiguous completed prefix after changing draw counts.
        let remaining=done,prefix=0;
        for(const [i,s] of shots.entries()){
            const old=s.draws||1;
            if(i===index||q("[data-global]").checked)s.draws=count;
            const kept=Math.min(remaining,old,s.draws||1);
            prefix+=kept;
            remaining=kept===(s.draws||1)?Math.max(0,remaining-old):0;
        }
        if(done)props.xtBatchDone=prefix;
        refreshResume(done);dirty();
    };
    q("[data-global]").onchange=e=>{if(e.target.checked)q("[data-draws]").onchange({target:q("[data-draws]")});};
    q("[data-clear]").onclick=()=>{
        if(!history.length)return;
        if(m==="ming"){delete shots[index].xtPending;recoveryVersion++;}
        history.length=0;chosen=shots[index].selectedIndex=0;showResults();renderShots();dirty();
    };
    q("[data-gear]").onclick=()=>preferences(dialog,opts,()=>{hw.sync();dirty();},main=>{
        function add(title,value,set,type="text"){
            const row=el("label",title),w=el(type==="textarea"?"textarea":"input");
            if(type!=="textarea")w.type=type;
            if(type==="checkbox")w.checked=!!value;else w.value=value??"";
            w.onchange=()=>{set(type==="checkbox"?w.checked:w.value);dirty();};
            row.append(w);main.append(row);
        }
        add("保存前缀",widget(node,"prefix").value,v=>setValue(node,widget(node,"prefix"),v));
        if(m!=="sen"&&props.xtFrame)add(m==="ming"?"跟随首图时缩放至 1 MP":"跟随首图时对齐至 32 的倍数",props.xtAlign,v=>props.xtAlign=v,"checkbox");
        if(m==="sen"&&props.xtFrame)add("负面提示词",props.xtNegative,v=>props.xtNegative=v,"textarea");
        if(props.xtSystem!=null&&m!=="ideo")add("扩写规则",props.xtSystem,v=>props.xtSystem=v,"textarea");
        const target=part(node,{ideo:7,ming:85,sen:57}[m]);
        const t=target?.widgets?.find(w=>w.name==="temperature"||w.name.endsWith(".temperature"));
        if(t)add(m==="sen"?"编辑扩写温度":m==="ming"?"文生图扩写温度":"提示词扩写温度",t.value,v=>setValue(target,t,Math.min(t.options?.max??100,Math.max(t.options?.min??0,Number(v)||0))),"number");
    });
    const libraries=new Map();
    let refreshId=0;
    async function checkFiles() {
        const token=++refreshId, panel=q(".xt-missing");
        panel.hidden=true;
        const active=modeOf(node)===editMode, pe=widget(node,"enhance").value;
        const checked = new Set(), missing=[];
        for(const n of peersForSettings()){
            const key=info(n).key;
            if (m==="sen" && ((key===27 && field(node,34,"value")?.value===false) || (key===155 && (active||!pe)) || (key===55 && (!active||!pe)))) continue;
            if ((m==="ming" && key===46 && (!pe || active)) || (m==="ideo" && key===4 && !pe)) continue;
            const model=n.properties?.models?.[0];
            if (!model || !["diffusion_models","checkpoints","loras","vae","text_encoders"].includes(model.directory))continue;
            const w=n.widgets?.find(w=>["unet_name","clip_name","vae_name","ckpt_name","lora_name"].includes(w.name));
            const dir=model.directory, file=w?.value||model.name;
            if (checked.has(file))continue;
            checked.add(file);
            if(!libraries.has(dir))libraries.set(dir,api.fetchApi("/models/"+dir).then(r=>r.ok?r.json():null).catch(()=>null));
            const list=await libraries.get(dir);
            if(token!==refreshId)return;
            if(Array.isArray(list) && !list.includes(file))missing.push([dir,file,model]);
        }
        if(!missing.length)return;
        panel.hidden=false;
        panel.querySelector("summary").textContent="当前路径缺少 "+missing.length+" 个模型文件";
        const list=panel.querySelector("div");list.replaceChildren();
        for(const [dir,file,item] of missing){
            const text=el("div",dir+" / "+file);
            if (file===item.name && item.url?.startsWith("https://huggingface.co/")){
                const link=el("a","原模型链接");link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";text.append(" ",link);
            }
            list.append(text);
        }
    }
    q("[data-enhance]").addEventListener("change",()=>checkFiles());
    function render() {
        q("header b").textContent="闲兔 "+p.name+" 工作台";
        const edit=modeOf(node)===editMode;
        q(".xt-modes").replaceChildren(...[textMode,editMode].map(mode=>button(mode,()=>{switchMode(node,mode);render();},mode===modeOf(node)?"selected":"")));
        if(running.get(node)?.batch)lock(true);
        prompt.value=current(node).value;
        q("[data-enhance]").checked=widget(node,"enhance").value;
        q(".xt-actions label span").textContent=m==="ming"&&edit?"使用框选排版":m==="ideo"?"提示词扩写":"提示词增强";
        q(".xt-editor").hidden=!edit;
        q("[data-boxes]").hidden=m!=="ming";
        drawSize();
        q(".xt-composer .xt-caption b").textContent=edit?"编辑指令":"画面提示词";
        showResults();renderRefs();renderShots();checkFiles();
        q(".xt-start").disabled=running.has(node);
        status(running.has(node)?"正在生成…":"");
    }
    const batch=q("[data-batch]");
    function progress(title,percent){
        q("[data-running]").textContent=title;
        q("[data-percent]").textContent=Math.floor(percent)+"%";
        q("progress").value=percent;
    }
    function lock(on){
        q(".xt-grid").inert=on;
        for(const item of dialog.querySelectorAll(".xt-modes button,[data-gear]"))item.disabled=on;
        batch.textContent=on?"停止生成":"▶ 批量生成";
    }
    function stopCurrent(busy){
        const id=busy.id;
        busy.cancelled=true;
        batch.disabled=true;batch.textContent="正在停止…";
        q("[data-running]").textContent="正在停止";
        status(id?"正在等待后台退出，可返回画布":"正在停止后续生成");
        if(!id || busy.sending)return;
        busy.sending=true;busy.requested=Date.now();
        cancelJob(id).catch(()=>{
            if(running.get(node)===busy)status("停止请求未成功，正在核对后台任务");
        }).finally(()=>{busy.sending=false;});
    }
    async function confirmStop(busy){
        if(!busy.id)return;
        if(!busy.requested)stopCurrent(busy);
        let absent=0;
        while(absent<2){
            try{
                if(await jobActive(busy.id)){
                    absent=0;
                    if(Date.now()-busy.requested>5000){
                        status("后台仍在执行，等待当前步骤退出。可返回画布或重试停止。");
                        batch.textContent="重试停止";batch.disabled=false;
                    }
                }else absent++;
            }catch{
                absent=0;status("暂时无法核对后台队列，正在重连");
                batch.textContent="重试停止";batch.disabled=false;
            }
            if(absent<2)await new Promise(resolve=>setTimeout(resolve,absent?300:950));
        }
    }
    // Reattach to a submitted draw before advancing. Receipts from the old
    // queue-all implementation are read-only: never repost their tasks.
    const scope="xt.canvas.batch:"+m+":"+node.id+":";
    let batchKey=scope+graph.id;
    const plan=()=>shots.flatMap((s,i)=>Array(s.draws||1).fill(i));
    const signature=()=>JSON.stringify(shots.map(s=>[s.mode,s.values?.[0]?.[s.mode===editMode?"edit_prompt":"text_prompt"],
        s.refs,s.frame?.ratio,s.frame?.mp,s.editSize?.ratio,s.editSize?.mp,s.draws||1]));
    function receipt(){
        try{
            // ComfyUI may assign a fresh graph UUID when reopening the same
            // workflow. Accept only one matching set of shots in this tab.
            const sig=signature();
            const matches=Object.keys(sessionStorage).filter(k=>k.startsWith(scope)).filter(k=>{
                const r=JSON.parse(sessionStorage.getItem(k));
                return r?.signature===sig && r.tasks?.length;
            });
            if(matches.includes(batchKey))return JSON.parse(sessionStorage.getItem(batchKey));
            if(matches.length===1){
                batchKey=matches[0];
                return JSON.parse(sessionStorage.getItem(batchKey));
            }
        }catch{}
    }
    function refreshResume(previous){
        if(!previous)return;
        if(!props.xtBatchDone || props.xtBatchDone>=plan().length){
            delete props.xtBatchDone;
            progress("等待生成",0);
        }
        idleBatch();
    }
    function idleBatch(){
        const total=plan().length,done=props.xtBatchDone||0;
        if(done>0 && done<total){
            progress("已完成 "+done+"/"+total+" · 待继续",100*done/total);
            batch.textContent="▶ 继续批量";
        }else batch.textContent="▶ 批量生成";
    }
    async function runBatch(restored){
        if(running.has(node))return;
        save();
        const order=plan(),total=order.length;
        const offset=restored?.offset??(Number.isInteger(props.xtBatchDone)&&props.xtBatchDone>0&&props.xtBatchDone<total?props.xtBatchDone:0);
        const state=restored||{signature:signature(),offset,tasks:[],start:index,serial:true};
        const busy={batch:true,cancelled:!!state.stopping};
        const stopped=new Promise(resolve=>{busy.signalStop=resolve;});
        const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        const persist=()=>{
            try{sessionStorage.setItem(batchKey,JSON.stringify(state));}catch{}
        };
        const outputId=part(node,p.save).id;
        let done=offset,failed=0,currentJob;
        const title=t=>label(t.i)+" · 批量 "+(t.n+1)+"/"+total;
        function show(t){
            if(!t||busy.cancelled||!graphOK())return;
            if(index!==t.i)load(t.i);
            const d=t.step;
            if(d){
                const kind=d.sampling?"采样":"步骤";
                progress(title(t)+" · "+kind+" "+d.value+"/"+d.max,100*d.value/d.max);
            }else progress(title(t)+(t.started?" · 执行中":" · 已排队"),0);
        }
        function update(d){
            if(!d?.prompt_id || !d.max || busy.cancelled)return;
            const t=state.tasks.find(t=>t.id===d.prompt_id);
            if(!t||t.finished)return;
            t.started ||= Date.now();
            t.step={value:d.value,max:d.max,sampling:t.samplers.includes(String(d.node??d.node_id))};
            if(currentJob===t)show(t);
            persist();
        }
        const onProgress=e=>update(e.detail);
        const onState=e=>{
            const d=e.detail;
            for(const v of Object.values(d?.nodes||{}))
                if(v.state==="running")update({...v,prompt_id:d.prompt_id});
        };
        async function readJob(t,signal){
            const id=encodeURIComponent(t.id);
            const r=await api.fetchApi("/jobs/"+id,{signal});
            if(r.ok)return await r.json();
            if(r.status!==404)throw Error("读取任务失败");
            // Some servers only expose the legacy queue and history endpoints.
            const queue=await api.fetchApi("/queue",{signal});
            if(!queue.ok)throw Error("无法核对队列");
            const {queue_running,queue_pending}=await queue.json();
            if(queue_running.some(row=>row[1]===t.id))return {status:"in_progress"};
            if(queue_pending.some(row=>row[1]===t.id))return {status:"pending"};
            const h=await api.fetchApi("/history/"+id,{signal});
            if(!h.ok)throw Error("无法读取任务历史");
            const item=(await h.json())[t.id];
            if(!item)return null;
            return {status:item.status?.completed && item.status.status_str==="success"?"completed":"failed",outputs:item.outputs};
        }
        function collect(t){
            const shot=shots[t.i],list=shot.history||=[];
            const added=t.files.filter(f=>!list.some(g=>f.filename===g.filename && (f.subfolder||"")===(g.subfolder||"")));
            if(added.length){
                list.unshift(...added.map(f=>({...f,xtOriginal:t.original})));
                shot.selectedIndex=0;delete shot.xtNew;
                if(index===t.i){history=list;chosen=0;showResults();}
                renderShots();dirty();
            }
        }
        async function submit(n){
            const i=order[n];
            if(index!==i)load(i);
            activate(node);
            progress(title({i,n})+" · 提交中",0);
            const result=routeCanvas(await app.graphToPrompt(),graph,true);
            if(!graphOK()||busy.cancelled||!info(node).active)return;
            const original=originalFor(result.output,node,p);
            const samplers=Object.keys(result.output).filter(k=>/^(KSampler|SamplerCustom)/.test(result.output[k].class_type));
            const res=await api.queuePrompt(0,result);
            if(!res?.prompt_id)throw Error("未收到任务编号");
            const t={i,n,id:res.prompt_id,original,samplers};
            state.tasks.push(t);persist();
            if(graphOK()){
                for(const w of part(node,p.seed)?.widgets||[])w.afterQueued?.();
                save();
            }
            currentJob ||= t;
            show(currentJob);
        }
        async function waitFor(t){
            currentJob=t;
            let misses=0;
            show(t);
            while(!t.finished && !busy.cancelled && graphOK()){
                try{
                    const controller=new AbortController();
                    const timeout=setTimeout(()=>controller.abort(),15000);
                    let j;
                    try{j=await Promise.race([readJob(t,controller.signal),stopped]);}
                    finally{clearTimeout(timeout);controller.abort();}
                    if(!graphOK()||busy.cancelled)return;
                    if(j?.status==="completed"){
                        t.files=(j.outputs?.[outputId]?.images||[]).filter(f=>f.type==="output");
                        t.finished=true;
                    }else if(["failed","cancelled","canceled","interrupted"].includes(j?.status)){
                        t.files=[];t.finished=true;
                    }else if(j){
                        misses=0;
                        if(j.status==="in_progress")t.started=j.execution_start_time||t.started||Date.now();
                        show(t);status("已完成 "+done+"/"+total);
                    }else if(++misses>=5){
                        // No queue or history entry. Pause here, never auto-resubmit.
                        t.files=[];t.finished=true;
                        throw Error("未找到批量任务记录，请核对后手动继续");
                    }
                }catch(e){
                    if(busy.cancelled)return;
                    if(misses>=5)throw e;
                    misses=0;
                    status("暂时无法读取后台进度，正在重连");
                }
                if(!t.finished)await Promise.race([sleep(1200),stopped]);
            }
            if(!t.finished||!graphOK()||busy.cancelled)return;
            if(t.files.length){collect(t);done++;}else failed++;
            if(!failed)props.xtBatchDone=done;
            persist();currentJob=null;
        }
        async function cancelBatch(){
            const remaining=state.tasks.filter(t=>!t.finished);
            // Remove queued jobs before interrupting the executing one.
            while(remaining.length){
                const results=await Promise.allSettled(remaining.slice().reverse().map(t=>cancelJob(t.id)));
                await sleep(500);
                try{
                    const r=await api.fetchApi("/queue");
                    if(!r.ok)throw Error();
                    const list=await r.json();
                    const ids=new Set([...list.queue_running,...list.queue_pending].map(v=>v[1]));
                    for(let i=remaining.length-1;i>=0;i--)if(!ids.has(remaining[i].id))remaining.splice(i,1);
                }catch{status("正在核对后台停止状态");}
                if(remaining.length){
                    status(results.some(x=>x.status==="rejected")?"正在重试停止本批任务":"等待后台退出");
                    await sleep(1500);
                }
            }
        }
        busy.stop=()=>{
            state.stopping=busy.cancelled=true;
            persist();
            busy.signalStop();
            batch.disabled=true;batch.textContent="正在停止…";
            q("[data-running]").textContent="正在停止本批任务";
        };
        running.set(node,busy);recoveryVersion++;lock(true);q(".xt-start").disabled=true;
        api.addEventListener("progress",onProgress);api.addEventListener("progress_state",onState);
        const tick=setInterval(()=>{
            const s=currentJob?.started?Math.max(0,Math.floor((Date.now()-currentJob.started)/1000)):0;
            q("[data-clock]").textContent="本图 "+String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
        },500);
        try{
            if(busy.cancelled)busy.stop();
            if(!restored){
                for(const i of new Set(order.slice(offset))){
                    const s=shots[i],text=s.values?.[0]?.[s.mode===editMode?"edit_prompt":"text_prompt"];
                    if(!text?.trim()||(s.mode===editMode&&!s.refs?.length)){
                        load(i);throw Error(label(i)+" 请补充"+(!text?.trim()?"提示词":"参考图"));
                    }
                }
                progress("提交批量任务",0);
            }
            let submitError="";
            const limit=state.serial?total:offset+state.tasks.length;
            for(let n=offset;n<limit && graphOK() && !busy.cancelled;n++){
                const pos=n-offset;
                const prior=state.tasks[pos];
                if(!prior){
                    try{await submit(n);}catch(e){submitError=e.response?.error?.message||e.message||"提交失败";break;}
                }
                const t=state.tasks[pos];
                if(!t || t.i!==order[n] || t.n!==n){submitError="分镜顺序已变化，已暂停";break;}
                const replay=t.finished;
                await waitFor(t);
                if(!graphOK()||busy.cancelled)break;
                // Sampling at 100% is not completion. A successful save and
                // insertion in this shot's gallery must precede the next POST.
                if(state.serial && (failed || done!==n+1))break;
                if(!replay && order[n]!==order[n+1] && (t.i+1)%opts.every===0)
                    await cleanup(opts);
            }
            if(busy.cancelled)await cancelBatch();
            if(!graphOK())return;
            if(done<total && (state.serial||!failed))props.xtBatchDone=done;else delete props.xtBatchDone;
            if(done===total && state.start!==index)load(state.start);
            const msg=busy.cancelled?"已停止":submitError||(failed?failed+" 次生成失败":done===total?"批量生成完成":"批量暂停");
            status(msg+"，已完成 "+done+"/"+total);
            progress(msg+" · "+done+"/"+total,100*done/total);
            try{sessionStorage.removeItem(batchKey);}catch{}
            dirty();
        }catch(e){
            if(!state.tasks.some(t=>!t.finished)){
                try{sessionStorage.removeItem(batchKey);}catch{}
            }
            status(e.message);progress("未完成 "+done+"/"+total,100*done/total);
        }finally{
            clearInterval(tick);
            api.removeEventListener("progress",onProgress);api.removeEventListener("progress_state",onState);
            running.delete(node);lock(false);batch.disabled=false;q(".xt-start").disabled=false;
            idleBatch();
            if(!dialog.open||!graphOK()){hw.dispose();dialog.remove();node._xtPanel=null;}
        }
    }
    async function startSingle(){
        if(running.has(node))return;
        save();
        const jobs=[index];
        const total=jobs.reduce((n,i)=>n+(shots[i].draws||1),0);
        recoveryVersion++;
        const busy={};running.set(node,busy);lock(true);
        let done=0,time=Date.now();
        const clock=setInterval(()=>{
            const s=Math.floor((Date.now()-time)/1000);
            q("[data-clock]").textContent="本图 "+String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
        },500);
        const update=e=>{
            const d=e.detail;
            if(busy.cancelled||!busy.id||d?.prompt_id!==busy.id||!d.max)return;
            const ratio=Math.min(1,d.value/d.max);
            progress(label(index)+" · 步骤 "+d.value+"/"+d.max,(done+ratio*.99)*100/total);
        };
        api.addEventListener("progress",update);
        try{
            for(const i of jobs){
                const s=shots[i],text=s.values?.[0]?.[s.mode===editMode?"edit_prompt":"text_prompt"];
                if(!text?.trim()||(s.mode===editMode&&!s.refs?.length)){
                    load(i);throw Error(label(i)+" 请补充"+(!text?.trim()?"提示词":"参考图"));
                }
            }
            for(const i of jobs){
                if(i!==index)load(i);
                for(let draw=0;draw<(shots[i].draws||1);draw++){
                    if(!graphOK()||busy.cancelled)throw Error("任务已停止");
                    activate(node);
                    const result=routeCanvas(await app.graphToPrompt(),graph,true);
                    if(!graphOK()||busy.cancelled||!info(node).active)throw Error("任务已停止");
                    time=Date.now();progress(label(i)+" · 排队 "+(done+1)+"/"+total,done*100/total);
                    const original=originalFor(result.output,node,p);
                    const response=await api.queuePrompt(0,result);
                    const id=busy.id=response?.prompt_id;
                    if(!id)throw Error("未收到任务编号");
                    if(busy.cancelled)throw Error("正在停止");
                    if(m==="ming"){shots[i].xtPending=id;delete shots[i].xtNew;dirty();}
                    const seed=part(node,p.seed);
                    if(graphOK())for(const w of seed.widgets||[])w.afterQueued?.();
                    const outputId=part(node,p.save)?.id;
                    let missing=0;
                    while(graphOK()&&!busy.cancelled){
                        await new Promise(resolve=>setTimeout(resolve,850));
                        if(busy.cancelled)break;
                        const r=await api.fetchApi("/history/"+encodeURIComponent(id));
                        if(!r.ok)throw Error("无法读取任务历史");
                        const item=(await r.json())[id];
                        if(!item){
                            const queue=await (await api.fetchApi("/queue")).json();
                            if([...(queue.queue_running||[]),...(queue.queue_pending||[])].some(row=>row[1]===id)){missing=0;continue;}
                            if(++missing<3)continue;
                            throw Error("任务已离开队列，未找到输出");
                        }
                        if(item.status?.messages?.some(row=>row[0]==="execution_interrupted")){busy.id=null;busy.cancelled=true;throw Error("已停止");}
                        if(item.status?.status_str==="error")throw Error("生成出错，请在队列中查看节点错误");
                        const images=item.outputs?.[outputId]?.images?.filter(x=>x.type==="output");
                        if(!images?.length)throw Error("没有找到当前分镜的保存结果");
                        if(m==="ming")delete shots[i].xtPending;
                        history.unshift(...images.map(file=>({...file,xtOriginal:original})));
                        chosen=shots[index].selectedIndex=0;save();showResults();renderShots();
                        busy.id=null;done++;progress("已完成 "+done+"/"+total,100*done/total);break;
                    }
                    if(!graphOK()||busy.cancelled)throw Error("任务已停止");
                }
            }
            status("生成完成，共 "+done+" 次");
        }catch(e){
            if(busy.cancelled){
                if(m==="ming")delete shots[index].xtPending;
                await confirmStop(busy);
            }
            const message=busy.cancelled?"已停止":e.response?.error?.message||e.message||"请检查模型与参考图";
            status(message);progress(busy.cancelled?"已停止":"未完成",done*100/total);
        }finally{
            clearInterval(clock);api.removeEventListener("progress",update);running.delete(node);lock(false);batch.disabled=false;
            q(".xt-start").disabled=false;idleBatch();
            if(!dialog.open){dialog.remove();node._xtPanel=null;}
        }
    }
    q(".xt-start").onclick=startSingle;
    batch.onclick=()=>{
        const busy=running.get(node);
        if(!busy)return runBatch(receipt());
        if(busy.batch)return busy.stop();
        stopCurrent(busy);
    };
    for(let i=1;i<=20;i++)q("[data-draws]").add(new Option(i+" 次",i));
    render();save();
    document.body.append(dialog);dialog.showModal();hw.sync();
    idleBatch();
    const existing=receipt();
    if(existing)runBatch(existing);
    if(m==="ming"){
        api.addEventListener("execution_success",recoverMing);
        dialog.addEventListener("close",()=>api.removeEventListener("execution_success",recoverMing),{once:true});
        recoverMing();
    }
}
app.registerExtension({
    name:"Xiantu.ImageCanvas.ModelWorkbenches",
    nodeCreated(n){
        const p=Object.values(profiles).find(v=>v.type===(n.comfyClass||n.type));
        if(!p)return;
        const data=widget(n,"canvas_data");
        if(data){data.hidden=true;data.type="converted-widget";data.computeSize=()=>[0,-4];}
        const b=n.addWidget("button","设为当前工作台",null,()=>activate(n),{serialize:false});
        b.xtSelect=true;
        n.addWidget("button","打开 "+p.name+" 工作台",null,()=>open(n),{serialize:false});
        const mode=widget(n,"mode"),previous=mode.callback;
        mode.callback=function(value,...args) {
            previous?.call(this,value,...args);
            if(info(n) && n.graph && !app.configuringGraph && part(n,p.save)){switchMode(n,value);activate(n);}
        };
        for (const [key,label] of Object.entries({mode:"模式",text_prompt:"文生图提示词",edit_prompt:"图生图指令",prefix:"保存前缀",enhance:"提示增强 / 排版"}))
            widget(n,key).label=label;
    },
    afterConfigureGraph(){
        // The image and layout editors can return Vue proxies. Keep their
        // live values intact and serialize only plain data into the prompt.
        const editorFields = {
            ImageCompare: ["compare_view"],
            CreateBoundingBoxes: ["editor_state", "last_incoming"],
            BuildJsonPromptIdeogram: ["color_palette"],
        };
        for (const n of app.graph._nodes || []) {
            if (!info(n)) continue;
            for (const key of editorFields[n.comfyClass || n.type] || []) {
                const view = widget(n, key);
                if (!view || view.xtPlainValue) continue;
                const original = view.serializeValue;
                view.serializeValue = async function(...args) {
                    const data = original ? await original.apply(this, args) : this.value;
                    return data == null ? data : JSON.parse(JSON.stringify(data));
                };
                view.xtPlainValue = true;
            }
        }
        // Install after setup, so other extensions finish registering serializers first.
        const serialize = app.graphToPrompt;
        if (controllers(app.graph).length && !serialize.xtCanvasRouter) {
            app.graphToPrompt = async function(...args) {
                const graph = app.graph;
                const result = await serialize.apply(this,args);
                if (graph !== app.graph && controllers(graph).length) throw Error("工作流已切换，取消提交。");
                return routeCanvas(result,graph);
            };
            app.graphToPrompt.xtCanvasRouter = true;
        }
        for (const n of app.graph._nodes || []) {
            if ((n.comfyClass || n.type)==="XiantuMJAllInOneWorkbench" && n.title==="图片画布")
                n.title="闲兔moss+kr2工作台";
        }
        const list=controllers(app.graph);
        for (const n of list) {
            n.properties.xtMode=modeOf(n);
            if (!n.properties.xtFrame) continue;
            for (const w of n.widgets||[]) {
                if (w.type==="button") continue;
                w.hidden=true;w.type="converted-widget";w.computeSize=()=>[0,-4];
                w.serialize=true;w.serializeValue=async()=>w.value;
                if(w.element)w.element.style.display="none";
            }
        }
        if(list.length)activate(list.find(n=>info(n).active)||list[0]);
    },
});
