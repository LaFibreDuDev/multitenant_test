import vine from '@vinejs/vine'

/**
 * Shared rules for email and password.
 */
const email = () => vine.string().email().maxLength(254)
const password = () => vine.string().minLength(8).maxLength(32)

/**
 * Email des clients, rogné et mis en minuscules. VineJS applique les règles dans
 * l'ordre de déclaration : la normalisation doit précéder les autres règles.
 */
const customerEmail = () => vine.string().trim().toLowerCase().email().maxLength(254)

/**
 * Validator to use when performing self-signup
 */
export const signupValidator = vine.create({
  fullName: vine.string().nullable(),
  email: customerEmail().unique({ table: 'customers', column: 'email' }),
  password: password(),
  passwordConfirmation: password().sameAs('password'),
})

/**
 * Validator to use before validating user credentials
 * during login
 */
export const loginValidator = vine.create({
  email: customerEmail(),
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
 *
 * VineJS applique les règles dans l'ordre de déclaration : trim() doit précéder
 * les autres règles, d'où la non-réutilisation de email() et password().
 */
export const createAdminValidator = vine.create({
  email: vine.string().trim().email().maxLength(254).unique({ table: 'users', column: 'email' }),
  password: vine.string().trim().minLength(8).maxLength(32),
})
