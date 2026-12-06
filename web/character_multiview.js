const PLUGIN_ID = "comfyui-character-multiview-workbench";

export function multiviewProvider() {
    const provider = globalThis.ComfyUICharacterMultiview;
    if (provider?.apiVersion !== 1 || provider.pluginId !== PLUGIN_ID || typeof provider.open !== "function") {
        throw new Error("请安装并启用 ComfyUI-Character-Multiview-Workbench（角色多视图工作台），然后刷新页面。");
    }
    return provider;
}

export async function openCharacterMultiview(options = {}) {
    const provider = multiviewProvider();
    const oldKey = "comfyui-mj-workbench.multiview.library.v1";
    const newKey = "comfyui-character-multiview-workbench.library.v1";
    const marker = "comfyui-image-canvas.multiview.external-migrated.v1";
    if (!localStorage.getItem(marker)) {
        const raw = localStorage.getItem(oldKey);
        if (raw) {
            const previous = JSON.parse(raw);
            const current = JSON.parse(localStorage.getItem(newKey) || '{"autoDelete":true,"history":[],"favorites":[]}');
            for (const key of ["history", "favorites"]) {
                if (!Array.isArray(previous[key]) || !Array.isArray(current[key])) throw new Error("多视图历史格式无效，原记录已保留");
                const ids = new Set(current[key].map(record => record.id));
                current[key].push(...previous[key].filter(record => !ids.has(record.id)));
            }
            localStorage.setItem(newKey, JSON.stringify(current));
        }
        localStorage.setItem(marker, "1");
    }
    const pending = provider.open(options);
    const dialog = [...document.querySelectorAll(".xcmv-overlay")].at(-1);
    if (dialog) {
        dialog.style.zIndex = String(options.zIndex || 100004);
        if (options.generationModes) for (const button of dialog.querySelectorAll("[data-mode]")) {
            button.hidden = !options.generationModes.includes(button.dataset.mode);
        }
    }
    return pending;
}
