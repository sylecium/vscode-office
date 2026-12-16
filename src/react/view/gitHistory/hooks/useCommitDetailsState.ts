import { useState } from 'react';
import type { PopupAnchor } from '../util/commitDetailPopup';
import type { GitCommitDetails } from '../types';

/** Détails du commit ouvert dans la fenêtre flottante et position de celle-ci. */
export function useCommitDetailsState() {
    const [detailAnchor, setDetailAnchor] = useState<PopupAnchor | null>(null);
    const [commitDetails, setCommitDetails] = useState<GitCommitDetails | null>(null);
    const [detailsLoading, setDetailsLoading] = useState(false);
    const [detailsError, setDetailsError] = useState<string | null>(null);

    return {
        detailAnchor,
        setDetailAnchor,
        commitDetails,
        setCommitDetails,
        detailsLoading,
        setDetailsLoading,
        detailsError,
        setDetailsError,
    };
}
