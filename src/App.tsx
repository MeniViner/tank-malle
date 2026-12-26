import { TireAirReminderProvider } from "./components/fillup/TireAirReminder";
import { isActivityDestination, isSettingsSurface } from "./lib/accountRoutes";
import { Atmosphere } from "./components/Atmosphere";
import { VehicleYear, ReminderDetail, IssueDetail } from "./screens/VehicleDetails";
import { Notifications } from "./screens/Notifications";
import { VehicleRecordEditor } from "./components/VehicleRecordEditor";
import { useStats } from "./hooks/useStats";
import { useTabletLayout } from "./hooks/useTabletLayout";
import { usePublishSummary } from "./hooks/usePublishSummary";
import { RouteScroll } from "./components/RouteScroll";
import { AndroidBackNavigation } from "./components/AndroidBackNavigation";
import { isAccountDeletionEntry } from "./lib/accountDeletion";
import { useFirstVehicleSkipped } from "./lib/firstVehicleSkip";
import { lazy, Suspense, useState, useSyncExternalStore } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { useData } from "./context/DataContext";
import { PushNotificationsInvite } from "./components/PushNotificationsSection";
import { Toaster } from "./components/Toaster";
import { StationDirectory } from "./screens/StationDirectory";
import { TabBar } from "./components/TabBar";
import "./tablet-layout.css";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { androidBuild, nativeBuild, pinnedHeaders } from "./lib/native/platform";
import { isDesktopConsole, subscribeDesktopConsole } from "./lib/ownerConsole";
import { Skeleton } from "./components/Card";
import OpenNotification from "./screens/OpenNotification";
import { Splash } from "./screens/Splash";
import { Onboarding } from "./screens/Onboarding";
import { SignIn } from "./screens/SignIn";
const VehicleWizard = lazy(() => import("./screens/VehicleWizard").then((m) => ({ default: m.VehicleWizard })));
import { Home } from "./screens/Home";
import { DemoBanner } from "./components/DemoMode";
import { FillupForm } from "./screens/FillupForm";
import { History } from "./screens/History";
const Maintenance = lazy(() => import("./screens/Maintenance").then(m => ({ default: m.Maintenance })));
const Account = lazy(() => import("./screens/Account").then((m) => ({ default: m.Account })));
const VehicleSharing = lazy(() => import("./screens/VehicleSharing").then(m => ({ default: m.VehicleSharing })));
const VehicleManager = lazy(() => import("./screens/VehicleManager").then((m) => ({ default: m.VehicleManager })));
const VehicleEdit = lazy(() => import("./screens/VehicleEdit").then((m) => ({ default: m.VehicleEdit })));
const ImportData = lazy(() => import("./screens/ImportData").then((m) => ({ default: m.ImportData })));
const Unsynced = lazy(() => import("./screens/Unsynced").then((m) => ({ default: m.Unsynced })));
const Legal = lazy(() => import("./screens/Legal").then((m) => ({ default: m.Legal })));
const Feedback = lazy(() => import("./screens/Feedback").then((m) => ({ default: m.Feedback })));

// Recharts is by far the heaviest dependency and is only needed on one tab,
// so it is split out of the initial bundle.
const Statistics = lazy(() =>
  import("./screens/Statistics").then((m) => ({ default: m.Statistics })),
);

// Admin is a rarely used, read-heavy screen — no reason to ship it to
// everyone's first paint.
const Admin = lazy(() => import("./screens/Admin").then((m) => ({ default: m.Admin })));
const OwnerConsole = lazy(() => import("./screens/OwnerConsole").then(m => ({ default: m.OwnerConsole })));
const DriveStop = lazy(() => import("./screens/DriveStop").then(m => ({default:m.DriveStop})));
const NativeShell = lazy(() => import("./components/NativeShell"));

const ONBOARDING_KEY = "tm.onboarded";
const ALWAYS_REACHABLE = ["/shared-vehicles", "/vehicles/new", "/admin", "/legal", "/account", "/settings", "/feedback", "/notifications"];
const needsFirstVehicle = (pathname: string, vehicleCount: number, skipped = false) => vehicleCount === 0 && !skipped
  && !ALWAYS_REACHABLE.some(path => pathname === path || pathname.startsWith(`${path}/`));

