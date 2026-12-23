import { useEffect, useState, type ReactElement } from 'react';
import type { MenuCheckedValueChangeData } from '@fluentui/react-components';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Badge,
  Body1Strong,
  Button,
  Avatar,
  Caption1,
  Option,
  Menu,
  MenuGroup,
  MenuGroupHeader,
  MenuDivider,
  MenuItem,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Title3,
  makeStyles,
  mergeClasses,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  HomeColor,
  ClipboardTaskColor,
  ServiceBellFilled,
  PeopleColor,
  DocumentColor,
  VehicleTruckFilled,
  SettingsColor,
  DocumentBulletListRegular,
  MailInboxRegular,
  ListRegular,
  DatabaseRegular,
  DataBarVerticalRegular,
  AppsListRegular,
  NavigationRegular,
  DismissRegular,
  WeatherMoonFilled,
  WeatherSunnyFilled,
  DesktopRegular,
  ArrowResetRegular,
  SignOutRegular,
  PersonAddRegular,
  DeleteRegular,
} from '@fluentui/react-icons';
import { useAuth, type Role } from '../auth/AuthContext';
import { useIsMobile } from './useIsMobile';
import { getAppTheme, type ThemePreference } from './theme';
import { avatarInitials } from './accountInitials';
import { useThemeMode } from './ThemeModeContext';
import { usePreferences } from './PreferencesContext';
import { BrandMark } from './BrandMark';
import { GridRefreshIndicator } from './GridRefreshIndicator';
import { useTestDataActions } from '../features/settings/testData.api';
import { ROLE_LABELS } from '../features/users/users.api';
import { useDrSelection } from '../features/dr-requests/drSelection';
import { useReports } from '../features/reports/reports.api';
import { getReportIcon } from '../features/reports/reportIcons';
import { Dropdown } from '../components/Dropdown';

const SIDEBAR_WIDTH = 248;
const ICON_RAIL_WIDTH = 60;

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    width: '100%',
    position: 'relative',
    // Never let the shell grow wider than the viewport — on phones that made the page wider than
    // the screen, so <main> (and the grids in it) looked like they stopped short of the right edge.
    overflowX: 'hidden',
  },
  // Full-bleed colored bar across the top, matching the legacy app's
  // App.Theme.Colors.Primary header strip (cmpHeader): brand fill, white text.
  topBar: {
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    height: '56px',
    padding: '0 16px',
    gap: '14px',
    backgroundImage: `linear-gradient(110deg, ${tokens.colorBrandBackground} 0%, ${tokens.colorBrandBackgroundPressed} 100%)`,
    color: tokens.colorNeutralForegroundOnBrand,
    boxShadow: tokens.shadow8,
    zIndex: 110,
    minWidth: 0,
    '@media (max-width: 600px)': {
      padding: '0 8px',
      gap: '8px',
    },
  },
  topBarToggle: {
    color: tokens.colorNeutralForegroundOnBrand,
    ':hover': {
      backgroundColor: 'rgba(255,255,255,0.12)',
      color: tokens.colorNeutralForegroundOnBrand,
    },
  },
  brandMark: {
    display: 'flex',
    borderRadius: tokens.borderRadiusLarge,
    // A light ring keeps the navy tile distinct on both the blue (Test) and red (Production) header.
    boxShadow: '0 0 0 1px rgba(255,255,255,0.55)',
    flexShrink: 0,
  },
  brandTitle: {
    color: tokens.colorNeutralForegroundOnBrand,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    minWidth: 0,
    '@media (max-width: 600px)': {
      fontSize: tokens.fontSizeBase400,
    },
  },
  topBarSpacer: {
    marginLeft: 'auto',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    flexShrink: 0,
    '@media (max-width: 600px)': {
      gap: '6px',
    },
  },
  avatarButton: {
    padding: 0,
    minWidth: 0,
    borderRadius: tokens.borderRadiusCircular,
    ':hover': {
      backgroundColor: 'rgba(255,255,255,0.12)',
    },
  },
  accountDetails: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    padding: '8px 12px',
    minWidth: '240px',
  },
  lowerRow: {
    flexGrow: 1,
    display: 'flex',
    minHeight: 0,
  },
  nav: {
    width: `${SIDEBAR_WIDTH}px`,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
    padding: '12px 8px',
    gap: '2px',
    backgroundColor: tokens.colorNeutralBackground2,
    overflowY: 'auto',
    overflowX: 'hidden',
    transition: 'width 0.18s ease',
  },
  // Desktop-collapsed: narrow icon rail, not fully hidden, so icons stay reachable.
  navCollapsedDesktop: {
    width: `${ICON_RAIL_WIDTH}px`,
  },
  navMobile: {
    position: 'fixed',
    insetBlock: '56px 0',
    left: 0,
    zIndex: 100,
    boxShadow: tokens.shadow28,
    transform: 'translateX(-100%)',
    transition: 'transform 0.2s ease',
  },
  navMobileOpen: {
    transform: 'translateX(0)',
  },
  backdrop: {
    position: 'fixed',
    inset: '56px 0 0 0',
    backgroundColor: 'rgba(0,0,0,0.35)',
    zIndex: 90,
  },
  mobileNavClose: {
    display: 'flex',
    justifyContent: 'flex-end',
    padding: '4px 4px 8px',
  },
  sectionHeader: {
    padding: '16px 12px 4px',
    color: tokens.colorNeutralForeground3,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  navLink: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '8px 12px',
    marginInline: '4px',
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground2,
    textDecoration: 'none',
    fontSize: tokens.fontSizeBase300,
    borderLeft: '3px solid transparent',
    transition: 'background-color 0.1s ease',
  },
  navLinkHover: {
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground3Hover,
    },
  },
  navLinkCollapsed: {
    justifyContent: 'center',
    paddingInline: 0,
  },
  navLinkActive: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    borderLeft: `3px solid ${tokens.colorBrandStroke1}`,
    boxShadow: tokens.shadow2,
  },
  content: {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    minWidth: 0,
  },
  main: {
    flexGrow: 1,
    overflow: 'auto',
    padding: '24px',
    backgroundColor: tokens.colorNeutralBackground3,
    '@media (max-width: 600px)': {
      padding: '16px',
    },
  },
});

