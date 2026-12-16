import { RefObject, useCallback, useRef, useState } from 'react';
import type { Rendition } from 'epubjs';
import { applyEpubTheme, EpubSettings, loadEpubSettings, resetEpubSettings, saveEpubSetting } from '../epubConfig';

/** Réglages d'affichage (thème, police, taille, interligne), appliqués au rendu en cours. */
export function useEpubSettings(
    appRef: RefObject<HTMLDivElement | null>,
    renditionRef: RefObject<Rendition | null>,
) {
    const settingsRef = useRef<EpubSettings>(loadEpubSettings());
    const [settings, setSettings] = useState<EpubSettings>(loadEpubSettings);

    const updateSetting = useCallback((key: keyof EpubSettings, value: string) => {
        setSettings(prev => {
            const next = { ...prev, [key]: value };
            settingsRef.current = next;
            saveEpubSetting(key, value);
            const rendition = renditionRef.current;
            if (rendition) {
                applyEpubTheme(rendition, next, appRef.current);
            }
            return next;
        });
    }, [appRef, renditionRef]);

    /** Remet les réglages par défaut et les applique au rendu en cours (le rendu n'est pas réaffiché). */
    const resetSettings = useCallback(() => {
        const next = resetEpubSettings();
        settingsRef.current = next;
        setSettings({ ...next });
        const rendition = renditionRef.current;
        if (rendition) {
            applyEpubTheme(rendition, next, appRef.current);
        }
    }, [appRef, renditionRef]);

    return { settings, settingsRef, updateSetting, resetSettings };
}
