import { createContext, useContext } from 'react';

type Controls = {
  enabled: boolean;
  configured: boolean;
  openSetup: (savedId: string) => void;
  presentAtFinish: (savedId: string, next: () => void) => boolean;
};
export const TireAirContext = createContext<Controls | null>(null);
export const useTireAir = () => useContext(TireAirContext);
export type TireAirControls = Controls;
