/**
 * Git 提交历史图谱布局（纯函数）：
 * 按拓扑顺序为每个提交分配泳道列，并给出父子连线，UI 用 SVG 画分支合并线。
 */

export interface IdeGitGraphCommit {
  hash: string;
  shortHash: string;
  /** 父提交 hash（合并提交有多个） */
  parents: string[];
  author: string;
  /** git 相对时间 */
  date: string;
  subject: string;
  /** 分支 / 标签装饰（短名） */
  refs: string[];
}

export interface IdeGitGraphNode {
  commit: IdeGitGraphCommit;
  row: number;
  lane: number;
}

export interface IdeGitGraphEdge {
  fromRow: number;
  fromLane: number;
  toRow: number;
  toLane: number;
}

export interface IdeGitGraphLayout {
  nodes: IdeGitGraphNode[];
  edges: IdeGitGraphEdge[];
  lanes: number;
}

export function layoutIdeGitGraph(
  commits: readonly IdeGitGraphCommit[],
): IdeGitGraphLayout {
  const active: (string | null)[] = [];
  const nodes: IdeGitGraphNode[] = [];
  const laneOf = new Map<string, number>();

  const firstFreeLane = (minLane: number): number => {
    for (let lane = minLane; lane < active.length; lane += 1) {
      if (active[lane] === null) return lane;
    }
    return active.length;
  };

  commits.forEach((commit, row) => {
    let lane = active.findIndex((hash) => hash === commit.hash);
    if (lane < 0) {
      lane = firstFreeLane(0);
      if (lane >= active.length) active.push(commit.hash);
      else active[lane] = commit.hash;
    }
    nodes.push({ commit, row, lane });
    laneOf.set(commit.hash, lane);

    const parents = Array.from(new Set(commit.parents.filter(Boolean)));
    if (parents.length === 0) {
      active[lane] = null;
      return;
    }
    active[lane] = parents[0]!;
    for (const parent of parents.slice(1)) {
      if (active.includes(parent)) continue;
      let slot = active.findIndex(
        (hash, index) => hash === null && index > lane,
      );
      if (slot < 0) {
        active.push(parent);
        slot = active.length - 1;
      } else {
        active[slot] = parent;
      }
    }
  });

  const edges: IdeGitGraphEdge[] = [];
  for (const node of nodes) {
    const parents = Array.from(new Set(node.commit.parents.filter(Boolean)));
    for (const parent of parents) {
      const parentNode = nodes.find((item) => item.commit.hash === parent);
      if (parentNode) {
        edges.push({
          fromRow: node.row,
          fromLane: node.lane,
          toRow: parentNode.row,
          toLane: parentNode.lane,
        });
      } else if (parent) {
        // 父提交不在当前切片里：在节点列下方画一小段延伸线
        edges.push({
          fromRow: node.row,
          fromLane: node.lane,
          toRow: node.row + 1,
          toLane: node.lane,
        });
      }
    }
  }

  const lanes = nodes.reduce((max, node) => Math.max(max, node.lane + 1), 1);
  return { nodes, edges, lanes };
}
