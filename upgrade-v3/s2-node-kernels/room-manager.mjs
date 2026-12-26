// TTL + LRU + strict <5MB/room memory-capped RoomManager for MotionArena v3 Node Arena.
// Zero external dependencies (Node ESM stdlib only).

import { randomBytes } from 'node:crypto';
import { createNodeTurnAdapter, getGameManifest, listGameManifests } from './node-turn-adapter.mjs';
import { SPECTATOR_SEAT, validateViewerSeat } from './project-for-seat.mjs';

function makeRoomId() {
  return `rm_${randomBytes(6).toString('hex')}`;
}

function makeLimitError(message) {
  const err = new Error(message);
  err.code = 'ROOM_MEMORY_LIMIT';
  return err;
}

export class RoomManager {
  constructor(opts = {}) {
    this.ttlMs = Math.max(1000, Number(opts.ttlMs ?? 30 * 60 * 1000));
    this.maxRooms = Math.max(1, Math.floor(Number(opts.maxRooms ?? 64)));
    this.maxBytesPerRoom = Math.max(16 * 1024, Math.floor(Number(opts.maxBytesPerRoom ?? 5 * 1024 * 1024)));
    this.sweepIntervalMs = Math.max(0, Number(opts.sweepIntervalMs ?? 0));
    this.nowFn = typeof opts.nowFn === 'function' ? opts.nowFn : () => Date.now();
    this._rooms = new Map();
    this._evictedCount = 0;
    this._timer = null;

    if (this.sweepIntervalMs > 0) {
      this._timer = setInterval(() => {
        this.sweepExpired();
      }, this.sweepIntervalMs);
      if (typeof this._timer.unref === 'function') {
        this._timer.unref();
      }
    }
  }

  _resolveViewerSeat(seats, requestedSeat, fallbackSeat) {
    if (requestedSeat === undefined || requestedSeat === null) {
      return fallbackSeat;
    }
    return validateViewerSeat(seats, requestedSeat);
  }

  _evictRoom(roomId) {
    if (this._rooms.delete(roomId)) {
      this._evictedCount += 1;
      return true;
    }
    return false;
  }

  _touchRoom(room, now) {
    room.lastAccessAt = now;
    // Refresh Map insertion order so oldest entry is strictly LRU.
    this._rooms.delete(room.roomId);
    this._rooms.set(room.roomId, room);
  }

  _enforceByteCap(room) {
    let bytes = room.adapter.estimateBytes();
    if (bytes >= this.maxBytesPerRoom) {
      room.adapter.trimReplayToFit(this.maxBytesPerRoom);
      bytes = room.adapter.estimateBytes();
    }
    room.byteSize = bytes;
    if (bytes >= this.maxBytesPerRoom) {
      throw makeLimitError(`Room ${room.roomId} exceeded memory limit (${bytes} >= ${this.maxBytesPerRoom})`);
    }
    return bytes;
  }

  _roomMeta(room, now) {
    const info = room.adapter.getMetaInfo();
    return {
      activeSeats: info.activeSeats,
      byteSize: room.byteSize,
      createdAt: room.createdAt,
      done: info.done,
      expiresAt: room.expiresAt,
      gameId: room.gameId,
      lastAccessAt: room.lastAccessAt,
      matchId: info.matchId,
      maxBytesPerRoom: this.maxBytesPerRoom,
      replayEventCount: room.adapter.getReplayEventCount(),
      roomId: room.roomId,
      ruleSemver: info.ruleSemver,
      seats: info.seats,
      seedCommitment: info.seedCommitment,
      stepIndex: info.stepIndex,
      tick: info.tick,
      ttlRemainingMs: Math.max(0, room.expiresAt - now),
      viewerSeat: room.defaultViewerSeat,
    };
  }

  listGames() {
    return listGameManifests();
  }

  getGame(gameId) {
    return getGameManifest(gameId);
  }