type NavItem = {
  to: string;
  label: string;
  end?: boolean;
  icon: ReactElement;
  adminOnly?: boolean;
  /** Only shown to people who are not admins (admins reach the import log from the Logs screen). */
  nonAdminOnly?: boolean;
  /** Only shown when the API offers the local/Test data reset actions (see useTestDataActions). */
  testDataOnly?: boolean;
};

const NAV_ITEMS: { section: string; items: NavItem[] }[] = [
  {
    section: 'Operations',
    items: [
      { to: '/', label: 'Home', end: true, icon: <HomeColor /> },
      { to: '/contracts', label: 'Contracts', icon: <DocumentColor /> },
      { to: '/logs?tab=import', label: 'Import Logs', icon: <MailInboxRegular />, nonAdminOnly: true },
      { to: '/hotels', label: 'Hotels', icon: <ServiceBellFilled style={{ color: tokens.colorPaletteGoldForeground2 }} /> },
      { to: '/clients', label: 'Clients', icon: <PeopleColor /> },
      { to: '/lodging-requests', label: 'Lodging Requests', icon: <ClipboardTaskColor /> },
    ],
  },
  {
    // Admin-only, matching the legacy app: these two nav items are hardcoded
    // Visible: IsUserAdmin — non-admins can't reach them at all, not just
    // the edit actions within.
    section: 'Administration',
    items: [
      { to: '/disaster-responses', label: 'Disaster Responses', icon: <VehicleTruckFilled style={{ color: tokens.colorPaletteRedForeground1 }} />, adminOnly: true },
      { to: '/settings', label: 'Settings', icon: <SettingsColor />, adminOnly: true },
      { to: '/admin/reports', label: 'Reports', icon: <DataBarVerticalRegular />, adminOnly: true },
      { to: '/users', label: 'Users and Roles', icon: <PersonAddRegular />, adminOnly: true },
      { to: '/lookups', label: 'Lookups', icon: <ListRegular />, adminOnly: true },
      { to: '/logs', label: 'Logs', icon: <DocumentBulletListRegular />, adminOnly: true },
      { to: '/deleted-items', label: 'Deleted Items', icon: <DeleteRegular />, adminOnly: true },
      { to: '/test-data', label: 'Test and Training Data', icon: <DatabaseRegular />, adminOnly: true, testDataOnly: true },
    ],
  },
];

const ROLES: Role[] = ['Admin', 'FullAccess', 'Viewer', 'DrUser'];

