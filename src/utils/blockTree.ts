import type { BlockNode } from '@shared/types';

export function mapBlockTree(
  nodes: BlockNode[],
  blockId: string,
  updater: (block: BlockNode) => BlockNode,
): BlockNode[] {
  return nodes.map((node) => {
    if (node.id === blockId) {
      return updater(node);
    }

    if (node.children.length === 0) {
      return node;
    }

    return {
      ...node,
      children: mapBlockTree(node.children, blockId, updater),
    };
  });
}
