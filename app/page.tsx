'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

// ---- 类型 ----
type GameState = 'menu' | 'playing' | 'gameover';
type GameMode = 'ai' | 'pvp';
type Difficulty = 'easy' | 'normal' | 'hard';

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface Paddle {
  y: number;
}

interface GameData {
  ball: Ball;
  left: Paddle;
  right: Paddle;
  scoreL: number;
  scoreR: number;
  keys: Set<string>;
  mouseY: number;
  mode: GameMode;
  difficulty: Difficulty;
  animId: number;
  running: boolean;
}

// ---- 常量 ----
const CW = 800;
const CH = 500;
const PW = 12;
const PH = 80;
const BS = 12;
const PS = 6;
const WIN = 11;
const BASE_SPEED = 5;
const MAX_SPEED = 12;
const LEFT_X = 20;
const RIGHT_X = CW - 20 - PW;

type AI = { speed: number; error: number };
const AI_CFG: Record<Difficulty, AI> = {
  easy: { speed: 3, error: 40 },
  normal: { speed: 5, error: 15 },
  hard: { speed: 7.5, error: 4 },
};

const DIFF_LABELS: Record<Difficulty, string> = {
  easy: '简单',
  normal: '普通',
  hard: '困难',
};

// ---- 工具函数 ----
function createBall(): Ball {
  const angle = (Math.random() * 1.0 - 0.5); // -0.5 ~ 0.5 rad
  const dir = Math.random() > 0.5 ? 1 : -1;
  return {
    x: CW / 2,
    y: CH / 2,
    vx: Math.cos(angle) * BASE_SPEED * dir,
    vy: Math.sin(angle) * BASE_SPEED,
  };
}