/** DR-only users get a single screen: their Disaster Responses' lodging requests. */
const DR_USER_NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Requests',
    items: [
      { to: '/', label: 'Lodging Requests', end: true, icon: <ClipboardTaskColor /> },
      { to: '/import-log', label: 'Import Log', icon: <MailInboxRegular /> },
    ],
  },
];

export function AppShell() {
  const styles = useStyles();
  const location = useLocation();
  const { user, isAdmin, setRole, isEntra, canSwitchRole, signOut } = useAuth();
  const navigate = useNavigate();
  const drSelection = useDrSelection();
  const isMobile = useIsMobile();
  const { environment } = getAppTheme();
  const { preference, setPreference } = useThemeMode();
  // The API answers 404 outside local/Test, so the data only arrives where the menu item belongs.
  const { data: testDataActions } = useTestDataActions(isAdmin);

  // DR-only users never see reports, so skip the request for them.
  const { data: reports } = useReports(user.role !== 'DrUser');

  const prefs = usePreferences();
  // Desktop remembers whether the user left the navigation expanded or collapsed; the mobile drawer always starts closed.
  const savedNavOpen = () => prefs.get<boolean>('navOpen') ?? true;
  const [navOpen, setNavOpen] = useState(isMobile ? false : savedNavOpen());

  // Keep nav state sane when crossing the mobile/desktop breakpoint.
  useEffect(() => {
    setNavOpen(isMobile ? false : savedNavOpen());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile]);

  const toggleNav = () => {
    const next = !navOpen;
    setNavOpen(next);
    if (!isMobile) prefs.set('navOpen', next);
  };

  // Light/dark/system follows the user across computers: adopt the saved choice, or upload this browser's existing one once.
  useEffect(() => {
    const saved = prefs.get<ThemePreference>('theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      if (saved !== preference) setPreference(saved);
    } else if (preference !== 'system') {
      prefs.set('theme', preference);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-close the mobile drawer whenever the route changes.
  useEffect(() => {
    if (isMobile) setNavOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // The Reports menu sits between Operations and Administration: reports flagged for the menu (in their display
  // order), then "Show all" for the page that lists every report.
  const navGroups: { section: string; items: NavItem[] }[] = [
    NAV_ITEMS[0],
    {
      section: 'Reports',
      items: [
        ...(reports ?? [])
          .filter((r) => r.showInNav)
          .map((r): NavItem => {
            const Icon = getReportIcon(r.icon);
            return { to: `/reports/${r.id}`, label: r.displayName, icon: <Icon /> };
          }),
        { to: '/reports', label: 'Show all', end: true, icon: <AppsListRegular /> },
      ],
    },
    ...NAV_ITEMS.slice(1),
  ];

  const collapsed = !isMobile && !navOpen;

  const navClassName = mergeClasses(
    styles.nav,
    isMobile ? styles.navMobile : undefined,
    isMobile && navOpen ? styles.navMobileOpen : undefined,
    collapsed ? styles.navCollapsedDesktop : undefined,
  );

  return (
    <div className={styles.root}>
      <header className={styles.topBar}>
        <Tooltip content={navOpen ? 'Collapse navigation' : 'Expand navigation'} relationship="label">
          <Button
            appearance="subtle"
            className={styles.topBarToggle}
            icon={<NavigationRegular />}
            onClick={toggleNav}
          />
        </Tooltip>
        <div className={styles.brandMark}>
          <BrandMark size={32} />
        </div>
        <Title3 className={styles.brandTitle}>Disaster Lodging Management System</Title3>
        <div className={styles.topBarSpacer}>
          {environment !== 'Production' && (
            <Badge color="informative" appearance="filled">
              TEST
            </Badge>
          )}
          {drSelection && drSelection.options.length > 1 && (
            <Dropdown
              aria-label="Disaster Response"
              value={drLabel(drSelection.options.find((d) => d.id === drSelection.selectedId))}
              selectedOptions={drSelection.selectedId ? [String(drSelection.selectedId)] : []}
              onOptionSelect={(_, d) => d.optionValue && drSelection.select(Number(d.optionValue))}
              style={{ minWidth: isMobile ? 140 : 240 }}
            >
              {drSelection.options.map((o) => (
                <Option key={o.id} value={String(o.id)} text={drLabel(o)}>
                  {drLabel(o)}
                </Option>
              ))}
            </Dropdown>
          )}
          <Menu
            checkedValues={{ theme: [preference], role: [user.role] }}
            onCheckedValueChange={(_, d: MenuCheckedValueChangeData) => {
              const value = d.checkedItems[0];
              if (d.name === 'theme' && value) {
                const next = value as ThemePreference;
                setPreference(next);
                prefs.set('theme', next);
              } else if (d.name === 'role' && value) {
                setRole(value as Role);
              }
            }}
          >
            <MenuTrigger disableButtonEnhancement>
              <Tooltip content={user.displayName} relationship="label">
                <Button appearance="subtle" className={styles.avatarButton} aria-label={`Account menu for ${user.displayName}`}>
                  <Avatar name={user.displayName} initials={avatarInitials(user.displayName, user.email)} image={user.photoUrl ? { src: user.photoUrl } : undefined} size={32} />
                </Button>
              </Tooltip>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                <div className={styles.accountDetails}>
                  <Body1Strong>{user.displayName}</Body1Strong>
                  {user.email && <Caption1>{user.email}</Caption1>}
                  <Caption1>
                    {ROLE_LABELS[user.role]} · {isEntra ? 'Microsoft account' : 'Email sign-in'}
                  </Caption1>
                </div>
                <MenuDivider />
                <MenuGroup>
                  <MenuGroupHeader>Theme</MenuGroupHeader>
                  <MenuItemRadio name="theme" value="light" icon={<WeatherSunnyFilled />}>
                    Light
                  </MenuItemRadio>
                  <MenuItemRadio name="theme" value="dark" icon={<WeatherMoonFilled />}>
                    Dark
                  </MenuItemRadio>
                  <MenuItemRadio name="theme" value="system" icon={<DesktopRegular />}>
                    System
                  </MenuItemRadio>
                </MenuGroup>
                <MenuDivider />
                <MenuItem icon={<ArrowResetRegular />} onClick={() => navigate('/reset-settings')}>
                  Reset settings
                </MenuItem>
                {canSwitchRole && (
                  <>
                    <MenuDivider />
                    <MenuGroup>
                      <MenuGroupHeader>Test as role</MenuGroupHeader>
                      {ROLES.map((r) => (
                        <MenuItemRadio key={r} name="role" value={r}>
                          {ROLE_LABELS[r]}
                        </MenuItemRadio>
                      ))}
                    </MenuGroup>
                  </>
                )}
                {signOut && (
                  <>
                    <MenuDivider />
                    <MenuItem icon={<SignOutRegular />} onClick={signOut}>
                      Sign out
                    </MenuItem>
                  </>
                )}
              </MenuList>
            </MenuPopover>
          </Menu>
        </div>
      </header>

      <div className={styles.lowerRow}>
        {isMobile && navOpen && <div className={styles.backdrop} onClick={() => setNavOpen(false)} />}

        <nav className={navClassName}>
          {isMobile && (
            <div className={styles.mobileNavClose}>
              <Tooltip content="Close navigation" relationship="label">
                <Button
                  appearance="subtle"
                  icon={<DismissRegular />}
                  onClick={() => setNavOpen(false)}
                />
              </Tooltip>
            </div>
          )}
          {(user.role === 'DrUser' ? DR_USER_NAV : navGroups).map((group) => {
            const items = group.items.filter(
              (item) => (!item.adminOnly || isAdmin) && (!item.nonAdminOnly || !isAdmin) && (!item.testDataOnly || testDataActions !== undefined),
            );
            if (items.length === 0) return null;
            return (
              <div key={group.section}>
                {!collapsed && <Caption1 className={styles.sectionHeader}>{group.section}</Caption1>}
                {items.map((item) => {
                  const isActive = item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);
                  const link = (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={mergeClasses(
                        styles.navLink,
                        styles.navLinkHover,
                        isActive && styles.navLinkActive,
                        collapsed && styles.navLinkCollapsed,
                      )}
                    >
                      {item.icon}
                      {!collapsed && item.label}
                    </NavLink>
                  );
                  return collapsed ? (
                    <Tooltip key={item.to} content={item.label} relationship="label" positioning="after">
                      {link}
                    </Tooltip>
                  ) : (
                    link
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className={styles.content}>
          <main className={styles.main}>
            <Outlet />
          </main>
        </div>
        <GridRefreshIndicator />
      </div>
    </div>
  );
}

/** A Disaster Response as the header and the DR screens name it: its DRO number, then its name. */
function drLabel(d: { droNumber: string; name: string } | undefined): string {
  return d ? `${d.droNumber} ${d.name}` : 'Disaster Response';
}
