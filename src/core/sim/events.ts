type EventPayload =
  | {
      type:
        | 'tankFired'
        | 'tankDamaged'
        | 'tankDestroyed'
        | 'shieldAbsorbed'
        | 'tankSpawned'
        | 'sniperAiming';
      tankId: number;
    }
  | { type: 'projectileHit' | 'projectileRicocheted'; projectileId: number }
  | {
      type:
        | 'explosion'
        | 'cellDestroyed'
        | 'spawnAnnounced'
        | 'baseDamaged'
        | 'levelWon'
        | 'levelLost';
    };

export type SimEvent = EventPayload & { x: number; y: number };
