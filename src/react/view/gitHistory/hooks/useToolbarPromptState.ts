import { useState } from 'react';
import type { PromptStep } from '../util/gitActionPromptFlow';
import type { PopupAnchor } from '../util/commitDetailPopup';

export type ToolbarPromptKind = 'push' | 'pull' | 'openRemote' | 'quickSyncConfirm' | 'quickSync';

/** Dialogue flottant ouvert depuis la barre d'outils (pull, push, ouverture du dépôt distant). */
export function useToolbarPromptState() {
    const [toolbarPrompt, setToolbarPrompt] = useState<PromptStep | null>(null);
    const [toolbarPromptKind, setToolbarPromptKind] = useState<ToolbarPromptKind | null>(null);
    const [toolbarPromptAnchor, setToolbarPromptAnchor] = useState<PopupAnchor | null>(null);

    const closeToolbarPrompt = (clearAnchor = true) => {
        setToolbarPrompt(null);
        setToolbarPromptKind(null);
        if (clearAnchor) {
            setToolbarPromptAnchor(null);
        }
    };

    return {
        toolbarPrompt,
        setToolbarPrompt,
        toolbarPromptKind,
        setToolbarPromptKind,
        toolbarPromptAnchor,
        setToolbarPromptAnchor,
        closeToolbarPrompt,
    };
}