  sweepExpired(now = this.nowFn()) {
    const evicted = [];
    for (const [roomId, room] of this._rooms.entries()) {
      if (now >= room.expiresAt) {
        this._evictRoom(roomId);
        evicted.push(roomId);
      }
    }
    return evicted;
  }

  createRoom({ gameId, seed, seats, seatCount, viewerSeat, actors, ttlMs } = {}) {
    const now = this.nowFn();
    this.sweepExpired(now);

    const adapter = createNodeTurnAdapter(gameId);
    const roomTtl = ttlMs !== undefined && ttlMs !== null && Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0
      ? Math.min(24 * 60 * 60 * 1000, Math.max(1000, Math.floor(Number(ttlMs))))
      : this.ttlMs;

    const initResult = adapter.init(seed, {
      actors,
      maxReplayBytes: Math.min(2 * 1024 * 1024, Math.floor(this.maxBytesPerRoom * 0.45)),
      seatCount,
      seats,
      viewerSeat,
    });

    const roomId = makeRoomId();
    const byteSize = adapter.estimateBytes();
    if (byteSize >= this.maxBytesPerRoom) {
      throw makeLimitError(`Initial room ${roomId} exceeded memory limit (${byteSize} >= ${this.maxBytesPerRoom})`);
    }

    const defaultViewerSeat = this._resolveViewerSeat(
      initResult.seats,
      viewerSeat,
      initResult.seats[0] || 'S0'
    );

    while (this._rooms.size >= this.maxRooms) {
      const lruKey = this._rooms.keys().next().value;
      if (!lruKey) break;
      this._evictRoom(lruKey);
    }

    const room = {
      adapter,
      busy: false,
      byteSize,
      createdAt: now,
      defaultViewerSeat,
      expiresAt: now + roomTtl,
      gameId: initResult.gameId,
      lastAccessAt: now,
      roomId,
      ttlMs: roomTtl,
    };
    this._rooms.set(roomId, room);

    return {
      ...this._roomMeta(room, now),
      legalActions: initResult.legalActions,
      ok: true,
      replayTail: adapter.getReplayTail(12),
      summary: initResult.summary,
      telemetry: initResult.telemetry,
      view: initResult.view,
    };
  }

  getRoom(roomId) {
    if (typeof roomId !== 'string' || !roomId) return null;
    const room = this._rooms.get(roomId);
    if (!room) return null;
    const now = this.nowFn();
    if (now >= room.expiresAt) {
      this._evictRoom(roomId);
      return null;
    }
    this._touchRoom(room, now);
    return room;
  }

  getRoomView(roomId, seatId) {
    const room = this.getRoom(roomId);
    if (!room) return null;
    const now = this.nowFn();
    const info = room.adapter.getMetaInfo();
    const viewerSeat = this._resolveViewerSeat(info.seats, seatId, room.defaultViewerSeat);
    room.byteSize = room.adapter.estimateBytes();
    const legalActions = viewerSeat === SPECTATOR_SEAT
      ? []
      : room.adapter.getLegalActions(viewerSeat);

    return {
      ...this._roomMeta(room, now),
      legalActions,
      ok: true,
      replayTail: room.adapter.getReplayTail(12),
      summary: room.adapter.getSummary(),
      telemetry: room.adapter.getTelemetryPulse(viewerSeat),
      view: room.adapter.projectForSeat(viewerSeat),
      viewerSeat,
    };
  }

  stepRoom(roomId, { seatId, action, mode, thoughtSummary, viewerSeat } = {}) {
    const room = this.getRoom(roomId);
    if (!room) return null;
    if (room.busy) {
      return {
        code: 'ROOM_BUSY',
        error: '房间正在结算上一个回合，请稍后重试',
        ok: false,
        roomId,
      };
    }

    room.busy = true;
    try {
      const infoBefore = room.adapter.getMetaInfo();
      const targetViewer = this._resolveViewerSeat(infoBefore.seats, viewerSeat, room.defaultViewerSeat);

      const meta = {
        mode: mode || 'manual',
        thoughtSummary: typeof thoughtSummary === 'string' ? thoughtSummary : '',
        viewerSeat: targetViewer,
      };

      const stepRes = mode === 'ai'
        ? room.adapter.stepAi(seatId, meta)
        : room.adapter.step(seatId, action, meta);

      const byteSize = this._enforceByteCap(room);
      const now = this.nowFn();
      return {
        ...this._roomMeta(room, now),
        ...stepRes,
        byteSize,
        replayTail: room.adapter.getReplayTail(12),
        viewerSeat: targetViewer,
      };
    } finally {
      room.busy = false;
    }
  }

