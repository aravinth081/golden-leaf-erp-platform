/** Smooth for one-off scrolls; instant when a key is held (queued animations freeze Chrome) or motion is reduced. */
export const scrollBehaviorFor = (repeat: boolean, reducedMotion: boolean): ScrollBehavior =>
  repeat || reducedMotion ? 'auto' : 'smooth';
