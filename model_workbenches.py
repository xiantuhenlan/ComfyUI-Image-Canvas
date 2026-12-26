"""Graph controls for the three independent Image Canvas workbenches."""


import json
import math


class _Workbench:
    CATEGORY = "闲兔/图片素材"
    FUNCTION = "compose"
    RETURN_TYPES = ("STRING", "BOOLEAN", "BOOLEAN", "STRING", "INT", "INT", "IMAGE", "STRING", "STRING")
    RETURN_NAMES = ("当前提示词", "图生图", "增强或排版", "保存前缀", "宽度", "高度", "首图", "扩写规则", "负面提示词")

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "mode": (["文生图", "图生图"],),
            "text_prompt": ("STRING", {"multiline": True, "default": "", "dynamicPrompts": False}),
            "edit_prompt": ("STRING", {"multiline": True, "default": "", "dynamicPrompts": False}),
            "enhance": ("BOOLEAN", {"default": True}),
            "prefix": ("STRING", {"default": "", "placeholder": "留空使用模式默认前缀"}),
        }, "optional": {
            "canvas_data": ("STRING", {"default": "", "dynamicPrompts": False}),
            "reference": ("IMAGE",),
        }}

    def compose(self, mode, text_prompt, edit_prompt, enhance, prefix, canvas_data="", reference=None):
        edit = mode == "图生图"
        data = json.loads(canvas_data) if canvas_data else {}
        width, height = int(data.get("width", 1024)), int(data.get("height", 1024))
        if not (0 < width <= 16384 and 0 < height <= 16384):
            raise ValueError("请选择有效的输出尺寸")
        if edit and data:
            if reference is None:
                raise ValueError("请在工作台添加参考图")
            # Only compute output dimensions. Never alter the uploaded tensor,
            # including when loading workflows that still contain the old fit flag.
            if not (data.get("output_only") or data.get("fit")):
                height, width = reference.shape[1:3]
                sense = isinstance(self, XiantuSenseNovaWorkbench)
                ming = isinstance(self, XiantuMingWorkbench)
                if sense or (ming and data.get("align")):
                    scale = math.sqrt((4 if sense else 1) * 1024**2 / (width * height))
                    width, height = round(width * scale), round(height * scale)
                if sense or (not ming and data.get("align")):
                    width, height = max(32, width // 32 * 32), max(32, height // 32 * 32)
        return (edit_prompt if edit else text_prompt, edit, enhance,
                prefix.strip() or self.prefixes[int(edit)], width, height, reference,
                data.get("system", ""), data.get("negative", ""))


class XiantuIdeogram46Workbench(_Workbench):
    prefixes = ("image_ideogram_4_6_text_to_image", "ideogram_4_6_image_edit")


class XiantuMingWorkbench(_Workbench):
    prefixes = ("ComfyUI", "Ming_Image")


class XiantuSenseNovaWorkbench(_Workbench):
    prefixes = ("image_sensenova_u16_t2i", "image_sensenova_u16_image_edit")


WORKBENCHES = {
    XiantuIdeogram46Workbench: "闲兔Ideogram 4.6工作台",
    XiantuMingWorkbench: "闲兔Ming工作台",
    XiantuSenseNovaWorkbench: "闲兔SenseNova工作台",
}
