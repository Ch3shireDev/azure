/** True in the build embedded in Koko (`npm run build:koko`), served at koko.edu.pl/azure/. */
export const inKoko = import.meta.env.MODE === 'koko'

/** Koko stores its light/dark setting here, already resolved for its always-dark papers. */
export const KOKO_THEME_KEY = 'koko-theme'
