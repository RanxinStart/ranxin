import {
  initialNodeLinkTree,
  layoutNodeLinkTree,
  type NodeLinkLeafGroup,
  type NodeLinkTreePosition,
  type NodeLinkTreeSelection,
} from "@/components/ui/nodeLinkTree";
import type { StudioNode, StudioRelation } from "./creativeProjectModel";

export {
  expandNodeLinkTree as expandTopology,
  focusNodeLinkTree as focusTopology,
  locateNodeLinkTree as locateTopology,
  nodeLinkBranchPath as branchPath,
  toggleNodeLinkTree as toggleTopology,
} from "@/components/ui/nodeLinkTree";

export const studioNodeWidth = 252;
export const studioHeadHeight = 58;

export type StudioNodePosition = NodeLinkTreePosition<StudioNode>;
export type StudioFileGroup = Omit<NodeLinkLeafGroup<StudioNode>, "members"> & {
  files: StudioNodePosition[];
};

export function initialTopology(root: StudioNode, highlights: readonly string[]) {
  return initialNodeLinkTree(root, highlights.slice(0, 3));
}

export function layoutTopology(
  root: StudioNode,
  state: NodeLinkTreeSelection,
  relations: readonly StudioRelation[],
) {
  const { leafGroups, ...scene } = layoutNodeLinkTree(root, state, relations, {
    nodeWidth: studioNodeWidth,
    headHeight: studioHeadHeight,
    groupLeaf: (node) => node.kind === "resource",
    expandedHeight: (node) => (node.asset ? 223 : 133),
  });
  const fileGroups = leafGroups.map(({ members, ...group }) => ({ ...group, files: members }));
  return { ...scene, fileGroups };
}