/** Entry screens can replace a route; keep the one atmosphere on that screen. */
function AppAtmosphere() {
  const { pathname, search, state } = useLocation();
  const { user, loading, signingOut } = useAuth();
  const { ready, vehicles, accountDeletionPending } = useData();
  const skipped = useFirstVehicleSkipped(user?.uid);
  const route = pathname.startsWith("/legal") ? pathname : !user ? "/"
    : !loading && !signingOut && ready && accountDeletionPending ? "/account"
    : !loading && !signingOut && ready && needsFirstVehicle(pathname, vehicles.length, skipped) ? "/vehicles/new" : pathname;
  return <Atmosphere route={route} solid={isSettingsSurface(route, route === pathname ? search : '', route === pathname ? state : undefined)} />;
}

export default function App() {
  return (
    <>
      <AppAtmosphere />
      {androidBuild && <div className="android-status-inset" aria-hidden="true" />}
      <AndroidBackNavigation />
      {import.meta.env.VITE_LOCAL_CARE === "1" ? <div className="mx-auto max-w-[430px] bg-warning-soft px-3 py-1.5 text-center text-xs text-warning-ink">תצוגה מקומית · נתוני הדגמה</div> : null}
      {import.meta.env.MODE === 'native-qa' ? <div className={`${androidBuild ? 'native-qa-label ' : ''}pt-safe bg-warning-soft text-center text-xs text-warning-ink`}>סביבת בדיקה</div> : null}
      <RouteScroll />
      <TireAirReminderProvider><Suspense fallback={<Splash />}><Shell /></Suspense></TireAirReminderProvider>
      {/* Mounted unconditionally: this is what registers the service worker,
          so the app is installable and offline-capable before sign-in too. */}
      {nativeBuild ? <Suspense fallback={null}><NativeShell /></Suspense> : <UpdatePrompt />}
      <VehicleRecordEditor />
      <Toaster />
    </>
  );
}

