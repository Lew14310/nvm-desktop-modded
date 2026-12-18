import { describe, expect, it } from 'vitest';

import { layoutIdeGitGraph, type IdeGitGraphCommit } from './ide-git-graph';

function commit(hash: string, parents: string[] = []): IdeGitGraphCommit {
  return {
    hash,
    shortHash: hash.slice(0, 7),
    parents,
    author: 'dev',
    date: 'now',
    subject: hash,
    refs: [],
  };
}

describe('ide-git-graph', () => {
  it('线性历史使用同一泳道', () => {
    const layout = layoutIdeGitGraph([
      commit('c3', ['c2']),
      commit('c2', ['c1']),
      commit('c1', []),
    ]);
    expect(layout.nodes.map((n) => n.lane)).toEqual([0, 0, 0]);
    expect(layout.lanes).toBe(1);
    expect(layout.edges).toHaveLength(2);
  });

  it('合并提交让两个分支占用不同泳道并在合并点汇合', () => {
    const layout = layoutIdeGitGraph([
      commit('m', ['b1', 'a1']),
      commit('a1', ['base']),
      commit('b1', ['base']),
      commit('base', []),
    ]);
    expect(layout.nodes.map((n) => n.lane)).toEqual([0, 1, 0, 0]);
    expect(layout.lanes).toBe(2);
    const mergeEdge = layout.edges.find(
      (e) => e.fromRow === 0 && e.toLane === 1,
    );
    expect(mergeEdge).toBeDefined();
  });
});
