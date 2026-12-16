/*
|--------------------------------------------------------------------------
| Validator file
|--------------------------------------------------------------------------
|
| The validator file is used for configuring global transforms for VineJS.
| The transform below converts all VineJS date outputs from JavaScript
| Date objects to Luxon DateTime instances, so that validated dates are
| ready to use with Lucid models and other parts of the app that expect
| Luxon DateTime.
|
*/

import { DateTime } from 'luxon'
import vine, { SimpleMessagesProvider, VineDate } from '@vinejs/vine'

declare module '@vinejs/vine/types' {
  interface VineGlobalTransforms {
    date: DateTime
  }
}

VineDate.transform((value) => DateTime.fromJSDate(value))

/**
 * Messages de validation en français. Les noms de champs sont ceux affichés dans
 * les formulaires.
 */
vine.messagesProvider = new SimpleMessagesProvider(
  {
    'required': 'Le champ « {{ field }} » est obligatoire.',
    'string': 'Le champ « {{ field }} » doit être un texte.',
    'email': 'Saisissez une adresse e-mail valide.',
    'minLength': 'Le champ « {{ field }} » doit contenir au moins {{ min }} caractères.',
    'maxLength': 'Le champ « {{ field }} » ne doit pas dépasser {{ max }} caractères.',
    'regex': "Le champ « {{ field }} » n'a pas le bon format.",
    'sameAs': 'Les deux mots de passe ne correspondent pas.',
    'database.unique': 'Cette adresse e-mail est déjà utilisée.',
  },
  {
    email: 'adresse e-mail',
    fullName: 'nom complet',
    host: 'nom de domaine',
    password: 'mot de passe',
    passwordConfirmation: 'confirmation du mot de passe',
  }
)
