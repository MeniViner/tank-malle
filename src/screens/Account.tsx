import { SETTINGS_SURFACE_STATE } from "../lib/accountRoutes";
import { type ComponentType } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { GroupRow } from '../components/DesignPrimitives';
import { AndroidAutoIcon, ArchiveIcon, BellIcon, CarIcon, ChevronEnd, ChevronStart, DeviceIcon, InfoIcon, PumpIcon, ShieldIcon, TabPumpIcon, UserIcon, GaugeIcon } from '../components/icons';
import { AccountActions } from '../components/account/AccountActions';
import { AccountData } from '../components/account/AccountData';
import { TripMeasurement } from '../components/TripMeasurement';
import { AccountFuel } from '../components/account/AccountFuel';
import { AccountIdentity } from '../components/account/AccountIdentity';
import { AccountMore } from '../components/account/AccountMore';
import { AccountDisplay, AccountPrivacy, AccountQuickEntry } from '../components/account/AccountPreferences';
import { CarEntryReminderSetting } from '../components/account/CarEntryReminderSetting';
import { SettingsTransition } from '../components/account/SettingsTransition';
import { useAccountSummary } from '../components/account/useAccountSummary';
import { NotificationSettings } from '../components/NotificationPreferences';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { vehicleLabel } from '../lib/format';
import { isAccountDeletionEntry } from '../lib/accountDeletion';
import { accountCategory, accountCategoryName, ACCOUNT_HUB, SETTINGS_CATEGORIES, settingsRoute, type SettingsCategory } from '../lib/accountRoutes';
import { isEv } from '../lib/vehicle/v3Fields';
import { notificationPreferences } from '../lib/vehicle/notificationPreferences';
import { canCaptureTrips, canOfferCarEntryReminder } from '../lib/native/trips';
import '../account-design.css';
import '../settings-hub.css';

const ICONS: Record<SettingsCategory, ComponentType<{size?: number}>> = {
  profile: UserIcon, display: DeviceIcon, vehicle: PumpIcon, 'android-auto': AndroidAutoIcon, notifications: BellIcon,
  data: ArchiveIcon, privacy: ShieldIcon, about: InfoIcon,
};

/** Identity changes unmount settings, drawers, motion snapshots and requests together. */
export function Account() {
  const { user } = useAuth();
  return <AccountBody key={user?.uid ?? 'signed-out'} />;
}

function AccountBody() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin, claimsLoaded } = useAuth();
  const { accountDeletionPending } = useData();
  const recovery = accountDeletionPending || isAccountDeletionEntry(location);
  const requested = accountCategory(location.pathname);
  const category = recovery ? 'profile' : requested;
  const hub = category === null;
  const available = canCaptureTrips() || canOfferCarEntryReminder();
  if (!recovery && location.pathname !== ACCOUNT_HUB && !requested) return <Navigate to={ACCOUNT_HUB} replace />;
  if (!recovery && location.pathname === ACCOUNT_HUB && location.hash === '#device-notifications') return <Navigate to={settingsRoute('notifications')} replace />;
  if (category === 'android-auto' && !available) return <Navigate to={settingsRoute('vehicle')} replace />;
  const back = () => {
    if (hub) navigate('/');
    else if (location.state?.settingsHub === true && !recovery) navigate(-1);
    else if (!accountDeletionPending) navigate(ACCOUNT_HUB, { replace: true });
  };
  return <div className="settings-account account-page pt-safe" data-testid="account-page">
    <SettingsTransition screen={category ?? 'hub'} hub={hub}>
      <header className="settings-nav">
        <button type="button" className="settings-back" aria-label={hub ? 'חזרה לבית' : 'חזרה להגדרות'} onClick={back} disabled={accountDeletionPending}>
          <span className="settings-back-circle"><ChevronEnd size={19}/></span><span>{hub ? 'בית' : 'הגדרות'}</span>
        </button>
        {hub && <span className="settings-brand"><span>טנק מלא</span><span className="settings-brand-mark" aria-hidden="true"><TabPumpIcon size={21}/></span></span>}
      </header>
      <main className="settings-body">
        <div className="settings-heading"><span className="settings-heading-mark" aria-hidden="true" />
          <h1 tabIndex={-1} lang={category === 'android-auto' ? 'en' : undefined}>{category ? accountCategoryName(category) : 'הגדרות'}</h1>
          {category === 'android-auto' ? <p>החיבור לרכב, מדידת נסיעות ורישום בעצירה.</p> : null}
          {category === 'profile' && !accountDeletionPending ? <p>פרטי החשבון והפעילות בכל הרכבים.</p> : null}
        </div>
        {hub ? <div className="settings-category-layout" data-testid="settings-hub">
          {[SETTINGS_CATEGORIES.slice(0, 5), SETTINGS_CATEGORIES.slice(5)].map((items,i) => <nav className="settings-category-group" key={i} aria-label={i ? 'נתונים, פרטיות ועזרה' : 'חשבון והעדפות'}>
            {items.filter(([id]) => id !== 'android-auto' || available).map(([id,label], index) => {
              const Icon = ICONS[id];
              return <Link key={id} className="settings-category-link" data-first={index === 0} to={settingsRoute(id)} state={{ settingsHub: true }}
                data-setting-key={id} data-testid={`settings-category-${id}`}>
                <span className="settings-tile" aria-hidden="true"><Icon size={22}/></span><span>{label}</span><ChevronStart size={18}/>
              </Link>;
            })}
          </nav>)}
          {claimsLoaded && isAdmin ? <section className="account-section" aria-label="ניהול"><div className="tm-group"><GroupRow testId="account-admin" icon={<ShieldIcon />} title="לוח בקרה" onClick={() => navigate('/admin', {state:SETTINGS_SURFACE_STATE})}/></div></section> : null}
        </div> : <div className="settings-content" data-category={category}>
          {category === 'profile' && <ProfileSection deletionPending={accountDeletionPending} openDelete={isAccountDeletionEntry(location)}/>}
          {category === 'display' && <AccountDisplay/>}
          {category === 'vehicle' && <VehicleSettings/>}
          {category === 'android-auto' && <AndroidAutoSettings/>}
          {category === 'notifications' && <NotificationSettings/>}
          {category === 'data' && <AccountData/>}
          {category === 'privacy' && <AccountPrivacy/>}
          {category === 'about' && <AccountMore/>}
        </div>}
      </main>
    </SettingsTransition>
  </div>;
}

