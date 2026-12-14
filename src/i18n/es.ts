import type { MessageKey } from './index';

/** Spanish texts: the same keys and parameters as `en.ts`. */
export const es: Record<MessageKey, string> = {
  'title.tagline': 'Batallas arcade de tanques para uno o dos jugadores',
  'title.start': 'Empezar',
  'title.hint':
    'Muévete con W A S D o las flechas. Dispara con Espacio o Intro.',
  'title.settings': 'Ajustes',
  'title.credits': 'Créditos',
  'pause.heading': 'En pausa',
  'pause.resume': 'Continuar',
  'pause.settings': 'Ajustes',
  'pause.quit': 'Salir al título',
  'result.won': 'Nivel superado',
  'result.lost': 'Nivel perdido',
  'result.wonDetail': 'La base resistió. Todos los tanques enemigos han caído.',
  'result.lostDetail': 'La base cayó o no quedan tanques.',
  'result.restart': 'Jugar de nuevo',
  'result.quit': 'Salir al título',
  'settings.heading': 'Ajustes',
  'settings.hint': 'Izquierda y derecha cambian el valor. Escape vuelve.',
  'settings.volume': 'Volumen: {value} %',
  'settings.language': 'Idioma: {name}',
  'settings.shake': 'Temblor de pantalla: {state}',
  'settings.fullscreen': 'Pantalla completa: {state}',
  'settings.fullscreenDenied':
    'El navegador no permitió la pantalla completa. Pulsa F11 o inténtalo de nuevo con el teclado o el ratón.',
  'settings.on': 'Sí',
  'settings.off': 'No',
  'settings.back': 'Volver',
  'language.en': 'English',
  'language.es': 'Español',
  'credits.heading': 'Créditos',
  'credits.licence': 'Este juego es software libre con licencia MIT.',
  'credits.engine':
    'Hecho con Phaser para dibujar y ZzFX para el sonido, ambos con licencia MIT.',
  'credits.art': 'Arte y efectos de sonido originales o publicados bajo CC0.',
  'credits.back': 'Volver',
  'notice.small':
    'Esta ventana es demasiado pequeña. Hazla de al menos 1024 por 640 píxeles.',
  'notice.touch':
    'Este juego necesita teclado o mando. Las pantallas táctiles no son compatibles.',
  'notice.label': 'Aviso de la ventana',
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
