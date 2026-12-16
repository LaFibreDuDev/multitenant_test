import vine from '@vinejs/vine'

export const checkoutValidator = vine.create({
  plan: vine.string(),
  periode: vine.enum(['mensuel', 'annuel'] as const),
})