function ProfileSection({deletionPending, openDelete}: {deletionPending: boolean; openDelete: boolean}) {
  const summary = useAccountSummary();
  return <>
    {deletionPending ? <p role="alert" className="account-recovery">מחיקת החשבון ממתינה להשלמה. נתונים שכבר נמחקו לא ישוחזרו. רעננו ונסו שוב דרך ״מחיקת החשבון״ למטה.</p> : <AccountIdentity summary={summary}/>}
    <section className="account-section"><h2 className="account-section-title">גישה לחשבון</h2>
      <div className="tm-group"><AccountActions openDeleteConfirmation={openDelete}/><p className="settings-risk-note">מחיקה קבועה לאחר אימות ואישור.</p></div>
    </section>
  </>;
}

function VehicleSettings() {
  const navigate = useNavigate();
  const { activeVehicle } = useData();
  const label = activeVehicle ? vehicleLabel(activeVehicle) : undefined;
  const electric = isEv(activeVehicle);
  return <>
    <section className="account-section"><h2 className="account-section-title">{activeVehicle ? 'הרכב הפעיל' : 'הרכבים שלי'}</h2><div className="tm-group">
      <GroupRow icon={<CarIcon/>} title="שיתוף רכב" onClick={() => navigate("/shared-vehicles")}/>
      <GroupRow icon={<CarIcon/>} title="הרכבים שלי" value={label} testId="settings-vehicles" onClick={() => navigate('/settings/vehicles', {state:{accountReturn:'vehicle'}})}/>
      {activeVehicle && <GroupRow icon={<UserIcon/>} title="פרטי הרכב" testId="settings-vehicle-details" onClick={() => navigate(`/vehicle/edit/${encodeURIComponent(activeVehicle.id)}`, {state:{accountReturn:'vehicle'}})}/>}
      {activeVehicle && !electric && <GroupRow icon={<GaugeIcon/>} title="מיכל והרגלי תדלוק" subtitle="רזרבה, למידה והעדפה ידנית" testId="settings-tank-preferences" onClick={() => navigate('/vehicle?tab=prefs', {state:{accountReturn:'vehicle'}})}/>}
      {!canCaptureTrips() && !canOfferCarEntryReminder() && activeVehicle ? <GroupRow title="רישום בעצירה" onClick={() => navigate('/drive-stop', {state:SETTINGS_SURFACE_STATE})} /> : null}
    </div></section>
    {activeVehicle && !electric && <AccountFuel key={activeVehicle.id}/>}
    {!electric && <AccountQuickEntry/>}
  </>;
}

function AndroidAutoSettings() {
  const navigate = useNavigate();
  const { settings, activeVehicle } = useData();
  const { user } = useAuth();
  return <>
    {activeVehicle && user ? <TripMeasurement key={`${user.uid}/${activeVehicle.id}`} /> : <p className="account-note">בחרו רכב כדי להגדיר מדידת נסיעות ותזכורת כניסה.</p>}
    <section className="account-section"><h2 className="account-section-title">נהיגה ועצירה</h2><div className="tm-group">
      <GroupRow icon={<CarIcon/>} title="רישום בעצירה" subtitle="להשלמת הטיוטות שנשמרו ברכב" onClick={() => navigate('/drive-stop', {state:SETTINGS_SURFACE_STATE})}/>
      <CarEntryReminderSetting reminders={notificationPreferences(settings).reminders} />
    </div></section>
  </>;
}