function createGameData(mode: GameMode = 'ai', difficulty: Difficulty = 'normal'): GameData {
  return {
    ball: createBall(),
    left: { y: CH / 2 - PH / 2 },
    right: { y: CH / 2 - PH / 2 },
    scoreL: 0,
    scoreR: 0,
    keys: new Set(),
    mouseY: CH / 2,
    mode,
    difficulty,
    animId: 0,
    running: false,
  };
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

// ---- 主组件 ----
export default function Home() {
  const [gameState, setGameState] = useState<GameState>('menu');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<GameData>(createGameData());

  // ---------- 游戏逻辑 (纯函数, 只操作 GameData, 不依赖 React state) ----------

  function update(g: GameData) {
    // --- 球拍移动 ---
    // 左侧: 人机用鼠标(优先) + W/S; 双人用 W/S
    if (g.mode === 'ai') {
      if (g.keys.has('w')) g.left.y = Math.max(0, g.left.y - PS);
      if (g.keys.has('s')) g.left.y = Math.min(CH - PH, g.left.y + PS);
      g.left.y = clamp(g.mouseY - PH / 2, 0, CH - PH);
    } else {
      if (g.keys.has('w')) g.left.y = Math.max(0, g.left.y - PS);
      if (g.keys.has('s')) g.left.y = Math.min(CH - PH, g.left.y + PS);
    }

    // 右侧: 双人用 ↑↓, 人机用 AI
    if (g.mode === 'pvp') {
      if (g.keys.has('ArrowUp')) g.right.y = Math.max(0, g.right.y - PS);
      if (g.keys.has('ArrowDown')) g.right.y = Math.min(CH - PH, g.right.y + PS);
    } else {
      const cfg = AI_CFG[g.difficulty];
      const noise = (Math.random() - 0.5) * cfg.error * 2;
      const targetY = g.ball.y - PH / 2 + noise;
      const diff = targetY - g.right.y;
      if (Math.abs(diff) < cfg.speed) {
        g.right.y = targetY;
      } else {
        g.right.y += Math.sign(diff) * cfg.speed;
      }
      g.right.y = clamp(g.right.y, 0, CH - PH);
    }

    // --- 移动球 ---
    g.ball.x += g.ball.vx;
    g.ball.y += g.ball.vy;

    // --- 上下反弹 ---
    if (g.ball.y - BS / 2 <= 0) {
      g.ball.y = BS / 2;
      g.ball.vy = Math.abs(g.ball.vy);
    }
    if (g.ball.y + BS / 2 >= CH) {
      g.ball.y = CH - BS / 2;
      g.ball.vy = -Math.abs(g.ball.vy);
    }

    // --- 得分 & 胜负 ---
    const scored = (side: 'L' | 'R') => {
      if (side === 'R') g.scoreR++;
      else g.scoreL++;
      g.ball = createBall();
      // 检查胜负
      if (
        (g.scoreL >= WIN && g.scoreL - g.scoreR >= 2) ||
        (g.scoreR >= WIN && g.scoreR - g.scoreL >= 2)
      ) {
        g.running = false;
        setGameState('gameover');
      }
    };

    if (g.ball.x + BS / 2 < 0) {
      scored('R');
      return;
    }
    if (g.ball.x - BS / 2 > CW) {
      scored('L');
      return;
    }

    // --- 球拍碰撞 ---
    // 左拍
    if (
      g.ball.vx < 0 &&
      g.ball.x - BS / 2 <= LEFT_X + PW &&
      g.ball.y + BS / 2 >= g.left.y &&
      g.ball.y - BS / 2 <= g.left.y + PH
    ) {
      const hit = (g.ball.y - (g.left.y + PH / 2)) / (PH / 2); // -1 ~ 1
      const speed = Math.min(
        Math.hypot(g.ball.vx, g.ball.vy) * 1.05,
        MAX_SPEED,
      );
      const angle = hit * (Math.PI / 4);
      g.ball.vx = Math.cos(angle) * speed;
      g.ball.vy = Math.sin(angle) * speed;
      g.ball.x = LEFT_X + PW + BS / 2;
    }

    // 右拍
    if (
      g.ball.vx > 0 &&
      g.ball.x + BS / 2 >= RIGHT_X &&
      g.ball.y + BS / 2 >= g.right.y &&
      g.ball.y - BS / 2 <= g.right.y + PH
    ) {
      const hit = (g.ball.y - (g.right.y + PH / 2)) / (PH / 2);
      const speed = Math.min(
        Math.hypot(g.ball.vx, g.ball.vy) * 1.05,
        MAX_SPEED,
      );
      const angle = hit * (Math.PI / 4);
      g.ball.vx = -Math.cos(angle) * speed;
      g.ball.vy = Math.sin(angle) * speed;
      g.ball.x = RIGHT_X - BS / 2;
    }
  }

  function draw(g: GameData) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 背景
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, CW, CH);

    // 中线
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(CW / 2, 0);
    ctx.lineTo(CW / 2, CH);
    ctx.stroke();
    ctx.setLineDash([]);

    // 中间圆
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(CW / 2, CH / 2, 60, 0, Math.PI * 2);
    ctx.stroke();

    // 球拍
    ctx.fillStyle = '#f0f0f0';
    ctx.fillRect(LEFT_X, g.left.y, PW, PH);
    ctx.fillRect(RIGHT_X, g.right.y, PW, PH);

    // 球
    ctx.fillRect(g.ball.x - BS / 2, g.ball.y - BS / 2, BS, BS);

    // 计分
    ctx.font = '48px monospace';
    ctx.fillStyle = '#333';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(String(g.scoreL), CW / 2 - 60, 16);
    ctx.fillText(String(g.scoreR), CW / 2 + 60, 16);
  }

  // ---------- 游戏循环 ----------

  const tick = useCallback(() => {
    const g = gameRef.current;
    if (!g.running) return;
    update(g);
    draw(g);
    g.animId = requestAnimationFrame(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 进入/退出 playing 时 启停循环
  useEffect(() => {
    if (gameState === 'playing') {
      gameRef.current.animId = requestAnimationFrame(tick);
    }
    return () => {
      cancelAnimationFrame(gameRef.current.animId);
    };
  }, [gameState, tick]);

  // ---------- 输入 ----------

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && gameState === 'playing') {
        setGameState('menu');
        gameRef.current.running = false;
        return;
      }
      gameRef.current.keys.add(e.key);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      gameRef.current.keys.delete(e.key);
    };
    const onMouseMove = (e: MouseEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const scaleY = CH / rect.height;
      gameRef.current.mouseY = (e.clientY - rect.top) * scaleY;
    };

    addEventListener('keydown', onKeyDown);
    addEventListener('keyup', onKeyUp);
    addEventListener('mousemove', onMouseMove);
    return () => {
      removeEventListener('keydown', onKeyDown);
      removeEventListener('keyup', onKeyUp);
      removeEventListener('mousemove', onMouseMove);
    };
  }, [gameState]);

  // ---------- 初始绘制 ----------

  useEffect(() => {
    draw(gameRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- 操作 ----------

  const start = useCallback((mode: GameMode, diff: Difficulty) => {
    gameRef.current = createGameData(mode, diff);
    gameRef.current.running = true;
    setGameState('playing');
  }, []);

  const restart = useCallback(() => {
    const { mode, difficulty } = gameRef.current;
    gameRef.current = createGameData(mode, difficulty);
    gameRef.current.running = true;
    setGameState('playing');
  }, []);

  const backToMenu = useCallback(() => {
    gameRef.current.running = false;
    gameRef.current = createGameData();
    setGameState('menu');
    // 重绘静态场地
    setTimeout(() => draw(gameRef.current), 50);
  }, []);

  // ---------- 渲染 ----------

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-3 select-none">
      <h1 className="text-3xl font-bold text-white/90 tracking-[0.3em]">
        乒乓球
      </h1>

      <div className="relative">
        <canvas
          ref={canvasRef}
          width={CW}
          height={CH}
          className="border border-gray-800 rounded-lg max-w-full h-auto"
        />

        {/* ---- 菜单 ---- */}
        {gameState === 'menu' && (
          <MenuOverlay start={start} />
        )}

        {/* ---- 结束 ---- */}
        {gameState === 'gameover' && (
          <GameOverOverlay
            gameData={gameRef.current}
            onRestart={restart}
            onBack={backToMenu}
          />
        )}
      </div>

      {/* 操作提示 */}
      {gameState === 'playing' && (
        <p className="text-gray-600 text-sm text-center leading-relaxed">
          {gameRef.current.mode === 'ai'
            ? '鼠标 / W S 控制球拍 · ESC 返回菜单'
            : 'W S 控制左侧 · ↑ ↓ 控制右侧 · ESC 返回菜单'}
        </p>
      )}
    </main>
  );
}

// ========== 子组件 ==========

function MenuOverlay({ start }: { start: (m: GameMode, d: Difficulty) => void }) {
  const [mode, setMode] = useState<GameMode>('ai');
  const [diff, setDiff] = useState<Difficulty>('normal');

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 rounded-lg gap-5">
      <div className="flex gap-3">
        <button
          onClick={() => setMode('ai')}
          className={`px-5 py-2.5 rounded font-semibold text-sm transition-colors ${
            mode === 'ai'
              ? 'bg-white text-black'
              : 'bg-transparent text-gray-400 border border-gray-600 hover:border-gray-400'
          }`}
        >
          人机对战
        </button>
        <button
          onClick={() => setMode('pvp')}
          className={`px-5 py-2.5 rounded font-semibold text-sm transition-colors ${
            mode === 'pvp'
              ? 'bg-white text-black'
              : 'bg-transparent text-gray-400 border border-gray-600 hover:border-gray-400'
          }`}
        >
          双人对战
        </button>
      </div>

      <div className="flex gap-2 items-center text-sm">
        <span className="text-gray-500 mr-1">难度:</span>
        {(Object.keys(AI_CFG) as Difficulty[]).map((d) => (
          <button
            key={d}
            onClick={() => setDiff(d)}
            className={`px-3 py-1 rounded border transition-colors ${
              diff === d
                ? 'border-white bg-white text-black font-semibold'
                : 'border-gray-700 text-gray-500 hover:border-gray-500'
            }`}
          >
            {DIFF_LABELS[d]}
          </button>
        ))}
      </div>

      <button
        onClick={() => start(mode, diff)}
        className="mt-2 px-8 py-3 bg-emerald-600 text-white font-bold text-lg rounded-lg hover:bg-emerald-500 transition-colors"
      >
        开始游戏
      </button>
    </div>
  );
}

function GameOverOverlay({
  gameData,
  onRestart,
  onBack,
}: {
  gameData: GameData;
  onRestart: () => void;
  onBack: () => void;
}) {
  const winner =
    gameData.scoreL > gameData.scoreR
      ? gameData.mode === 'ai'
        ? '你赢了!'
        : '玩家 1 获胜!'
      : gameData.mode === 'ai'
        ? 'AI 获胜!'
        : '玩家 2 获胜!';

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 rounded-lg gap-3">
      <p className="text-3xl font-bold text-white">{winner}</p>
      <p className="text-lg text-gray-400">
        {gameData.scoreL} : {gameData.scoreR}
      </p>
      <div className="flex gap-3 mt-3">
        <button
          onClick={onRestart}
          className="px-5 py-2 bg-white text-black font-semibold rounded hover:bg-gray-200 transition-colors text-sm"
        >
          再来一局
        </button>
        <button
          onClick={onBack}
          className="px-5 py-2 border border-gray-600 text-gray-300 rounded hover:border-gray-400 transition-colors text-sm"
        >
          返回菜单
        </button>
      </div>
    </div>
  );
}
