'use client';

import React, { createContext, useContext, useState, useCallback, useRef } from 'react';

export type StudioSaveStatus = 'idle' | 'saving' | 'saved' | 'saveError' | 'loadError';

interface StudioProjectState {
    isStudioActive: boolean;
    projectName: string;
    saveStatus: StudioSaveStatus;
}

interface StudioProjectContextValue extends StudioProjectState {
    registerStudioProject: (data: {
        projectName: string;
        saveStatus: StudioSaveStatus;
        onRename: (nextName: string) => void;
    }) => void;
    unregisterStudioProject: () => void;
    renameStudioProject: (nextName: string) => void;
}

const DEFAULT_STATE: StudioProjectState = {
    isStudioActive: false,
    projectName: '',
    saveStatus: 'idle',
};

const StudioProjectContext = createContext<StudioProjectContextValue>({
    ...DEFAULT_STATE,
    registerStudioProject: () => {},
    unregisterStudioProject: () => {},
    renameStudioProject: () => {},
});

export function StudioProjectProvider({ children }: { children: React.ReactNode }) {
    const [state, setState] = useState<StudioProjectState>(DEFAULT_STATE);
    const onRenameRef = useRef<((nextName: string) => void) | null>(null);

    const registerStudioProject = useCallback(
        (data: {
            projectName: string;
            saveStatus: StudioSaveStatus;
            onRename: (nextName: string) => void;
        }) => {
            onRenameRef.current = data.onRename;
            setState((prev) => {
                if (
                    prev.isStudioActive &&
                    prev.projectName === data.projectName &&
                    prev.saveStatus === data.saveStatus
                ) {
                    return prev;
                }
                return {
                    isStudioActive: true,
                    projectName: data.projectName,
                    saveStatus: data.saveStatus,
                };
            });
        },
        []
    );

    const unregisterStudioProject = useCallback(() => {
        onRenameRef.current = null;
        setState((prev) => (prev.isStudioActive ? DEFAULT_STATE : prev));
    }, []);

    const renameStudioProject = useCallback((nextName: string) => {
        onRenameRef.current?.(nextName);
    }, []);

    return (
        <StudioProjectContext.Provider
            value={{
                ...state,
                registerStudioProject,
                unregisterStudioProject,
                renameStudioProject,
            }}
        >
            {children}
        </StudioProjectContext.Provider>
    );
}

export function useStudioProject() {
    return useContext(StudioProjectContext);
}
