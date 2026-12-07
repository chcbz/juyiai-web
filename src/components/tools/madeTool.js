export const validCode = value => typeof value === 'string' && /^t_[A-Za-z0-9_-]{22}$/.test(value)
