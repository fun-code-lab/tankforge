export type ImpactMaterial =
  'border' | 'brick' | 'steel' | 'base' | 'tank' | 'projectile';

type EventPayload =
  | {
      type: 'tankFired' | 'shieldAbsorbed' | 'tankSpawned' | 'sniperAiming';
      tankId: number;
    }
  | {
      type: 'chargeStarted' | 'chargeCrashed';
      tankId: number;
    }
  | { type: 'tankDamaged' | 'tankDestroyed'; tankId: number; ownerId: number }
  | { type: 'projectileHit'; projectileId: number; target: ImpactMaterial }
  | { type: 'projectileRicocheted'; projectileId: number }
  /** Centred on the impact; `radius` in pixels. */
  | { type: 'explosion'; ownerId: number; radius: number }
  | {
      type:
        | 'cellDestroyed'
        | 'spawnAnnounced'
        | 'baseDamaged'
        | 'levelWon'
        | 'levelLost';
    };

export type SimEvent = EventPayload & { x: number; y: number };
