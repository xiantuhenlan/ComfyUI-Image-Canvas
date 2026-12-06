# 图片画布：工作流插件与模型清单

核对日期：2026-12-06。按测试目录当前保存的两份工作流读取，包含忽略/关闭分支，不依据截图截断文字推测。

适用工作流：

- `【鱼酥】MJ风格全能版-闲兔工作台+H3编辑.json`
- `【鱼酥】MJ风格全能版-闲兔工作台+H3高清重绘.json`

两份工作流使用 6 个自定义插件，各引用 16 个模型，合并后共 17 个不同模型。高清重绘版新增 KOOK-Minimax-H3-image-尘星 LoRA，已移除提示词优化加载器；编辑版保留提示词优化加载器。包含忽略和关闭分支，不修改用户保存的开启状态。

## 自定义插件（6 个）

| 插件目录 | 用途/节点 | 节点 ID |
| --- | --- | --- |
| `ComfyUI-Character-Multiview-Workbench` | 角色多视图的独立前端插件，由公开 API 调用，无需添加工作流节点 | 前端功能 |
| `ComfyUI-Image-Canvas` | 图片画布、闲兔 H3 高清重绘参考条件 | 900、905 |
| `ComfyUI-MOSS-Merge-Presets` | MOSSMergePreset，MOSS Base/SFT 混合 | 515 |
| `ComfyUI_LayerStyle` | LayerUtility: ImageScaleByAspectRatio V2，洗图尺寸处理 | 522 |
| `ComfyUI-Easy-Use` | easy cleanGpuUsed，二采链显存清理 | 537 |
| `rgthree-comfy` | Image Comparer、Label；高清重绘工作流另有 Fast Groups Muter | 547、579–581；另一文件另含 497 |

安装根目录为 `ComfyUI/custom_nodes/`。图片画布更新包只包含图片画布自身，另外五个插件沿用测试目录现有安装。ComfyUI 核心与前端另外提供 KSampler、UNETLoader、CLIPLoader、VAELoader、VAEEncode/Decode、LoraLoaderModelOnly、ComfySwitchNode、EmptyLatentImage、ImageScaleBy、ConditioningZeroOut、CLIPTextEncode、SaveImage、Note/MarkdownNote；这些无需单独装成插件。

图片画布后端还调用内核的 MiniMax H3 条件节点、TextGenerateV2 等功能，内核需支持 MOSS、Krea2、MiniMax H3 和当前量化格式。本机运行中的服务已注册工作流所用全部后端节点；此项不等于推理通过。

## 模型（两份合计 17 个）

路径均相对于 `ComfyUI/models/`。下表“已找到”表示测试目录文件存在，且运行中的 ComfyUI 模型选项已收录；未加载权重运行推理。

| 用途 | 模型相对路径（完整文件名） | 节点 ID | 本机核对 |
| --- | --- | --- | --- |
| MOSS SFT 主模型 | `diffusion_models/moss_image_sft_int8_convrot.safetensors` | 472 | 已找到 |
| Krea2 二采主模型 | `diffusion_models/krea2_turbo_int8_convrot.safetensors` | 475 | 已找到 |
| MOSS Base 混合主模型 | `diffusion_models/moss_image_base_int8_convrot.safetensors` | 516 | 已找到 |
| H3 高清重绘/编辑主模型 | `diffusion_models/minimax_h3_image_pruned_int8_convrot.safetensors` | 571 | 已找到 |
| MOSS 文本编码器 | `text_encoders/qwen3.5_9b_int8_convrot.safetensors` | 473 | 已找到 |
| Krea2 文本编码器 | `text_encoders/qwen3vl_4b_fp8_scaled.safetensors` | 476 | 已找到 |
| H3 多模态编码器 | `text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` | 572 | 已找到 |
| H3 提示词优化模型（仅编辑版保留） | `text_encoders/qwen3.5_9b_w4a8_gptq.safetensors` | 903 | 已找到 |
| MOSS VAE | `vae/flux2-vae.safetensors` | 471 | 已找到 |
| Krea2 VAE | `vae/qwen_image_vae.safetensors` | 477 | 已找到 |
| H3 VAE | `vae/minimax_h3_image_vae_fp16.safetensors` | 573 | 已找到 |
| MOSS 风格 LoRA | `loras/feverdream-epoch-07.safetensors` | 513 | 已找到 |
| MOSS 电影 LoRA | `loras/TJFilmMoss_V1.safetensors` | 514 | 已找到 |
| Krea2 电影 LoRA | `loras/电影胶片-TJFilmStyleKrea2_V2.safetensors` | 532 | 已找到 |
| Krea2 柔光 LoRA | `loras/krea2-Cc-MJ-影视柔光.safetensors` | 549 | 已找到 |
| Krea2 滤镜 LoRA | `loras/krea2-Cc-MJ-风格滤镜.safetensors` | 550 | 已找到 |
| H3 尘星 LoRA（仅高清重绘版） | `loras/KOOK-Minimax-H3-image-尘星.safetensors` | 906 | 已找到 |

其中 `qwen3.5_9b_w4a8_gptq.safetensors` 位于关闭/忽略的提示词优化分支；编辑版当前配置不执行该模型，保留在完整清单中。LoRA 也按工作流原样全部列出，不因某一份文件中暂时忽略而删项。

完整模型文件合计约 80.53 GiB（不含运行环境、插件、输出图及其他未被本工作流引用的模型）。

## 本次交付范围

- 图片画布 0.1.01 完整插件、版本清单、更新记录与本文件。
- 本清单按当前配套工作流核对；公开发布包不包含用户保存的工作流 JSON。
- 不打包模型、其他五个插件、Python/CUDA 环境与 output 图片。
- 校验不生成图片或重启 ComfyUI。

角色多视图是最初五项清单之外补充的第六项。独立插件可从 GitHub 或 Comfy Registry 安装，图片画布通过其公开 API 调用。
