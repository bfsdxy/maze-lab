/*
 * Maze Lab · 交互与动画层
 * ------------------------------------------------------------
 * 负责把 algorithms.js 里纯算法逻辑“画”到 Canvas 上：
 *   - 迷宫生成动画
 *   - BFS / DFS / A* 的搜索动画与暂停
 *   - 结果面板与效率对比
 *   - 手动编辑模式
 *   - 三算法同场竞速
 */
(function () {
  'use strict';

  const Maze = window.MazeAlgorithms;

  const ALGOS = {
    bfs: {
      name: 'BFS',
      cn: '广度优先搜索',
      dsCn: '队列',
      dsEn: 'QUEUE',
      color: '#5fe0ed',
      rgb: '95,224,237',
      startCaption: '队列开始扩散：先访问的节点，一定不比后访问的节点更远。'
    },
    dfs: {
      name: 'DFS',
      cn: '深度优先搜索',
      dsCn: '栈',
      dsEn: 'STACK',
      color: '#ff7d5f',
      rgb: '255,125,95',
      startCaption: '栈开始深入：沿着一条路走到底，碰壁后才回退。'
    },
    astar: {
      name: 'A*',
      cn: '启发式搜索',
      dsCn: '优先队列',
      dsEn: 'MIN-HEAP',
      color: '#d8ff4f',
      rgb: '216,255,79',
      startCaption: '优先队列按 f = g + h 取出最有希望的节点，启发式开始工作。'
    }
  };

  const CANVAS_FONT = '"Segoe UI", "Microsoft YaHei", sans-serif';
  const GEN_CPS = 1050;

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const els = {
    console: $('#labConsole'),
    consoleState: $('#consoleState'),
    mazeSizeLabel: $('#mazeSizeLabel'),
    generateBtn: $('#generateBtn'),
    editBtn: $('#editBtn'),
    editBtnLabel: $('#editBtnLabel'),
    sizeButtons: $$('.size-switch button'),
    algoButtons: $$('.algo-card'),
    raceBtn: $('#raceBtn'),
    heroRaceBtn: $('#heroRaceBtn'),
    pauseBtn: $('#pauseBtn'),
    pauseBtnLabel: $('#pauseBtnLabel'),
    resetBtn: $('#resetBtn'),
    speed: $('#speed'),
    speedValue: $('#speedValue'),
    canvas: $('#mazeCanvas'),
    canvasShell: $('#canvasShell'),
    activeBadge: $('#activeAlgoBadge'),
    stageStatus: $('#stageStatus'),
    stageStatusText: $('#stageStatusText'),
    pauseOverlay: $('#pauseOverlay'),
    resumeBtn: $('#resumeBtn'),
    editTip: $('#editTip'),
    editBar: $('#editBar'),
    toolButtons: $$('.edit-tools button'),
    clearWallsBtn: $('#clearWallsBtn'),
    applyEditBtn: $('#applyEditBtn'),
    stageHint: $('#stageHint'),
    progressPercent: $('#progressPercent'),
    progressTrack: $('#progressTrack'),
    progressFill: $('#progressFill'),
    resultState: $('#resultState'),
    currentAlgo: $('#currentAlgo'),
    currentDesc: $('#currentDesc'),
    statVisited: $('#statVisited'),
    statPath: $('#statPath'),
    statTime: $('#statTime'),
    resultCaption: $('#resultCaption'),
    compareRows: $$('.compare-row'),
    insightText: $('#insightText'),
    raceModal: $('#raceModal'),
    raceDialog: $('#raceDialog'),
    raceCloseBtn: $('#raceCloseBtn'),
    raceReplayBtn: $('#raceReplayBtn'),
    raceSizeLabel: $('#raceSizeLabel'),
    raceCards: $$('.race-card'),
    raceVerdict: $('#raceVerdict')
  };

  const state = {
    rows: 25,
    cols: 25,
    grid: null,
    start: 0,
    end: 0,
    size: 25,
    selected: 'bfs',
    speed: 56,
    editMode: false,
    tool: 'wall',
    painting: false,
    lastPaint: -1,
    hover: -1,
    generating: false,
    gen: null,
    running: false,
    paused: false,
    current: null,
    anim: null,
    token: 0,
    rafMain: null,
    rafGen: null,
    results: { bfs: null, dfs: null, astar: null },
    race: {
      open: false,
      records: null,
      anims: null,
      raf: null,
      token: 0,
      finished: 0,
      order: [],
      savedCurrent: null
    },
    lastFocused: null
  };

  /* ------------------------------------------------------------ 基础工具 */

  function cellsPerSecond() {
    const t = (state.speed - 1) / 99;
    return 16 * Math.pow(110, t);
  }

  function fmtTime(ms) {
    return ms < 0.01 ? '<0.01' : ms.toFixed(2);
  }

  function mazeData() {
    return {
      rows: state.rows,
      cols: state.cols,
      grid: state.grid,
      start: state.start,
      end: state.end
    };
  }

  function setConsoleAlgo(algo) {
    els.console.dataset.algo = algo;
  }

  function setConsoleState(text) {
    els.consoleState.textContent = text;
  }

  function setStageState(name, text) {
    els.stageStatus.dataset.state = name;
    els.stageStatusText.textContent = text;
  }

  function activeBadgeText() {
    if (state.editMode) return 'EDIT / DRAW';
    const m = ALGOS[state.selected];
    return m.name + ' / ' + m.dsEn;
  }

  function setProgress(pct) {
    els.progressPercent.textContent = pct + '%';
    els.progressFill.style.width = pct + '%';
    els.progressTrack.setAttribute('aria-valuenow', String(pct));
  }

  function resetProgress() {
    setProgress(0);
  }

  function updateSpeedUi() {
    els.speedValue.textContent = String(state.speed);
    els.speed.style.setProperty('--pct', state.speed + '%');
  }

  function highlightAlgoCard() {
    els.algoButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.algo === state.selected);
    });
  }

  function stopMainAnimation() {
    state.token += 1;
    if (state.rafMain) cancelAnimationFrame(state.rafMain);
    state.rafMain = null;
    state.running = false;
    state.paused = false;
    state.anim = null;
  }

  function clearResults() {
    state.results = { bfs: null, dfs: null, astar: null };
    state.current = null;
  }

  function updateSizeLabel() {
    els.mazeSizeLabel.textContent = state.rows + ' × ' + state.cols;
  }

  /* ------------------------------------------------------------ Canvas 渲染 */

  function canvasCtx(canvas) {
    const css = canvas.clientWidth || canvas.getBoundingClientRect().width || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.max(1, Math.round(css * dpr));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function drawEndpoint(ctx, idx, cols, cell, kind) {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const cx = c * cell + cell / 2;
    const cy = r * cell + cell / 2;
    const rad = Math.max(5, cell * 0.32);

    ctx.save();
    if (kind === 'start') {
      ctx.fillStyle = '#f6f2e2';
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = cell * 0.3;
    } else {
      ctx.fillStyle = '#ff6285';
      ctx.shadowColor = 'rgba(255,98,133,0.55)';
      ctx.shadowBlur = cell * 0.38;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = kind === 'start' ? '#0a0d0b' : '#16060c';
    ctx.font = '700 ' + Math.max(9, cell * 0.38) + 'px ' + CANVAS_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(kind === 'start' ? 'S' : 'E', cx, cy + 0.5);
  }

  function drawBoard(canvas, opts) {
    const ctx = canvasCtx(canvas);
    const size = canvas.clientWidth || canvas.getBoundingClientRect().width;
    if (!size) return;

    const {
      rows,
      cols,
      grid,
      start,
      end,
      order,
      visits,
      path,
      pathCount,
      showPath,
      current,
      hover,
      accentRgb
    } = opts;

    const cell = size / cols;
    const rgb = accentRgb || '95,224,237';

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#090d0b';
    ctx.fillRect(0, 0, size, size);

    // 墙体 / 通路
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const i = r * cols + c;
        const x = c * cell;
        const y = r * cell;
        if (grid[i]) {
          ctx.fillStyle = '#242c26';
          ctx.fillRect(x, y, cell + 0.4, cell + 0.4);
        } else {
          ctx.fillStyle = '#0f1511';
          ctx.fillRect(x, y, cell + 0.4, cell + 0.4);
          ctx.fillStyle = 'rgba(238,242,230,0.05)';
          ctx.fillRect(x + cell * 0.5 - 0.5, y + cell * 0.5 - 0.5, 1, 1);
        }
      }
    }

    // 网格线
    ctx.strokeStyle = 'rgba(238,242,230,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= cols; c += 1) {
      const x = Math.round(c * cell) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
    }
    for (let r = 0; r <= rows; r += 1) {
      const y = Math.round(r * cell) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
    }
    ctx.stroke();

    // 已访问节点（按访问顺序给出渐变色）
    if (order && visits) {
      const total = order.length || 1;
      for (let i = 0; i < visits; i += 1) {
        const idx = order[i];
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        const x = c * cell;
        const y = r * cell;
        const t = i / total;
        const alpha = 0.34 + 0.42 * t;
        ctx.fillStyle = 'rgba(' + rgb + ',' + alpha.toFixed(3) + ')';
        ctx.fillRect(x, y, cell + 0.4, cell + 0.4);
      }
    }

    // 路径（先画光晕，再画主线）
    if (showPath && path && pathCount > 0) {
      const pts = [];
      for (let i = 0; i < pathCount; i += 1) {
        const idx = path[i];
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        pts.push([c * cell + cell / 2, r * cell + cell / 2]);
      }

      if (pts.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(' + rgb + ',0.18)';
        ctx.lineWidth = cell * 0.5;
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.stroke();

        ctx.strokeStyle = '#f6f2e2';
        ctx.lineWidth = cell * 0.26;
        ctx.shadowColor = 'rgba(' + rgb + ',0.65)';
        ctx.shadowBlur = cell * 0.45;
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.stroke();
        ctx.restore();
      }

      for (let i = 0; i < pathCount; i += 1) {
        const idx = path[i];
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        ctx.fillStyle = 'rgba(246,242,226,0.16)';
        ctx.fillRect(c * cell, r * cell, cell + 0.4, cell + 0.4);
      }
    }

    // 当前扩展节点
    if (current >= 0) {
      const r = Math.floor(current / cols);
      const c = current % cols;
      const cx = c * cell + cell / 2;
      const cy = r * cell + cell / 2;
      ctx.save();
      ctx.strokeStyle = 'rgba(' + rgb + ',0.9)';
      ctx.lineWidth = Math.max(1.5, cell * 0.08);
      ctx.shadowColor = 'rgba(' + rgb + ',0.8)';
      ctx.shadowBlur = cell * 0.4;
      ctx.beginPath();
      ctx.arc(cx, cy, cell * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 编辑模式下的悬停框
    if (hover >= 0) {
      const r = Math.floor(hover / cols);
      const c = hover % cols;
      ctx.strokeStyle = 'rgba(238,242,230,0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(c * cell + 1.5, r * cell + 1.5, cell - 3, cell - 3);
      ctx.setLineDash([]);
    }

    // 起点 / 终点（只有格子已挖开时才显示）
    if (grid[start] === 0) drawEndpoint(ctx, start, cols, cell, 'start');
    if (grid[end] === 0) drawEndpoint(ctx, end, cols, cell, 'end');
  }

  function drawMain() {
    const selectedRgb = ALGOS[state.selected].rgb;
    let opts = {
      rows: state.rows,
      cols: state.cols,
      grid: state.grid,
      start: state.start,
      end: state.end,
      order: null,
      visits: 0,
      path: null,
      pathCount: 0,
      showPath: false,
      current: -1,
      hover: state.editMode ? state.hover : -1,
      accentRgb: selectedRgb
    };

    if (state.generating && state.gen) {
      opts.grid = state.gen.partialGrid;
    } else if (state.editMode) {
      opts.grid = state.grid;
    } else if (state.anim) {
      const a = state.anim;
      opts.grid = state.grid;
      opts.order = a.result.order;
      opts.visits = a.visits;
      opts.path = a.result.path;
      opts.pathCount = a.pathCount;
      opts.showPath = a.visits >= a.result.order.length && a.result.found;
      opts.current =
        a.visits > 0 ? a.result.order[Math.min(a.visits, a.result.order.length) - 1] : -1;
      opts.accentRgb = ALGOS[a.result.algorithm].rgb;
    } else if (state.current) {
      const r = state.current;
      opts.grid = state.grid;
      opts.order = r.order;
      opts.visits = r.order.length;
      opts.path = r.path;
      opts.pathCount = r.path.length;
      opts.showPath = r.found;
      opts.current = -1;
      opts.accentRgb = ALGOS[r.algorithm].rgb;
    }

    drawBoard(els.canvas, opts);
  }

  /* ------------------------------------------------------------ 迷宫生成 */

  function generateNewMaze() {
    stopMainAnimation();
    clearResults();

    const maze = Maze.createMaze(state.size);
    state.rows = maze.rows;
    state.cols = maze.cols;
    state.grid = maze.grid;
    state.start = maze.start;
    state.end = maze.end;
    updateSizeLabel();

    state.generating = true;

    const partialGrid = new Uint8Array(state.rows * state.cols);
    partialGrid.fill(1);
    partialGrid[state.start] = 0;

    state.gen = {
      carveOrder: maze.carveOrder,
      partialGrid,
      shown: 1,
      acc: 0,
      lastTs: null
    };

    setConsoleState('GENERATING');
    setStageState('running', 'BUILDING');
    els.activeBadge.textContent = 'DFS / BACKTRACKER';
    els.stageHint.textContent = '正在用 DFS 回溯挖掘迷宫…';
    updateIdlePanel();
    updateComparison();
    drawMain();
    syncControls();

    els.rafGen = requestAnimationFrame(tickGeneration);
  }

  function tickGeneration(now) {
    if (!state.generating || !state.gen) return;
    const g = state.gen;

    if (g.lastTs == null) g.lastTs = now;
    const dt = Math.min(120, now - g.lastTs);
    g.lastTs = now;
    g.acc += (dt * GEN_CPS) / 1000;

    const target = Math.min(g.carveOrder.length, Math.floor(g.acc));
    while (g.shown < target && g.shown < g.carveOrder.length) {
      g.partialGrid[g.carveOrder[g.shown]] = 0;
      g.shown += 1;
    }

    const pct = Math.round((g.shown / g.carveOrder.length) * 100);
    setProgress(pct);
    drawMain();

    if (g.shown >= g.carveOrder.length) {
      finishGeneration();
    } else {
      els.rafGen = requestAnimationFrame(tickGeneration);
    }
  }

  function finishGeneration() {
    state.generating = false;
    state.gen = null;
    if (els.rafGen) cancelAnimationFrame(els.rafGen);
    els.rafGen = null;

    resetProgress();
    setConsoleState('READY');
    setStageState('ready', 'READY');
    els.activeBadge.textContent = activeBadgeText();
    els.stageHint.textContent = '点击左侧算法卡片开始搜索';
    drawMain();
    syncControls();
  }

  /* ------------------------------------------------------------ 算法动画 */

  function scheduleMain(anim) {
    if (state.rafMain) cancelAnimationFrame(state.rafMain);
    state.rafMain = requestAnimationFrame((ts) => tickMain(anim, ts));
  }

  function tickMain(anim, now) {
    if (state.anim !== anim || !state.running || state.paused) return;

    if (anim.lastTs == null) anim.lastTs = now;
    const dt = Math.min(120, now - anim.lastTs);
    anim.lastTs = now;

    anim.units = Math.min(anim.totalUnits, anim.units + (cellsPerSecond() * dt) / 1000);
    const u = Math.floor(anim.units);

    anim.visits = Math.min(anim.result.order.length, u);
    anim.pathCount = anim.result.found
      ? Math.max(0, Math.min(anim.result.path.length, u - anim.result.order.length))
      : 0;

    drawMain();
    updateLiveResult(anim);
    updateProgress(anim);

    if (u >= anim.totalUnits) {
      finishMain(anim);
      return;
    }

    state.rafMain = requestAnimationFrame((ts) => tickMain(anim, ts));
  }

  function updateProgress(anim) {
    const total = anim.totalUnits || 1;
    const done = anim.visits + (anim.result.found ? anim.pathCount : 0);
    const pct = Math.round((done / total) * 100);
    setProgress(pct);
  }

  function startSearch(algo) {
    if (state.generating || state.editMode) return;

    stopMainAnimation();

    const result = Maze.solveMaze(algo, mazeData());
    state.selected = algo;
    state.current = result;
    state.results[algo] = result;

    setConsoleAlgo(algo);
    highlightAlgoCard();

    const anim = {
      token: 0,
      result,
      visits: 0,
      pathCount: 0,
      units: 0,
      lastTs: null,
      totalUnits: result.order.length + (result.found ? result.path.length : 0)
    };

    state.token += 1;
    anim.token = state.token;
    state.anim = anim;
    state.running = true;
    state.paused = false;

    updateResultStart(result);
    updateComparison();
    setConsoleState('SEARCHING');
    setStageState('running', 'SEARCHING');
    els.activeBadge.textContent = ALGOS[algo].name + ' / ' + ALGOS[algo].dsEn;
    els.stageHint.textContent = '正在扩展节点 · ' + ALGOS[algo].name;
    syncControls();

    scheduleMain(anim);
  }

  function finishMain(anim) {
    anim.visits = anim.result.order.length;
    anim.pathCount = anim.result.found ? anim.result.path.length : 0;

    state.anim = null;
    state.running = false;
    state.paused = false;
    state.rafMain = null;

    drawMain();
    updateResultFinish(anim.result);
    updateProgress(anim);
    setConsoleState(anim.result.found ? 'FOUND' : 'NO ROUTE');
    setStageState('done', anim.result.found ? 'FOUND' : 'NO ROUTE');
    els.stageHint.textContent = anim.result.found ? '搜索完成 · 已显示路径' : '搜索完成 · 未找到路径';
    updateComparison();
    syncControls();
  }

  function togglePause() {
    if (!state.running) return;

    if (state.paused) {
      state.paused = false;
      els.pauseOverlay.hidden = true;
      setConsoleState('SEARCHING');
      setStageState('running', 'SEARCHING');
      scheduleMain(state.anim);
    } else {
      state.paused = true;
      if (state.rafMain) cancelAnimationFrame(state.rafMain);
      state.rafMain = null;
      if (state.anim) state.anim.lastTs = null;
      setConsoleState('PAUSED');
      setStageState('paused', 'PAUSED');
      els.resultState.textContent = '已暂停';
      els.resultState.dataset.state = 'paused';
      els.resultCaption.textContent = '动画已暂停，点击继续或按空格键。';
    }

    syncControls();
  }

  function resetRun() {
    stopMainAnimation();
    clearResults();
    drawMain();
    updateIdlePanel();
    updateComparison();
    setConsoleState('READY');
    setStageState('ready', 'READY');
    els.activeBadge.textContent = activeBadgeText();
    els.stageHint.textContent = '点击左侧算法卡片开始搜索';
    resetProgress();
    syncControls();
  }

  /* ------------------------------------------------------------ 结果面板 */

  function updateIdlePanel() {
    const m = ALGOS[state.selected];
    els.currentAlgo.textContent = m.name;
    els.currentDesc.textContent = m.cn + ' · ' + m.dsCn;
    els.statVisited.textContent = '—';
    els.statPath.textContent = '—';
    els.statTime.textContent = '—';
    els.resultState.textContent = '等待运行';
    els.resultState.dataset.state = 'idle';
    els.resultCaption.textContent = '点击左侧的算法卡片，开始第一次搜索。';
  }

  function updateResultStart(result) {
    const m = ALGOS[result.algorithm];
    els.currentAlgo.textContent = m.name;
    els.currentDesc.textContent = m.cn + ' · ' + m.dsCn;
    els.statVisited.textContent = '0';
    els.statPath.textContent = '—';
    els.statTime.textContent = fmtTime(result.timeMs);
    els.resultState.textContent = '搜索中';
    els.resultState.dataset.state = 'running';
    els.resultCaption.textContent = m.startCaption;
  }

  function updateLiveResult(anim) {
    const r = anim.result;
    els.statVisited.textContent = String(anim.visits);
    els.statPath.textContent =
      anim.visits >= r.order.length && r.found ? String(r.pathLength) : '—';

    if (state.paused) {
      els.resultState.textContent = '已暂停';
      els.resultState.dataset.state = 'paused';
      els.resultCaption.textContent = '动画已暂停，点击继续或按空格键。';
    } else {
      els.resultState.textContent = '搜索中';
      els.resultState.dataset.state = 'running';
      els.resultCaption.textContent =
        anim.visits >= r.order.length && r.found
          ? '终点已被发现，正在回溯父节点，把路径画出来。'
          : ALGOS[r.algorithm].startCaption;
    }
  }

  function finishCaption(result) {
    if (!result.found) {
      return '目标不可达：起点与终点之间没有连通路径。可以重新生成或手动编辑迷宫。';
    }

    if (result.algorithm === 'bfs') {
      return '已访问 ' + result.visitedCount + ' 个节点；在无权网格中，首次到达终点即最短路径（' + result.pathLength + ' 步）。';
    }
    if (result.algorithm === 'astar') {
      return '已访问 ' + result.visitedCount + ' 个节点；曼哈顿距离启发式帮助优先队列更快地逼近终点（' + result.pathLength + ' 步）。';
    }

    const bfsResult = state.results.bfs;
    if (bfsResult && bfsResult.found) {
      if (result.pathLength > bfsResult.pathLength) {
        return 'DFS 找到的路径长 ' + result.pathLength + ' 步，比 BFS 的最短路径多 ' + (result.pathLength - bfsResult.pathLength) + ' 步——可达不等于最短。';
      }
      if (result.pathLength === bfsResult.pathLength) {
        return '这次 DFS 恰好找到了最短路径（' + result.pathLength + ' 步），但这只是运气，不是 DFS 的保证。';
      }
    }

    return 'DFS 找到一条 ' + result.pathLength + ' 步的路径；它只保证可达，不保证最短。';
  }

  function updateResultFinish(result) {
    const m = ALGOS[result.algorithm];
    els.currentAlgo.textContent = m.name;
    els.currentDesc.textContent = m.cn + ' · ' + m.dsCn;
    els.statVisited.textContent = String(result.visitedCount);
    els.statPath.textContent = result.found ? String(result.pathLength) : '—';
    els.statTime.textContent = fmtTime(result.timeMs);
    els.resultState.textContent = result.found ? '已到达终点' : '未找到路径';
    els.resultState.dataset.state = 'done';
    els.resultCaption.textContent = finishCaption(result);
  }

  /* ------------------------------------------------------------ 对比面板 */

  function updateComparison() {
    const res = state.results;
    const keys = ['bfs', 'dfs', 'astar'];
    const available = keys.filter((k) => res[k]);
    const maxVisits = available.length
      ? Math.max.apply(null, available.map((k) => res[k].visitedCount))
      : 1;
    const bestVisits = available.length
      ? Math.min.apply(null, available.map((k) => res[k].visitedCount))
      : Infinity;

    els.compareRows.forEach((row) => {
      const key = row.dataset.compare;
      const r = res[key];
      const bar = $('.compare-bar', row);
      const value = $('.compare-value', row);
      const path = $('.compare-path', row);

      if (r) {
        bar.style.width = ((r.visitedCount / maxVisits) * 100) + '%';
        value.textContent = String(r.visitedCount);
        path.textContent = '路径 ' + (r.found ? r.pathLength : '—') + ' 步';
        row.classList.toggle('is-best', r.visitedCount === bestVisits);
      } else {
        bar.style.width = '0%';
        value.textContent = '—';
        path.textContent = '路径 —';
        row.classList.remove('is-best');
      }
    });

    els.insightText.textContent = comparisonInsight();
  }

  function comparisonInsight() {
    const res = state.results;
    const have = ['bfs', 'dfs', 'astar'].filter((k) => res[k]);
    if (have.length < 2) return '运行多种算法后，这里会给出对比结论。';

    const sorted = have.slice().sort((a, b) => res[a].visitedCount - res[b].visitedCount);
    const best = sorted[0];

    let text;
    if (best === 'astar' && res.bfs) {
      const diff = res.bfs.visitedCount - res.astar.visitedCount;
      const pct = Math.round((diff / Math.max(1, res.bfs.visitedCount)) * 100);
      text = 'A* 只访问了 ' + res.astar.visitedCount + ' 个节点，比 BFS 少 ' + diff + ' 格（约 ' + pct + '%）。启发式让搜索有了方向感。';
    } else if (best === 'bfs' && res.astar) {
      text = '这次 BFS 访问节点最少（' + res.bfs.visitedCount + ' 格）。不同迷宫下，BFS 和 A* 各有所长。';
    } else {
      text = ALGOS[best].name + ' 访问节点最少（' + res[best].visitedCount + ' 格）。';
    }

    if (res.dfs && res.bfs && res.dfs.found && res.bfs.found && res.dfs.pathLength > res.bfs.pathLength) {
      text += ' 另外，DFS 的路径比最短路径长 ' + (res.dfs.pathLength - res.bfs.pathLength) + ' 步。';
    }

    return text;
  }

  /* ------------------------------------------------------------ 同场竞速 */

  function openRace() {
    if (state.generating || state.editMode) return;

    stopMainAnimation();
    const savedCurrent = state.current;
    state.current = null;
    drawMain();
    updateIdlePanel();
    resetProgress();

    const data = mazeData();
    const records = {
      bfs: Maze.solveMaze('bfs', data),
      dfs: Maze.solveMaze('dfs', data),
      astar: Maze.solveMaze('astar', data)
    };
    ['bfs', 'dfs', 'astar'].forEach((k) => {
      state.results[k] = records[k];
    });
    updateComparison();

    state.race.records = records;
    state.race.savedCurrent = savedCurrent;
    state.race.open = true;
    state.race.finished = 0;
    state.race.order = [];
    state.race.token += 1;

    els.raceSizeLabel.textContent = state.rows + ' × ' + state.cols;
    els.raceModal.hidden = false;
    document.body.classList.add('modal-open');
    $$('#siteHeader, #mainContent, #about').forEach((el) => {
      el.inert = true;
    });

    state.lastFocused = document.activeElement;

    requestAnimationFrame(() => {
      if (!state.race.open) return;
      startRace();
      els.raceCloseBtn.focus();
    });
  }

  function buildRaceCards() {
    els.raceCards.forEach((card) => {
      const key = card.dataset.race;
      const r = state.race.records[key];
      card.classList.remove('is-done');
      $('.race-state', card).textContent = 'SEARCHING';
      $('.race-nodes', card).textContent = '0';
      $('.race-path', card).textContent = '—';
      $('.race-time', card).textContent = fmtTime(r.timeMs);
    });
  }

  function startRace() {
    const race = state.race;
    buildRaceCards();
    race.anims = {};
    race.finished = 0;
    race.order = [];
    race.token += 1;
    els.raceVerdict.textContent = '准备出发…';

    els.raceCards.forEach((card) => {
      const key = card.dataset.race;
      const r = race.records[key];
      const anim = {
        key,
        result: r,
        visits: 0,
        pathCount: 0,
        units: 0,
        lastTs: null,
        totalUnits: r.order.length + (r.found ? r.path.length : 0),
        done: false
      };
      race.anims[key] = anim;
      drawRaceCard(card, key, anim);
    });

    race.raf = requestAnimationFrame(tickRace);
  }

  function tickRace(now) {
    const race = state.race;
    if (!race.open) return;

    const keys = ['bfs', 'dfs', 'astar'];
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const anim = race.anims[key];
      if (!anim || anim.done) continue;

      if (anim.lastTs == null) anim.lastTs = now;
      const dt = Math.min(120, now - anim.lastTs);
      anim.lastTs = now;

      anim.units = Math.min(anim.totalUnits, anim.units + (cellsPerSecond() * dt) / 1000);
      const u = Math.floor(anim.units);
      anim.visits = Math.min(anim.result.order.length, u);
      anim.pathCount = anim.result.found
        ? Math.max(0, Math.min(anim.result.path.length, u - anim.result.order.length))
        : 0;

      const card = els.raceCards.find((c) => c.dataset.race === key);
      drawRaceCard(card, key, anim);
      $('.race-nodes', card).textContent = String(anim.visits);

      if (anim.visits >= anim.result.order.length && anim.result.found) {
        $('.race-path', card).textContent = String(anim.result.pathLength);
      }

      if (u >= anim.totalUnits) {
        anim.done = true;
        anim.visits = anim.result.order.length;
        anim.pathCount = anim.result.found ? anim.result.path.length : 0;
        race.finished += 1;
        race.order.push(key);
        card.classList.add('is-done');
        $('.race-state', card).textContent = anim.result.found ? 'FOUND' : 'NO ROUTE';
        $('.race-nodes', card).textContent = String(anim.result.visitedCount);
        $('.race-path', card).textContent = anim.result.found ? String(anim.result.pathLength) : '—';
        drawRaceCard(card, key, anim);
      }
    }

    if (race.finished >= 3) {
      race.raf = null;
      els.raceVerdict.textContent = raceVerdictText();
    } else {
      race.raf = requestAnimationFrame(tickRace);
    }
  }

  function drawRaceCard(card, key, anim) {
    const canvas = $('.race-canvas', card);
    drawBoard(canvas, {
      rows: state.rows,
      cols: state.cols,
      grid: state.grid,
      start: state.start,
      end: state.end,
      order: anim.result.order,
      visits: anim.visits,
      path: anim.result.path,
      pathCount: anim.pathCount,
      showPath: anim.visits >= anim.result.order.length && anim.result.found,
      current:
        anim.visits > 0
          ? anim.result.order[Math.min(anim.visits, anim.result.order.length) - 1]
          : -1,
      hover: -1,
      accentRgb: ALGOS[key].rgb
    });
  }

  function raceVerdictText() {
    const r = state.race.records;
    const order = state.race.order;

    if (!r.bfs.found && !r.dfs.found && !r.astar.found) {
      return '起点和终点不连通，三种算法都搜索完了可达区域，没有发现路径。';
    }

    const winner = order[0];
    let text = ALGOS[winner].name + ' 率先完成搜索，只访问了 ' + r[winner].visitedCount + ' 个节点；';
    text += 'BFS ' + r.bfs.visitedCount + ' 个，DFS ' + r.dfs.visitedCount + ' 个，A* ' + r.astar.visitedCount + ' 个。';

    if (r.dfs.found && r.bfs.found && r.dfs.pathLength > r.bfs.pathLength) {
      text += ' DFS 的路径比最短路径长 ' + (r.dfs.pathLength - r.bfs.pathLength) + ' 步。';
    }

    return text;
  }

  function closeRace() {
    if (!state.race.open) return;

    state.race.open = false;
    if (state.race.raf) cancelAnimationFrame(state.race.raf);
    state.race.raf = null;

    els.raceModal.hidden = true;
    document.body.classList.remove('modal-open');
    $$('#siteHeader, #mainContent, #about').forEach((el) => {
      el.inert = false;
    });

    const saved = state.race.savedCurrent;
    if (saved) {
      state.current = saved;
      state.selected = saved.algorithm;
      setConsoleAlgo(saved.algorithm);
      highlightAlgoCard();
      updateResultFinish(saved);
      updateComparison();
      drawMain();
      setConsoleState(saved.found ? 'FOUND' : 'NO ROUTE');
      setStageState('done', saved.found ? 'FOUND' : 'NO ROUTE');
      els.activeBadge.textContent = ALGOS[saved.algorithm].name + ' / ' + ALGOS[saved.algorithm].dsEn;
      els.stageHint.textContent = saved.found ? '搜索完成 · 已显示路径' : '搜索完成 · 未找到路径';
      setProgress(100);
    } else {
      state.current = null;
      updateIdlePanel();
      drawMain();
      setConsoleState('READY');
      setStageState('ready', 'READY');
      els.activeBadge.textContent = activeBadgeText();
      els.stageHint.textContent = '点击左侧算法卡片开始搜索';
      resetProgress();
    }

    state.race.savedCurrent = null;
    syncControls();

    if (state.lastFocused && state.lastFocused.focus) {
      state.lastFocused.focus();
    }
  }

  /* ------------------------------------------------------------ 手动编辑 */

  function enterEditMode() {
    if (state.generating) return;

    stopMainAnimation();
    clearResults();

    state.editMode = true;
    state.tool = 'wall';
    state.painting = false;
    state.lastPaint = -1;
    state.hover = -1;

    setActiveTool('wall');
    drawMain();
    updateIdlePanel();
    updateComparison();
    setConsoleState('EDIT MODE');
    setStageState('ready', 'EDITING');
    els.activeBadge.textContent = 'EDIT / DRAW';
    els.stageHint.textContent = '编辑模式 · 拖动绘制墙体';
    syncControls();
  }

  function exitEditMode() {
    state.editMode = false;
    state.painting = false;
    state.lastPaint = -1;
    state.hover = -1;

    drawMain();
    setConsoleState('READY');
    setStageState('ready', 'READY');
    els.activeBadge.textContent = activeBadgeText();
    els.stageHint.textContent = '点击左侧算法卡片开始搜索';
    resetProgress();
    syncControls();
  }

  function toggleEdit() {
    if (state.editMode) {
      exitEditMode();
    } else {
      enterEditMode();
    }
  }

  function setActiveTool(tool) {
    state.tool = tool;
    els.toolButtons.forEach((btn) => {
      const active = btn.dataset.tool === tool;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    els.canvasShell.dataset.tool = tool;
  }

  function isInterior(idx) {
    const r = Math.floor(idx / state.cols);
    const c = idx % state.cols;
    return r > 0 && r < state.rows - 1 && c > 0 && c < state.cols - 1;
  }

  function setEndpoint(kind, idx) {
    if (idx < 0 || !isInterior(idx)) return;

    const oldStart = state.start;
    const oldEnd = state.end;

    if (kind === 'start') {
      if (idx === oldEnd) {
        state.start = oldEnd;
        state.end = oldStart;
      } else {
        state.start = idx;
      }
    } else {
      if (idx === oldStart) {
        state.end = oldStart;
        state.start = oldEnd;
      } else {
        state.end = idx;
      }
    }

    state.grid[state.start] = 0;
    state.grid[state.end] = 0;
  }

  function applyTool(idx) {
    if (idx < 0 || !isInterior(idx)) return;

    if (state.tool === 'wall') {
      if (idx !== state.start && idx !== state.end) state.grid[idx] = 1;
    } else if (state.tool === 'erase') {
      if (idx !== state.start && idx !== state.end) state.grid[idx] = 0;
    } else if (state.tool === 'start') {
      setEndpoint('start', idx);
    } else if (state.tool === 'end') {
      setEndpoint('end', idx);
    }
  }

  function clearInteriorWalls() {
    for (let r = 1; r < state.rows - 1; r += 1) {
      for (let c = 1; c < state.cols - 1; c += 1) {
        state.grid[r * state.cols + c] = 0;
      }
    }
    state.grid[state.start] = 0;
    state.grid[state.end] = 0;
    drawMain();
  }

  function cellFromEvent(e) {
    const rect = els.canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return -1;

    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    if (x < 0 || x >= 1 || y < 0 || y >= 1) return -1;

    const c = Math.floor(x * state.cols);
    const r = Math.floor(y * state.rows);
    return r * state.cols + c;
  }

  function lineBetween(a, b, fn) {
    const cols = state.cols;
    let r0 = Math.floor(a / cols);
    let c0 = a % cols;
    const r1 = Math.floor(b / cols);
    const c1 = b % cols;

    const dr = Math.abs(r1 - r0);
    const dc = Math.abs(c1 - c0);
    const sr = r0 < r1 ? 1 : -1;
    const sc = c0 < c1 ? 1 : -1;
    let err = dr - dc;

    while (true) {
      fn(r0 * cols + c0);
      if (r0 === r1 && c0 === c1) break;
      const e2 = 2 * err;
      if (e2 > -dc) {
        err -= dc;
        r0 += sr;
      }
      if (e2 < dr) {
        err += dr;
        c0 += sc;
      }
    }
  }

  function trapRaceFocus(e) {
    const focusables = $$('button, [href], input, [tabindex]:not([tabindex="-1"])', els.raceDialog);
    const list = focusables.filter((el) => !el.disabled && el.offsetParent !== null);
    if (!list.length) return;

    const first = list[0];
    const last = list[list.length - 1];

    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------ 控件同步 */

  function syncControls() {
    const lock = state.generating;
    const edit = state.editMode;

    els.algoButtons.forEach((b) => {
      b.disabled = lock || edit;
    });
    els.raceBtn.disabled = lock || edit;
    els.heroRaceBtn.disabled = lock || edit;
    els.generateBtn.disabled = lock || edit;
    els.editBtn.disabled = lock;
    els.sizeButtons.forEach((b) => {
      b.disabled = lock || edit;
      b.classList.toggle('is-active', Number(b.dataset.size) === state.size);
    });

    els.pauseBtn.disabled = !state.running;
    els.pauseBtnLabel.textContent = state.paused ? '继续' : '暂停';
    els.pauseOverlay.hidden = !(state.running && state.paused);

    els.resetBtn.disabled = lock || edit;
    els.editBar.hidden = !edit;
    els.editTip.hidden = !edit;
    els.editBtn.classList.toggle('is-active', edit);
    els.editBtnLabel.textContent = edit ? '完成编辑' : '手动编辑';
    els.canvasShell.classList.toggle('is-editing', edit);
    els.canvasShell.dataset.tool = state.tool;
  }

  /* ------------------------------------------------------------ 事件绑定 */

  function bindEvents() {
    els.generateBtn.addEventListener('click', generateNewMaze);
    els.editBtn.addEventListener('click', toggleEdit);
    els.applyEditBtn.addEventListener('click', exitEditMode);

    els.sizeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const size = Number(btn.dataset.size);
        if (size !== state.size) {
          state.size = size;
          generateNewMaze();
        }
      });
    });

    els.algoButtons.forEach((btn) => {
      btn.addEventListener('click', () => startSearch(btn.dataset.algo));
    });

    els.pauseBtn.addEventListener('click', togglePause);
    els.resumeBtn.addEventListener('click', togglePause);
    els.pauseOverlay.addEventListener('click', (e) => {
      if (e.target === els.pauseOverlay) togglePause();
    });

    els.resetBtn.addEventListener('click', resetRun);
    els.raceBtn.addEventListener('click', openRace);
    els.heroRaceBtn.addEventListener('click', openRace);
    els.raceCloseBtn.addEventListener('click', closeRace);
    els.raceReplayBtn.addEventListener('click', startRace);
    els.raceModal.addEventListener('mousedown', (e) => {
      if (e.target === els.raceModal) closeRace();
    });

    els.speed.addEventListener('input', () => {
      state.speed = Number(els.speed.value);
      updateSpeedUi();
    });

    els.toolButtons.forEach((btn) => {
      btn.addEventListener('click', () => setActiveTool(btn.dataset.tool));
    });

    els.clearWallsBtn.addEventListener('click', clearInteriorWalls);

    // 画布指针事件（编辑模式）
    els.canvas.addEventListener('pointerdown', (e) => {
      if (!state.editMode) return;
      e.preventDefault();
      const idx = cellFromEvent(e);

      if (state.tool === 'start' || state.tool === 'end') {
        setEndpoint(state.tool, idx);
        drawMain();
        return;
      }

      state.painting = true;
      state.lastPaint = idx;
      if (els.canvas.setPointerCapture) {
        try {
          els.canvas.setPointerCapture(e.pointerId);
        } catch (err) {
          /* 某些合成事件没有活动的 pointerId，忽略即可 */
        }
      }
      applyTool(idx);
      drawMain();
    });

    els.canvas.addEventListener('pointermove', (e) => {
      const idx = cellFromEvent(e);

      if (state.editMode && state.painting && idx >= 0) {
        if (state.lastPaint >= 0 && idx !== state.lastPaint) {
          lineBetween(state.lastPaint, idx, applyTool);
          state.lastPaint = idx;
        }
      }

      if (state.editMode) {
        state.hover = idx;
        drawMain();
      }
    });

    const endPaint = (e) => {
      if (!state.editMode) return;
      state.painting = false;
      state.lastPaint = -1;
      if (els.canvas.hasPointerCapture && els.canvas.hasPointerCapture(e.pointerId)) {
        els.canvas.releasePointerCapture(e.pointerId);
      }
      drawMain();
    };

    els.canvas.addEventListener('pointerup', endPaint);
    els.canvas.addEventListener('pointercancel', endPaint);
    els.canvas.addEventListener('pointerleave', () => {
      if (!state.editMode || state.painting) return;
      state.hover = -1;
      drawMain();
    });

    document.addEventListener('keydown', (e) => {
      if (state.race.open) {
        if (e.key === 'Escape') closeRace();
        else if (e.key === 'Tab') trapRaceFocus(e);
        return;
      }

      if (e.key === 'Escape' && state.editMode) {
        exitEditMode();
        return;
      }

      if (e.key === ' ' || e.code === 'Space') {
        const tag = (e.target.tagName || '').toLowerCase();
        if (tag === 'button' || tag === 'input' || tag === 'a' || tag === 'select' || tag === 'textarea') return;
        if (state.running) {
          e.preventDefault();
          togglePause();
        }
      }
    });

    let resizeRaf = null;
    window.addEventListener('resize', () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        drawMain();
        if (state.race.open && state.race.anims) {
          els.raceCards.forEach((card) => {
            const key = card.dataset.race;
            const anim = state.race.anims[key];
            if (anim) drawRaceCard(card, key, anim);
          });
        }
      });
    });
  }

  /* ------------------------------------------------------------ 初始化 */

  function init() {
    updateSpeedUi();
    highlightAlgoCard();
    setConsoleAlgo('bfs');
    updateIdlePanel();
    updateComparison();
    bindEvents();
    generateNewMaze();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
