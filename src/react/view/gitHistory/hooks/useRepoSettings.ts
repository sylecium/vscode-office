import { useEffect, useRef, useState } from 'react';
import { handler } from '../util/gitHistoryHandler';
import {
    getFileHistorySplitLayout,
    getPullDefaults,
    saveFileHistorySplitLayout,
    savePullDefaults,
    type FileHistorySplitLayout,
    type GitPullDefaults,
} from '../util/gitHistoryState';
import type { GitRemoteDetail } from '../types';

/** Panneau des réglages du dépôt : valeurs par défaut du pull, disposition, ajout, modification et suppression de remotes. */
export function useRepoSettings(repo: string) {
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [configRemotes, setConfigRemotes] = useState<GitRemoteDetail[]>([]);
    const [configLoading, setConfigLoading] = useState(false);
    const [pullDefaults, setPullDefaults] = useState<GitPullDefaults>(() =>
        getPullDefaults(''),
    );
    const [fileHistorySplitLayout, setFileHistorySplitLayout] = useState<FileHistorySplitLayout>(() =>
        getFileHistorySplitLayout(),
    );
    const [remoteForm, setRemoteForm] = useState<{ mode: 'add' | 'edit'; remote?: GitRemoteDetail } | null>(null);
    const [remoteDeleteName, setRemoteDeleteName] = useState<string | null>(null);
    const settingsOpenRef = useRef(settingsOpen);

    useEffect(() => {
        settingsOpenRef.current = settingsOpen;
    }, [settingsOpen]);

    const handlePullDefaultsChange = (defaults: GitPullDefaults) => {
        setPullDefaults(defaults);
        if (repo) {
            savePullDefaults(repo, defaults);
        }
    };

    const handleFileHistorySplitLayoutChange = (layout: FileHistorySplitLayout) => {
        setFileHistorySplitLayout(layout);
        saveFileHistorySplitLayout(layout);
        handler.emit('saveFileHistorySplitLayout', { layout });
    };

    const handleRemoteAction = (action: 'add' | 'edit' | 'delete', name?: string) => {
        if (!repo) return;
        if (action === 'add') {
            setRemoteForm({ mode: 'add' });
            return;
        }
        if (action === 'edit' && name) {
            const remote = configRemotes.find((item) => item.name === name);
            if (remote) {
                setRemoteForm({ mode: 'edit', remote });
            }
            return;
        }
        if (action === 'delete' && name) {
            setRemoteDeleteName(name);
        }
    };

    const handleRemoteFormSubmit = (data: { name: string; url: string; pushUrl: string }) => {
        if (!repo || !remoteForm) return;
        if (remoteForm.mode === 'add') {
            handler.emit('remoteAction', {
                action: 'add',
                repo,
                name: data.name,
                url: data.url,
                pushUrl: data.pushUrl || undefined,
            });
        } else if (remoteForm.remote) {
            handler.emit('remoteAction', {
                action: 'edit',
                repo,
                name: remoteForm.remote.name,
                newName: data.name,
                url: data.url,
                pushUrl: data.pushUrl || undefined,
            });
        }
        setRemoteForm(null);
        setConfigLoading(true);
    };

    const handleRemoteDeleteConfirm = () => {
        if (!repo || !remoteDeleteName) return;
        handler.emit('remoteAction', { action: 'delete', repo, name: remoteDeleteName });
        setRemoteDeleteName(null);
        setConfigLoading(true);
    };

    return {
        settingsOpen,
        setSettingsOpen,
        settingsOpenRef,
        configRemotes,
        setConfigRemotes,
        configLoading,
        setConfigLoading,
        pullDefaults,
        setPullDefaults,
        fileHistorySplitLayout,
        setFileHistorySplitLayout,
        remoteForm,
        setRemoteForm,
        remoteDeleteName,
        setRemoteDeleteName,
        handlePullDefaultsChange,
        handleFileHistorySplitLayoutChange,
        handleRemoteAction,
        handleRemoteFormSubmit,
        handleRemoteDeleteConfirm,
    };
}
