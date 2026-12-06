import { redrawConfig, routeH3Redraw } from "./h3_redraw.js";
import { applyWashInputs } from "./wash.js";
import { nameStageOutputs } from "./output_stages.js";
import { routeWorkbenchSize } from "./sizes.js";
import { routeStages } from "./stages.js";
import { h3BranchNodeIds } from "./branch_scope.js";
// Only this controller's declared branch is included in an API request.
export function prepareMJPrompt(result, node, page) {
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
    return result;
}
