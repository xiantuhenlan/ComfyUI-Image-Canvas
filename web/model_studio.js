import { api } from "../../scripts/api.js";

const make=(tag,text,cls)=>{
    const item=document.createElement(tag);
    if(text!=null)item.textContent=text;
    if(cls)item.className=cls;
    return item;
};
const action=(title,run)=>{
    const b=make("button",title);b.type="button";b.onclick=run;return b;
};
// Edit names and notes in the workbench, without a blocking browser prompt.
export function editText(host,title,value,submit,limit=80){
    host.querySelector(".xt-field-edit")?.remove();
    const box=make("div",null,"xt-field-edit");
    const input=make(limit>200?"textarea":"input");
    input.value=value;input.maxLength=limit;input.placeholder=title;
    input.setAttribute("aria-label",title);
    const close=()=>box.remove();
    const save=()=>{
        const text=input.value.trim();
        if(!text&&limit<=200){input.focus();return;}
        close();submit(text);
    };
    box.append(make("span",title),input,action("保存",save),action("取消",close));
    box.onkeydown=e=>{
        e.stopPropagation();
        if(e.key==="Escape"){e.preventDefault();close();}
        if(e.key==="Enter"&&!e.isComposing&&(limit<=200||e.ctrlKey)){e.preventDefault();save();}
    };
    host.prepend(box);input.focus();input.select();
}
export function popup(host,title) {
    const win=make("dialog",null,"xt-canvas3 xt-doc");
    const head=make("div",null,"xt-caption"),main=make("section");
    head.append(make("b",title),action("关闭  ×",()=>win.close()));
    win.append(head,main);
    win.onclose=()=>win.remove();
    win.onclick=e=>{if(e.target===win)win.close();};
    win.oncancel=e=>{
        if(e.target!==win)return;
        e.preventDefault();e.stopPropagation();win.close();
    };
    host.append(win);win.showModal();
    return {win,main};
}
async function request(url,data) {
    const r=await api.fetchApi(url,data==null?{}:data instanceof FormData?
        {method:"POST",body:data}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const result=await r.json().catch(()=>({}));
    if (!r.ok || result.error) throw Error(result.error||"操作失败 "+r.status);
    return result;
}
export function imageViewer(host,url,title){
    const {win,main}=popup(host,title||"图片预览");
    win.classList.add("xt-lightbox");
    const image=make("img"),tools=make("div",null,"xt-zoom"),reset=action("适应窗口",()=>zoom(1));
    let scale=1,dx=0,dy=0,drag;
    function paint(){
        const overX=Math.max(0,(image.clientWidth*scale-main.clientWidth)/2);
        const overY=Math.max(0,(image.clientHeight*scale-main.clientHeight)/2);
        dx=Math.max(-overX,Math.min(dx,overX));dy=Math.max(-overY,Math.min(dy,overY));
        image.style.transform="translate("+dx+"px,"+dy+"px) scale("+scale+")";
        image.style.cursor=scale>1?"grab":"zoom-in";
        reset.textContent=scale===1?"适应窗口":Math.round(scale*100)+"% · 复位";
    }
    function zoom(next){scale=Math.max(1,Math.min(8,next));paint();}
    tools.append(action("－",()=>zoom(scale/1.4)),reset,action("＋",()=>zoom(scale*1.4)));
    win.firstElementChild.querySelector("button").before(tools);
    image.alt=title;image.draggable=false;
    image.onerror=()=>{main.replaceChildren(make("span","无法读取这张图片","xt-hint"));tools.remove();};
    image.onload=()=>{image.style.setProperty("--ar",image.naturalWidth/image.naturalHeight);paint();};image.src=url;main.append(image);
    main.onwheel=e=>{e.preventDefault();zoom(scale*(e.deltaY<0?1.15:1/1.15));};
    image.ondblclick=()=>zoom(scale===1?2:1);
    image.onpointerdown=e=>{
        if(scale===1||e.button!==0)return;
        image.setPointerCapture(e.pointerId);drag=[e.clientX-dx,e.clientY-dy];
    };
    image.onpointermove=e=>{if(drag){dx=e.clientX-drag[0];dy=e.clientY-drag[1];paint();}};
    image.onlostpointercapture=()=>{drag=null;};
    main.onclick=e=>{if(e.target===main)win.close();};
}

// The divider tracks the visible image, including when the stage is letterboxed.
export function wipe(host,original,result,fullscreen=false,padded=false){
    const wrap=make("div",null,"xt-wipe-wrap"),box=make("div",null,"xt-wipe");
    const left=make("img"),right=make("img"),rule=make("div",null,"xt-wipe-rule");
    box.tabIndex=0;box.setAttribute("role","slider");box.setAttribute("aria-label","左侧原图占比");
    box.setAttribute("aria-valuemin","0");box.setAttribute("aria-valuemax","100");
    let position=50;
    function split(value){
        position=Math.max(0,Math.min(value,100));
        box.style.setProperty("--split",position+"%");
        box.setAttribute("aria-valuenow",String(Math.round(position)));
    }
    function track(e){
        const bounds=box.getBoundingClientRect();
        if(bounds.width)split((e.clientX-bounds.left)*100/bounds.width);
    }
    box.onpointermove=track;
    box.onpointerdown=e=>{box.setPointerCapture(e.pointerId);track(e);};
    box.onkeydown=e=>{
        const value={ArrowLeft:position-2,ArrowRight:position+2,Home:0,End:100}[e.key];
        if(value!=null){e.preventDefault();split(value);}
    };
    if(padded)left.classList.add("xt-padded");
    left.alt="原图";right.alt="生成图";left.draggable=right.draggable=false;
    right.onload=()=>box.style.setProperty("--ar",right.naturalWidth/right.naturalHeight);
    left.onerror=right.onerror=e=>wrap.replaceChildren(make("span",e.target.alt+"文件未找到","xt-hint"));
    left.src=original;right.src=result;
    box.append(right,left,rule,make("span","原图","xt-left"),make("span","生成图","xt-right"));
    wrap.append(box);host.append(wrap);split(position);
    if(!fullscreen){
        const expand=action("放大",()=>{
            const {main,win}=popup(host.closest("dialog"),"叠加对比");
            win.classList.add("xt-lightbox");wipe(main,original,result,true,padded);
        });
        expand.className="xt-expand";wrap.append(expand);
    }
}
export function assets(host,use,remaining,source) {
    const {win,main}=popup(host,"公共资产库");
    win.classList.add("xt-assets");
    const path="/xiantu/mj-workbench/common-assets";
    const toolbar=make("div",null,"xt-assetbar"),search=make("input"),sort=make("select");
    search.type="search";search.placeholder="搜索名称或备注";search.setAttribute("aria-label","搜索资产");
    sort.setAttribute("aria-label","排序");sort.add(new Option("默认排序","default"));sort.add(new Option("名称排序","name"));
    const layout=make("div",null,"xt-shelf"),nav=make("nav"),grid=make("div",null,"xt-assets-grid");
    const footer=make("div",null,"xt-selection"),tray=make("div",null,"xt-tray"),note=make("div","","xt-hint");
    const count=make("b"),selected=new Set(),buttons=new Map();
    let library=[],cats=[],visible=[],category="",applying=false;
    const url=a=>api.apiURL(path+"/content?"+new URLSearchParams({id:a.id,v:a.contentHash||""}));
    const run=async job=>{try{await job();}catch(e){note.textContent=e.message;}};
    function toggle(a){
        if(selected.has(a.id))selected.delete(a.id);else selected.add(a.id);
        update();
    }
    function update(){
        const ids=[...selected];count.textContent="已选 "+ids.length+" 张";
        apply.disabled=applying||!ids.length||ids.length>remaining;
        apply.textContent=ids.length?"确认选择（"+ids.length+"）":"确认选择";
        const desc=remaining===0?"当前分镜的参考图已满":ids.length>remaining?"还可添加 "+remaining+" 张，请减少选择":
            ids.length?"按勾选顺序加入参考图":"勾选图片，点击图片可放大";
        note.textContent="共 "+visible.length+" 张 · "+desc;
        for(const [id,{card,check,pick}] of buttons){
            const index=ids.indexOf(id),on=index>=0;
            check.checked=on;card.classList.toggle("selected",on);
            pick.textContent=on?"已选 "+(index+1):"选择";pick.setAttribute("aria-pressed",String(on));
        }
        tray.replaceChildren();
        ids.forEach((id,i)=>{
            const a=library.find(f=>f.id===id);if(!a)return;
            const b=action("",()=>toggle(a)),img=make("img");
            img.src=url(a);img.alt=a.name;b.title="取消选择 · "+a.name;
            b.append(img,make("span",String(i+1)));tray.append(b);
        });
    }
    function editAsset(a){
        const page=popup(win,"资产详情");page.win.classList.add("xt-prefs");
        const pic=make("img",null,"xt-detail-image");pic.src=url(a);pic.alt=a.name;
        pic.onclick=()=>imageViewer(page.win,pic.src,a.name);
        const name=make("input"),memo=make("textarea"),move=make("select"),feedback=make("div","","xt-hint");
        name.value=a.name;name.maxLength=80;memo.value=a.note||"";memo.maxLength=2000;
        for(const c of cats)move.add(new Option(c.name,c.id));move.value=a.category;
        page.main.append(pic);
        for(const [label,el] of [["名称",name],["所属分类",move],["备注",memo]]){
            const row=make("label",label);row.append(el);page.main.append(row);
        }
        const save=action("保存修改",async()=>{
            if(!name.value.trim()){name.focus();return;}
            save.disabled=true;
            try{
                await request(path+"/update",{id:a.id,name:name.value.trim(),category:move.value,note:memo.value.trim()});
                await load();page.win.close();
            }catch(e){feedback.textContent=e.message;}finally{save.disabled=false;}
        });
        const choose=action(selected.has(a.id)?"取消选择":"加入选择",()=>{toggle(a);page.win.close();});
        save.className="selected";page.main.append(feedback,save,choose);
    }
    function render(){
        nav.replaceChildren(make("b","资产分类"));
        for(const c of [{id:"",name:"全部图片"},...cats]){
            const b=action(c.name,()=>{category=c.id;render();});
            b.classList.toggle("selected",category===c.id);
            b.append(make("span",String(c.id?library.filter(a=>a.category===c.id).length:library.length)));
            nav.append(b);
        }
        grid.replaceChildren();buttons.clear();
        visible=library.filter(a=>(!category||a.category===category)&&
            [a.name,a.note].join(" ").toLowerCase().includes(search.value.trim().toLowerCase()));
        if(sort.value==="name")visible.sort((a,b)=>a.name.localeCompare(b.name,"zh-CN",{numeric:true}));
        for(const a of visible){
            const card=make("article",null,"xt-asset"),check=make("input");
            check.type="checkbox";check.setAttribute("aria-label","选择 "+a.name);check.onchange=()=>toggle(a);
            const thumb=action("",()=>imageViewer(win,url(a),a.name)),img=make("img");
            thumb.className="xt-thumb";thumb.title="放大预览 · "+a.name;
            img.src=url(a);img.alt=a.name;img.loading="lazy";thumb.append(img);
            const name=make("b",a.name);name.title=a.name;
            const meta=make("div",null,"xt-meta"),pick=action("选择",()=>toggle(a));
            const edit=action("详情",()=>editAsset(a));edit.title=a.note||"改名、修改分类或备注";
            meta.append(make("span",cats.find(c=>c.id===a.category)?.name||"其他"),edit,pick);
            card.append(thumb,check,name,meta);
            buttons.set(a.id,{card,check,pick});grid.append(card);
        }
        if(!visible.length)grid.append(make("span","没有匹配的图片","xt-hint"));
        grid.scrollTop=0;update();
    }
    async function load(){
        const data=await request(path);
        cats=data.categories||[];library=(data.assets||[]).filter(a=>a.mimeType?.startsWith("image/"));
        for(const id of selected)if(!library.some(a=>a.id===id))selected.delete(id);
        if(!cats.some(c=>c.id===category))category="";
        render();
    }
    sort.onchange=search.oninput=render;
    const input=make("input");input.type="file";input.accept="image/*";input.multiple=true;input.hidden=true;
    async function save(file){
        const form=new FormData(),cat=category||"other";
        form.append("category",cat);form.append("library_scope",cat);form.append("name",file.name.replace(/\.[^.]+$/,""));form.append("note","");form.append("media",file,file.name);
        await request(path+"/import",form);
    }
    input.onchange=()=>run(async()=>{for(const f of input.files)await save(f);input.value="";await load();});
    toolbar.append(search,sort,input,action("刷新",()=>run(load)),action("＋ 新建分类",()=>editText(toolbar,"分类名称","",name=>run(async()=>{
        const data=await request(path+"/categories",{name});category=data.category?.id||"";await load();
    }))),action("＋ 导入图片",()=>input.click()),action("全选",()=>{visible.forEach(a=>selected.add(a.id));update();}),
    action("删除",()=>{
        if(!selected.size){note.textContent="请先勾选要删除的图片";return;}
        const ids=[...selected];
        toolbar.querySelector(".xt-field-edit")?.remove();
        const row=make("div",null,"xt-field-edit");
        row.append(make("span","将从公共资产库删除 "+ids.length+" 张图片"),action("确认删除",()=>run(async()=>{
            row.remove();await request(path+"/delete",{ids});ids.forEach(id=>selected.delete(id));await load();
        })),action("取消",()=>row.remove()));toolbar.prepend(row);
    }));
    if(source)toolbar.append(action("保存候选图到本分类",()=>run(async()=>{
        const r=await api.fetchApi("/view?"+new URLSearchParams({filename:source.filename,subfolder:source.subfolder||"",type:source.type||"output"}));
        if(!r.ok)throw Error("读取候选图失败");
        const blob=await r.blob();await save(new File([blob],source.filename,{type:blob.type}));await load();note.textContent="已加入资产库";
    })));
    const apply=action("确认选择",()=>run(async()=>{
        if(applying||!selected.size||selected.size>remaining)return;
        applying=true;apply.disabled=true;layout.inert=toolbar.inert=footer.inert=true;
        try{
            const data=await request(path+"/apply",{ids:[...selected]});
            const names=(data.assets||[]).map(a=>[a.subfolder,a.filename].filter(Boolean).join("/"));
            if(!names.length)throw Error("未取得参考图");
            if(win.open){use(names);win.close();}
        }finally{applying=false;layout.inert=toolbar.inert=footer.inert=false;update();}
    }));
    apply.className="xt-apply";apply.disabled=true;
    const info=make("div");info.append(count,note);
    footer.append(info,tray,action("清空选择",()=>{selected.clear();update();}),apply);
    layout.append(nav,grid);main.append(toolbar,layout,footer);run(load);
}
export function monitor(root,options){
    const host=root.querySelector(".xt-hw");
    const output=async()=>{
        if(!root.isConnected||!options.monitorHardware||document.hidden)return;
        try{
            const v=await request("/xiantu/mj-workbench/hardware");
            host.textContent="CPU "+(v.cpu??"--")+"%　内存 "+(v.memory??"--")+"%　显存 "+(v.vram??"--")+"%　温度 "+(v.temperature??"--")+"℃";
        }catch{host.textContent="硬件监控暂不可用";}
    };
    let timer;
    const sync=()=>{
        clearInterval(timer);host.hidden=!options.monitorHardware;
        if(options.monitorHardware){output();timer=setInterval(output,2500);}
    };
    sync();
    return {sync,dispose:()=>clearInterval(timer)};
}
export function preferences(root,opts,change,advanced){
    const {main,win}=popup(root,"工作台设置");win.classList.add("xt-prefs");
    function option(label,key,type="checkbox"){
        const row=make("label",label),w=make("input");w.type=type;
        if(type==="number"){w.min=1;w.max=99;w.value=opts[key];}else w.checked=opts[key];
        w.onchange=()=>{opts[key]=type==="number"?Math.min(99,Math.max(1,Math.round(+w.value)||1)):w.checked;
            if(type==="number")w.value=opts[key];change();};
        row.append(w);main.append(row);
    }
    option("监控硬件与温度","monitorHardware");
    main.append(make("h3","批量生成后清理"));
    option("卸载缓存","cache");option("卸载显存","vram");option("卸载模型","models");
    option("每隔几个分镜清理一次","every","number");
    main.append(make("h3","当前分镜"));advanced(main);
}
export async function cleanup(opts){
    if(!opts.cache&&!opts.vram&&!opts.models)return;
    const q=await request("/queue");if(q.queue_running?.length || q.queue_pending?.length)return;
    const r=await request("/xiantu/mj-workbench/cleanup",opts);
    if(r.warnings?.length)throw Error(r.warnings.join("；"));
}
export async function cancelJob(id){
    if(!id)return;
    // On current ComfyUI this covers both pending and running prompts by ID.
    const response=await api.fetchApi("/jobs/"+encodeURIComponent(id)+"/cancel",{
        method:"POST",headers:{"Content-Type":"application/json"},body:"{}"
    });
    if(response.ok)return;
    if(![404,405].includes(response.status))throw Error("停止请求失败");
    const q=await request("/queue");
    if(q.queue_pending?.some(row=>row[1]===id))await request("/queue",{delete:[id]});
    // The job may have moved from pending to running during the deletion.
    await request("/interrupt",{prompt_id:id});
}
export async function jobActive(id){
    const q=await request("/queue");
    if(!Array.isArray(q.queue_running)||!Array.isArray(q.queue_pending))throw Error("无法核对队列");
    return [...q.queue_running,...q.queue_pending].some(row=>row[1]===id);
}
const guides={
    ideo:[
        ["把画面主体和构图写在前面，再写颜色、光线和风格。要出现在图片里的文字用引号括起，说明位置、字号和字体。",
         "竖版咖啡海报。奶油色桌面上放一只红色陶杯，清晨侧光，背景留白。上方居中印深棕色粗体字“早安咖啡”，右下角小字“每日现磨”。",
         "开启提示词扩写可补充视觉细节。需要严格保留文案或排版时，可先关闭扩写。"],
        ["先说要改的位置和内容，再写必须保留的部分。首图是编辑对象，其他参考图用来提供颜色、材质或造型。",
         "只把首图杯身的红色釉面换成第二张参考图的蓝色纹理。保留杯口、把手、背景、文字和原有阴影。",
         "编辑回贴会尽量保留未改动区域。对文字或局部细节有严格要求时，可关闭提示词扩写，直接使用编辑指令。"]
    ],
    ming:[
        ["先写设计用途，再按区域描述主体、背景、文字和留白。需要排版时，明确标题和商品的位置关系。",
         "横版运动鞋广告。右侧是一双橙色跑鞋，浅灰背景，左上方排黑色粗体标题“轻盈起跑”，左下角留出价格区域。",
         "提示词增强会把简短描述扩写成详细的设计要求。已经写好版式和标题时，可关闭增强直接使用原文。"],
        ["说明首图中哪些区域可以改、要替换成什么，以及哪些对象必须保持原样。多图时按顺序指出每张图的作用。",
         "保留首图的鞋子和地面反光。把左上标题替换为“自在出发”，沿用第二张图的字形和颜色，其他文字不变。",
         "需要精确排版时，开启框选排版，点「在画布编辑区域框」调整区域与文字，再回工作台生成。关闭后直接使用编辑指令。"]
    ],
    sen:[
        ["写清主体动作、场景、镜头和光线，最后补充风格。想排除的内容可以写在设置中的负面提示词里。",
         "雨后傍晚，一名骑车人穿过石板街，低机位广角，路面映出商店暖光，远景带轻微运动模糊，纪实摄影。",
         "开启提示词增强可补充场景细节。画布中可切换标准和加速采样，并选择是否开启自纠错。"],
        ["用一句话指定主要改动，再写需要保留的身份、姿势、视角和光线。多张参考图请逐一标明用途。",
         "保留首图人物的脸、发型和姿势，把外套换成第二张图的浅色风衣。维持原构图，让衣服的阴影与首图一致。",
         "提示词增强用于细化编辑要求。宽高比和分辨率只设置生成尺寸，参考图按原图传入。"]
    ]
};
export function showGuide(host,model,edit,nodes){
    const {main}=popup(host,edit?"图生图 · 编辑指令与功能":"文生图 · 提示词与功能");
    main.className="xt-guide";
    const [writing,example,usage]=guides[model][Number(edit)];
    const fixedEight=model==="sen" && nodes.some(n=>n.properties?.xtCanvas?.key===27) &&
        !nodes.some(n=>n.properties?.xtCanvas?.key===34);
    const feature=fixedEight ? (edit?usage:"开启提示词增强可补充场景细节。")+"当前工作流使用 8 步加速 LoRA。" : usage;
    for(const [label,body] of [["提示词怎么写",writing],["示例",example],["功能用法",feature],
        ["分镜与候选图","点击「＋ 分镜」新建画面，或复制当前分镜后再调整。抽卡次数决定每个分镜连续生成几次。"+(edit?"「原图对比」并排显示两张图。「叠加对比」跟随鼠标，向右看更多原图，向左看更多生成图。切换候选图会同时切换对应的首图。":"")]]){
        main.append(make("h3",label),make(label==="示例"?"blockquote":"p",body));
    }
    const files=make("details");
    files.append(make("summary","需要哪些模型文件"));
    const uses={ideo:{4:"提示词扩写"},ming:{46:"文生图提示词增强"},sen:{27:"加速采样",55:"图生图提示词增强",155:"文生图提示词增强"}};
    for(const n of nodes){
        const key=n.properties.xtCanvas.key;
        if((model==="sen"&&key===(edit?155:55))||(model==="ming"&&edit&&key===46))continue;
        for(const file of n.properties?.models||[]){
            const line=make("p",(uses[model][key]||"基础生成")+"　");
            line.append(make("code",file.directory+"/"+file.name));files.append(line);
        }
    }
    main.append(files);
}
