import type { MessageKey } from './index';

/** Spanish texts: the same keys and parameters as `en.ts`. */
export const es: Record<MessageKey, string> = {
  'title.tagline': 'Batallas arcade de tanques para uno o dos jugadores',
  'title.start': 'Empezar',
  'title.hint':
    'Muévete con W A S D o las flechas. Dispara con Espacio o Intro.',
  'pause.heading': 'En pausa',
  'pause.resume': 'Continuar',
  'pause.quit': 'Salir al título',
  'result.won': 'Nivel superado',
  'result.lost': 'Nivel perdido',
  'result.wonDetail': 'La base resistió. Todos los tanques enemigos han caído.',
  'result.lostDetail': 'La base cayó o no quedan tanques.',
  'result.restart': 'Jugar de nuevo',
  'result.quit': 'Salir al título',
  'hud.label': 'Estado de la batalla',
  'hud.base': 'Base',
  'hud.reserve': 'Reserva',
  'hud.enemies': 'Enemigos',
  'hud.score': 'Puntos',
  'hud.baseLabel': 'Base: quedan {hp} de {max} puntos de vida',
  'hud.reserveLabel': 'Reserva: {count} tanques de repuesto',
  'hud.enemiesLabel': 'Enemigos restantes: {count}',
  'hud.scoreLabel': 'Puntos: {score}',
};