  autoStepRoom(roomId, { steps = 1, viewerSeat } = {}) {
    const room = this.getRoom(roomId);
    if (!room) return null;
    if (room.busy) {
      return {
        code: 'ROOM_BUSY',
        error: '房间正在结算上一个回合，请稍后重试',
        ok: false,
        roomId,
      };
    }

    const parsedSteps = Number(steps);
    if (!Number.isFinite(parsedSteps)) {
      const err = new Error('steps must be a finite number between 1 and 20');
      err.code = 'INVALID_STEPS';
      throw err;
    }
    const count = Math.min(20, Math.max(1, Math.floor(parsedSteps)));

    room.busy = true;
    try {
      const infoBefore = room.adapter.getMetaInfo();
      const targetViewer = this._resolveViewerSeat(infoBefore.seats, viewerSeat, room.defaultViewerSeat);

      const history = [];
      let lastRes = null;

      for (let i = 0; i < count; i++) {
        if (room.adapter.getMetaInfo().done) break;
        const stepRes = room.adapter.stepAi(undefined, { mode: 'ai', viewerSeat: targetViewer });
        this._enforceByteCap(room);
        lastRes = stepRes;
        history.push({
          appliedAction: stepRes.appliedAction,
          done: stepRes.done,
          events: stepRes.events,
          obsHash: stepRes.obsHash || null,
          ok: stepRes.ok,
          stepIndex: stepRes.stepIndex,
          tick: stepRes.tick,
        });
        if (!stepRes.ok || stepRes.done) break;
      }

      const now = this.nowFn();
      const legalActions = targetViewer === SPECTATOR_SEAT
        ? []
        : (lastRes ? lastRes.legalActions : room.adapter.getLegalActions(targetViewer));

      return {
        ...this._roomMeta(room, now),
        history,
        legalActions,
        ok: true,
        replayTail: room.adapter.getReplayTail(12),
        stepsExecuted: history.length,
        stepsRequested: count,
        summary: lastRes ? lastRes.summary : room.adapter.getSummary(),
        telemetry: lastRes ? lastRes.telemetry : room.adapter.getTelemetryPulse(targetViewer),
        view: lastRes ? lastRes.view : room.adapter.projectForSeat(targetViewer),
        viewerSeat: targetViewer,
      };
    } finally {
      room.busy = false;
    }
  }

  exportReplay(roomId, opts = {}) {
    const room = this.getRoom(roomId);
    if (!room) return null;
    return room.adapter.exportReplayV2(opts);
  }

  deleteRoom(roomId) {
    if (typeof roomId !== 'string' || !roomId) return false;
    return this._rooms.delete(roomId);
  }

  listRooms() {
    const now = this.nowFn();
    this.sweepExpired(now);
    const out = [];
    for (const room of this._rooms.values()) {
      out.push(this._roomMeta(room, now));
    }
    return out;
  }

  getStats() {
    const now = this.nowFn();
    this.sweepExpired(now);
    let totalBytes = 0;
    for (const room of this._rooms.values()) {
      totalBytes += room.byteSize || 0;
    }
    return {
      count: this._rooms.size,
      evictedCount: this._evictedCount,
      maxBytesPerRoom: this.maxBytesPerRoom,
      maxRooms: this.maxRooms,
      totalBytes,
      ttlMs: this.ttlMs,
    };
  }

  dispose() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this._rooms.clear();
  }
}
