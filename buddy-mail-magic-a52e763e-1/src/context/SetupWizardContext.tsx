import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';

interface SetupWizardContextType {
  open: boolean;
  openWizard: () => void;
  closeWizard: () => void;
}

const SetupWizardContext = createContext<SetupWizardContextType | undefined>(undefined);

export const SetupWizardProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [open, setOpen] = useState(false);

  const openWizard = useCallback(() => setOpen(true), []);
  const closeWizard = useCallback(() => setOpen(false), []);

  const value = useMemo(() => ({ open, openWizard, closeWizard }), [open, openWizard, closeWizard]);

  return (
    <SetupWizardContext.Provider value={value}>
      {children}
    </SetupWizardContext.Provider>
  );
};

export const useSetupWizard = (): SetupWizardContextType => {
  const ctx = useContext(SetupWizardContext);
  if (!ctx) throw new Error('useSetupWizard must be used inside SetupWizardProvider');
  return ctx;
};
