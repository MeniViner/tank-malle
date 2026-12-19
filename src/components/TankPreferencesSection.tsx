import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import { useTankEstimate } from "../hooks/useTankEstimate";
import { TankPreferenceControls } from "./tank/TankPreferenceControls";

/** The Vehicle screen owns this fit; Home passes its existing estimate directly. */
export function TankPreferencesSection() {
  const { user } = useAuth();
  const { activeVehicle } = useData();
  const { estimate } = useTankEstimate();
  if (!estimate.available) return <p className="tm-vehicle-note">העדפות המיכל אינן זמינות כרגע לרכב הזה.</p>;
  return <div className="v-group" data-testid="vehicle-tank-preferences"><TankPreferenceControls key={`${user?.uid ?? ""}/${activeVehicle?.id ?? ""}`}
    estimate={estimate} embedded /></div>;
}
