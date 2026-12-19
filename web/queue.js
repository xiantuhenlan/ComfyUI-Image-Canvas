import { redrawConfig, routeH3Redraw } from "./h3_redraw.js";
import { applyWashInputs } from "./wash.js";
import { nameStageOutputs } from "./output_stages.js";
import { routeWorkbenchSize } from "./sizes.js";
import { routeStages } from "./stages.js";
import { h3BranchNodeIds } from "./branch_scope.js";
// Only this controller's declared branch is included in an API request.
// The global graph serializer still exports the entire graph. Only the
// workbench's own Queue button narrows the request to this branch.
export function prepareMJPrompt(result, node, page, { isolate = false } = {}) {
    const scope = node.properties?.xiantuMJBranches;
    if (!scope) throw new Error("图片画布缺少当前工作流的分支配置");
    const own = result.output?.[String(node.id)];
    if (!own) throw new Error("当前工作流未找到图片画布节点");
    own.inputs.page = page;
    const redraw=redrawConfig(node);
    const remove = page === "H3-IMAGE" ? scope.mossNodeIds : redraw?.enabled ? [] : h3BranchNodeIds(node);
    for (const id of remove || []) delete result.output[String(id)];
    const inactiveInputs = page === "H3-IMAGE" ? ["clip"] : ["h3_clip", "h3_vae", "h3_prompt_upsampler"];
    for (const name of inactiveInputs) delete own.inputs[name];
    routeH3Redraw(result,node,page);
    applyWashInputs(result,node,page);
    routeWorkbenchSize(result,node,page);
    nameStageOutputs(result,node,page);
    routeStages(result,node,page);
    if (isolate) {
        const owner = String(node.id), output = result.output;
        const ids = page === "H3-IMAGE"
            ? [...h3BranchNodeIds(node), ...(scope.h3OutputNodeIds || [])]
            : [...(scope.mossNodeIds || []), ...(redraw?.enabled ? h3BranchNodeIds(node) : [])];
        // Follow dataflow through added pass-through/preview nodes too. Do not
        // fan out from a shared checkpoint or other upstream model provider.
        const children = new Map(), parents = new Map();
        for (const [id, record] of Object.entries(output)) {
            for (const link of Object.values(record.inputs || {})) {
                if (!Array.isArray(link) || link.length !== 2 || !output[String(link[0])]) continue;
                const source = String(link[0]);
                if (!children.has(source)) children.set(source, []);
                if (!parents.has(id)) parents.set(id, []);
                children.get(source).push(id);
                parents.get(id).push(source);
            }
        }
        const keep = new Set([owner]);
        for (const id of keep) for (const next of children.get(id) || []) keep.add(next);
        for (const id of ids) keep.add(String(id));
        for (const id of keep) for (const parent of parents.get(id) || []) keep.add(parent);
        for (const id of Object.keys(output)) if (!keep.has(id)) delete output[id];
    }
    return result;
}
