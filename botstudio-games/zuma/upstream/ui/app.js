(() => {
  'use strict';

  const engine = window.ZumaEngine;
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const STORE_KEY = 'openbot.zuma.lastReplay.v1';
  const COLORS = [
    { name: '赤陶', base: '#b94e39', light: '#ed9367', dark: '#703125', mark: '#fff0d2' },
    { name: '苔绿', base: '#4e8968', light: '#9fc18a', dark: '#284b3b', mark: '#f0edc6' },
    { name: '琥珀', base: '#d5a12f', light: '#f4d673', dark: '#8b5d1e', mark: '#493a20' },
    { name: '青石', base: '#527fa2', light: '#a4c5d0', dark: '#29485b', mark: '#edf1db' }
  ];
  const NAMES = COLORS.map((color) => color.name);

  let game = null;
  let angle = 270;
  let paused = false;
  let botEnabled = false;
  let isReplay = false;
  let replayFinished = false;
  let replayData = null;
  let replayIndex = 0;
  let lastMessage = '选择种子，开启一局试炼。';
  let messageTone = '';
  let pointerPoint = { x: engine.SHOOTER.x, y: engine.SHOOTER.y - 150 };

  const els = {
    topStatus: document.getElementById('topStatus'),
    modeLabel: document.getElementById('modeLabel'),
    score: document.getElementById('scoreValue'),
    remaining: document.getElementById('remainingValue'),
    currentMarble: document.getElementById('currentMarble'),
    currentLabel: document.getElementById('currentLabel'),
    nextMarble: document.getElementById('nextMarble'),
    nextLabel: document.getElementById('nextLabel'),
    start: document.getElementById('startButton'),
    pause: document.getElementById('pauseButton'),
    restart: document.getElementById('restartButton'),
    bot: document.getElementById('botToggle'),
    replay: document.getElementById('replayButton'),
    seed: document.getElementById('seedInput'),
    seedError: document.getElementById('seedError'),
    result: document.getElementById('resultLine'),
    roundCount: document.getElementById('roundCount')
  };

  function readRecord() {
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw);
      if (!value || !Number.isSafeInteger(value.seed) || !Array.isArray(value.actions) || value.actions.length > 1800) return null;
      const actions = value.actions.filter((action) => {
        if (action === 'wait' || action === 'swap') return true;
        const match = typeof action === 'string' && action.match(/^aim:(\d{1,3})$/);
        if (!match) return false;
        const n = Number(match[1]);
        return n >= 0 && n < 360 && n % 2 === 0;
      });
      if (actions.length !== value.actions.length) return null;
      return { seed: value.seed, actions: actions };
    } catch (_error) {
      return null;
    }
  }

  function saveRecord() {
    if (!game || isReplay) return;
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({ seed: game.seed, actions: game.log.slice(0, 1800) }));
    } catch (_error) {
      // Local replay storage is optional; a blocked browser store should not interrupt play.
    }
  }

  function readSeed() {
    const raw = els.seed.value.trim();
    if (!/^-?\d+$/.test(raw)) {
      showSeedError('请输入整数种子。');
      els.seed.focus();
      return null;
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value)) {
      showSeedError('种子需在安全整数范围内。');
      els.seed.focus();
      return null;
    }
    showSeedError('');
    return value;
  }

  function showSeedError(message) {
    els.seedError.textContent = message;
    els.seed.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function setMessage(message, tone) {
    lastMessage = message;
    messageTone = tone || '';
    els.result.textContent = lastMessage;
    if (messageTone) els.result.dataset.tone = messageTone;
    else delete els.result.dataset.tone;
  }

  function startRound(seed) {
    game = engine.start(seed);
    angle = 270;
    paused = false;
    isReplay = false;
    replayFinished = false;
    replayData = null;
    replayIndex = 0;
    pointerPoint = { x: engine.SHOOTER.x, y: engine.SHOOTER.y - 150 };
    saveRecord();
    setMessage(botEnabled ? '规则 BOT 正在选择合法落点。' : '瞄准并发射，让三颗同纹弹珠相连。');
    render();
  }

  function startFromSeed() {
    const seed = readSeed();
    if (seed === null) return;
    startRound(seed);
  }

  function startReplay() {
    const record = readRecord();
    if (!record || record.actions.length === 0) {
      setMessage('还没有可播放的对局记录。');
      render();
      return;
    }
    replayData = record;
    game = engine.start(record.seed);
    replayIndex = 0;
    paused = false;
    isReplay = true;
    replayFinished = false;
    angle = 270;
    setMessage('正在逐步播放已保存的动作。');
    render();
  }

  function exitReplay() {
    if (!isReplay) return;
    game = null;
    replayData = null;
    replayIndex = 0;
    isReplay = false;
    replayFinished = false;
    paused = false;
    setMessage('回放已停止。选择种子可开启新局。');
    render();
  }

  function pauseRound() {
    if (!game || game.status !== 'playing' || isReplay || paused) return;
    paused = true;
    setMessage('对局已暂停。');
    render();
  }

  function resumeRound() {
    if (!game || game.status !== 'playing' || !paused || (isReplay && replayFinished)) return;
    paused = false;
    setMessage(isReplay ? '回放继续。' : (botEnabled ? '规则 BOT 正在选择合法落点。' : '瞄准并发射，让三颗同纹弹珠相连。'));
    render();
  }

  function statusAfterRound() {
    if (!game) return;
    if (game.status === 'won') {
      setMessage('回廊守住了！遗迹中的弹珠已全部清除。', 'win');
    } else if (game.status === 'lost') {
      setMessage('弹珠已抵达洞口，再试一次。', 'loss');
    }
  }

  function applyAction(actionId) {
    if (!game || game.status !== 'playing' || paused || isReplay) return;
    const before = game;
    try {
      game = engine.step(game, actionId);
      saveRecord();
      if (actionId === 'swap') {
        setMessage('当前弹珠与下一颗已交换。');
      } else if (actionId.indexOf('aim:') === 0) {
        const scored = game.score - before.score;
        if (scored > 0) setMessage('命中并消除弹珠，得分 +' + scored + '。', 'score');
        else if (game.lastEvent && game.lastEvent.hit) setMessage('已发射。相同纹样相连三颗即可消除。');
        else setMessage('弹珠未命中轨道。');
      }
      if (game.status !== 'playing') statusAfterRound();
      render();
    } catch (_error) {
      setMessage('动作没有生效，请重新开始本局。', 'error');
      render();
    }
  }

  function finishPlayback() {
    paused = true;
    replayFinished = true;
    if (game && game.status === 'won') setMessage('回放完成：回廊守住了。', 'win');
    else if (game && game.status === 'lost') setMessage('回放完成：弹珠抵达洞口。', 'loss');
    else setMessage('回放动作已播放完毕。');
    render();
  }

  function tick() {
    if (document.hidden && game && game.status === 'playing' && !paused) {
      paused = true;
      setMessage('页面进入后台，对局已暂停。返回后可继续。');
      render();
      return;
    }
    if (!game || game.status !== 'playing' || paused) return;

    if (isReplay) {
      if (!replayData || replayIndex >= replayData.actions.length) {
        finishPlayback();
        return;
      }
      try {
        game = engine.step(game, replayData.actions[replayIndex]);
        replayIndex += 1;
      } catch (_error) {
        paused = true;
        setMessage('回放数据无法继续播放。', 'error');
        render();
        return;
      }
      if (game.status !== 'playing' || replayIndex >= replayData.actions.length) finishPlayback();
      else render();
      return;
    }

    try {
      const actionId = botEnabled ? engine.choose(game) : 'wait';
      game = engine.step(game, actionId);
      saveRecord();
      if (game.status !== 'playing') statusAfterRound();
      render();
    } catch (_error) {
      paused = true;
      setMessage('对局出现异常，请重新开始。', 'error');
      render();
    }
  }

  function render() {
    drawBoard();
    const active = !!game;
    const playing = active && game.status === 'playing';
    els.score.textContent = active ? String(game.score) : '0';
    els.remaining.textContent = active ? String(game.balls.length) : '—';
    updateMarble(els.currentMarble, els.currentLabel, active ? game.current : null);
    updateMarble(els.nextMarble, els.nextLabel, active ? game.next : null);
    els.modeLabel.textContent = isReplay ? '动作回放' : (botEnabled ? '规则 BOT' : '手动试炼');

    if (!active) els.topStatus.textContent = '等待开始';
    else if (isReplay) els.topStatus.textContent = playing ? (paused ? '回放已暂停' : '回放中') : (game.status === 'won' ? '回放 · 胜利' : '回放 · 失守');
    else if (paused) els.topStatus.textContent = '已暂停';
    else if (game.status === 'won') els.topStatus.textContent = '回廊守住';
    else if (game.status === 'lost') els.topStatus.textContent = '弹珠入洞';
    else els.topStatus.textContent = botEnabled ? '规则 BOT 进行中' : '试炼进行中';

    els.start.textContent = !active ? '开始游戏' :
      (isReplay && replayFinished ? '回放已完成' : (playing ? (paused ? '继续' : '进行中') : '再来一局'));
    els.start.disabled = (playing && !paused) || (isReplay && replayFinished);
    els.pause.textContent = '暂停';
    els.pause.disabled = !playing || paused || isReplay;
    els.restart.textContent = '重开';
    els.bot.checked = botEnabled;
    els.bot.disabled = isReplay;

    const saved = readRecord();
    els.replay.textContent = isReplay ? '退出回放' : '播放上局';
    els.replay.disabled = !isReplay && (!saved || saved.actions.length === 0);
    els.roundCount.textContent = !active ? '尚未开始' :
      (isReplay ? '回放动作 ' + replayIndex + ' / ' + replayData.actions.length :
        '第 ' + game.tick + ' 步 · 已发射 ' + game.shots + ' 次');
    canvas.setAttribute('aria-label', active ?
      '祖玛游戏棋盘。轨道还剩 ' + game.balls.length + ' 颗弹珠，当前得分 ' + game.score + '。点击棋盘瞄准并发射。' :
      '祖玛游戏棋盘。点击开始游戏后，点击棋盘瞄准并发射。');
  }

  function updateMarble(element, label, color) {
    if (color === null || color === undefined) {
      element.className = 'mini-marble empty';
      element.textContent = '·';
      label.textContent = element === els.currentMarble ? '尚未装填' : '—';
      return;
    }
    element.className = 'mini-marble c' + color;
    element.textContent = String(color + 1);
    label.textContent = NAMES[color] + '纹';
  }

  function toCanvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * engine.WIDTH / rect.width,
      y: (event.clientY - rect.top) * engine.HEIGHT / rect.height
    };
  }

  function updateAim(point) {
    pointerPoint = point;
    angle = engine.aimFor(point.x, point.y);
    drawBoard();
  }

  function onCanvasPointerMove(event) {
    updateAim(toCanvasPoint(event));
  }

  function onCanvasPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    updateAim(toCanvasPoint(event));
    applyAction('aim:' + angle);
  }

  function onKeyDown(event) {
    if (event.repeat || event.defaultPrevented) return;
    const target = event.target;
    if (target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (event.code === 'Space' && target && target.closest && target.closest('button, summary, a')) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      angle = (angle + 358) % 360;
      pointerPoint = pointForAngle(angle, 180);
      render();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      angle = (angle + 2) % 360;
      pointerPoint = pointForAngle(angle, 180);
      render();
    } else if (event.code === 'Space') {
      event.preventDefault();
      applyAction('aim:' + angle);
    } else if (event.key.toLowerCase() === 'x') {
      event.preventDefault();
      applyAction('swap');
    } else if (event.key.toLowerCase() === 'p') {
      event.preventDefault();
      if (paused) resumeRound();
      else pauseRound();
    }
  }

  function pointForAngle(degrees, distance) {
    const rad = degrees * Math.PI / 180;
    return {
      x: engine.SHOOTER.x + Math.cos(rad) * distance,
      y: engine.SHOOTER.y + Math.sin(rad) * distance
    };
  }

  function drawBoard() {
    ctx.clearRect(0, 0, engine.WIDTH, engine.HEIGHT);
    drawFloor();
    drawGate();
    drawTrack();
    drawPortal();
    if (game) drawAim();
    drawStatue();
    if (game) {
      engine.positions(game).forEach(drawBall);
      drawBall({ x: engine.SHOOTER.x, y: engine.SHOOTER.y, color: game.current, id: 0 });
    }
    drawVines();
    if (!game) drawWelcome();
    else if (game.status !== 'playing') drawEndPlate();
    else if (paused) drawPausePlate();
  }

  function drawFloor() {
    const gradient = ctx.createLinearGradient(0, 0, 0, engine.HEIGHT);
    gradient.addColorStop(0, '#eee4c5');
    gradient.addColorStop(.53, '#e5d7ad');
    gradient.addColorStop(1, '#d9c99b');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, engine.WIDTH, engine.HEIGHT);

    ctx.save();
    ctx.strokeStyle = 'rgba(97, 81, 48, .14)';
    ctx.lineWidth = 1;
    for (let x = 24; x < engine.WIDTH; x += 72) {
      ctx.beginPath();
      ctx.moveTo(x, 18);
      ctx.lineTo(x, 582);
      ctx.stroke();
    }
    for (let y = 24; y < engine.HEIGHT; y += 58) {
      ctx.beginPath();
      ctx.moveTo(18, y);
      ctx.lineTo(882, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 247, 218, .46)';
    ctx.lineWidth = 2;
    ctx.strokeRect(17, 17, 866, 566);
    ctx.strokeStyle = 'rgba(77, 67, 42, .28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(22, 22, 856, 556);
    drawCornerRosette(39, 39, 1);
    drawCornerRosette(861, 39, -1);
    drawCornerRosette(39, 561, 1);
    drawCornerRosette(861, 561, -1);
    ctx.restore();
  }

  function drawCornerRosette(x, y, direction) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(direction, 1);
    ctx.strokeStyle = 'rgba(111, 91, 48, .43)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(9, 0);
    ctx.moveTo(0, -9);
    ctx.lineTo(0, 9);
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#9c854b';
    ctx.beginPath();
    ctx.arc(0, 0, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGate() {
    const x = engine.PATH[0][0];
    const y = engine.PATH[0][1];
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(72, 61, 39, .2)';
    ctx.beginPath();
    ctx.ellipse(-5, 1, 29, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#655a40';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(-2, -1, 22, Math.PI * .98, Math.PI * 2.02);
    ctx.stroke();
    ctx.strokeStyle = '#c2a65f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-2, -1, 16, Math.PI * .99, Math.PI * 2.01);
    ctx.stroke();
    ctx.fillStyle = '#524832';
    ctx.beginPath();
    ctx.arc(-2, -5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function makePath() {
    const path = new Path2D();
    const points = engine.PATH;
    path.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) path.lineTo(points[i][0], points[i][1]);
    return path;
  }

  function drawTrack() {
    const path = makePath();
    ctx.save();
    ctx.lineCap = 'square';
    ctx.lineJoin = 'bevel';
    ctx.strokeStyle = '#625940';
    ctx.lineWidth = 43;
    ctx.stroke(path);
    ctx.strokeStyle = '#978763';
    ctx.lineWidth = 36;
    ctx.stroke(path);
    ctx.strokeStyle = '#b5a176';
    ctx.lineWidth = 27;
    ctx.stroke(path);
    ctx.strokeStyle = 'rgba(240, 223, 177, .65)';
    ctx.lineWidth = 2;
    ctx.stroke(path);

    ctx.strokeStyle = 'rgba(67, 58, 38, .27)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < engine.PATH.length - 1; i += 1) {
      const a = engine.PATH[i];
      const b = engine.PATH[i + 1];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const length = Math.hypot(dx, dy);
      const nx = -dy / length;
      const ny = dx / length;
      const steps = Math.floor(length / 72);
      for (let n = 1; n < steps; n += 1) {
        const d = n * 72;
        const x = a[0] + dx / length * d;
        const y = a[1] + dy / length * d;
        ctx.beginPath();
        ctx.moveTo(x - nx * 14, y - ny * 14);
        ctx.lineTo(x + nx * 14, y + ny * 14);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawPortal() {
    const end = engine.PATH[engine.PATH.length - 1];
    const x = end[0];
    const y = end[1];
    ctx.save();
    ctx.shadowColor = 'rgba(36, 30, 20, .35)';
    ctx.shadowBlur = 7;
    ctx.fillStyle = '#423d2c';
    ctx.beginPath();
    ctx.ellipse(x, y, 22, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    const hole = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, 23);
    hole.addColorStop(0, '#181d17');
    hole.addColorStop(.7, '#2a2d21');
    hole.addColorStop(1, '#665b3b');
    ctx.fillStyle = hole;
    ctx.beginPath();
    ctx.ellipse(x, y, 19, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d0ad5d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(x, y, 23, 17, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 230, 157, .66)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, y - 1, 18, 12, 0, Math.PI * 1.05, Math.PI * 1.88);
    ctx.stroke();
    ctx.fillStyle = '#6f633e';
    ctx.font = '600 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('洞口', x, y + 21);
    ctx.restore();
  }

  function edgePoint(degrees) {
    const r = degrees * Math.PI / 180;
    const dx = Math.cos(r);
    const dy = Math.sin(r);
    const candidates = [];
    if (dx > 0) candidates.push((engine.WIDTH - engine.SHOOTER.x) / dx);
    if (dx < 0) candidates.push((0 - engine.SHOOTER.x) / dx);
    if (dy > 0) candidates.push((engine.HEIGHT - engine.SHOOTER.y) / dy);
    if (dy < 0) candidates.push((0 - engine.SHOOTER.y) / dy);
    const distance = Math.min.apply(null, candidates.filter((v) => v > 0));
    return { x: engine.SHOOTER.x + dx * distance, y: engine.SHOOTER.y + dy * distance };
  }

  function drawAim() {
    const hit = engine.ray(game, angle);
    const end = hit || edgePoint(angle);
    ctx.save();
    ctx.setLineDash([8, 9]);
    ctx.strokeStyle = hit ? 'rgba(107, 72, 28, .65)' : 'rgba(107, 72, 28, .34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(engine.SHOOTER.x, engine.SHOOTER.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (hit) {
      ctx.fillStyle = 'rgba(245, 222, 160, .7)';
      ctx.strokeStyle = '#6e4c27';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#7d5a2d';
      ctx.beginPath();
      ctx.arc(end.x, end.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawStatue() {
    const x = engine.SHOOTER.x;
    const y = engine.SHOOTER.y;
    ctx.save();
    ctx.fillStyle = 'rgba(59, 48, 29, .25)';
    ctx.beginPath();
    ctx.ellipse(x, y + 52, 53, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#6b6248';
    ctx.beginPath();
    ctx.moveTo(x - 36, y + 28);
    ctx.lineTo(x - 28, y + 14);
    ctx.lineTo(x + 28, y + 14);
    ctx.lineTo(x + 36, y + 28);
    ctx.lineTo(x + 32, y + 48);
    ctx.lineTo(x - 32, y + 48);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#978763';
    ctx.beginPath();
    ctx.moveTo(x - 29, y + 30);
    ctx.lineTo(x - 23, y + 19);
    ctx.lineTo(x + 23, y + 19);
    ctx.lineTo(x + 29, y + 30);
    ctx.lineTo(x + 27, y + 42);
    ctx.lineTo(x - 27, y + 42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d4b567';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 27, y + 32);
    ctx.lineTo(x + 27, y + 32);
    ctx.stroke();
    ctx.fillStyle = '#746544';
    ctx.fillRect(x - 16, y + 35, 32, 8);
    ctx.fillStyle = '#d2ae58';
    ctx.fillRect(x - 9, y + 36, 18, 4);

    ctx.fillStyle = '#72815b';
    ctx.beginPath();
    ctx.ellipse(x, y - 1, 35, 23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3d503b';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#536a4a';
    ctx.beginPath();
    ctx.ellipse(x - 21, y - 13, 10, 12, -.28, 0, Math.PI * 2);
    ctx.ellipse(x + 21, y - 13, 10, 12, .28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d5b35d';
    ctx.beginPath();
    ctx.arc(x - 21, y - 14, 4.7, 0, Math.PI * 2);
    ctx.arc(x + 21, y - 14, 4.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a3426';
    ctx.beginPath();
    ctx.arc(x - 21, y - 14, 2.2, 0, Math.PI * 2);
    ctx.arc(x + 21, y - 14, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#384733';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 15, y + 7);
    ctx.quadraticCurveTo(x, y + 13, x + 15, y + 7);
    ctx.stroke();

    const rad = angle * Math.PI / 180;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rad);
    const barrel = ctx.createLinearGradient(8, -9, 49, 10);
    barrel.addColorStop(0, '#6c654b');
    barrel.addColorStop(.62, '#b39b60');
    barrel.addColorStop(1, '#625841');
    ctx.fillStyle = '#514a36';
    ctx.beginPath();
    ctx.moveTo(5, -11);
    ctx.lineTo(42, -8);
    ctx.lineTo(49, -4);
    ctx.lineTo(49, 4);
    ctx.lineTo(42, 8);
    ctx.lineTo(5, 11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = barrel;
    ctx.beginPath();
    ctx.moveTo(7, -8);
    ctx.lineTo(41, -6);
    ctx.lineTo(46, -3);
    ctx.lineTo(46, 3);
    ctx.lineTo(41, 6);
    ctx.lineTo(7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d8bd71';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(42, -5);
    ctx.lineTo(42, 5);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#3f4430';
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d9b85e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 233, 161, .8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x, y, 11, Math.PI * 1.05, Math.PI * 1.9);
    ctx.stroke();
    for (let i = 0; i < 4; i += 1) {
      const a = Math.PI * .25 + i * Math.PI * .5;
      ctx.fillStyle = '#e1c875';
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 15, y + Math.sin(a) * 15, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBall(ball) {
    if (!ball || ball.color === undefined) return;
    const color = COLORS[ball.color];
    const radius = engine.RADIUS;
    const x = ball.x;
    const y = ball.y;
    ctx.save();
    ctx.shadowColor = 'rgba(39, 31, 18, .42)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    const fill = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, radius + 2);
    fill.addColorStop(0, color.light);
    fill.addColorStop(.48, color.base);
    fill.addColorStop(1, color.dark);
    ctx.fillStyle = fill;
    ctx.strokeStyle = 'rgba(48, 38, 24, .82)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255, 240, 197, .7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, radius - 3, Math.PI * 1.08, Math.PI * 1.83);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 250, 222, .4)';
    ctx.beginPath();
    ctx.ellipse(x - 4.7, y - 6.4, 3.2, 1.6, -.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color.mark;
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(ball.color + 1), x, y + .5);
    ctx.restore();
  }

  function drawLeaf(x, y, rotation, scale, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(15, -12, 22, -1);
    ctx.quadraticCurveTo(15, 12, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(230, 218, 167, .45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.lineTo(18, -1);
    ctx.stroke();
    ctx.restore();
  }

  function drawVines() {
    ctx.save();
    ctx.strokeStyle = 'rgba(66, 93, 58, .8)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(28, 82);
    ctx.bezierCurveTo(42, 64, 24, 48, 44, 34);
    ctx.moveTo(872, 78);
    ctx.bezierCurveTo(855, 62, 877, 48, 855, 32);
    ctx.moveTo(26, 500);
    ctx.bezierCurveTo(43, 519, 25, 540, 45, 568);
    ctx.moveTo(873, 495);
    ctx.bezierCurveTo(854, 516, 878, 543, 856, 569);
    ctx.stroke();
    drawLeaf(34, 67, -.9, .72, '#547247');
    drawLeaf(39, 48, -.25, .76, '#698451');
    drawLeaf(860, 66, 3.9, .76, '#547247');
    drawLeaf(862, 45, 3.15, .72, '#718653');
    drawLeaf(34, 520, .9, .7, '#547247');
    drawLeaf(39, 544, .15, .72, '#718653');
    drawLeaf(861, 518, 2.5, .72, '#547247');
    drawLeaf(860, 545, 3.2, .75, '#718653');
    ctx.restore();
  }

  function drawWelcome() {
    ctx.save();
    ctx.fillStyle = 'rgba(57, 51, 34, .83)';
    ctx.font = '600 22px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('点击「开始游戏」唤醒石像', 450, 303);
    ctx.fillStyle = 'rgba(76, 68, 46, .75)';
    ctx.font = '14px "PingFang SC", sans-serif';
    ctx.fillText('沿回廊前进的弹珠，必须在抵达洞口前清除', 450, 329);
    ctx.restore();
  }

  function drawPlate(title, subtitle, y) {
    ctx.save();
    ctx.fillStyle = 'rgba(40, 42, 30, .86)';
    ctx.strokeStyle = '#d1ad5e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(318, y - 38);
    ctx.lineTo(582, y - 38);
    ctx.lineTo(594, y - 26);
    ctx.lineTo(594, y + 28);
    ctx.lineTo(582, y + 40);
    ctx.lineTo(318, y + 40);
    ctx.lineTo(306, y + 28);
    ctx.lineTo(306, y - 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f0dfaa';
    ctx.font = '700 22px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 450, y - 7);
    ctx.fillStyle = '#d8c690';
    ctx.font = '13px "PingFang SC", sans-serif';
    ctx.fillText(subtitle, 450, y + 19);
    ctx.restore();
  }

  function drawPausePlate() {
    drawPlate('已暂停', '按 P 或点击「继续」恢复试炼', 295);
  }

  function drawEndPlate() {
    if (game.status === 'won') drawPlate('回廊守住', '点击「再来一局」继续试炼', 295);
    else drawPlate('弹珠入洞', '点击「再来一局」重新挑战', 295);
  }

  canvas.addEventListener('pointermove', onCanvasPointerMove);
  canvas.addEventListener('pointerdown', onCanvasPointerDown);
  window.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game && game.status === 'playing' && !paused) {
      paused = true;
      setMessage('页面进入后台，对局已暂停。返回后可继续。');
      render();
    }
  });

  els.start.addEventListener('click', () => {
    if (game && game.status === 'playing' && paused) resumeRound();
    else if (!game || game.status !== 'playing') startFromSeed();
  });
  els.pause.addEventListener('click', pauseRound);
  els.restart.addEventListener('click', startFromSeed);
  els.bot.addEventListener('change', () => {
    botEnabled = els.bot.checked;
    if (game && !isReplay && game.status === 'playing') {
      setMessage(botEnabled ? '规则 BOT 已接管，正在选择合法落点。' : '已切回手动试炼。');
    }
    render();
  });
  els.replay.addEventListener('click', () => {
    if (isReplay) exitReplay();
    else startReplay();
  });
  els.seed.addEventListener('input', () => {
    if (els.seedError.textContent) showSeedError('');
  });

  render();
  window.setInterval(tick, 250);
})();
