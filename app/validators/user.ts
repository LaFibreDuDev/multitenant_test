import vine from '@vinejs/vine'

/**
 * Shared rules for email and password.
 */
const email = () => vine.string().email().maxLength(254)
const password = () => vine.string().minLength(8).maxLength(32)

/**
 * Validator to use when performing self-signup
 */
export const signupValidator = vine.create({
  fullName: vine.string().nullable(),
  email: email().unique({ table: 'users', column: 'email' }),
  password: password(),
  passwordConfirmation: password().sameAs('password'),
})

/**
 * Validator to use before validating user credentials
 * during login
 */
export const loginValidator = vine.create({
  email: email(),
  password: vine.string(),
})

/**
 * Connexion administrateur. L'email n'est jamais mis en minuscules : il est
 * comparé tel qu'il a été enregistré.
 */
export const adminLoginValidator = vine.create({
  email: email(),
  password: vine.string(),
})

/**
 * Création d'un administrateur par la commande admin:create. Les valeurs sont
 * rognées comme le fait le bodyparser à la connexion.
 */
export const createAdminValidator = vine.create({
  email: email().trim().unique({ table: 'users', column: 'email' }),
  password: password().trim(),
})
