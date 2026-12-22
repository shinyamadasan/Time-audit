// TASK-087. The joined account is resolved on each operation. Plan-item deletion
// has no effect on this collection; only removeSession creates a session tombstone.
import { appRoomOwner } from './personal-day-boundary-repository.js';
import { normalizeLearningSession } from './learning-session-model.js';

export const learningSessionKeyForRoom = room => 'ta3-learning-sessions-v1:' + room;

function checked(session) {
  const normalized = normalizeLearningSession(session);
  if (!normalized) throw new TypeError('Invalid Learning Session id');
  return normalized;
}

export function createLearningSessionRepository({
  storage = globalThis.localStorage, getOwner = appRoomOwner,
  onWrite = () => globalThis.LearningSync?.notifyLocalChange('sessions'),
} = {}) {
  function key(required = false) {
    const room = getOwner();
    if (typeof room === 'string' && room) return learningSessionKeyForRoom(room);
    if (required) throw new Error('No signed-in account owns Learning Sessions');
    return null;
  }

  function read(slot) {
    if (!slot) return null;
    const raw = storage.getItem(slot);
    if (raw === null) return null;
    const envelope = JSON.parse(raw);
    if (envelope?.schemaVersion !== 1) throw new Error('Unsupported Learning Session storage');
    return validate(envelope.sessions);
  }

  function validate(sessions) {
    if (!Array.isArray(sessions)) throw new TypeError('Invalid Learning Session collection');
    const normalized = sessions.map(checked);
    if (new Set(normalized.map(s => s.id)).size !== normalized.length) throw new Error('Duplicate Learning Session id');
    return normalized;
  }

  function write(slot, sessions) {
    storage.setItem(slot, JSON.stringify({ schemaVersion: 1, sessions }));
  }

  const listSessions = () => read(key()) ?? [];
  return {
    listSessions,
    getSession: id => listSessions().find(s => s.id === id) ?? null,
    saveSession(input) {
      const session = checked(input);
      const slot = key(true), sessions = read(slot) ?? [];
      const index = sessions.findIndex(s => s.id === session.id);
      if (index < 0) sessions.push(session);
      else sessions[index] = session;
      write(slot, sessions);
      onWrite();
      return session;
    },
    removeSession(id) {
      const slot = key(true), sessions = read(slot) ?? [];
      const next = sessions.filter(s => s.id !== id);
      const removed = next.length !== sessions.length;
      if (removed) { write(slot, next); onWrite(); }
      return { removed, sessionId: id };
    },
    readStored: () => read(key()),
    replaceStored: sessions => write(key(true), validate(sessions)),
  };
}
