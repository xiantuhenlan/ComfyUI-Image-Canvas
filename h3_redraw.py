"""Reference-anchored H3 image redraw; sampling remains in the visible workflow."""
import logging
import math

from comfy_extras.nodes_minimax_h3 import MiniMaxH3ImageConditioning


PRESERVE_PROMPT = """仅对 <Picture 1> 进行高清细节重建。原图是唯一的画面内容和风格依据。
逐一保持原图的构图、视角、透视、画面范围、景深、光线方向、曝光、色调和原有画风；不裁切、不扩图、不重新构图。
保持所有人物的身份、脸型、五官比例、表情、发型、姿态、身体比例、服装及配饰；保持所有物体的数量、位置、形状、轮廓、遮挡关系、背景结构和已有文字内容。
只恢复自然的细节和材质层次，让发丝、织物、皮肤、物体边缘及背景纹理在高分辨率下清晰；保持原有柔焦、胶片颗粒和景深效果。
不美颜、不改年龄、不换脸、不换装、不增删物体、不改变动作，不增加文字、水印、锐化光晕或新图案。"""


def redraw_size(width, height, megapixels):
    pixels = float(megapixels) * 1024 ** 2
    factor = math.sqrt(pixels / (width * height))
    return max(32, round(width * factor / 32) * 32), max(32, round(height * factor / 32) * 32)


class XiantuH3ImageRedrawConditioning:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "clip": ("CLIP",), "vae": ("VAE",), "image": ("IMAGE",),
            "megapixels": ("FLOAT", {"default": 16, "min": 0.1, "step": 1}),
            "prompt": ("STRING", {"default": PRESERVE_PROMPT, "multiline": True}),
        }}

    RETURN_TYPES = ("CONDITIONING", "LATENT")
    RETURN_NAMES = ("正向条件", "Latent")
    FUNCTION = "build"
    CATEGORY = "闲兔/图片素材"

    def build(self, clip, vae, image, megapixels=16, prompt=PRESERVE_PROMPT):
        height, width = image.shape[1:3]
        target_width, target_height = redraw_size(width, height, megapixels)
        logging.info("[图片画布] H3 高清重绘参考 %s×%s → %s×%s；保留原图比例、视觉参考与 VAE 参考", width, height, target_width, target_height)
        # Supply the actual Krea2 decoded image to both native reference consumers.
        # Do not resize/re-encode through a PNG, create an img2img latent, or alter denoise.
        result = MiniMaxH3ImageConditioning.execute(clip=clip, vae=vae, prompt=prompt,
            width=target_width, height=target_height, images={"image_1": image})
        return result.args
