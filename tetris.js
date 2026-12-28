(() => {
  'use strict';

  const COLS = 10;
  const ROWS = 20;
  const BLOCK_SIZE = 30;
  const PREVIEW_SIZE = 24;
  const HIGH_SCORE_KEY = 'tetris_js_high_score';

  const LINE_POINTS = [0, 100, 300, 500, 800];

  const SHAPES = {
    I: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    J: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    L: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0],
    ],
    O: [
      [1, 1],
      [1, 1],
    ],
    S: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0],
    ],
    T: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    Z: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0],
    ],
  };

  const COLORS = {
    I: '#22d3ee',
    J: '#3b82f6',
    L: '#f97316',
    O: '#eab308',
    S: '#22c55e',
    T: '#a855f7',
    Z: '#ef4444',
  };

  const PIECE_TYPES = Object.keys(SHAPES);

  const boardCanvas = document.getElementById('board');
  const boardCtx = boardCanvas.getContext('2d');
  const nextCanvas = document.getElementById('next');
  const nextCtx = nextCanvas.getContext('2d');

  const scoreEl = document.getElementById('score');
  const linesEl = document.getElementById('lines');
  const levelEl = document.getElementById('level');
  const highScoreEl = document.getElementById('high-score');

  const startBtn = document.getElementById('start-btn');
  const pauseBtn = document.getElementById('pause-btn');
  const overlayEl = document.getElementById('overlay');
  const overlayTitleEl = document.getElementById('overlay-title');
  const overlaySubtitleEl = document.getElementById('overlay-subtitle');
  const overlayBtn = document.getElementById('overlay-btn');

  const STATE = {
    IDLE: 'idle',
    PLAYING: 'playing',
    PAUSED: 'paused',
    GAME_OVER: 'game_over',
  };

  const game = {
    state: STATE.IDLE,
    board: createEmptyBoard(),
    bag: [],
    current: null,
    next: null,
    score: 0,
    lines: 0,
    level: 1,
    highScore: loadHighScore(),
    dropCounter: 0,
    lastTime: 0,
    rafId: null,
  };

  function createEmptyBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function loadHighScore() {
    try {
      const saved = Number(localStorage.getItem(HIGH_SCORE_KEY));
      return Number.isFinite(saved) && saved > 0 ? saved : 0;
    } catch {
      return 0;
    }
  }

  function saveHighScore(value) {
    try {
      localStorage.setItem(HIGH_SCORE_KEY, String(value));
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }

  function cloneMatrix(matrix) {
    return matrix.map((row) => [...row]);
  }

  function refillBag() {
    const bag = [...PIECE_TYPES];
    for (let i = bag.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    game.bag.push(...bag);
  }

  function createPiece(type) {
    const matrix = cloneMatrix(SHAPES[type]);
    return {
      type,
      matrix,
      color: COLORS[type],
      x: Math.floor((COLS - matrix[0].length) / 2),
      y: type === 'I' ? -1 : 0,
    };
  }

  function pullNextPiece() {
    if (game.bag.length === 0) {
      refillBag();
    }
    return createPiece(game.bag.pop());
  }

  function getDropInterval(level) {
    return Math.max(100, 1000 - (level - 1) * 85);
  }

  function collides(matrix, offsetX, offsetY) {
    for (let y = 0; y < matrix.length; y += 1) {
      for (let x = 0; x < matrix[y].length; x += 1) {
        if (!matrix[y][x]) continue;
        const boardX = offsetX + x;
        const boardY = offsetY + y;

        if (boardX < 0 || boardX >= COLS || boardY >= ROWS) {
          return true;
        }
        if (boardY >= 0 && game.board[boardY][boardX] !== null) {
          return true;
        }
      }
    }
    return false;
  }

  function rotateMatrix(matrix, dir) {
    const size = matrix.length;
    const rotated = Array.from({ length: size }, () => Array(size).fill(0));
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (dir > 0) {
          rotated[x][size - 1 - y] = matrix[y][x];
        } else {
          rotated[size - 1 - x][y] = matrix[y][x];
        }
      }
    }
    return rotated;
  }

  function movePiece(dx, dy) {
    if (game.state !== STATE.PLAYING || !game.current) return false;
    const nextX = game.current.x + dx;
    const nextY = game.current.y + dy;
    if (collides(game.current.matrix, nextX, nextY)) {
      return false;
    }
    game.current.x = nextX;
    game.current.y = nextY;
    return true;
  }

  function rotatePiece(dir) {
    if (game.state !== STATE.PLAYING || !game.current) return;
    if (game.current.type === 'O') return;

    const rotated = rotateMatrix(game.current.matrix, dir);
    const kicks = [0, -1, 1, -2, 2];

    for (const kick of kicks) {
      if (!collides(rotated, game.current.x + kick, game.current.y)) {
        game.current.matrix = rotated;
        game.current.x += kick;
        return;
      }
    }
  }

  function lockPiece() {
    const { matrix, x: ox, y: oy, color } = game.current;
    let toppedOut = false;

    for (let y = 0; y < matrix.length; y += 1) {
      for (let x = 0; x < matrix[y].length; x += 1) {
        if (!matrix[y][x]) continue;
        const boardY = oy + y;
        const boardX = ox + x;
        if (boardY < 0) {
          toppedOut = true;
        } else {
          game.board[boardY][boardX] = color;
        }
      }
    }

    if (toppedOut) {
      endGame();
      return;
    }

    clearCompletedLines();
    spawnNextPiece();
  }

  function clearCompletedLines() {
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y -= 1) {
      if (game.board[y].every((cell) => cell !== null)) {
        game.board.splice(y, 1);
        game.board.unshift(Array(COLS).fill(null));
        cleared += 1;
        y += 1;
      }
    }

    if (cleared > 0) {
      game.lines += cleared;
      game.score += (LINE_POINTS[cleared] || 800) * game.level;
      game.level = Math.floor(game.lines / 10) + 1;
      updateScoreboard();
    }
  }

  function spawnNextPiece() {
    game.current = game.next || pullNextPiece();
    game.next = pullNextPiece();
    game.dropCounter = 0;
    drawNextPiece();

    if (collides(game.current.matrix, game.current.x, game.current.y)) {
      endGame();
    }
  }

  function softDrop() {
    if (game.state !== STATE.PLAYING) return;
    if (movePiece(0, 1)) {
      game.score += 1;
      game.dropCounter = 0;
      updateScoreboard();
    } else {
      lockPiece();
      game.dropCounter = 0;
    }
  }

  function hardDrop() {
    if (game.state !== STATE.PLAYING || !game.current) return;
    let distance = 0;
    while (movePiece(0, 1)) {
      distance += 1;
    }
    game.score += distance * 2;
    updateScoreboard();
    lockPiece();
    game.dropCounter = 0;
  }

  function getGhostY() {
    let ghostY = game.current.y;
    while (!collides(game.current.matrix, game.current.x, ghostY + 1)) {
      ghostY += 1;
    }
    return ghostY;
  }

  function drawBlock(ctx, x, y, size, color, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 1, size - 2, size - 2);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(x + 1, y + 1, size - 2, 4);
    ctx.fillRect(x + 1, y + 1, 4, size - 2);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.fillRect(x + 1, y + size - 5, size - 2, 4);
    ctx.restore();
  }

  function drawGrid() {
    boardCtx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    boardCtx.lineWidth = 1;
    for (let x = 1; x < COLS; x += 1) {
      boardCtx.beginPath();
      boardCtx.moveTo(x * BLOCK_SIZE, 0);
      boardCtx.lineTo(x * BLOCK_SIZE, ROWS * BLOCK_SIZE);
      boardCtx.stroke();
    }
    for (let y = 1; y < ROWS; y += 1) {
      boardCtx.beginPath();
      boardCtx.moveTo(0, y * BLOCK_SIZE);
      boardCtx.lineTo(COLS * BLOCK_SIZE, y * BLOCK_SIZE);
      boardCtx.stroke();
    }
  }

  function drawBoard() {
    boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
    drawGrid();

    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const cellColor = game.board[y][x];
        if (cellColor) {
          drawBlock(boardCtx, x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, cellColor);
        }
      }
    }

    if (game.current && game.state !== STATE.IDLE) {
      const ghostY = getGhostY();
      const { matrix, x: ox, y: oy, color } = game.current;

      for (let y = 0; y < matrix.length; y += 1) {
        for (let x = 0; x < matrix[y].length; x += 1) {
          if (!matrix[y][x]) continue;
          if (ghostY + y >= 0) {
            drawBlock(
              boardCtx,
              (ox + x) * BLOCK_SIZE,
              (ghostY + y) * BLOCK_SIZE,
              BLOCK_SIZE,
              color,
              0.22
            );
          }
          if (oy + y >= 0) {
            drawBlock(
              boardCtx,
              (ox + x) * BLOCK_SIZE,
              (oy + y) * BLOCK_SIZE,
              BLOCK_SIZE,
              color
            );
          }
        }
      }
    }
  }

  function drawNextPiece() {
    nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    if (!game.next) return;

    const { matrix, color } = game.next;
    let minX = matrix[0].length;
    let maxX = -1;
    let minY = matrix.length;
    let maxY = -1;

    for (let y = 0; y < matrix.length; y += 1) {
      for (let x = 0; x < matrix[y].length; x += 1) {
        if (!matrix[y][x]) continue;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }

    const pieceWidth = (maxX - minX + 1) * PREVIEW_SIZE;
    const pieceHeight = (maxY - minY + 1) * PREVIEW_SIZE;
    const startX = (nextCanvas.width - pieceWidth) / 2 - minX * PREVIEW_SIZE;
    const startY = (nextCanvas.height - pieceHeight) / 2 - minY * PREVIEW_SIZE;

    for (let y = 0; y < matrix.length; y += 1) {
      for (let x = 0; x < matrix[y].length; x += 1) {
        if (!matrix[y][x]) continue;
        drawBlock(
          nextCtx,
          startX + x * PREVIEW_SIZE,
          startY + y * PREVIEW_SIZE,
          PREVIEW_SIZE,
          color
        );
      }
    }
  }

  function updateScoreboard() {
    if (game.score > game.highScore) {
      game.highScore = game.score;
      saveHighScore(game.highScore);
    }
    scoreEl.textContent = String(game.score);
    linesEl.textContent = String(game.lines);
    levelEl.textContent = String(game.level);
    highScoreEl.textContent = String(game.highScore);
  }

  function showOverlay(title, subtitle, buttonText) {
    overlayTitleEl.textContent = title;
    overlaySubtitleEl.textContent = subtitle;
    overlayBtn.textContent = buttonText;
    overlayEl.classList.remove('hidden');
  }

  function hideOverlay() {
    overlayEl.classList.add('hidden');
  }

  function startGame() {
    game.board = createEmptyBoard();
    game.bag = [];
    game.score = 0;
    game.lines = 0;
    game.level = 1;
    game.dropCounter = 0;
    game.lastTime = performance.now();
    game.next = pullNextPiece();
    game.state = STATE.PLAYING;

    spawnNextPiece();
    updateScoreboard();
    hideOverlay();
    pauseBtn.disabled = false;
    pauseBtn.textContent = 'Pause';
    drawBoard();

    if (game.rafId === null) {
      game.rafId = requestAnimationFrame(loop);
    }
  }

  function togglePause() {
    if (game.state === STATE.PLAYING) {
      game.state = STATE.PAUSED;
      pauseBtn.textContent = 'Resume';
      showOverlay('PAUSED', 'Press P or click Resume to continue', 'Resume');
    } else if (game.state === STATE.PAUSED) {
      game.state = STATE.PLAYING;
      game.lastTime = performance.now();
      pauseBtn.textContent = 'Pause';
      hideOverlay();
    }
  }

  function endGame() {
    game.state = STATE.GAME_OVER;
    pauseBtn.disabled = true;
    pauseBtn.textContent = 'Pause';
    showOverlay('GAME OVER', `Final Score: ${game.score}`, 'Play Again');
  }

  function loop(now) {
    const delta = now - game.lastTime;
    game.lastTime = now;

    if (game.state === STATE.PLAYING) {
      game.dropCounter += delta;
      if (game.dropCounter >= getDropInterval(game.level)) {
        if (!movePiece(0, 1)) {
          lockPiece();
        }
        game.dropCounter = 0;
      }
    }

    drawBoard();
    game.rafId = requestAnimationFrame(loop);
  }

  function handleAction(action) {
    switch (action) {
      case 'left':
        movePiece(-1, 0);
        break;
      case 'right':
        movePiece(1, 0);
        break;
      case 'down':
        softDrop();
        break;
      case 'hardDrop':
        hardDrop();
        break;
      case 'rotateCW':
        rotatePiece(1);
        break;
      case 'rotateCCW':
        rotatePiece(-1);
        break;
      default:
        break;
    }
    drawBoard();
  }

  document.addEventListener('keydown', (event) => {
    const handledKeys = [
      'ArrowLeft',
      'ArrowRight',
      'ArrowDown',
      'ArrowUp',
      'Space',
      ' ',
    ];
    if (handledKeys.includes(event.key) || handledKeys.includes(event.code)) {
      event.preventDefault();
    }

    if (event.code === 'KeyP' || event.key === 'Escape') {
      if (game.state === STATE.PLAYING || game.state === STATE.PAUSED) {
        togglePause();
      }
      return;
    }

    if (game.state === STATE.IDLE || game.state === STATE.GAME_OVER) {
      if (event.code === 'Space' || event.key === 'Enter') {
        startGame();
      }
      return;
    }

    if (game.state !== STATE.PLAYING) return;

    switch (event.code) {
      case 'ArrowLeft':
      case 'KeyA':
        handleAction('left');
        break;
      case 'ArrowRight':
      case 'KeyD':
        handleAction('right');
        break;
      case 'ArrowDown':
      case 'KeyS':
        handleAction('down');
        break;
      case 'Space':
        handleAction('hardDrop');
        break;
      case 'ArrowUp':
      case 'KeyW':
      case 'KeyX':
        handleAction('rotateCW');
        break;
      case 'KeyZ':
        handleAction('rotateCCW');
        break;
      default:
        break;
    }
  });

  startBtn.addEventListener('click', () => {
    startBtn.blur();
    startGame();
  });
  pauseBtn.addEventListener('click', () => {
    pauseBtn.blur();
    togglePause();
  });
  overlayBtn.addEventListener('click', () => {
    overlayBtn.blur();
    if (game.state === STATE.PAUSED) {
      togglePause();
    } else {
      startGame();
    }
  });

  document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
      button.blur();
      handleAction(button.dataset.action);
    });
  });

  updateScoreboard();
  drawBoard();
  drawNextPiece();
})();
