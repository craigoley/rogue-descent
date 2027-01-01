import type { GameState } from '../game/GameState';
import type { RoomKind } from '../game/RoomKinds';

const ROOM_CALL: Record<RoomKind, string> = {
  brawl: '',
  ambush: '',
  nest: 'NEST',
  crossfire: 'CROSSFIRE',
  champion: 'CHAMPION',
};
const WAVE_CALL = 'AMBUSH';

export class RoomCall {
  private prevActiveRoom = -1;
  private prevWaves = 0;
  private prevMimicFighting = false;

  next(state: GameState): string {
    const room = state.activeRoom;
    const enc = state.rooms[room];
    let mimicFighting = false;
    if (enc) {
      for (let i = 0; i < state.chests.length; i++) {
        const chest = state.chests[i];
        if (chest.active && chest.roomIndex === room && chest.mimicFighting) {
          mimicFighting = true;
          break;
        }
      }
    }

    let call = '';
    // The last enemy can fall and the chest can re-lock the room in the same step.
    if (mimicFighting) {
      if (!this.prevMimicFighting) call = 'MIMIC';
    } else if (enc) {
      if (room !== this.prevActiveRoom && enc.wavesCome === 0) call = ROOM_CALL[enc.kind];
      if (room === this.prevActiveRoom && enc.wavesCome > this.prevWaves) call = WAVE_CALL;
    }

    this.prevActiveRoom = room;
    this.prevWaves = enc?.wavesCome ?? 0;
    this.prevMimicFighting = mimicFighting;
    return call;
  }
}
