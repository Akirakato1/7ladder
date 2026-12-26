export const AVATARS = ['grey', 'mocha', 'pomeranian', 'poodle', 'snake', 'tiger', 'rabbit', 'panda'] as const
export type Preset = typeof AVATARS[number]
export const MAX_AVATAR_BYTES = 12288
