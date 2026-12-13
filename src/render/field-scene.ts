import Phaser from 'phaser';

export function startField(parent: string, onReady?: () => void): void {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 1152,
    height: 640,
    backgroundColor: '#526a48',
    scene: { key: 'field' },
    scale: { mode: Phaser.Scale.NONE },
    input: false,
    audio: { noAudio: true },
    banner: false,
    autoFocus: false,
  });

  if (onReady) {
    game.events.once(Phaser.Core.Events.POST_RENDER, onReady);
  }
}