function Shell() {
  const { user, loading, signingOut } = useAuth();
  const { ready, activeVehicle, activeVehicles, vehicles, accountDeletionPending, sharedSelectionPending } = useData();
  const firstVehicleSkipped = useFirstVehicleSkipped(user?.uid);
  const tablet = useTabletLayout();
  const location = useLocation();
  const desktopConsole = useSyncExternalStore(subscribeDesktopConsole, isDesktopConsole) &&
    location.pathname.replace(/\/+$/, "") === "/admin";
  const stats = useStats();
  usePublishSummary(stats);

  const [onboarded, setOnboarded] = useState(() => {
    try {
      return localStorage.getItem(ONBOARDING_KEY) === "1";
    } catch {
      return false;
    }
  });

  // The legal pages must be reachable before signing in — that is exactly
  // when someone wants to read them.
  if (location.pathname.startsWith("/legal")) {
    return (
      <div data-solid-settings="true" className="app-shell mx-auto flex min-h-dvh w-full max-w-[430px] flex-col">
        <Routes>
          <Route path="/legal/:doc" element={<Legal />} />
          <Route path="*" element={<Navigate to="/legal/terms" replace />} />
        </Routes>
      </div>
    );
  }

  if (loading || signingOut) return <Splash />;

  if (desktopConsole) {
    if (accountDeletionPending) return <Navigate to="/account" replace />;
    return <OwnerConsole key={user?.uid ?? 'signed-out'} />;
  }

  if (!user) {
    if (!onboarded && !isAccountDeletionEntry(location) && location.pathname !== "/shared-vehicles") {
      return (
        <Onboarding
          onDone={() => {
            try {
              localStorage.setItem(ONBOARDING_KEY, "1");
            } catch {
              /* storage unavailable */
            }
            setOnboarded(true);
          }}
        />
      );
    }
    return <SignIn />;
  }

  if (!ready) return <Splash />;
  if (accountDeletionPending && location.pathname !== "/account") return <Navigate to="/account" replace />;

  // A signed-in user with no vehicle at all goes straight to the wizard —
  // except on routes that are meaningful without one (admin, legal, account),
  // which must stay reachable, or after "דלג לעכשיו" (someone without a car).
  if (!sharedSelectionPending && needsFirstVehicle(location.pathname, vehicles.length, firstVehicleSkipped)) return <VehicleWizard key={user.uid} firstRun />;

  // Only the four primary destinations keep tabs. Pushed screens have a back control.
  const contextualTankPrefs = location.pathname === "/vehicle" && location.state?.accountReturn === "vehicle"
    && new URLSearchParams(location.search).get("tab") === "prefs";
  const showTabBar = !contextualTankPrefs && !isActivityDestination(location.pathname, location.state) && ["/", "/history", "/stats", "/vehicle", ...(tablet ? ["/stations"] : [])].includes(location.pathname.replace(/\/+$/, "") || "/");

  return (
    <div data-solid-settings={isSettingsSurface(location.pathname, location.search, location.state) || undefined}
      className={`app-shell mx-auto flex min-h-dvh w-full max-w-[430px] flex-col${tablet ? " tablet-shell" : ""}`}
      data-pinned-headers={pinnedHeaders || undefined} data-rail={tablet && showTabBar ? true : undefined}>
      <DemoBanner />
      <Routes>
        <Route path="/" element={<Home tablet={tablet} />} />
        <Route path="/stations" element={<StationDirectory key={activeVehicle?.id} />} />
        <Route path="/vehicle" element={<Maintenance />} />
        <Route path="/vehicle/edit/:vehicleId" element={<VehicleEdit key={user.uid} />} />
        <Route path="/vehicle/years/:year" element={<VehicleYear />} />
        <Route path="/vehicle/reminders/:planId" element={<ReminderDetail />} />
        <Route path="/vehicle/issues/:issueId" element={<IssueDetail />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/open" element={<OpenNotification />} />
        <Route path="/history" element={<History />} />
        <Route
          path="/stats"
          element={
            <Suspense fallback={<StatsFallback />}>
              <Statistics />
            </Suspense>
          }
        />
        <Route path="/account/*" element={<Account />} />
        <Route path="/settings" element={<Navigate to="/account" replace />} />
        <Route path="/settings/profile" element={<Navigate to="/account/profile" replace />} />
        <Route path="/settings/vehicles" element={<VehicleManager />} />
        <Route path="/shared-vehicles" element={<VehicleSharing />} />
        <Route path="/settings/import" element={<ImportData />} />
        <Route path="/settings/unsynced" element={<Unsynced />} />
        <Route path="/legal/:doc" element={<Legal />} />
        <Route path="/feedback" element={<Feedback />} />
        <Route
          path="/admin"
          element={
            <Suspense fallback={<StatsFallback />}>
              <Admin />
            </Suspense>
          }
        />
        <Route path="/vehicles/new" element={<VehicleWizard key={user.uid} />} />
        <Route path="/drive-stop" element={<DriveStop />} />
        <Route path="/fillup/new" element={<FillupForm />} />
        <Route path="/fillup/:fillupId" element={<FillupForm />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {location.pathname === "/" && import.meta.env.PROD && import.meta.env.VITE_USE_EMULATORS !== '1' &&
        import.meta.env.MODE !== 'unified-preview' && !accountDeletionPending
        ? <PushNotificationsInvite key={user.uid} uid={user.uid} /> : null}
      {showTabBar ? <TabBar tablet={tablet} canAddFillup={activeVehicles.length > 0} /> : null}
    </div>
  );
}

function StatsFallback() {
  return (
    <main className="flex flex-1 flex-col gap-3 px-5 pb-[104px] pt-safe">
      <div className="pb-1 pt-4">
        <Skeleton className="h-7 w-36" />
      </div>
      <Skeleton className="h-[46px] rounded-pill" />
      <div className="flex gap-3">
        <Skeleton className="h-[84px] flex-1 rounded-card" />
        <Skeleton className="h-[84px] flex-1 rounded-card" />
      </div>
      <Skeleton className="h-[214px] rounded-card" />
      <Skeleton className="h-[214px] rounded-card" />
    </main>
  );
}
