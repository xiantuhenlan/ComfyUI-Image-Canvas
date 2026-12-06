export function h3BranchNodeIds(owner) {
    const ids = new Set((owner.properties?.xiantuMJBranches?.h3NodeIds || []).map(String));
    const graph = owner.graph, nodes = graph?._nodes || [];
    const pending = [...ids];
    while (pending.length) {
        const current = pending.pop();
        const node = nodes.find(node=>String(node.id)===current);
        for (const input of node?.inputs || []) {
            if (input.type !== "MODEL" || input.link == null) continue;
            const link = graph.getLink?.(input.link) ?? (graph.links instanceof Map ? graph.links.get(input.link) : graph.links?.[input.link]);
            const id = String(Array.isArray(link) ? link[1] : link?.origin_id);
            if (id === "undefined" || ids.has(id)) continue;
            ids.add(id);pending.push(id);
        }
    }
    return [...ids];
}
