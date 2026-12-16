import { getAIModels, setAIModels } from "./globalLocalStorageSettings";
import type { AIModel } from "./globalLocalStorageSettings";

let keyStore: IAIKeyStore | undefined;

/** Les clés d'API vivent hors de la webview (SecretStorage de l'hôte), jamais dans le localStorage. */
export const setAIKeyStore = (store: IAIKeyStore | undefined) => {
    keyStore = store;
    migrateAIKeys();
};

/** Enregistre la clé du modèle et renvoie le modèle à ranger dans le localStorage, sans sa clé. */
export const saveAIModelKey = (model: AIModel): AIModel => {
    if (model.key) {
        void keyStore?.store(model.id, model.key);
    } else {
        void keyStore?.remove(model.id);
    }
    return { ...model, key: "" };
};

export const removeAIModelKey = (id: string) => {
    void keyStore?.remove(id);
};

export const loadAIModelKey = (id: string): Promise<string> => keyStore?.load(id) ?? Promise.resolve("");

/**
 * Reprise des clés restées dans le localStorage (versions précédentes, fichier de réglages importé).
 * La clé n'est effacée qu'une fois l'hôte certain de l'avoir rangée.
 */
export const migrateAIKeys = () => {
    if (!keyStore) return;
    for (const { id, key } of getAIModels()) {
        if (!key) continue;
        keyStore.store(id, key).then(() => {
            setAIModels(getAIModels().map(model => model.id === id ? { ...model, key: "" } : model));
        });
    }
};
