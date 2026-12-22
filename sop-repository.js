// sop-repository.js — SOP-linked Execution V1 (prototype). Room-scoped local persistence.
// Mirrors daily-routines-repository.js (Device-Local Account Isolation V1): one envelope per room at
// `<key>:<roomId>`; no owner -> empty state and every write refused. Nothing here reads or writes plan
// stores, fences, Firebase, or accounting state; a saved change is announced to learning-sync.js (TASK-084),
// which owns the copy shared with the account's other devices.
import { SOP_STORAGE_KEY, emptySopState, validateSopState } from './sop-model.js';
import { appRoomOwner } from './personal-day-boundary-repository.js';

export function sopKeyForRoom(roomId, key = SOP_STORAGE_KEY) {
  return `${key}:${roomId}`;
}

export function createSopRepository(injectedStorage, options = {}) {
  const storage = injectedStorage || globalThis.localStorage;
  const getOwner = typeof options.getOwner === 'function' ? options.getOwner : (injectedStorage ? null : appRoomOwner);
  const onWrite = typeof options.onWrite === 'function' ? options.onWrite : (injectedStorage ? () => {} : () => globalThis.LearningSync?.notifyLocalChange('sops'));
  const write = (key, state) => {
    const next = validateSopState(state), raw = JSON.stringify(next);
    storage.setItem(key, raw);
    if (storage.getItem(key) !== raw) throw new Error('SOP save could not be confirmed.');
    return next;
  };
  const activeKey = () => {
    if (!getOwner) return SOP_STORAGE_KEY;
    const owner = getOwner();
    return typeof owner === 'string' && owner ? sopKeyForRoom(owner) : null;
  };
  return {
    read() {
      const key = activeKey();
      const raw = key === null ? null : storage.getItem(key);
      return validateSopState(raw === null ? emptySopState() : JSON.parse(raw));
    },
    /** `change` is a pure (state) => nextState from sop-model.js. Validated before it is written. */
    update(change) {
      const key = activeKey();
      if (key === null) throw new Error('No signed-in account owns SOPs on this device. Nothing was saved.');
      const next = write(key, change(this.read()));
      onWrite();
      return next;
    },
    // ── sync only (learning-sync.js) ──
    /** The stored state, or null when this account has no slot on this device (which is not "no SOPs"). */
    readStored() {
      const key = activeKey();
      return key === null || storage.getItem(key) === null ? null : this.read();
    },
    /** Replaces the whole slot with synced state; not announced as a local change. */
    replaceStored(state) {
      const key = activeKey();
      if (key === null) throw new Error('No signed-in account owns SOPs on this device. Nothing was saved.');
      write(key, state);
    }
  };
}
