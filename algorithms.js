/*
 * Maze Lab · 算法内核
 * ------------------------------------------------------------
 * 这个文件不依赖 DOM，只负责三件事：
 *   1. 用 DFS 随机回溯生成迷宫（并加入少量环路）
 *   2. 用 BFS / DFS / A* 在迷宫网格上寻路
 *   3. 记录搜索动画需要的节点顺序和最终路径
 *
 * 网格约定：0 = 通路，1 = 墙。行列都从 0 开始，起点在左上角。
 */
(function (root) {
  'use strict';

  // 上、右、下、左。BFS 和 A* 使用同一组方向，便于公平比较。
  const DIRS = [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1]
  ];

  const clock = () => {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  };

  /* ------------------------------------------------------------
   * 最小堆：A* 的优先队列
   * 数组实现，push 和 pop 都是 O(log n)。
   * ---------------------------------------------------------- */
  class MinHeap {
    constructor(compare) {
      this.data = [];
      this.compare = compare || ((a, b) => a - b);
    }

    get size() {
      return this.data.length;
    }

    peek() {
      return this.data[0];
    }

    push(value) {
      const data = this.data;
      data.push(value);
      let i = data.length - 1;

      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (this.compare(data[i], data[parent]) >= 0) break;
        [data[i], data[parent]] = [data[parent], data[i]];
        i = parent;
      }
    }

    pop() {
      const data = this.data;
      if (data.length === 0) return undefined;

      const top = data[0];
      const last = data.pop();

      if (data.length > 0) {
        data[0] = last;
        let i = 0;

        while (true) {
          const left = i * 2 + 1;
          const right = left + 1;
          let smallest = i;

          if (left < data.length && this.compare(data[left], data[smallest]) < 0) {
            smallest = left;
          }
          if (right < data.length && this.compare(data[right], data[smallest]) < 0) {
            smallest = right;
          }
          if (smallest === i) break;

          [data[i], data[smallest]] = [data[smallest], data[i]];
          i = smallest;
        }
      }

      return top;
    }
  }

  /* ------------------------------------------------------------
   * 迷宫生成
   * DFS 随机回溯：把网格看成“奇数坐标的房间”，每次打通相隔 2 格的
   * 一个未访问房间，走不动就退回上一个岔口。
   *
   * 生成完成后随机打通 2 面“墙”，制造少量环路。这样 BFS 的最短路径
   * 和 DFS 的“一条可行路径”有时会明显不同，比较起来更有意思。
   * ---------------------------------------------------------- */
  function createMaze(size) {
    if (!Number.isInteger(size) || size < 7 || size % 2 === 0) {
      throw new Error('Maze size must be an odd integer >= 7.');
    }

    const rows = size;
    const cols = size;
    const total = rows * cols;
    const grid = new Uint8Array(total);
    grid.fill(1);

    const start = 1 * cols + 1;
    const end = (rows - 2) * cols + (cols - 2);

    // 记录每个格子被“挖开”的顺序，供开场的生成动画使用。
    const carveOrder = [];
    const stack = [start];

    grid[start] = 0;
    carveOrder.push(start);

    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      const r = Math.floor(current / cols);
      const c = current % cols;

      const options = [];
      for (const [dr, dc] of [[-2, 0], [0, 2], [2, 0], [0, -2]]) {
        const nr = r + dr;
        const nc = c + dc;

        // 只访问奇数坐标，同时保证外墙不被挖穿。
        if (nr <= 0 || nr >= rows - 1 || nc <= 0 || nc >= cols - 1) continue;

        const next = nr * cols + nc;
        if (grid[next] === 1) options.push([nr, nc]);
      }

      if (options.length === 0) {
        stack.pop();
        continue;
      }

      const [nr, nc] = options[Math.floor(Math.random() * options.length)];
      const next = nr * cols + nc;
      const between = ((r + nr) >> 1) * cols + ((c + nc) >> 1);

      grid[between] = 0;
      grid[next] = 0;
      carveOrder.push(between, next);
      stack.push(next);
    }

    // 找出“两侧都是通路”的墙，随机打通 2 面，形成环路。
    const loopCandidates = [];

    for (let r = 1; r < rows - 1; r += 1) {
      for (let c = 1; c < cols - 1; c += 1) {
        const i = r * cols + c;
        if (grid[i] !== 1) continue;

        const joinsHorizontally =
          r % 2 === 1 &&
          c % 2 === 0 &&
          grid[i - 1] === 0 &&
          grid[i + 1] === 0;

        const joinsVertically =
          r % 2 === 0 &&
          c % 2 === 1 &&
          grid[i - cols] === 0 &&
          grid[i + cols] === 0;

        if (joinsHorizontally || joinsVertically) loopCandidates.push(i);
      }
    }

    const loopCount = Math.min(loopCandidates.length, Math.round(rows / 4));
    for (let n = 0; n < loopCount; n += 1) {
      const pick = Math.floor(Math.random() * loopCandidates.length);
      const [loopWall] = loopCandidates.splice(pick, 1);
      grid[loopWall] = 0;
      carveOrder.push(loopWall);
    }

    return {
      rows,
      cols,
      grid,
      start,
      end,
      carveOrder
    };
  }

  /* ------------------------------------------------------------
   * 公共工具
   * ---------------------------------------------------------- */
  const INF = 0x3fffffff;

  function manhattan(a, b, cols) {
    const ar = Math.floor(a / cols);
    const ac = a % cols;
    const br = Math.floor(b / cols);
    const bc = b % cols;
    return Math.abs(ar - br) + Math.abs(ac - bc);
  }

  function parentPath(parent, start, end) {
    const path = [];
    let current = end;

    // parent[start] 是 -1；沿父节点往回走，直到起点。
    while (current !== -1) {
      path.push(current);
      if (current === start) break;
      current = parent[current];
    }

    if (path[path.length - 1] !== start) return [];

    path.reverse();
    return path;
  }

  function resultOf(algorithm, found, order, parent, start, end, startTime) {
    // 路径回溯也算在“计算耗时”里，三者的计时口径一致。
    const path = found ? parentPath(parent, start, end) : [];
    return {
      algorithm,
      found,
      order,
      path,
      pathLength: found ? path.length - 1 : null,
      visitedCount: order.length,
      timeMs: clock() - startTime
    };
  }

  function noPathResult(algorithm, startTime) {
    return {
      algorithm,
      found: false,
      order: [],
      path: [],
      pathLength: null,
      visitedCount: 0,
      timeMs: clock() - startTime
    };
  }

  /* ------------------------------------------------------------
   * BFS：队列，FIFO
   * 用 Int32Array 当队列，避免 shift() 带来的 O(n) 搬移。
   * ---------------------------------------------------------- */
  function bfs(maze) {
    const startedAt = clock();
    const { rows, cols, grid, start, end } = maze;
    const total = rows * cols;

    if (grid[start] !== 0 || grid[end] !== 0) {
      return noPathResult('bfs', startedAt);
    }

    const seen = new Uint8Array(total);
    const parent = new Int32Array(total);
    parent.fill(-1);
    const order = [];

    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    queue[tail++] = start;
    seen[start] = 1;

    let found = false;

    while (head < tail) {
      const current = queue[head++];
      order.push(current);

      if (current === end) {
        found = true;
        break;
      }

      const r = Math.floor(current / cols);
      const c = current - r * cols;

      for (const [dr, dc] of DIRS) {
        const nr = r + dr;
        const nc = c + dc;

        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;

        const next = nr * cols + nc;
        if (grid[next] !== 0 || seen[next]) continue;

        seen[next] = 1;
        parent[next] = current;
        queue[tail++] = next;
      }
    }

    return {
      ...resultOf('bfs', found, order, parent, start, end, startedAt)
    };
  }

  /* ------------------------------------------------------------
   * DFS：栈，LIFO
   * 注意：这里在“入栈时”标记 seen，避免同一个节点反复入栈。
   * 它找到的是一条可行路径，但完全可能比最短路径长。
   * 方向优先级刻意设为“下、左、上、右”，让栈先往远离终点的
   * 方向深入，从而把“不保证最短”这个特点演示得更直观。
   * ---------------------------------------------------------- */
  function dfs(maze) {
    const startedAt = clock();
    const { rows, cols, grid, start, end } = maze;
    const total = rows * cols;

    if (grid[start] !== 0 || grid[end] !== 0) {
      return noPathResult('dfs', startedAt);
    }

    const seen = new Uint8Array(total);
    const parent = new Int32Array(total);
    parent.fill(-1);
    const order = [];
    const stack = [start];
    // 实际弹出顺序：下、左、上、右。
    const DFS_ORDER = [[1, 0], [0, -1], [-1, 0], [0, 1]];

    seen[start] = 1;
    let found = false;

    while (stack.length > 0) {
      const current = stack.pop();
      order.push(current);

      if (current === end) {
        found = true;
        break;
      }

      const r = Math.floor(current / cols);
      const c = current - r * cols;

      for (let i = DFS_ORDER.length - 1; i >= 0; i -= 1) {
        const [dr, dc] = DFS_ORDER[i];
        const nr = r + dr;
        const nc = c + dc;

        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;

        const next = nr * cols + nc;
        if (grid[next] !== 0 || seen[next]) continue;

        seen[next] = 1;
        parent[next] = current;
        stack.push(next);
      }
    }

    return {
      ...resultOf('dfs', found, order, parent, start, end, startedAt)
    };
  }

  /* ------------------------------------------------------------
   * A*：优先队列（最小堆）
   * f(n) = g(n) + h(n)
   *   g(n)：从起点走到 n 的实际步数
   *   h(n)：n 到终点的曼哈顿距离（可采纳且一致的启发函数）
   * 弹出终点时，得到的一定是最短路径。
   * ---------------------------------------------------------- */
  function astar(maze) {
    const startedAt = clock();
    const { rows, cols, grid, start, end } = maze;
    const total = rows * cols;

    if (grid[start] !== 0 || grid[end] !== 0) {
      return noPathResult('astar', startedAt);
    }

    const gScore = new Int32Array(total);
    gScore.fill(INF);
    // 已出堆的节点没有必要再次展开。
    const closed = new Uint8Array(total);
    const parent = new Int32Array(total);
    parent.fill(-1);
    const order = [];

    gScore[start] = 0;

    // f 相同时，先弹出 h 更小的节点；仍相同则按入堆顺序，保证稳定。
    const open = new MinHeap((a, b) => {
      if (a.f !== b.f) return a.f - b.f;
      if (a.h !== b.h) return a.h - b.h;
      return a.seq - b.seq;
    });

    let seq = 0;
    const startH = manhattan(start, end, cols);
    open.push({ idx: start, g: 0, h: startH, f: startH, seq: seq++ });

    let found = false;

    while (open.size > 0) {
      const node = open.pop();
      const current = node.idx;

      // 堆里可能留下旧版本的条目，跳过已经过期的。
      if (closed[current] || node.g !== gScore[current]) continue;
      closed[current] = 1;
      order.push(current);

      if (current === end) {
        found = true;
        break;
      }

      const r = Math.floor(current / cols);
      const c = current - r * cols;

      for (const [dr, dc] of DIRS) {
        const nr = r + dr;
        const nc = c + dc;

        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;

        const next = nr * cols + nc;
        if (grid[next] !== 0 || closed[next]) continue;

        const tentativeG = node.g + 1;
        if (tentativeG >= gScore[next]) continue;

        gScore[next] = tentativeG;
        parent[next] = current;

        const h = manhattan(next, end, cols);
        open.push({
          idx: next,
          g: tentativeG,
          h,
          f: tentativeG + h,
          seq: seq++
        });
      }
    }

    return {
      ...resultOf('astar', found, order, parent, start, end, startedAt)
    };
  }

  function solveMaze(algorithm, maze) {
    switch (algorithm) {
      case 'bfs':
        return bfs(maze);
      case 'dfs':
        return dfs(maze);
      case 'astar':
        return astar(maze);
      default:
        throw new Error('Unknown algorithm: ' + algorithm);
    }
  }

  const API = {
    DIRS,
    MinHeap,
    createMaze,
    solveMaze,
    manhattan
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
  root.MazeAlgorithms = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
