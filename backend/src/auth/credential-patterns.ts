export const EMAIL_PATTERN =
    /^(?=.{6,254}$)(?=[^@]{1,64}@)[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/
export const EMAIL_RULE = 'must be a valid email address of at most 254 characters'

export const PASSWORD_PATTERN = /^\P{Cc}{1,128}$/u
export const PASSWORD_RULE = 'must have 1 to 128 characters and no control characters'
