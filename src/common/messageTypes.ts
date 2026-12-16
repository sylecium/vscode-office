/** Événements d'un canal extension/webview : nom de l'événement vers type de son contenu. */
export type EventMap = Record<string, any>;

/** Contenu optionnel si le type de l'événement accepte `undefined`, obligatoire sinon. */
export type EmitArgs<Events extends EventMap, K extends keyof Events> =
    undefined extends Events[K] ? [content?: Events[K]] : [content: Events[K]];
