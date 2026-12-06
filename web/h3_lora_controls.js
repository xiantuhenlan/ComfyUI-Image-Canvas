import {createFunctionSelections, readFunctionTag, writeFunctionTag} from "./function_marks.js";

export function normalizeLoraModes(value) {
    return Object.fromEntries(Object.entries(value || {}).filter(([, mode]) => [0,4,2].includes(mode)));
}

export async function serializeWithLoraModes(controller, state, task, serialize) {
    createFunctionSelections(controller, {getState:()=>state, getScene:()=>task}).apply({force:true});
    return serialize();
}

export function mountLoraControls(root, controller, state, {getTask, usesCanvas, save}) {
    const selections = createFunctionSelections(controller, {getState:()=>state, getScene:getTask, save,
        isBusy:()=>root.dataset.imageCanvasRunning === "true"});
    const config = selections.config();
    const defaults = selections.defaults();
    // Preserve settings from workflows saved before the unified marking interface.
    for (const [id,mode] of Object.entries(state.loraGlobalModes || {})) {
        config.scopes.loraGlobalByNode[id] = true;
        defaults.loraNodeModes[id] ??= mode;
    }
    delete state.loraGlobalModes;
    for (const shot of state.shots) for (const task of shot.images || []) {
        const previous = task.loraModes;
        if (previous && Object.keys(previous).length) {
            task.imageCanvasFunctionSelection ??= {};
            task.imageCanvasFunctionSelection.loraNodeModes = {...previous,...task.imageCanvasFunctionSelection.loraNodeModes};
        }
        delete task.loraModes;
    }
    selections.apply();
    const trigger = document.createElement("button");
    trigger.type = "button"; trigger.textContent = "LoRA";
    root.querySelector("[data-camera-control]").before(trigger);
    const dialog = document.createElement("dialog");
    dialog.className = "xmjh3-dialog xmjh3-lora-dialog";
    dialog.setAttribute("aria-label", "LoRA 功能");
    dialog.innerHTML = `<header><b>LoRA 功能</b><button type="button" data-lora-close>×</button></header>
        <div class="xmjh3-lora-heading"><b>LoRA 标记节点</b><button type="button" data-lora-default>使用默认</button></div>
        <div class="xmjh3-lora-list" data-lora-list></div><footer><button type="button" data-lora-close>关闭</button></footer>`;
    root.append(dialog);
    const list = dialog.querySelector("[data-lora-list]");
    const render = () => {
        const nodes = usesCanvas(getTask()) ? selections.nodes("lora") : [];
        list.replaceChildren();
        if (!nodes.length) {
            const empty = document.createElement("p");
            empty.textContent = "请在当前生成链的节点上右键选择「图片画布功能标记 → LoRA」。";
            list.append(empty);
        }
        for (const node of nodes) {
            const row = document.createElement("article"); row.className = "xmjh3-lora-row";
            row.innerHTML = `<div class="xmjh3-lora-identity"><b></b></div><label>备注<input data-note></label>
                <label class="xmjh3-lora-global"><input type="checkbox" data-global>全局</label>
                <div class="xmjh3-lora-modes"></div>`;
            row.querySelector("b").textContent = node.title || node.type;
            const note = row.querySelector("[data-note]");
            note.value = readFunctionTag(node,controller)?.note || "";
            note.onchange = () => writeFunctionTag(node,controller,{...readFunctionTag(node,controller),note:note.value.trim()});
            const global = row.querySelector("[data-global]");
            global.checked = Boolean(config.scopes.loraGlobalByNode[String(node.id)]);
            global.onchange = () => {selections.setGlobal("lora",global.checked,node);selections.apply();save();render();};
            for (const [mode,label] of [[0,"启用"],[4,"忽略"],[2,"关闭"]]) {
                const button = document.createElement("button");button.type="button";button.textContent=label;
                button.classList.toggle("active",Number(node.mode || 0)===mode);
                button.onclick = () => {selections.setNodeMode(node,"lora",mode);render();};
                row.querySelector(".xmjh3-lora-modes").append(button);
            }
            list.append(row);
        }
    };
    dialog.querySelector("[data-lora-default]").onclick=()=>{selections.useDefault("lora");render();};
    trigger.onclick=()=>{render();dialog.showModal();};
    dialog.onclick=event=>{if(event.target===dialog)dialog.close();};
    for(const button of dialog.querySelectorAll("[data-lora-close]"))button.onclick=()=>dialog.close();
}
