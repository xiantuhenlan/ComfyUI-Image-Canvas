from comfy_api.latest import io
from comfy_execution.graph import ExecutionBlocker
from .moss_backend import XiantuMossKrea2Workbench, _normalize_state, _wash_request
from .h3_backend import ComfyUIH3ImageWorkbench, _active_task
from .model_workbenches import WORKBENCHES
from .h3_redraw import XiantuH3ImageRedrawConditioning

_MISSING = object()

class XiantuMJAllInOneWorkbench:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "page": (["MOSS", "H3-IMAGE"], {"default": "MOSS"}),
            "project_name": ("STRING", {"default": "图片画布工程"}),
            "workbench_state": ("STRING", {"default": "{}", "multiline": True}),
            "h3_image_state": ("STRING", {"default": "{}", "multiline": True}),
        }, "optional": {
            "clip": ("CLIP", {"lazy": True}),
            "h3_clip": ("CLIP", {"lazy": True}),
            "h3_vae": ("VAE", {"lazy": True}),
            "h3_prompt_upsampler": ("CLIP", {"lazy": True}),
        }}
    RETURN_TYPES = ("CONDITIONING", "CONDITIONING", "INT", "INT", "IMAGE", "CONDITIONING", "LATENT", "STRING", "BOOLEAN", "FLOAT")
    RETURN_NAMES = ("MOSS_正向", "MOSS_负向", "MOSS_宽度", "MOSS_高度", "洗图_原图", "H3_条件", "H3_Latent", "H3_文件名", "洗图_启用", "洗图_降噪")
    CATEGORY = "闲兔/图片素材"
    FUNCTION = "build"

    def check_lazy_status(self, page="MOSS", clip=None, h3_clip=None, h3_vae=None,
                          h3_prompt_upsampler=_MISSING, h3_image_state="{}", **kwargs):
        if page == "MOSS":
            return ["clip"] if clip is None else []
        missing = [name for name, value in (("h3_clip",h3_clip),("h3_vae",h3_vae)) if value is None]
        _, _, task = _active_task(h3_image_state)
        if (task.get("generateText") or {}).get("enabled", False) and h3_prompt_upsampler is None:
            missing.append("h3_prompt_upsampler")
        return missing

    def build(self, page="MOSS", project_name="图片画布工程", workbench_state="{}", h3_image_state="{}",
              clip=None, h3_clip=None, h3_vae=None, h3_prompt_upsampler=None):
        if page == "MOSS":
            result = XiantuMossKrea2Workbench().build(clip, project_name, workbench_state)
            state = _normalize_state(workbench_state)
            request = _wash_request(state)
            denoise = float(request["denoise"] if request else state.get("normalDenoise", 1.0))
            return (*result, *(ExecutionBlocker(None) for _ in range(3)), bool(request), denoise)
        result = ComfyUIH3ImageWorkbench.execute(clip=h3_clip, vae=h3_vae,
            prompt_upsampler=h3_prompt_upsampler, project_name=project_name, h3_image_state=h3_image_state)
        return {"result": (*(ExecutionBlocker(None) for _ in range(5)), *result.args, ExecutionBlocker(None), ExecutionBlocker(None)), "ui": result.ui}

    @classmethod
    def IS_CHANGED(cls, page="MOSS", workbench_state="{}", h3_image_state="{}", **kwargs):
        if page == "MOSS":
            return XiantuMossKrea2Workbench.IS_CHANGED(workbench_state)
        return h3_image_state

NODE_CLASS_MAPPINGS = {"XiantuMJAllInOneWorkbench": XiantuMJAllInOneWorkbench,
    "XiantuH3ImageRedrawConditioning": XiantuH3ImageRedrawConditioning}
NODE_DISPLAY_NAME_MAPPINGS = {"XiantuMJAllInOneWorkbench": "闲兔moss+kr2工作台",
    "XiantuH3ImageRedrawConditioning": "闲兔 H3 高清重绘参考条件"}

for cls, display_name in WORKBENCHES.items():
    NODE_CLASS_MAPPINGS[cls.__name__] = cls
    NODE_DISPLAY_NAME_MAPPINGS[cls.__name__] = display_name
