import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  BusFront,
  CalendarDays,
  Car,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Ticket,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  INDIA_STATES_AND_DISTRICTS,
  matchesLocationFilter,
  type LocationSelection,
} from '../constants/indiaLocations.ts';
import {
  defaultImageFor,
  derivePayeeNameFromUpi,
  detectUpiProvider,
  formatINR,
  formatReadableDate,
  todayISODate,
  transportLabel,
} from '../constants/travelData.ts';
import type {
  AdminMobileRequestSummary,
  AdminStats,
  Booking,
  BookingStatus,
  BusCategory,
  ContactInquiry,
  TransportType,
  UpiPaymentSettings,
  Vehicle,
} from '../types/travel.ts';
import { downloadTicketPdf } from '../utils/ticketPdf.ts';
import { AdminCharts } from './AdminCharts.tsx';
import { getStatusDisplay } from './DigitalTicketCard.tsx';
import { EditBookingModal } from './EditBookingModal.tsx';
import { IndiaLocationPicker } from './IndiaLocationPicker.tsx';

interface AdminDashboardProps {
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  onViewTicket: (booking: Booking) => void;
  onPrintTicket: (booking: Booking) => void;
  onVehiclesUpdated: () => void;
  onPaymentSettingsUpdated: () => void;
}

type AdminSection =
  | 'overview'
  | 'bookings'
  | 'buses'
  | 'cars'
  | 'autos'
  | 'payments'
  | 'inquiries';

interface VehicleFormState {
  id?: string;
  type: TransportType;
  name: string;
  registrationNumber: string;
  subtitleOrModel: string;
  from: string;
  to: string;
  departureTime: string;
  arrivalTime: string;
  scheduleMode: 'days' | 'date';
  scheduleDays: string;
  capacity: number;
  availableSeats: number;
  seatsSynced: boolean;
  fare: number;
  driverName: string;
  driverContact: string;
  imageUrl: string;
  amenitiesText: string;
  active: boolean;
}

const BUS_TYPES: BusCategory[] = ['AC', 'Non-AC', 'Sleeper', 'Seater'];

function emptyVehicleForm(type: TransportType): VehicleFormState {
  return {
    type,
    name: '',
    registrationNumber: '',
    subtitleOrModel: type === 'bus' ? 'AC' : '',
    from: '',
    to: '',
    departureTime:
      type === 'bus' ? '08:00 AM' : type === 'car' ? 'Flexible Pickup' : '5 min pickup',
    arrivalTime:
      type === 'bus' ? '11:30 AM' : type === 'car' ? '3h 30m est.' : '25 mins est.',
    scheduleMode: 'days',
    scheduleDays: 'Daily',
    capacity: type === 'bus' ? 40 : type === 'car' ? 4 : 3,
    availableSeats: type === 'bus' ? 40 : type === 'car' ? 4 : 3,
    seatsSynced: true,
    fare: type === 'bus' ? 650 : type === 'car' ? 2500 : 140,
    driverName: '',
    driverContact: '',
    imageUrl: type === 'bus' ? '' : defaultImageFor(type),
    amenitiesText:
      type === 'bus'
        ? 'AC Cabin, USB Charging, Live GPS'
        : type === 'car'
        ? 'AC, Verified Chauffeur, Toll Included'
        : 'Digital Meter, UPI Ready, GPS Tracked',
    active: true,
  };
}

export function AdminDashboard({
  adminToken,
  onSetAdminToken,
  onViewTicket,
  onPrintTicket,
  onVehiclesUpdated,
  onPaymentSettingsUpdated,
}: AdminDashboardProps) {
  const [authStatus, setAuthStatus] = useState<'loading' | 'unclaimed' | 'claimed' | 'env'>(
    'loading'
  );
  const [envConfigured, setEnvConfigured] = useState(false);
  const [hasRecoveryCode, setHasRecoveryCode] = useState(false);
  const [recoveryCreatedAt, setRecoveryCreatedAt] = useState<string | null>(null);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showLoginPasscode, setShowLoginPasscode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Forgot-password / recovery state on login screen
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotMethod, setForgotMethod] = useState<'mobile' | 'key'>('mobile');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [recoverNewPassword, setRecoverNewPassword] = useState('');
  const [recoverConfirmPassword, setRecoverConfirmPassword] = useState('');
  const [showRecoverPassword, setShowRecoverPassword] = useState(false);

  // Mobile-number forgot-password & portal forwarding state
  const [forgotMobile, setForgotMobile] = useState('');
  const [forgotMobileAction, setForgotMobileAction] = useState<'access' | 'password_change'>('access');
  const [forgotForwardNewPwd, setForgotForwardNewPwd] = useState('');
  const [forgotOtpCode, setForgotOtpCode] = useState('');
  const [forgotVerifyMode, setForgotVerifyMode] = useState<'access' | 'change_password'>('access');
  const [forgotVerifyNewPwd, setForgotVerifyNewPwd] = useState('');
  const [forgotVerifyConfirmPwd, setForgotVerifyConfirmPwd] = useState('');
  const [forgotMobileStep, setForgotMobileStep] = useState<'request' | 'verify'>('request');
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Direct "Change Passcode" mode on Sign-In screen (for anyone with current passcode)
  const [changePasscodeMode, setChangePasscodeMode] = useState(false);
  const [rotateCurrentPasscode, setRotateCurrentPasscode] = useState('');
  const [rotateNewPasscode, setRotateNewPasscode] = useState('');
  const [rotateConfirmPasscode, setRotateConfirmPasscode] = useState('');
  const [showRotatePasscode, setShowRotatePasscode] = useState(false);
  const [reloginAfterChange, setReloginAfterChange] = useState(false);

  // Sidebar & sections
  const [activeSection, setActiveSection] = useState<AdminSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Data
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [dashboardNotice, setDashboardNotice] = useState<string | null>(null);

  // Booking search & filters
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingTypeFilter, setBookingTypeFilter] = useState<'all' | TransportType>('all');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'All' | BookingStatus>('All');
  const [bookingDateFilter, setBookingDateFilter] = useState('');

  // Bus search & filters
  const [busSearch, setBusSearch] = useState('');
  const [busFromFilter, setBusFromFilter] = useState<LocationSelection>({ state: '', district: '' });
  const [busToFilter, setBusToFilter] = useState<LocationSelection>({ state: '', district: '' });
  const [busStatusFilter, setBusStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Car & Auto search/status filters
  const [carSearch, setCarSearch] = useState('');
  const [carStatusFilter, setCarStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [autoSearch, setAutoSearch] = useState('');
  const [autoStatusFilter, setAutoStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Booking row actions state
  const [confirmCancelBookingId, setConfirmCancelBookingId] = useState<string | null>(null);
  const [confirmDeleteBookingId, setConfirmDeleteBookingId] = useState<string | null>(null);
  const [updatingBookingId, setUpdatingBookingId] = useState<string | null>(null);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [downloadingBookingId, setDownloadingBookingId] = useState<string | null>(null);

  // Fleet row actions state
  const [confirmDeleteVehicleId, setConfirmDeleteVehicleId] = useState<string | null>(null);
  const [togglingStatusId, setTogglingStatusId] = useState<string | null>(null);

  // Add/Edit vehicle modal
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [vehicleForm, setVehicleForm] = useState<VehicleFormState>(emptyVehicleForm('bus'));
  const [vehicleFormError, setVehicleFormError] = useState<string | null>(null);
  const [savingVehicle, setSavingVehicle] = useState(false);

  // Change password & recovery modal
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const [generatingRecovery, setGeneratingRecovery] = useState(false);
  const [generatedRecoveryCode, setGeneratedRecoveryCode] = useState<string | null>(null);
  const [copiedRecoveryCode, setCopiedRecoveryCode] = useState(false);

  // Recovery mobile & forwarded requests state
  const [mobileConfigured, setMobileConfigured] = useState(false);
  const [mobileHint, setMobileHint] = useState('');
  const [mobileSource, setMobileSource] = useState<'portal' | 'env' | 'none'>('none');
  const [recoveryMobileInput, setRecoveryMobileInput] = useState('');
  const [savingRecoveryMobile, setSavingRecoveryMobile] = useState(false);
  const [pendingMobileRequests, setPendingMobileRequests] = useState<AdminMobileRequestSummary[]>([]);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [issuedOtpMap, setIssuedOtpMap] = useState<Record<string, string>>({});
  const [copiedOtpRequestId, setCopiedOtpRequestId] = useState<string | null>(null);
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);
  const [smsGatewayConfigured, setSmsGatewayConfigured] = useState(false);

  // Portal Mobile OTP password reset state
  const [portalResetMode, setPortalResetMode] = useState<'password' | 'otp'>('password');
  const [portalResetMobile, setPortalResetMobile] = useState('');
  const [portalResetRequestId, setPortalResetRequestId] = useState<string | null>(null);
  const [portalResetOtp, setPortalResetOtp] = useState('');
  const [portalResetNewPwd, setPortalResetNewPwd] = useState('');
  const [portalResetConfirmPwd, setPortalResetConfirmPwd] = useState('');
  const [sendingPortalOtp, setSendingPortalOtp] = useState(false);
  const [confirmingPortalOtp, setConfirmingPortalOtp] = useState(false);
  const [portalOtpDelivery, setPortalOtpDelivery] = useState<{
    smsDispatched: boolean;
    smsGatewayConfigured: boolean;
    channel: string;
    mobileHint: string;
    message: string;
    fallbackOtp?: string;
  } | null>(null);

  // UPI Payment Settings state
  const [upiPayeeName, setUpiPayeeName] = useState('SafarGo Travels');
  const [upiIdInput, setUpiIdInput] = useState('');
  const [upiQrImageUrl, setUpiQrImageUrl] = useState('');
  const [upiPreviewQr, setUpiPreviewQr] = useState('');
  const [upiConfigured, setUpiConfigured] = useState(false);
  const [savingUpiSettings, setSavingUpiSettings] = useState(false);
  const [upiFormError, setUpiFormError] = useState<string | null>(null);
  const [upiAutoStatus, setUpiAutoStatus] = useState<
    'idle' | 'incomplete' | 'saving' | 'accepted' | 'error'
  >('idle');
  const lastSavedUpiSigRef = useRef('');
  const upiDirtyRef = useRef(false);
  const payeeManuallyEditedRef = useRef(false);

  const checkAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status');
      const data = (await res.json()) as {
        mode?: 'env' | 'claimed' | 'unclaimed';
        envConfigured?: boolean;
        hasRecoveryCode?: boolean;
        recoveryCreatedAt?: string | null;
      };
      setAuthStatus(data.mode || 'claimed');
      setEnvConfigured(Boolean(data.envConfigured));
      setHasRecoveryCode(Boolean(data.hasRecoveryCode));
      setRecoveryCreatedAt(data.recoveryCreatedAt ?? null);
    } catch {
      setAuthStatus('claimed');
    }
  }, []);

  useEffect(() => {
    checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    const trimmedUpi = upiIdInput.trim();
    if (!trimmedUpi || upiQrImageUrl.trim()) {
      setUpiPreviewQr('');
      return;
    }
    if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(trimmedUpi)) {
      setUpiPreviewQr('');
      return;
    }
    let active = true;
    const uri = `upi://pay?pa=${encodeURIComponent(trimmedUpi)}&pn=${encodeURIComponent(
      upiPayeeName.trim() || 'SafarGo Travels'
    )}&cu=INR`;
    QRCode.toDataURL(uri, {
      width: 220,
      margin: 1,
      color: { dark: '#0F2942', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setUpiPreviewQr(url);
      })
      .catch(() => {
        if (active) setUpiPreviewQr('');
      });
    return () => {
      active = false;
    };
  }, [upiIdInput, upiPayeeName, upiQrImageUrl]);

  const loadAdminData = useCallback(
    async (token: string) => {
      setLoadingData(true);
      setDashboardError(null);
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [bRes, vRes, iRes, pRes, sRes] = await Promise.all([
          fetch('/api/admin/bookings', { headers }),
          fetch('/api/admin/vehicles', { headers }),
          fetch('/api/admin/inquiries', { headers }),
          fetch('/api/payment-settings'),
          fetch('/api/admin/security', { headers }),
        ]);

        if (bRes.status === 401 || vRes.status === 401) {
          onSetAdminToken(null);
          setAuthError('Session expired. Please sign in again.');
          return;
        }

        const bData = (await bRes.json()) as { bookings?: Booking[]; stats?: AdminStats };
        const vData = (await vRes.json()) as { vehicles?: Vehicle[]; stats?: AdminStats };
        const iData = (await iRes.json()) as { inquiries?: ContactInquiry[] };
        const pData = pRes.ok
          ? ((await pRes.json()) as { settings?: UpiPaymentSettings })
          : null;
        const sData = sRes.ok
          ? ((await sRes.json()) as {
              mobileConfigured?: boolean;
              mobileHint?: string;
              mobileSource?: 'portal' | 'env' | 'none';
              smsGatewayConfigured?: boolean;
              pendingRequests?: AdminMobileRequestSummary[];
            })
          : null;

        setBookings(bData.bookings || []);
        setVehicles(vData.vehicles || []);
        setInquiries(iData.inquiries || []);
        setStats(bData.stats || vData.stats || null);
        if (pData?.settings) {
          const nextPayee = pData.settings.payeeName || 'SafarGo Travels';
          const nextUpi = pData.settings.upiId || '';
          const nextQr = pData.settings.qrImageUrl || '';
          lastSavedUpiSigRef.current = `${nextPayee}|${nextUpi}|${nextQr}`;
          setUpiConfigured(pData.settings.configured);
          if (!upiDirtyRef.current) {
            setUpiPayeeName(nextPayee);
            setUpiIdInput(nextUpi);
            setUpiQrImageUrl(nextQr);
            setUpiAutoStatus(pData.settings.configured && nextUpi ? 'accepted' : 'idle');
          }
        }
        if (sData) {
          setMobileConfigured(Boolean(sData.mobileConfigured));
          setMobileHint(sData.mobileHint || '');
          setMobileSource(sData.mobileSource || 'none');
          setSmsGatewayConfigured(Boolean(sData.smsGatewayConfigured));
          setPendingMobileRequests(sData.pendingRequests || []);
        }
      } catch {
        setDashboardError('Unable to load administrator records.');
      } finally {
        setLoadingData(false);
      }
    },
    [onSetAdminToken]
  );

  useEffect(() => {
    if (!adminToken) return;
    loadAdminData(adminToken);
    const interval = window.setInterval(() => {
      loadAdminData(adminToken);
    }, 15000);
    return () => window.clearInterval(interval);
  }, [adminToken, loadAdminData]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcode.trim().length < 8) {
      setAuthError('Admin passcode must be at least 8 characters long.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Could not initialize admin access.');
        await checkAuthStatus();
        return;
      }
      setPasscode('');
      setConfirmPasscode('');
      setAuthStatus('claimed');
      onSetAdminToken(data.token);
    } catch {
      setAuthError('Network error while setting up admin access.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!passcode.trim()) {
      setAuthError('Please enter the administrator passcode.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Invalid administrator passcode.');
        return;
      }
      setPasscode('');
      onSetAdminToken(data.token);
    } catch {
      setAuthError('Network error during sign in.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRecoverPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!recoveryKeyInput.trim()) {
      setAuthError('Please enter your Backup Recovery Code or Server Recovery Key.');
      return;
    }
    if (recoverNewPassword.trim().length < 8 || recoverNewPassword.trim().length > 64) {
      setAuthError('New password must be between 8 and 64 characters.');
      return;
    }
    if (recoverNewPassword !== recoverConfirmPassword) {
      setAuthError('New passwords do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recoveryKey: recoveryKeyInput.trim(),
          newPassword: recoverNewPassword.trim(),
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        recoveryCodeConsumed?: boolean;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Could not reset admin password.');
        return;
      }
      setRecoveryKeyInput('');
      setRecoverNewPassword('');
      setRecoverConfirmPassword('');
      setForgotMode(false);
      await checkAuthStatus();
      onSetAdminToken(data.token);
      setDashboardNotice(
        data.recoveryCodeConsumed
          ? 'Admin password reset! Your one-time recovery code was consumed — generate a new one in Change Password.'
          : 'Admin password reset successfully.'
      );
    } catch {
      setAuthError('Network error while resetting password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleForwardMobileRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    if (!forgotMobile.trim()) {
      setAuthError('Please enter your registered mobile number.');
      return;
    }
    if (
      forgotMobileAction === 'password_change' &&
      forgotForwardNewPwd.trim() &&
      (forgotForwardNewPwd.trim().length < 8 || forgotForwardNewPwd.trim().length > 64)
    ) {
      setAuthError('Requested new password must be between 8 and 64 characters.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/mobile-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobileNumber: forgotMobile.trim(),
          actionType: forgotMobileAction,
          newPassword:
            forgotMobileAction === 'password_change' && forgotForwardNewPwd.trim()
              ? forgotForwardNewPwd.trim()
              : undefined,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setAuthError(data.error || 'Could not forward mobile recovery request.');
        return;
      }
      setAuthNotice(
        data.message ||
          'Request forwarded to the Admin Portal. Enter the 6-digit verification code once approved.'
      );
      setForgotVerifyMode(forgotMobileAction === 'password_change' ? 'change_password' : 'access');
      setForgotMobileStep('verify');
    } catch {
      setAuthError('Network error while forwarding mobile request.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleVerifyMobileRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    if (!forgotMobile.trim()) {
      setAuthError('Please enter your registered mobile number.');
      return;
    }
    if (!/^\d{6}$/.test(forgotOtpCode.trim())) {
      setAuthError('Please enter the 6-digit verification code.');
      return;
    }

    if (forgotVerifyMode === 'change_password') {
      const typedNew = forgotVerifyNewPwd.trim();
      const hadForwardedPwd =
        forgotMobileAction === 'password_change' && Boolean(forgotForwardNewPwd.trim());
      if (typedNew) {
        if (typedNew.length < 8 || typedNew.length > 64) {
          setAuthError('New password must be between 8 and 64 characters.');
          return;
        }
        if (typedNew !== forgotVerifyConfirmPwd.trim()) {
          setAuthError('New passwords do not match.');
          return;
        }
      } else if (!hadForwardedPwd) {
        setAuthError('Please enter and confirm your new admin password.');
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/mobile-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobileNumber: forgotMobile.trim(),
          verificationCode: forgotOtpCode.trim(),
          mode: forgotVerifyMode,
          newPassword:
            forgotVerifyMode === 'change_password' && forgotVerifyNewPwd.trim()
              ? forgotVerifyNewPwd.trim()
              : undefined,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        passwordUpdated?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Could not verify mobile code.');
        return;
      }

      setForgotMobile('');
      setForgotForwardNewPwd('');
      setForgotOtpCode('');
      setForgotVerifyNewPwd('');
      setForgotVerifyConfirmPwd('');
      setForgotMobileStep('request');
      setForgotMode(false);
      setAuthNotice(null);
      await checkAuthStatus();
      onSetAdminToken(data.token);
      setDashboardNotice(
        data.message ||
          (data.passwordUpdated
            ? 'Password changed and signed in via mobile verification.'
            : 'Signed in to Admin Portal via mobile verification.')
      );
    } catch {
      setAuthError('Network error while verifying mobile code.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const openChangePasswordModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setShowCurrentPwd(false);
    setShowNewPwd(false);
    setReloginAfterChange(false);
    setPasswordError(null);
    setSecurityNotice(null);
    setGeneratedRecoveryCode(null);
    setCopiedRecoveryCode(false);
    setRecoveryMobileInput('');
    setPortalResetMode('password');
    setPortalResetMobile('');
    setPortalResetRequestId(null);
    setPortalResetOtp('');
    setPortalResetNewPwd('');
    setPortalResetConfirmPwd('');
    setPortalOtpDelivery(null);
    setPasswordModalOpen(true);
    checkAuthStatus();
    if (adminToken) {
      fetch('/api/admin/security', {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (
            data: {
              mobileConfigured?: boolean;
              mobileHint?: string;
              mobileSource?: 'portal' | 'env' | 'none';
              smsGatewayConfigured?: boolean;
              pendingRequests?: AdminMobileRequestSummary[];
            } | null
          ) => {
            if (!data) return;
            setMobileConfigured(Boolean(data.mobileConfigured));
            setMobileHint(data.mobileHint || '');
            setMobileSource(data.mobileSource || 'none');
            setSmsGatewayConfigured(Boolean(data.smsGatewayConfigured));
            setPendingMobileRequests(data.pendingRequests || []);
          }
        )
        .catch(() => {
          // ignore secondary modal refresh errors
        });
    }
  };

  const handleSaveRecoveryMobile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPasswordError(null);
    setSecurityNotice(null);
    if (!recoveryMobileInput.trim()) {
      setPasswordError('Enter a 10-digit Indian mobile number to authorize mobile recovery.');
      return;
    }
    setSavingRecoveryMobile(true);
    try {
      const res = await fetch('/api/admin/recovery-mobile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ mobileNumber: recoveryMobileInput.trim() }),
      });
      const data = (await res.json()) as {
        mobileConfigured?: boolean;
        mobileHint?: string;
        mobileSource?: 'portal' | 'env' | 'none';
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setPasswordError(data.error || 'Could not save authorized mobile number.');
        return;
      }
      setMobileConfigured(Boolean(data.mobileConfigured));
      setMobileHint(data.mobileHint || '');
      setMobileSource(data.mobileSource || 'portal');
      setRecoveryMobileInput('');
      setSecurityNotice(data.message || 'Authorized recovery mobile saved.');
    } catch {
      setPasswordError('Network error while saving recovery mobile.');
    } finally {
      setSavingRecoveryMobile(false);
    }
  };

  const handleClearPortalMobile = async () => {
    if (!adminToken) return;
    setPasswordError(null);
    setSecurityNotice(null);
    setSavingRecoveryMobile(true);
    try {
      const res = await fetch('/api/admin/recovery-mobile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ mobileNumber: '' }),
      });
      const data = (await res.json()) as {
        mobileConfigured?: boolean;
        mobileHint?: string;
        mobileSource?: 'portal' | 'env' | 'none';
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setPasswordError(data.error || 'Could not remove recovery mobile.');
        return;
      }
      setMobileConfigured(Boolean(data.mobileConfigured));
      setMobileHint(data.mobileHint || '');
      setMobileSource(data.mobileSource || 'none');
      setSecurityNotice(data.message || 'Portal recovery mobile removed.');
    } catch {
      setPasswordError('Network error while removing recovery mobile.');
    } finally {
      setSavingRecoveryMobile(false);
    }
  };

  const handleApproveMobileRequest = async (id: string, applyImmediately = false) => {
    if (!adminToken) return;
    setPasswordError(null);
    setSecurityNotice(null);
    setProcessingRequestId(id);
    try {
      const res = await fetch(`/api/admin/mobile-requests/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ applyImmediately }),
      });
      const data = (await res.json()) as {
        applied?: boolean;
        token?: string;
        verificationCode?: string;
        otpDelivery?: {
          smsDispatched: boolean;
          smsGatewayConfigured: boolean;
          channel: string;
          mobileHint: string;
          message: string;
        };
        pendingRequests?: AdminMobileRequestSummary[];
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setPasswordError(data.error || 'Could not approve mobile request.');
        return;
      }
      if (data.pendingRequests) {
        setPendingMobileRequests(data.pendingRequests);
      }
      if (data.applied && data.token) {
        onSetAdminToken(data.token);
        setSecurityNotice(data.message || 'Forwarded password change applied to Admin Portal.');
        setDashboardNotice(data.message || 'Forwarded password change applied to Admin Portal.');
      } else {
        if (data.verificationCode) {
          setIssuedOtpMap((prev) => ({ ...prev, [id]: data.verificationCode! }));
        } else {
          setIssuedOtpMap((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
        }
        setSecurityNotice(
          data.otpDelivery?.message ||
            '6-digit verification code generated. Share it with the requester to complete portal access or password reset.'
        );
      }
    } catch {
      setPasswordError('Network error while approving mobile request.');
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleDismissMobileRequest = async (id: string) => {
    if (!adminToken) return;
    setPasswordError(null);
    setProcessingRequestId(id);
    try {
      const res = await fetch(`/api/admin/mobile-requests/${encodeURIComponent(id)}/dismiss`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as {
        pendingRequests?: AdminMobileRequestSummary[];
        error?: string;
      };
      if (!res.ok) {
        setPasswordError(data.error || 'Could not dismiss mobile request.');
        return;
      }
      setPendingMobileRequests(data.pendingRequests || []);
    } catch {
      setPasswordError('Network error while dismissing mobile request.');
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPasswordError(null);

    if (!currentPassword.trim()) {
      setPasswordError('Please enter your current admin password.');
      return;
    }
    if (newPassword.trim().length < 8 || newPassword.trim().length > 64) {
      setPasswordError('New password must be between 8 and 64 characters.');
      return;
    }
    if (newPassword.trim() === currentPassword.trim()) {
      setPasswordError('New password must differ from your current password.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setChangingPassword(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          currentPassword: currentPassword.trim(),
          newPassword: newPassword.trim(),
        }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setPasswordError(data.error || 'Could not update admin password.');
        return;
      }
      if (reloginAfterChange) {
        setPasswordModalOpen(false);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setReloginAfterChange(false);
        setPasscode('');
        setForgotMode(false);
        setChangePasscodeMode(false);
        setAuthError(null);
        setAuthNotice('Admin passcode updated! Sign in below using your new passcode.');
        onSetAdminToken(null);
        await checkAuthStatus();
        return;
      }

      onSetAdminToken(data.token);
      await checkAuthStatus();
      setPasswordModalOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setDashboardNotice('Admin portal password updated successfully.');
    } catch {
      setPasswordError('Network error while updating password.');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSendPortalResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPasswordError(null);
    setSecurityNotice(null);

    if (!mobileConfigured && !portalResetMobile.trim()) {
      setPasswordError('Enter a 10-digit Indian mobile number to receive the password-reset OTP.');
      return;
    }

    setSendingPortalOtp(true);
    try {
      const res = await fetch('/api/admin/portal-reset-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          mobileNumber: portalResetMobile.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        requestId?: string;
        mobileHint?: string;
        otpDelivery?: {
          smsDispatched: boolean;
          smsGatewayConfigured: boolean;
          channel: string;
          mobileHint: string;
          message: string;
        };
        fallbackOtp?: string;
        error?: string;
      };
      if (!res.ok || !data.requestId || !data.otpDelivery) {
        setPasswordError(data.error || 'Could not send password-reset OTP.');
        return;
      }

      setPortalResetRequestId(data.requestId);
      setPortalOtpDelivery({
        ...data.otpDelivery,
        fallbackOtp: data.fallbackOtp,
      });
      setSmsGatewayConfigured(Boolean(data.otpDelivery.smsGatewayConfigured));
      if (!mobileConfigured && data.mobileHint) {
        setMobileConfigured(true);
        setMobileHint(data.mobileHint);
        setMobileSource('portal');
      }
      setSecurityNotice(data.otpDelivery.message);
    } catch {
      setPasswordError('Network error while sending password-reset OTP.');
    } finally {
      setSendingPortalOtp(false);
    }
  };

  const handleConfirmPortalResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPasswordError(null);
    setSecurityNotice(null);

    if (!/^\d{6}$/.test(portalResetOtp.trim())) {
      setPasswordError('Enter the 6-digit OTP sent to your mobile number.');
      return;
    }
    if (portalResetNewPwd.trim().length < 8 || portalResetNewPwd.trim().length > 64) {
      setPasswordError('New password must be between 8 and 64 characters.');
      return;
    }
    if (portalResetNewPwd !== portalResetConfirmPwd) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setConfirmingPortalOtp(true);
    try {
      const res = await fetch('/api/admin/portal-reset-confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          requestId: portalResetRequestId || undefined,
          otpCode: portalResetOtp.trim(),
          newPassword: portalResetNewPwd.trim(),
        }),
      });
      const data = (await res.json()) as { token?: string; message?: string; error?: string };
      if (!res.ok || !data.token) {
        setPasswordError(data.error || 'Could not verify OTP and reset password.');
        return;
      }

      if (reloginAfterChange) {
        setPasswordModalOpen(false);
        setPortalResetOtp('');
        setPortalResetNewPwd('');
        setPortalResetConfirmPwd('');
        setPortalResetRequestId(null);
        setPortalOtpDelivery(null);
        setReloginAfterChange(false);
        setPasscode('');
        setForgotMode(false);
        setChangePasscodeMode(false);
        setAuthError(null);
        setAuthNotice('Admin password reset via mobile OTP! Sign in below using your new passcode.');
        onSetAdminToken(null);
        await checkAuthStatus();
        return;
      }

      onSetAdminToken(data.token);
      await checkAuthStatus();
      setPasswordModalOpen(false);
      setPortalResetOtp('');
      setPortalResetNewPwd('');
      setPortalResetConfirmPwd('');
      setPortalResetRequestId(null);
      setPortalOtpDelivery(null);
      setDashboardNotice(data.message || 'Admin password reset via mobile OTP.');
    } catch {
      setPasswordError('Network error while verifying OTP.');
    } finally {
      setConfirmingPortalOtp(false);
    }
  };

  const handleRotatePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    if (!rotateCurrentPasscode.trim()) {
      setAuthError('Please enter your current administrator passcode.');
      return;
    }
    if (rotateNewPasscode.trim().length < 8 || rotateNewPasscode.trim().length > 64) {
      setAuthError('New passcode must be between 8 and 64 characters.');
      return;
    }
    if (rotateNewPasscode.trim() === rotateCurrentPasscode.trim()) {
      setAuthError('New passcode must be different from your current passcode.');
      return;
    }
    if (rotateNewPasscode !== rotateConfirmPasscode) {
      setAuthError('New passcodes do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/rotate-passcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPasscode: rotateCurrentPasscode.trim(),
          newPasscode: rotateNewPasscode.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !data.ok) {
        setAuthError(data.error || 'Could not update administrator passcode.');
        return;
      }

      setRotateCurrentPasscode('');
      setRotateNewPasscode('');
      setRotateConfirmPasscode('');
      setShowRotatePasscode(false);
      setPasscode('');
      setChangePasscodeMode(false);
      setForgotMode(false);
      await checkAuthStatus();
      setAuthNotice(
        data.message || 'Admin passcode updated! Please sign in below using your new passcode.'
      );
    } catch {
      setAuthError('Network error while updating administrator passcode.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGenerateRecoveryCode = async () => {
    if (!adminToken) return;
    setPasswordError(null);
    setGeneratingRecovery(true);
    setCopiedRecoveryCode(false);
    try {
      const res = await fetch('/api/admin/recovery-code', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as {
        recoveryCode?: string;
        createdAt?: string;
        error?: string;
      };
      if (!res.ok || !data.recoveryCode) {
        setPasswordError(data.error || 'Could not generate a backup recovery code.');
        return;
      }
      setGeneratedRecoveryCode(data.recoveryCode);
      setHasRecoveryCode(true);
      setRecoveryCreatedAt(data.createdAt ?? new Date().toISOString());
    } catch {
      setPasswordError('Network error while generating backup recovery code.');
    } finally {
      setGeneratingRecovery(false);
    }
  };

  const handleCopyRecoveryCode = async () => {
    if (!generatedRecoveryCode) return;
    try {
      await navigator.clipboard.writeText(generatedRecoveryCode);
      setCopiedRecoveryCode(true);
      window.setTimeout(() => setCopiedRecoveryCode(false), 2500);
    } catch {
      // Clipboard API unavailable; user can select & copy manually
    }
  };

  const handleQrFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUpiFormError(null);

    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setUpiFormError('Please upload a PNG, JPG, or WebP QR code image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUpiFormError('Image file is too large (max 5 MB).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setUpiFormError('Could not read the selected image file.');
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 560;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setUpiFormError('Could not process image in this browser.');
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        let encoded = canvas.toDataURL('image/png');
        if (encoded.length > 650_000) {
          encoded = canvas.toDataURL('image/jpeg', 0.86);
        }
        if (encoded.length > 750_000) {
          setUpiFormError('Compressed QR image is still too large. Please upload a smaller image.');
          return;
        }
        setUpiQrImageUrl(encoded);
      };
      img.onerror = () => {
        setUpiFormError('Invalid image file selected.');
      };
      img.src = result;
    };
    reader.onerror = () => {
      setUpiFormError('Could not read the selected QR image.');
    };
    reader.readAsDataURL(file);
  };

  const isValidMerchantVpa = (value: string) =>
    /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(value.trim());

  const handleMerchantUpiChange = (rawValue: string) => {
    setUpiFormError(null);
    upiDirtyRef.current = true;
    const trimmed = rawValue.trim();

    let nextUpi = rawValue.replace(/\s+/g, '');
    let nextPayee = upiPayeeName;
    let extractedUriPayee = '';
    if (/^upi:\/\/pay/i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        const pa = parsed.searchParams.get('pa')?.trim() || '';
        const pn = parsed.searchParams.get('pn')?.trim() || '';
        if (pa) nextUpi = pa;
        if (pn) extractedUriPayee = pn.slice(0, 80);
      } catch {
        // leave raw input for inline validation
      }
    }

    setUpiIdInput(nextUpi);

    if (extractedUriPayee && !payeeManuallyEditedRef.current) {
      nextPayee = extractedUriPayee;
      setUpiPayeeName(extractedUriPayee);
    } else if (isValidMerchantVpa(nextUpi) && !payeeManuallyEditedRef.current) {
      const derived = derivePayeeNameFromUpi(nextUpi);
      if (derived && derived !== 'SafarGo Travels') {
        nextPayee = derived;
        setUpiPayeeName(derived);
      }
    }

    if (!nextUpi) {
      setUpiAutoStatus('idle');
    } else if (isValidMerchantVpa(nextUpi)) {
      const nextSig = `${nextPayee.trim() || 'SafarGo Travels'}|${nextUpi}|${upiQrImageUrl.trim()}`;
      setUpiAutoStatus(nextSig === lastSavedUpiSigRef.current ? 'accepted' : 'saving');
    } else {
      setUpiAutoStatus('incomplete');
    }
  };

  const persistUpiSettings = useCallback(
    async (
      payload: {
        payeeName: string;
        upiId: string;
        qrImageUrl: string;
      },
      options?: { auto?: boolean }
    ) => {
      if (!adminToken) return;
      setUpiFormError(null);
      if (!options?.auto) {
        setDashboardNotice(null);
      }
      setSavingUpiSettings(true);
      setUpiAutoStatus(payload.upiId ? 'saving' : 'idle');
      try {
        const res = await fetch('/api/admin/payment-settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { settings?: UpiPaymentSettings; error?: string };
        if (!res.ok || !data.settings) {
          setUpiFormError(data.error || 'Failed to save UPI payment settings.');
          setUpiAutoStatus('error');
          return;
        }
        const savedSig = `${data.settings.payeeName}|${data.settings.upiId}|${data.settings.qrImageUrl}`;
        lastSavedUpiSigRef.current = savedSig;
        upiDirtyRef.current = false;
        setUpiPayeeName(data.settings.payeeName);
        setUpiIdInput(data.settings.upiId);
        setUpiQrImageUrl(data.settings.qrImageUrl);
        setUpiConfigured(data.settings.configured);
        setUpiAutoStatus(data.settings.configured && data.settings.upiId ? 'accepted' : 'idle');
        onPaymentSettingsUpdated();
        setDashboardNotice(
          data.settings.configured
            ? options?.auto && data.settings.upiId
              ? `UPI settings auto-configured for ${data.settings.upiId} (${data.settings.pspProvider || 'UPI'}) and activated for customer checkout.`
              : 'UPI payment account saved. Customers booking via UPI will pay directly to your configured account.'
            : 'Custom UPI payment settings cleared.'
        );
      } catch {
        setUpiFormError('Network error while saving UPI payment settings.');
        setUpiAutoStatus('error');
      } finally {
        setSavingUpiSettings(false);
      }
    },
    [adminToken, onPaymentSettingsUpdated]
  );

  useEffect(() => {
    if (activeSection !== 'payments' || !adminToken) return;
    const trimmedUpi = upiIdInput.trim();
    const trimmedQr = upiQrImageUrl.trim();
    const trimmedPayee = upiPayeeName.trim() || 'SafarGo Travels';
    const currentSig = `${trimmedPayee}|${trimmedUpi}|${trimmedQr}`;

    if (currentSig === lastSavedUpiSigRef.current) {
      if (trimmedUpi && isValidMerchantVpa(trimmedUpi) && upiConfigured) {
        setUpiAutoStatus('accepted');
      }
      return;
    }

    if (!trimmedUpi || !isValidMerchantVpa(trimmedUpi)) return;

    const timer = window.setTimeout(() => {
      void persistUpiSettings(
        {
          payeeName: trimmedPayee,
          upiId: trimmedUpi,
          qrImageUrl: trimmedQr,
        },
        { auto: true }
      );
    }, 550);

    return () => window.clearTimeout(timer);
  }, [
    activeSection,
    adminToken,
    upiIdInput,
    upiPayeeName,
    upiQrImageUrl,
    upiConfigured,
    persistUpiSettings,
  ]);

  const handleSaveUpiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUpi = upiIdInput.trim();
    const trimmedQr = upiQrImageUrl.trim();
    const trimmedPayee = upiPayeeName.trim() || 'SafarGo Travels';

    if (!trimmedUpi && !trimmedQr) {
      setUpiFormError('Enter your UPI ID or upload a UPI QR code image (or click Clear Settings).');
      return;
    }
    if (trimmedUpi && !isValidMerchantVpa(trimmedUpi)) {
      setUpiFormError('Enter a valid UPI ID (e.g., safargo@okaxis or 9876543210@ybl).');
      return;
    }

    await persistUpiSettings({
      payeeName: trimmedPayee,
      upiId: trimmedUpi,
      qrImageUrl: trimmedQr,
    });
  };

  const handleUpdateBookingStatus = async (bookingId: string, status: BookingStatus) => {
    if (!adminToken) return;
    setDashboardError(null);
    setDashboardNotice(null);
    setUpdatingBookingId(bookingId);
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as {
        booking?: Booking;
        stats?: AdminStats;
        error?: string;
      };
      if (!res.ok || !data.booking) {
        setDashboardError(data.error || `Failed to mark booking as ${status}.`);
        return;
      }
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? data.booking! : b)));
      if (data.stats) setStats(data.stats);
      setConfirmCancelBookingId(null);
      setDashboardNotice(`Booking ${bookingId} updated to ${status}.`);
      await loadAdminData(adminToken);
      onVehiclesUpdated();
    } catch {
      setDashboardError('Network error while updating booking status.');
    } finally {
      setUpdatingBookingId(null);
    }
  };

  const handleDeleteBooking = async (bookingId: string) => {
    if (!adminToken) return;
    setDashboardError(null);
    setDashboardNotice(null);
    setUpdatingBookingId(bookingId);
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as {
        deletedId?: string;
        stats?: AdminStats;
        error?: string;
      };
      if (!res.ok) {
        setDashboardError(data.error || 'Failed to delete booking.');
        return;
      }
      setBookings((prev) => prev.filter((b) => b.id !== bookingId));
      if (data.stats) setStats(data.stats);
      setConfirmDeleteBookingId(null);
      setDashboardNotice(`Booking ${bookingId} deleted permanently.`);
      await loadAdminData(adminToken);
      onVehiclesUpdated();
    } catch {
      setDashboardError('Network error while deleting booking.');
    } finally {
      setUpdatingBookingId(null);
    }
  };

  const handleDownloadPdf = async (booking: Booking) => {
    setDownloadingBookingId(booking.id);
    try {
      await downloadTicketPdf(booking);
    } finally {
      setDownloadingBookingId(null);
    }
  };

  const openAddVehicle = (type: TransportType) => {
    setVehicleForm(emptyVehicleForm(type));
    setVehicleFormError(null);
    setVehicleModalOpen(true);
  };

  const openEditVehicle = (vehicle: Vehicle) => {
    const isIsoDate = Boolean(
      vehicle.scheduleDays && /^\d{4}-\d{2}-\d{2}$/.test(vehicle.scheduleDays)
    );
    setVehicleForm({
      id: vehicle.id,
      type: vehicle.type,
      name: vehicle.name,
      registrationNumber: vehicle.registrationNumber ?? '',
      subtitleOrModel: vehicle.subtitleOrModel,
      from: vehicle.from,
      to: vehicle.to,
      departureTime: vehicle.departureTime,
      arrivalTime: vehicle.arrivalTime,
      scheduleMode: isIsoDate ? 'date' : 'days',
      scheduleDays: vehicle.scheduleDays ?? 'Daily',
      capacity: vehicle.capacity,
      availableSeats: vehicle.availableSeats,
      seatsSynced: false,
      fare: vehicle.fare,
      driverName: vehicle.driverName ?? '',
      driverContact: vehicle.driverContact ?? '',
      imageUrl:
        vehicle.imageUrl === defaultImageFor('bus') && vehicle.type === 'bus'
          ? ''
          : vehicle.imageUrl,
      amenitiesText: vehicle.amenities.join(', '),
      active: vehicle.active,
    });
    setVehicleFormError(null);
    setVehicleModalOpen(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setVehicleFormError(null);
    setDashboardNotice(null);

    const isBus = vehicleForm.type === 'bus';
    if (
      vehicleForm.name.trim().length < 2 ||
      vehicleForm.subtitleOrModel.trim().length < 2 ||
      vehicleForm.from.trim().length < 2 ||
      vehicleForm.to.trim().length < 2
    ) {
      setVehicleFormError(
        'Please enter valid vehicle name, type/model, From City, and To City.'
      );
      return;
    }

    if (isBus && vehicleForm.registrationNumber.trim().length < 3) {
      setVehicleFormError(
        'Please enter a valid Bus Number / Registration Number (e.g., MH-12-SF-4091).'
      );
      return;
    }

    if (isBus && vehicleForm.scheduleDays.trim().length < 2) {
      setVehicleFormError('Please enter Operating Days (e.g., Daily) or choose a Journey Date.');
      return;
    }

    if (vehicleForm.capacity < 1 || vehicleForm.capacity > 80) {
      setVehicleFormError('Capacity / seats must be between 1 and 80.');
      return;
    }

    const effectiveAvailSeats = isBus ? Number(vehicleForm.availableSeats) : Number(vehicleForm.capacity);
    if (effectiveAvailSeats < 0 || effectiveAvailSeats > vehicleForm.capacity) {
      setVehicleFormError('Available seats cannot be negative or exceed Total Seats.');
      return;
    }

    if (vehicleForm.fare < 20) {
      setVehicleFormError('Fare / ticket price must be at least ₹20.');
      return;
    }

    const cleanedReg = vehicleForm.registrationNumber.trim().toUpperCase();
    const payload = {
      type: vehicleForm.type,
      name: vehicleForm.name.trim(),
      registrationNumber: cleanedReg || undefined,
      subtitleOrModel: vehicleForm.subtitleOrModel.trim(),
      from: vehicleForm.from.trim(),
      to: vehicleForm.to.trim(),
      departureTime: vehicleForm.departureTime.trim(),
      arrivalTime: vehicleForm.arrivalTime.trim(),
      scheduleDays: isBus ? vehicleForm.scheduleDays.trim() : undefined,
      capacity: Number(vehicleForm.capacity),
      availableSeats: effectiveAvailSeats,
      fare: Number(vehicleForm.fare),
      driverName: isBus ? vehicleForm.driverName.trim() : undefined,
      driverContact: isBus ? vehicleForm.driverContact.trim() : undefined,
      imageUrl: vehicleForm.imageUrl.trim() || defaultImageFor(vehicleForm.type),
      amenities: vehicleForm.amenitiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      active: vehicleForm.active,
    };

    setSavingVehicle(true);
    try {
      const isEdit = Boolean(vehicleForm.id);
      const url = isEdit
        ? `/api/admin/vehicles/${encodeURIComponent(vehicleForm.id!)}`
        : '/api/admin/vehicles';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        vehicle?: Vehicle;
        stats?: AdminStats;
        error?: string;
      };
      if (!res.ok || !data.vehicle) {
        setVehicleFormError(data.error || 'Could not save vehicle.');
        return;
      }

      if (isEdit) {
        setVehicles((prev) => prev.map((v) => (v.id === data.vehicle!.id ? data.vehicle! : v)));
        setDashboardNotice(`Updated "${data.vehicle.name}" successfully.`);
      } else {
        setVehicles((prev) => [data.vehicle!, ...prev]);
        setDashboardNotice(`Added "${data.vehicle.name}" to the fleet database.`);
      }
      if (data.stats) setStats(data.stats);
      setVehicleModalOpen(false);
      onVehiclesUpdated();
    } catch {
      setVehicleFormError('Network error while saving vehicle.');
    } finally {
      setSavingVehicle(false);
    }
  };

  const handleToggleVehicleStatus = async (vehicle: Vehicle) => {
    if (!adminToken) return;
    setTogglingStatusId(vehicle.id);
    setDashboardError(null);
    setDashboardNotice(null);
    try {
      const res = await fetch(`/api/admin/vehicles/${encodeURIComponent(vehicle.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          type: vehicle.type,
          name: vehicle.name,
          registrationNumber: vehicle.registrationNumber ?? '',
          subtitleOrModel: vehicle.subtitleOrModel,
          from: vehicle.from,
          to: vehicle.to,
          departureTime: vehicle.departureTime,
          arrivalTime: vehicle.arrivalTime,
          scheduleDays: vehicle.scheduleDays,
          capacity: vehicle.capacity,
          availableSeats: vehicle.availableSeats,
          fare: vehicle.fare,
          driverName: vehicle.driverName ?? '',
          driverContact: vehicle.driverContact ?? '',
          imageUrl: vehicle.imageUrl,
          amenities: vehicle.amenities,
          active: !vehicle.active,
        }),
      });
      const data = (await res.json()) as { vehicle?: Vehicle; stats?: AdminStats; error?: string };
      if (!res.ok || !data.vehicle) {
        setDashboardError(data.error || 'Could not update availability.');
        return;
      }
      setVehicles((prev) => prev.map((v) => (v.id === vehicle.id ? data.vehicle! : v)));
      if (data.stats) setStats(data.stats);
      setDashboardNotice(
        `"${data.vehicle.name}" marked ${
          data.vehicle.active ? 'Active (visible to customers)' : 'Inactive (hidden from customers)'
        }.`
      );
      onVehiclesUpdated();
    } catch {
      setDashboardError('Network error while updating vehicle availability.');
    } finally {
      setTogglingStatusId(null);
    }
  };

  const handleDeleteVehicle = async (id: string, name: string) => {
    if (!adminToken) return;
    setDashboardError(null);
    setDashboardNotice(null);
    try {
      const res = await fetch(`/api/admin/vehicles/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as { deletedId?: string; stats?: AdminStats; error?: string };
      if (!res.ok) {
        setDashboardError(data.error || 'Failed to delete vehicle.');
        return;
      }
      setVehicles((prev) => prev.filter((v) => v.id !== id));
      if (data.stats) setStats(data.stats);
      setConfirmDeleteVehicleId(null);
      setDashboardNotice(`Deleted "${name}" from database.`);
      onVehiclesUpdated();
    } catch {
      setDashboardError('Network error while deleting vehicle.');
    }
  };

  // Derived lists
  const allBuses = useMemo(() => vehicles.filter((v) => v.type === 'bus'), [vehicles]);
  const allCars = useMemo(() => vehicles.filter((v) => v.type === 'car'), [vehicles]);
  const allAutos = useMemo(() => vehicles.filter((v) => v.type === 'auto'), [vehicles]);

  const allIndianDistricts = useMemo(
    () => Array.from(new Set(INDIA_STATES_AND_DISTRICTS.flatMap((s) => s.districts))).sort(),
    []
  );

  const filteredBuses = useMemo(() => {
    const q = busSearch.trim().toLowerCase();
    return allBuses.filter((b) => {
      if (!matchesLocationFilter(b.from, busFromFilter)) return false;
      if (!matchesLocationFilter(b.to, busToFilter)) return false;
      if (busStatusFilter === 'active' && !b.active) return false;
      if (busStatusFilter === 'inactive' && b.active) return false;
      if (q) {
        const hay = `${b.name} ${b.registrationNumber ?? ''} ${b.from} ${b.to} ${b.subtitleOrModel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allBuses, busSearch, busFromFilter, busToFilter, busStatusFilter]);

  const filteredCars = useMemo(() => {
    const q = carSearch.trim().toLowerCase();
    return allCars.filter((c) => {
      if (carStatusFilter === 'active' && !c.active) return false;
      if (carStatusFilter === 'inactive' && c.active) return false;
      if (q) {
        const hay = `${c.name} ${c.subtitleOrModel} ${c.registrationNumber ?? ''} ${c.from} ${c.to}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allCars, carSearch, carStatusFilter]);

  const filteredAutos = useMemo(() => {
    const q = autoSearch.trim().toLowerCase();
    return allAutos.filter((a) => {
      if (autoStatusFilter === 'active' && !a.active) return false;
      if (autoStatusFilter === 'inactive' && a.active) return false;
      if (q) {
        const hay = `${a.name} ${a.subtitleOrModel} ${a.registrationNumber ?? ''} ${a.from} ${a.to}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allAutos, autoSearch, autoStatusFilter]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    const digitsOnly = q.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    return bookings.filter((b) => {
      if (bookingStatusFilter !== 'All' && b.status !== bookingStatusFilter) return false;
      if (bookingTypeFilter !== 'all' && b.vehicleType !== bookingTypeFilter) return false;
      if (bookingDateFilter && b.journeyDate !== bookingDateFilter) return false;
      if (q) {
        const hay = `${b.id} ${b.passengerName} +91 ${b.mobileNumber} ${b.mobileNumber} ${b.vehicleName} ${b.from} ${b.to}`.toLowerCase();
        const mobileMatched = digitsOnly.length >= 3 && b.mobileNumber.includes(digitsOnly);
        if (!hay.includes(q) && !mobileMatched) return false;
      }
      return true;
    });
  }, [bookings, bookingSearch, bookingStatusFilter, bookingTypeFilter, bookingDateFilter]);

  // Fallback client computation if stats aren't loaded yet
  const summaryStats = useMemo(() => {
    const todayStr = todayISODate();
    return {
      totalBookings: stats?.totalBookings ?? bookings.length,
      busBookings: stats?.busBookings ?? bookings.filter((b) => b.vehicleType === 'bus').length,
      carBookings: stats?.carBookings ?? bookings.filter((b) => b.vehicleType === 'car').length,
      autoBookings: stats?.autoBookings ?? bookings.filter((b) => b.vehicleType === 'auto').length,
      totalRevenue:
        stats?.totalRevenue ??
        bookings.reduce(
          (sum, b) => (b.status === 'Confirmed' || b.status === 'Completed' ? sum + b.totalFare : sum),
          0
        ),
      todaysBookings:
        stats?.todaysBookings ??
        bookings.filter((b) => b.journeyDate === todayStr || b.createdAt.slice(0, 10) === todayStr)
          .length,
    };
  }, [stats, bookings]);

  const editingVehicleCapacity = useMemo(() => {
    if (!editingBooking) return 12;
    const match = vehicles.find((v) => v.id === editingBooking.vehicleId);
    return match?.capacity ?? 12;
  }, [editingBooking, vehicles]);

  // --- Unauthenticated Login / First-Run Claim / Recovery Screen ---
  if (!adminToken) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center bg-slate-50 px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 shrink-0">
              {authStatus === 'unclaimed' || forgotMode ? (
                <KeyRound className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                {authStatus === 'unclaimed'
                  ? 'Initialize Admin Access'
                  : changePasscodeMode
                  ? 'Change Admin Passcode'
                  : forgotMode
                  ? 'Reset Admin Password'
                  : 'SafarGo Admin Portal'}
              </h1>
              <p className="text-xs text-slate-500">
                {authStatus === 'unclaimed'
                  ? 'First-run setup: claim your administrator passcode'
                  : changePasscodeMode
                  ? 'Verify your current passcode to set a new one, then log in'
                  : forgotMode
                  ? 'Recover access with your mobile number or recovery code'
                  : 'Authorized fleet & booking operations console'}
              </p>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {authNotice && !forgotMode && (
            <div className="mt-5 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{authNotice}</span>
            </div>
          )}

          {authStatus === 'loading' ? (
            <div className="mt-6 h-24 animate-pulse rounded-lg bg-slate-100" />
          ) : authStatus === 'unclaimed' ? (
            <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
              <p className="text-xs leading-relaxed text-slate-600">
                No server passcode is set yet. Choose an administrator passcode (minimum 8
                characters) to manage buses, cars, autos, bookings, and revenue statistics.
              </p>

              <div>
                <label htmlFor="admin-new-pass" className="block text-xs font-semibold text-slate-700">
                  Create Admin Passcode
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-new-pass"
                    type={showLoginPasscode ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPasscode((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showLoginPasscode ? 'Hide passcode' : 'Show passcode'}
                  >
                    {showLoginPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="admin-confirm-pass" className="block text-xs font-semibold text-slate-700">
                  Confirm Passcode
                </label>
                <input
                  id="admin-confirm-pass"
                  type={showLoginPasscode ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {authSubmitting ? 'Securing Portal...' : 'Claim Admin Access'}
              </button>
            </form>
          ) : forgotMode ? (
            <div className="mt-5 space-y-4">
              {authNotice && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{authNotice}</span>
                </div>
              )}

              {/* Recovery Method Switcher */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setForgotMethod('mobile');
                    setAuthError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    forgotMethod === 'mobile'
                      ? 'bg-white text-blue-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Mobile Number
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForgotMethod('key');
                    setAuthError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    forgotMethod === 'key'
                      ? 'bg-white text-blue-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Recovery Code
                </button>
              </div>

              {forgotMethod === 'mobile' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setForgotMobileStep('request');
                        setAuthError(null);
                      }}
                      className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                        forgotMobileStep === 'request'
                          ? 'bg-[#0F2942] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      1. Forward to Portal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotMobileStep('verify');
                        setAuthError(null);
                      }}
                      className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                        forgotMobileStep === 'verify'
                          ? 'bg-[#0F2942] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      2. Enter 6-Digit Code
                    </button>
                  </div>

                  {forgotMobileStep === 'request' ? (
                    <form onSubmit={handleForwardMobileRequest} className="space-y-3.5">
                      <div>
                        <label
                          htmlFor="forgot-mobile-num"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Registered Mobile Number *
                        </label>
                        <input
                          id="forgot-mobile-num"
                          type="tel"
                          inputMode="numeric"
                          required
                          value={forgotMobile}
                          onChange={(e) => setForgotMobile(e.target.value)}
                          placeholder="e.g. 9876543210"
                          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>

                      <div>
                        <span className="block text-xs font-semibold text-slate-700">
                          What do you want to do?
                        </span>
                        <div className="mt-1.5 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setForgotMobileAction('access')}
                            className={`rounded-lg border px-3 py-2 text-left text-xs font-semibold cursor-pointer ${
                              forgotMobileAction === 'access'
                                ? 'border-blue-600 bg-blue-50 text-blue-800'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            Access Account
                            <span className="mt-0.5 block text-[10px] font-normal text-slate-500">
                              Sign in with code
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setForgotMobileAction('password_change')}
                            className={`rounded-lg border px-3 py-2 text-left text-xs font-semibold cursor-pointer ${
                              forgotMobileAction === 'password_change'
                                ? 'border-blue-600 bg-blue-50 text-blue-800'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            Change Password
                            <span className="mt-0.5 block text-[10px] font-normal text-slate-500">
                              Forward reset to portal
                            </span>
                          </button>
                        </div>
                      </div>

                      {forgotMobileAction === 'password_change' && (
                        <div>
                          <label
                            htmlFor="forgot-forward-pwd"
                            className="block text-xs font-semibold text-slate-700"
                          >
                            New Password to Forward (optional, min 8 chars)
                          </label>
                          <div className="relative mt-1.5">
                            <input
                              id="forgot-forward-pwd"
                              type={showRecoverPassword ? 'text' : 'password'}
                              minLength={8}
                              maxLength={64}
                              value={forgotForwardNewPwd}
                              onChange={(e) => setForgotForwardNewPwd(e.target.value)}
                              placeholder="Enter desired new password"
                              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                            />
                            <button
                              type="button"
                              onClick={() => setShowRecoverPassword((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                              aria-label={showRecoverPassword ? 'Hide password' : 'Show password'}
                            >
                              {showRecoverPassword ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={authSubmitting}
                        className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                      >
                        {authSubmitting
                          ? 'Forwarding Request...'
                          : 'Forward Request to Admin Portal'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyMobileRecovery} className="space-y-3.5">
                      <div>
                        <label
                          htmlFor="verify-mobile-num"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Registered Mobile Number *
                        </label>
                        <input
                          id="verify-mobile-num"
                          type="tel"
                          inputMode="numeric"
                          required
                          value={forgotMobile}
                          onChange={(e) => setForgotMobile(e.target.value)}
                          placeholder="e.g. 9876543210"
                          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="verify-mobile-otp"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          6-Digit Verification Code *
                        </label>
                        <input
                          id="verify-mobile-otp"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          value={forgotOtpCode}
                          onChange={(e) =>
                            setForgotOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="Enter 6-digit code from Admin Portal"
                          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-center font-mono-tabular text-base font-bold tracking-widest text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setForgotVerifyMode('access')}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-semibold cursor-pointer ${
                            forgotVerifyMode === 'access'
                              ? 'border-blue-600 bg-blue-50 text-blue-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          Access Account
                        </button>
                        <button
                          type="button"
                          onClick={() => setForgotVerifyMode('change_password')}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-semibold cursor-pointer ${
                            forgotVerifyMode === 'change_password'
                              ? 'border-blue-600 bg-blue-50 text-blue-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          Change Password
                        </button>
                      </div>

                      {forgotVerifyMode === 'change_password' && (
                        <div className="space-y-3">
                          <div>
                            <label
                              htmlFor="verify-new-pwd"
                              className="block text-xs font-semibold text-slate-700"
                            >
                              New Password{' '}
                              {forgotMobileAction === 'password_change' &&
                              forgotForwardNewPwd.trim()
                                ? '(optional — already forwarded)'
                                : '*'}
                            </label>
                            <div className="relative mt-1">
                              <input
                                id="verify-new-pwd"
                                type={showRecoverPassword ? 'text' : 'password'}
                                minLength={8}
                                maxLength={64}
                                value={forgotVerifyNewPwd}
                                onChange={(e) => setForgotVerifyNewPwd(e.target.value)}
                                placeholder="Minimum 8 characters"
                                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                              />
                              <button
                                type="button"
                                onClick={() => setShowRecoverPassword((v) => !v)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                aria-label={showRecoverPassword ? 'Hide password' : 'Show password'}
                              >
                                {showRecoverPassword ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>

                          {forgotVerifyNewPwd.trim().length > 0 && (
                            <div>
                              <label
                                htmlFor="verify-confirm-pwd"
                                className="block text-xs font-semibold text-slate-700"
                              >
                                Confirm New Password *
                              </label>
                              <input
                                id="verify-confirm-pwd"
                                type={showRecoverPassword ? 'text' : 'password'}
                                minLength={8}
                                maxLength={64}
                                value={forgotVerifyConfirmPwd}
                                onChange={(e) => setForgotVerifyConfirmPwd(e.target.value)}
                                placeholder="Re-enter new password"
                                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={authSubmitting}
                        className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                      >
                        {authSubmitting
                          ? 'Verifying...'
                          : forgotVerifyMode === 'change_password'
                          ? 'Change Password & Sign In'
                          : 'Access Admin Portal'}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <form onSubmit={handleRecoverPassword} className="space-y-4">
                  <div>
                    <label
                      htmlFor="admin-recovery-key"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Backup Recovery Code or Server Recovery Key
                    </label>
                    <input
                      id="admin-recovery-key"
                      type="text"
                      required
                      value={recoveryKeyInput}
                      onChange={(e) => setRecoveryKeyInput(e.target.value)}
                      placeholder="e.g. SFG-XXXX-XXXX-XXXX"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono-tabular text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="recover-new-pass"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      New Admin Password (min 8 characters)
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="recover-new-pass"
                        type={showRecoverPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={64}
                        value={recoverNewPassword}
                        onChange={(e) => setRecoverNewPassword(e.target.value)}
                        placeholder="Enter new password"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRecoverPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={showRecoverPassword ? 'Hide password' : 'Show password'}
                      >
                        {showRecoverPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="recover-confirm-pass"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="recover-confirm-pass"
                      type={showRecoverPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={64}
                      value={recoverConfirmPassword}
                      onChange={(e) => setRecoverConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    {authSubmitting ? 'Resetting Password...' : 'Reset Password & Sign In'}
                  </button>
                </form>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 space-y-1.5">
                <p className="font-semibold text-slate-800">
                  How Mobile &amp; Owner Recovery Works
                </p>
                <p>
                  Enter an authorized admin mobile number to forward an access or password-change
                  request to the Admin Portal, or ask an active admin to share the 6-digit approval
                  code. Site owners can also update{' '}
                  <code className="font-mono-tabular font-semibold text-slate-900">
                    ADMIN_PASSCODE
                  </code>{' '}
                  or{' '}
                  <code className="font-mono-tabular font-semibold text-slate-900">ADMIN_MOBILE</code>{' '}
                  in <span className="font-semibold text-slate-800">Settings → Secrets</span>.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign In
              </button>
            </div>
          ) : changePasscodeMode ? (
            <form onSubmit={handleRotatePasscode} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="rotate-cur-pass"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Current Administrator Passcode *
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="rotate-cur-pass"
                    type={showRotatePasscode ? 'text' : 'password'}
                    required
                    value={rotateCurrentPasscode}
                    onChange={(e) => setRotateCurrentPasscode(e.target.value)}
                    placeholder="Enter current passcode"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRotatePasscode((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showRotatePasscode ? 'Hide passcodes' : 'Show passcodes'}
                  >
                    {showRotatePasscode ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="rotate-new-pass"
                  className="block text-xs font-semibold text-slate-700"
                >
                  New Passcode (min 8 characters) *
                </label>
                <input
                  id="rotate-new-pass"
                  type={showRotatePasscode ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={64}
                  value={rotateNewPasscode}
                  onChange={(e) => setRotateNewPasscode(e.target.value)}
                  placeholder="Enter new passcode"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="rotate-cfm-pass"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Confirm New Passcode *
                </label>
                <input
                  id="rotate-cfm-pass"
                  type={showRotatePasscode ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={64}
                  value={rotateConfirmPasscode}
                  onChange={(e) => setRotateConfirmPasscode(e.target.value)}
                  placeholder="Re-enter new passcode"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {authSubmitting ? 'Updating Passcode...' : 'Save New Passcode & Go to Login'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setChangePasscodeMode(false);
                  setAuthError(null);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="admin-pass" className="block text-xs font-semibold text-slate-700">
                    Administrator Passcode
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(true);
                      setChangePasscodeMode(false);
                      setAuthError(null);
                      setAuthNotice(null);
                    }}
                    className="text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="admin-pass"
                    type={showLoginPasscode ? 'text' : 'password'}
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter admin passcode"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPasscode((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showLoginPasscode ? 'Hide passcode' : 'Show passcode'}
                  >
                    {showLoginPasscode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full rounded-lg bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {authSubmitting ? 'Verifying...' : 'Sign In to Dashboard'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setChangePasscodeMode(true);
                  setForgotMode(false);
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5 text-blue-700" />
                Change Passcode Before Signing In
              </button>

              <p className="text-center text-[11px] text-slate-500">
                Locked out?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(true);
                    setChangePasscodeMode(false);
                    setAuthError(null);
                    setAuthNotice(null);
                  }}
                  className="font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Reset via mobile number or recovery code
                </button>
              </p>
            </form>
          )}
        </div>
      </div>
    );
  }

  const navItems: {
    id: AdminSection;
    label: string;
    count?: number;
    Icon: typeof LayoutDashboard;
  }[] = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'bookings', label: 'Bookings', count: bookings.length, Icon: ClipboardList },
    { id: 'buses', label: 'Bus Management', count: allBuses.length, Icon: BusFront },
    { id: 'cars', label: 'Car Management', count: allCars.length, Icon: Car },
    { id: 'autos', label: 'Auto Management', count: allAutos.length, Icon: BarChart3 },
    { id: 'payments', label: 'UPI Payments', Icon: QrCode },
    { id: 'inquiries', label: 'Inquiries', count: inquiries.length, Icon: MessageSquare },
  ];

  const isBus = vehicleForm.type === 'bus';
  const sectionTitles: Record<AdminSection, { title: string; subtitle: string }> = {
    overview: {
      title: 'Dashboard Overview',
      subtitle: 'Real-time booking KPIs, transport revenue analytics, and recent reservations',
    },
    bookings: {
      title: 'Booking Management',
      subtitle: 'Search, filter, edit, confirm, cancel, delete, print, and download passenger tickets',
    },
    buses: {
      title: 'Bus Fleet Management',
      subtitle: 'Add buses by name, assign registration numbers, update routes, seats, fares, and visibility',
    },
    cars: {
      title: 'Car Fleet Management',
      subtitle: 'Manage sedans, SUVs, registration numbers, passenger capacities, fares, and availability',
    },
    autos: {
      title: 'Auto Rickshaw Management',
      subtitle: 'Manage auto rickshaws, auto numbers, local routes, fares, and availability',
    },
    payments: {
      title: 'UPI Payment Settings',
      subtitle: 'Configure your UPI ID and QR code so customer UPI bookings pay directly into your account',
    },
    inquiries: {
      title: 'Customer Inquiries',
      subtitle: 'Support messages submitted via the Contact page',
    },
  };

  return (
    <div className="min-h-[85vh] bg-slate-50">
      <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
        {/* Desktop Left Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between border-r border-slate-800/10 bg-[#0F2942] text-white min-h-[85vh]">
          <div className="p-5 space-y-6">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-orange-400">
                SafarGo Operations
              </p>
              <h2 className="mt-1 font-display text-lg font-extrabold text-white">
                Admin Console
              </h2>
            </div>

            <nav aria-label="Admin dashboard navigation" className="space-y-1">
              {navItems.map(({ id, label, count, Icon }) => {
                const active = activeSection === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveSection(id)}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-700 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{label}</span>
                    </span>
                    {typeof count === 'number' && (
                      <span
                        className={`font-mono-tabular text-[11px] font-bold ${
                          active ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="border-t border-white/10 p-4 space-y-2">
            <button
              type="button"
              onClick={openChangePasswordModal}
              className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <KeyRound className="h-4 w-4 shrink-0 text-blue-300" />
                <span>Change Password</span>
              </span>
              {pendingMobileRequests.length > 0 && (
                <span className="rounded-md bg-orange-500 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                  {pendingMobileRequests.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onSetAdminToken(null)}
              className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-red-500/20 hover:text-white cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0 text-orange-400" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Mobile / Tablet Navigation Header */}
        <div className="border-b border-slate-200 bg-[#0F2942] px-4 py-3 text-white lg:hidden">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-orange-400">
                SafarGo Operations
              </p>
              <p className="font-display text-base font-bold">
                {sectionTitles[activeSection].title}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Menu className="h-4 w-4" />
              Menu
            </button>
          </div>

          {mobileMenuOpen && (
            <div className="mt-3 space-y-1 border-t border-white/10 pt-3">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {navItems.map(({ id, label, count, Icon }) => {
                  const active = activeSection === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setActiveSection(id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer ${
                        active ? 'bg-blue-700 text-white' : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </span>
                      {typeof count === 'number' && (
                        <span className="font-mono-tabular text-[11px] opacity-80">{count}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openChangePasswordModal();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Change Password
                </button>
                <button
                  type="button"
                  onClick={() => onSetAdminToken(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-500/25 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
          {/* Top Action Header */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-blue-700">
                SafarGo Travels · Admin Dashboard
              </p>
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
                {sectionTitles[activeSection].title}
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">
                {sectionTitles[activeSection].subtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openAddVehicle('bus')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add Bus
              </button>
              <button
                type="button"
                onClick={() => openAddVehicle('car')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add Car
              </button>
              <button
                type="button"
                onClick={() => openAddVehicle('auto')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add Auto
              </button>
              <button
                type="button"
                onClick={() => adminToken && loadAdminData(adminToken)}
                disabled={loadingData}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={openChangePasswordModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Change Password
                {pendingMobileRequests.length > 0 && (
                  <span className="rounded bg-orange-600 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                    {pendingMobileRequests.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {dashboardError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{dashboardError}</span>
            </div>
          )}

          {dashboardNotice && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{dashboardNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setDashboardNotice(null)}
                className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                aria-label="Dismiss notice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* SECTION 1: OVERVIEW (6 Stats Cards + Charts + Recent Bookings) */}
          {activeSection === 'overview' && (
            <div className="space-y-6">
              {/* 6 Requested Statistics Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Total Bookings</span>
                    <ClipboardList className="h-4 w-4 text-blue-700" />
                  </div>
                  <div className="mt-1.5 font-mono-tabular text-3xl font-extrabold text-slate-900">
                    {summaryStats.totalBookings}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    <span className="font-mono-tabular font-semibold text-emerald-700">
                      {stats?.confirmedBookings ?? 0} confirmed
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono-tabular font-semibold text-amber-700">
                      {stats?.pendingBookings ?? 0} pending
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Bus Bookings</span>
                    <BusFront className="h-4 w-4 text-blue-700" />
                  </div>
                  <div className="mt-1.5 font-mono-tabular text-3xl font-extrabold text-blue-700">
                    {summaryStats.busBookings}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Across {allBuses.length} registered buses ({allBuses.filter((b) => b.active).length} active)
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Car Bookings</span>
                    <Car className="h-4 w-4 text-[#0F2942]" />
                  </div>
                  <div className="mt-1.5 font-mono-tabular text-3xl font-extrabold text-slate-900">
                    {summaryStats.carBookings}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Across {allCars.length} fleet cars ({allCars.filter((c) => c.active).length} active)
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Auto Bookings</span>
                    <Ticket className="h-4 w-4 text-orange-600" />
                  </div>
                  <div className="mt-1.5 font-mono-tabular text-3xl font-extrabold text-orange-600">
                    {summaryStats.autoBookings}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Across {allAutos.length} auto rickshaws ({allAutos.filter((a) => a.active).length} active)
                  </div>
                </div>

                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-blue-900">
                    <span>Total Revenue</span>
                    <BarChart3 className="h-4 w-4 text-blue-700" />
                  </div>
                  <div className="mt-1.5 font-mono-tabular text-3xl font-extrabold text-blue-700">
                    {formatINR(summaryStats.totalRevenue)}
                  </div>
                  <div className="mt-1 text-xs text-blue-800/80">
                    Confirmed &amp; completed trips combined
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Today&apos;s Bookings</span>
                    <CalendarDays className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-1.5 font-mono-tabular text-3xl font-extrabold text-slate-900">
                    {summaryStats.todaysBookings}
                  </div>
                  <div className="mt-1 font-mono-tabular text-xs text-slate-500">
                    Date: {formatReadableDate(todayISODate())}
                  </div>
                </div>
              </div>

              {/* Analytics Charts */}
              <AdminCharts bookings={bookings} />

              {/* Recent Bookings Quick View */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Recent Bookings
                    </h3>
                    <p className="text-xs text-slate-500">
                      Latest customer reservations across Bus, Car, and Auto
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection('bookings')}
                    className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
                  >
                    Manage All Bookings
                  </button>
                </div>

                {bookings.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No bookings recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <th className="px-4 py-3">Booking ID</th>
                          <th className="px-4 py-3">Passenger</th>
                          <th className="px-4 py-3">Mode &amp; Vehicle</th>
                          <th className="px-4 py-3">Route</th>
                          <th className="px-4 py-3">Journey Date</th>
                          <th className="px-4 py-3 text-right">Fare</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Ticket</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bookings.slice(0, 6).map((b) => {
                          const { textClass, Icon, iconClass } = getStatusDisplay(b.status);
                          return (
                            <tr key={b.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3 font-mono-tabular text-xs font-bold text-slate-900 whitespace-nowrap">
                                {b.id}
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-medium text-slate-900">{b.passengerName}</div>
                                <div className="font-mono-tabular text-xs text-slate-500">
                                  +91 {b.mobileNumber}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs">
                                <span className="font-semibold text-blue-700">
                                  {transportLabel(b.vehicleType)}
                                </span>{' '}
                                · <span className="text-slate-700">{b.vehicleName}</span>
                              </td>
                              <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                                {b.from} → {b.to}
                              </td>
                              <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                                {formatReadableDate(b.journeyDate)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                                {formatINR(b.totalFare)}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 text-xs font-semibold ${textClass}`}
                                >
                                  <Icon className={`h-3.5 w-3.5 ${iconClass}`} />
                                  {b.status}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onViewTicket(b)}
                                  className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                                >
                                  View Ticket
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 2: BOOKING MANAGEMENT TABLE */}
          {activeSection === 'bookings' && (
            <div className="space-y-4">
              {/* Search and Filters */}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                  <div className="relative md:col-span-5">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={bookingSearch}
                      onChange={(e) => setBookingSearch(e.target.value)}
                      placeholder="Search passenger name, mobile, Booking ID, vehicle..."
                      aria-label="Search bookings"
                      className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={bookingTypeFilter}
                      onChange={(e) =>
                        setBookingTypeFilter(e.target.value as typeof bookingTypeFilter)
                      }
                      aria-label="Filter bookings by transport type"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                    >
                      <option value="all">All Modes</option>
                      <option value="bus">Bus</option>
                      <option value="car">Car</option>
                      <option value="auto">Auto</option>
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={bookingStatusFilter}
                      onChange={(e) =>
                        setBookingStatusFilter(e.target.value as typeof bookingStatusFilter)
                      }
                      aria-label="Filter bookings by status"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                    >
                      <option value="All">All Statuses</option>
                      <option value="Confirmed">Confirmed</option>
                      <option value="Pending">Pending</option>
                      <option value="Cancelled">Cancelled</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>

                  <div className="md:col-span-3 flex items-center gap-2">
                    <input
                      type="date"
                      value={bookingDateFilter}
                      onChange={(e) => setBookingDateFilter(e.target.value)}
                      aria-label="Filter bookings by journey date"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs font-semibold text-slate-700"
                    />
                    {(bookingSearch ||
                      bookingTypeFilter !== 'all' ||
                      bookingStatusFilter !== 'All' ||
                      bookingDateFilter) && (
                      <button
                        type="button"
                        onClick={() => {
                          setBookingSearch('');
                          setBookingTypeFilter('all');
                          setBookingStatusFilter('All');
                          setBookingDateFilter('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {loadingData && bookings.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                  Loading bookings...
                </div>
              ) : filteredBookings.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
                  <p className="font-display text-base font-bold text-slate-900">
                    No bookings match the current search or filter
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Try adjusting the search query, mode, status, or journey date.
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop Full 12-Column Booking Table */}
                  <div className="hidden lg:block overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                            <th className="px-3 py-3 whitespace-nowrap">Booking ID</th>
                            <th className="px-3 py-3 whitespace-nowrap">Passenger Name</th>
                            <th className="px-3 py-3 whitespace-nowrap">Mobile Number</th>
                            <th className="px-3 py-3 whitespace-nowrap">Transport Type</th>
                            <th className="px-3 py-3 whitespace-nowrap">Vehicle Name</th>
                            <th className="px-3 py-3 whitespace-nowrap">From</th>
                            <th className="px-3 py-3 whitespace-nowrap">To</th>
                            <th className="px-3 py-3 whitespace-nowrap">Journey Date</th>
                            <th className="px-3 py-3 text-center whitespace-nowrap">Passengers</th>
                            <th className="px-3 py-3 text-right whitespace-nowrap">Fare</th>
                            <th className="px-3 py-3 whitespace-nowrap">Booking Status</th>
                            <th className="px-3 py-3 text-right whitespace-nowrap">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredBookings.map((b) => {
                            const canCancel = b.status === 'Pending' || b.status === 'Confirmed';
                            const isConfirmingCancel = confirmCancelBookingId === b.id;
                            const isConfirmingDelete = confirmDeleteBookingId === b.id;
                            const isBusy = updatingBookingId === b.id;
                            const { textClass, Icon, iconClass } = getStatusDisplay(b.status);

                            return (
                              <tr key={b.id} className="hover:bg-slate-50/70">
                                <td className="px-3 py-3 font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                                  {b.id}
                                </td>
                                <td className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap">
                                  {b.passengerName}
                                </td>
                                <td className="px-3 py-3 font-mono-tabular text-slate-700 whitespace-nowrap">
                                  +91 {b.mobileNumber}
                                </td>
                                <td className="px-3 py-3 font-semibold text-blue-700 whitespace-nowrap">
                                  {transportLabel(b.vehicleType)}
                                  {b.vehicleType === 'car' && b.tripType ? (
                                    <span className="block text-[10px] font-normal text-slate-500">
                                      {b.tripType}
                                    </span>
                                  ) : null}
                                </td>
                                <td className="px-3 py-3">
                                  <div className="font-medium text-slate-800 whitespace-nowrap">
                                    {b.vehicleName}
                                  </div>
                                  {b.seatNumbers.length > 0 && (
                                    <div className="font-mono-tabular text-[10px] text-slate-500">
                                      Seats: {b.seatNumbers.join(', ')}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-3 text-slate-800 whitespace-nowrap">
                                  {b.from}
                                </td>
                                <td className="px-3 py-3 text-slate-800 whitespace-nowrap">
                                  {b.to}
                                </td>
                                <td className="px-3 py-3 whitespace-nowrap">
                                  <div className="font-mono-tabular font-medium text-slate-900">
                                    {formatReadableDate(b.journeyDate)}
                                  </div>
                                  <div className="font-mono-tabular text-[10px] text-slate-500">
                                    {b.journeyTime}
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-center font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                                  {b.passengerCount}
                                </td>
                                <td className="px-3 py-3 text-right font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                                  <div>{formatINR(b.totalFare)}</div>
                                  <div className="text-[10px] font-normal text-slate-500">
                                    {b.paymentMethod}
                                    {b.upiReference ? ` · ${b.upiReference}` : ''}
                                  </div>
                                </td>
                                <td className="px-3 py-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold ${textClass}`}
                                  >
                                    <Icon className={`h-3.5 w-3.5 ${iconClass}`} />
                                    {b.status}
                                  </span>
                                </td>
                                <td className="px-3 py-3 text-right whitespace-nowrap">
                                  {isConfirmingCancel ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleUpdateBookingStatus(b.id, 'Cancelled')}
                                        className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                                      >
                                        Confirm Cancel
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmCancelBookingId(null)}
                                        className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Keep
                                      </button>
                                    </span>
                                  ) : isConfirmingDelete ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleDeleteBooking(b.id)}
                                        className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                                      >
                                        Confirm Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteBookingId(null)}
                                        className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Keep
                                      </button>
                                    </span>
                                  ) : (
                                    <div className="inline-flex items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        title="View Ticket"
                                        onClick={() => onViewTicket(b)}
                                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-800 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                                      >
                                        <Ticket className="h-3 w-3" />
                                        View
                                      </button>
                                      <button
                                        type="button"
                                        title="Print Ticket"
                                        onClick={() => onPrintTicket(b)}
                                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-800 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                                      >
                                        <Printer className="h-3 w-3" />
                                        Print
                                      </button>
                                      <button
                                        type="button"
                                        title="Download PDF"
                                        disabled={downloadingBookingId === b.id}
                                        onClick={() => handleDownloadPdf(b)}
                                        className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50/50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
                                      >
                                        <Download className="h-3 w-3" />
                                        PDF
                                      </button>
                                      <button
                                        type="button"
                                        title="Edit Booking"
                                        onClick={() => setEditingBooking(b)}
                                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                                      >
                                        <Edit3 className="h-3 w-3" />
                                        Edit
                                      </button>
                                      {b.status === 'Pending' && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => handleUpdateBookingStatus(b.id, 'Confirmed')}
                                          className="rounded border border-emerald-200 bg-emerald-50/60 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60 cursor-pointer"
                                        >
                                          Confirm
                                        </button>
                                      )}
                                      {canCancel && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => {
                                            setConfirmDeleteBookingId(null);
                                            setConfirmCancelBookingId(b.id);
                                          }}
                                          className="rounded border border-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-60 cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        title="Delete Booking"
                                        disabled={isBusy}
                                        onClick={() => {
                                          setConfirmCancelBookingId(null);
                                          setConfirmDeleteBookingId(b.id);
                                        }}
                                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                        Delete
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile & Tablet Booking Cards */}
                  <div className="space-y-3 lg:hidden">
                    {filteredBookings.map((b) => {
                      const canCancel = b.status === 'Pending' || b.status === 'Confirmed';
                      const isConfirmingCancel = confirmCancelBookingId === b.id;
                      const isConfirmingDelete = confirmDeleteBookingId === b.id;
                      const isBusy = updatingBookingId === b.id;
                      const { textClass, Icon, iconClass } = getStatusDisplay(b.status);

                      return (
                        <article
                          key={b.id}
                          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-mono-tabular text-xs font-bold text-slate-900">
                                {b.id} ·{' '}
                                <span className="text-blue-700">{transportLabel(b.vehicleType)}</span>
                              </div>
                              <h3 className="mt-0.5 font-display text-sm font-bold text-slate-900">
                                {b.passengerName} (+91 {b.mobileNumber})
                              </h3>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold ${textClass}`}
                            >
                              <Icon className={`h-3.5 w-3.5 ${iconClass}`} />
                              {b.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 border-y border-slate-100 py-2.5 text-xs">
                            <div>
                              <span className="text-slate-500">Route</span>
                              <div className="font-semibold text-slate-900">
                                {b.from} → {b.to}
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Vehicle</span>
                              <div className="font-semibold text-slate-900">{b.vehicleName}</div>
                            </div>
                            <div>
                              <span className="text-slate-500">Journey Date</span>
                              <div className="font-mono-tabular text-slate-900">
                                {formatReadableDate(b.journeyDate)} · {b.journeyTime}
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Pax &amp; Fare</span>
                              <div className="font-mono-tabular font-bold text-slate-900">
                                {b.passengerCount} pax · {formatINR(b.totalFare)}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {isConfirmingCancel ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleUpdateBookingStatus(b.id, 'Cancelled')}
                                  className="rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                                >
                                  Confirm Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelBookingId(null)}
                                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                                >
                                  Keep
                                </button>
                              </>
                            ) : isConfirmingDelete ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDeleteBooking(b.id)}
                                  className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteBookingId(null)}
                                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                                >
                                  Keep
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onViewTicket(b)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
                                >
                                  <Ticket className="h-3.5 w-3.5" />
                                  View Ticket
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onPrintTicket(b)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                  Print
                                </button>
                                <button
                                  type="button"
                                  disabled={downloadingBookingId === b.id}
                                  onClick={() => handleDownloadPdf(b)}
                                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 cursor-pointer"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  PDF
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBooking(b)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  Edit
                                </button>
                                {b.status === 'Pending' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleUpdateBookingStatus(b.id, 'Confirmed')}
                                    className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                )}
                                {canCancel && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmCancelBookingId(b.id)}
                                    className="rounded-md border border-amber-200 px-2.5 py-1.5 text-xs font-semibold text-amber-800 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteBookingId(b.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* SECTION 3: BUS MANAGEMENT */}
          {activeSection === 'buses' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Registered Bus Fleet ({allBuses.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Add buses by name, assign bus numbers, configure routes, timings, seats, and fare.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAddVehicle('bus')}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-orange-700 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    Add New Bus
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                  <div className="relative lg:col-span-3">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={busSearch}
                      onChange={(e) => setBusSearch(e.target.value)}
                      placeholder="Search bus name, reg no., route..."
                      aria-label="Search buses"
                      className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <IndiaLocationPicker
                      compact
                      label="From Location (All States & Districts)"
                      placeholder="From: All States & Districts"
                      value={busFromFilter}
                      onChange={setBusFromFilter}
                      pinAccent="blue"
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <IndiaLocationPicker
                      compact
                      label="To Location (All States & Districts)"
                      placeholder="To: All States & Districts"
                      value={busToFilter}
                      onChange={setBusToFilter}
                      pinAccent="orange"
                    />
                  </div>

                  <div className="lg:col-span-3 flex items-center gap-2">
                    <select
                      value={busStatusFilter}
                      onChange={(e) => setBusStatusFilter(e.target.value as typeof busStatusFilter)}
                      aria-label="Filter buses by status"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                    >
                      <option value="all">Status: All</option>
                      <option value="active">Active Only</option>
                      <option value="inactive">Inactive Only</option>
                    </select>

                    {(busSearch ||
                      busFromFilter.state ||
                      busFromFilter.district ||
                      busToFilter.state ||
                      busToFilter.district ||
                      busStatusFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setBusSearch('');
                          setBusFromFilter({ state: '', district: '' });
                          setBusToFilter({ state: '', district: '' });
                          setBusStatusFilter('all');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {filteredBuses.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
                  <BusFront className="mx-auto h-9 w-9 text-slate-300" />
                  <p className="mt-2 font-display text-base font-bold text-slate-900">
                    No buses match the current search or filter
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Add a new bus or reset your filters.
                  </p>
                </div>
              ) : (
                <>
                  <div className="hidden lg:block overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="px-4 py-3">Bus Name &amp; Number</th>
                            <th className="px-4 py-3">Type</th>
                            <th className="px-4 py-3">Route</th>
                            <th className="px-4 py-3">Timings</th>
                            <th className="px-4 py-3 text-right">Seats (Avail/Total)</th>
                            <th className="px-4 py-3 text-right">Fare</th>
                            <th className="px-4 py-3">Driver</th>
                            <th className="px-4 py-3">Availability</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredBuses.map((bus) => {
                            const isDeleting = confirmDeleteVehicleId === bus.id;
                            return (
                              <tr key={bus.id} className="hover:bg-slate-50/70">
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-slate-900">{bus.name}</div>
                                  <div className="font-mono-tabular text-xs text-slate-500">
                                    {bus.registrationNumber || bus.id}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-xs font-semibold text-blue-700 whitespace-nowrap">
                                  {bus.subtitleOrModel}
                                </td>
                                <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                                  {bus.from} → {bus.to}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-mono-tabular text-xs font-medium text-slate-800 whitespace-nowrap">
                                    {bus.departureTime} – {bus.arrivalTime}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    {bus.scheduleDays || 'Daily'}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-right font-mono-tabular text-xs whitespace-nowrap">
                                  <span
                                    className={
                                      bus.availableSeats === 0
                                        ? 'font-bold text-red-600'
                                        : 'font-semibold text-slate-900'
                                    }
                                  >
                                    {bus.availableSeats}
                                  </span>{' '}
                                  <span className="text-slate-400">/ {bus.capacity}</span>
                                </td>
                                <td className="px-4 py-3 text-right font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                                  {formatINR(bus.fare)}
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-600">
                                  {bus.driverName ? (
                                    <div>
                                      <div className="font-medium text-slate-800">{bus.driverName}</div>
                                      {bus.driverContact && (
                                        <div className="font-mono-tabular text-[11px] text-slate-500">
                                          {bus.driverContact}
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={togglingStatusId === bus.id}
                                    onClick={() => handleToggleVehicleStatus(bus)}
                                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                                      bus.active
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                        : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {togglingStatusId === bus.id
                                      ? 'Updating...'
                                      : bus.active
                                      ? 'Active'
                                      : 'Inactive'}
                                  </button>
                                </td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                  {isDeleting ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteVehicle(bus.id, bus.name)}
                                        className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                                      >
                                        Confirm Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteVehicleId(null)}
                                        className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openEditVehicle(bus)}
                                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteVehicleId(bus.id)}
                                        className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        Delete
                                      </button>
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Bus Cards */}
                  <div className="space-y-3 lg:hidden">
                    {filteredBuses.map((bus) => {
                      const isDeleting = confirmDeleteVehicleId === bus.id;
                      return (
                        <article
                          key={bus.id}
                          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-xs text-slate-500">
                                <span className="font-semibold text-blue-700">
                                  {bus.subtitleOrModel}
                                </span>{' '}
                                ·{' '}
                                <span className="font-mono-tabular">
                                  {bus.registrationNumber || bus.id}
                                </span>
                              </div>
                              <h3 className="mt-0.5 font-display text-base font-bold text-slate-900">
                                {bus.name}
                              </h3>
                            </div>

                            <button
                              type="button"
                              disabled={togglingStatusId === bus.id}
                              onClick={() => handleToggleVehicleStatus(bus)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer shrink-0 ${
                                bus.active
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-300 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {bus.active ? 'Active' : 'Inactive'}
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2 border-y border-slate-100 py-2.5 text-xs">
                            <div>
                              <span className="text-slate-500">Route</span>
                              <div className="font-semibold text-slate-900">
                                {bus.from} → {bus.to}
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Timing</span>
                              <div className="font-mono-tabular font-semibold text-slate-900">
                                {bus.departureTime} – {bus.arrivalTime}
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Seats</span>
                              <div className="font-mono-tabular font-semibold text-slate-900">
                                {bus.availableSeats} / {bus.capacity} avail
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Fare</span>
                              <div className="font-mono-tabular font-bold text-slate-900">
                                {formatINR(bus.fare)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2">
                            {isDeleting ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVehicle(bus.id, bus.name)}
                                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVehicleId(null)}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditVehicle(bus)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVehicleId(bus.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* SECTION 4: CAR MANAGEMENT */}
          {activeSection === 'cars' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 flex-wrap items-center gap-3 min-w-0">
                  <div className="relative flex-1 min-w-0 w-full sm:min-w-[220px] sm:max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={carSearch}
                      onChange={(e) => setCarSearch(e.target.value)}
                      placeholder="Search car name, model, vehicle number, route..."
                      className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <select
                    value={carStatusFilter}
                    onChange={(e) => setCarStatusFilter(e.target.value as typeof carStatusFilter)}
                    aria-label="Filter cars by availability"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <option value="all">Availability: All</option>
                    <option value="active">Active Only</option>
                    <option value="inactive">Inactive Only</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => openAddVehicle('car')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  Add New Car
                </button>
              </div>

              {filteredCars.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
                  <Car className="mx-auto h-9 w-9 text-slate-300" />
                  <p className="mt-2 font-display text-base font-bold text-slate-900">
                    No cars match the current search or filter
                  </p>
                </div>
              ) : (
                <>
                  <div className="hidden lg:block overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="px-4 py-3">Car Name</th>
                            <th className="px-4 py-3">Model</th>
                            <th className="px-4 py-3">Vehicle Number</th>
                            <th className="px-4 py-3">Route</th>
                            <th className="px-4 py-3 text-right">Passenger Capacity</th>
                            <th className="px-4 py-3 text-right">Fare</th>
                            <th className="px-4 py-3">Availability</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredCars.map((car) => {
                            const isDeleting = confirmDeleteVehicleId === car.id;
                            return (
                              <tr key={car.id} className="hover:bg-slate-50/70">
                                <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                                  {car.name}
                                </td>
                                <td className="px-4 py-3 text-xs font-medium text-blue-700">
                                  {car.subtitleOrModel}
                                </td>
                                <td className="px-4 py-3 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                                  {car.registrationNumber || car.id}
                                </td>
                                <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                                  {car.from} → {car.to}
                                </td>
                                <td className="px-4 py-3 text-right font-mono-tabular text-xs font-semibold text-slate-900 whitespace-nowrap">
                                  {car.capacity} pax
                                </td>
                                <td className="px-4 py-3 text-right font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                                  {formatINR(car.fare)}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={togglingStatusId === car.id}
                                    onClick={() => handleToggleVehicleStatus(car)}
                                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                                      car.active
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                        : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {togglingStatusId === car.id
                                      ? 'Updating...'
                                      : car.active
                                      ? 'Available'
                                      : 'Inactive'}
                                  </button>
                                </td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                  {isDeleting ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteVehicle(car.id, car.name)}
                                        className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                                      >
                                        Confirm Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteVehicleId(null)}
                                        className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openEditVehicle(car)}
                                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteVehicleId(car.id)}
                                        className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        Delete
                                      </button>
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Car Cards */}
                  <div className="space-y-3 lg:hidden">
                    {filteredCars.map((car) => {
                      const isDeleting = confirmDeleteVehicleId === car.id;
                      return (
                        <article
                          key={car.id}
                          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-mono-tabular text-xs text-slate-500">
                                {car.registrationNumber || car.id} ·{' '}
                                <span className="font-sans font-semibold text-blue-700">
                                  {car.subtitleOrModel}
                                </span>
                              </div>
                              <h3 className="mt-0.5 font-display text-base font-bold text-slate-900">
                                {car.name}
                              </h3>
                            </div>
                            <button
                              type="button"
                              disabled={togglingStatusId === car.id}
                              onClick={() => handleToggleVehicleStatus(car)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                                car.active
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-300 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {car.active ? 'Available' : 'Inactive'}
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-2 border-y border-slate-100 py-2.5 text-xs">
                            <div>
                              <span className="text-slate-500">Route</span>
                              <div className="font-semibold text-slate-900">
                                {car.from} → {car.to}
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Capacity</span>
                              <div className="font-mono-tabular font-semibold text-slate-900">
                                {car.capacity} pax
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Fare</span>
                              <div className="font-mono-tabular font-bold text-slate-900">
                                {formatINR(car.fare)}
                              </div>
                            </div>
                          </div>

                          <div className="flex justify-end gap-2">
                            {isDeleting ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVehicle(car.id, car.name)}
                                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVehicleId(null)}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditVehicle(car)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVehicleId(car.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* SECTION 5: AUTO MANAGEMENT */}
          {activeSection === 'autos' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 flex-wrap items-center gap-3 min-w-0">
                  <div className="relative flex-1 min-w-0 w-full sm:min-w-[220px] sm:max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={autoSearch}
                      onChange={(e) => setAutoSearch(e.target.value)}
                      placeholder="Search auto name, auto number, route..."
                      className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <select
                    value={autoStatusFilter}
                    onChange={(e) => setAutoStatusFilter(e.target.value as typeof autoStatusFilter)}
                    aria-label="Filter autos by availability"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <option value="all">Availability: All</option>
                    <option value="active">Active Only</option>
                    <option value="inactive">Inactive Only</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => openAddVehicle('auto')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  Add New Auto
                </button>
              </div>

              {filteredAutos.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
                  <p className="font-display text-base font-bold text-slate-900">
                    No auto rickshaws match the current search or filter
                  </p>
                </div>
              ) : (
                <>
                  <div className="hidden lg:block overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="px-4 py-3">Auto Name &amp; Fleet</th>
                            <th className="px-4 py-3">Auto Number</th>
                            <th className="px-4 py-3">Route</th>
                            <th className="px-4 py-3 text-right">Capacity</th>
                            <th className="px-4 py-3 text-right">Fare</th>
                            <th className="px-4 py-3">Availability</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredAutos.map((auto) => {
                            const isDeleting = confirmDeleteVehicleId === auto.id;
                            return (
                              <tr key={auto.id} className="hover:bg-slate-50/70">
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-slate-900">{auto.name}</div>
                                  <div className="text-xs text-slate-500">{auto.subtitleOrModel}</div>
                                </td>
                                <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-700 whitespace-nowrap">
                                  {auto.registrationNumber || auto.id}
                                </td>
                                <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                                  {auto.from} → {auto.to}
                                </td>
                                <td className="px-4 py-3 text-right font-mono-tabular text-xs text-slate-900 whitespace-nowrap">
                                  {auto.capacity} pax
                                </td>
                                <td className="px-4 py-3 text-right font-mono-tabular font-bold text-slate-900 whitespace-nowrap">
                                  {formatINR(auto.fare)}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={togglingStatusId === auto.id}
                                    onClick={() => handleToggleVehicleStatus(auto)}
                                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                                      auto.active
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                        : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {togglingStatusId === auto.id
                                      ? 'Updating...'
                                      : auto.active
                                      ? 'Available'
                                      : 'Inactive'}
                                  </button>
                                </td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                  {isDeleting ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteVehicle(auto.id, auto.name)}
                                        className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                                      >
                                        Confirm Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteVehicleId(null)}
                                        className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openEditVehicle(auto)}
                                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteVehicleId(auto.id)}
                                        className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        Delete
                                      </button>
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Auto Cards */}
                  <div className="space-y-3 lg:hidden">
                    {filteredAutos.map((auto) => {
                      const isDeleting = confirmDeleteVehicleId === auto.id;
                      return (
                        <article
                          key={auto.id}
                          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-mono-tabular text-xs text-slate-500">
                                {auto.registrationNumber || auto.id} ·{' '}
                                <span className="font-sans">{auto.subtitleOrModel}</span>
                              </div>
                              <h3 className="mt-0.5 font-display text-base font-bold text-slate-900">
                                {auto.name}
                              </h3>
                            </div>
                            <button
                              type="button"
                              disabled={togglingStatusId === auto.id}
                              onClick={() => handleToggleVehicleStatus(auto)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                                auto.active
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-300 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {auto.active ? 'Available' : 'Inactive'}
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-2 border-y border-slate-100 py-2.5 text-xs">
                            <div>
                              <span className="text-slate-500">Route</span>
                              <div className="font-semibold text-slate-900">
                                {auto.from} → {auto.to}
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Capacity</span>
                              <div className="font-mono-tabular font-semibold text-slate-900">
                                {auto.capacity} pax
                              </div>
                            </div>
                            <div>
                              <span className="text-slate-500">Fare</span>
                              <div className="font-mono-tabular font-bold text-slate-900">
                                {formatINR(auto.fare)}
                              </div>
                            </div>
                          </div>

                          <div className="flex justify-end gap-2">
                            {isDeleting ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVehicle(auto.id, auto.name)}
                                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVehicleId(null)}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditVehicle(auto)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVehicleId(auto.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* SECTION 6: UPI PAYMENT SETTINGS */}
          {activeSection === 'payments' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                      <Smartphone className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Direct Merchant UPI Account
                      </h2>
                      <p className="text-xs text-slate-500">
                        Receive bus &amp; vehicle UPI payments directly to your UPI ID or QR code
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                      upiConfigured
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-100 text-slate-600'
                    }`}
                  >
                    {upiConfigured ? 'Active on Checkout' : 'Not Configured'}
                  </span>
                </div>

                {upiFormError && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{upiFormError}</span>
                  </div>
                )}

                <form onSubmit={handleSaveUpiSettings} className="mt-5 space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="upi-vpa" className="block text-xs font-semibold text-slate-700">
                        Merchant UPI ID (VPA) *
                      </label>
                      {upiAutoStatus === 'saving' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                          <RefreshCw className="h-3 w-3 animate-spin" />
                          Configuring UPI...
                        </span>
                      )}
                      {upiAutoStatus === 'accepted' && upiIdInput.trim() && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          Auto-Configured &amp; Live
                        </span>
                      )}
                      {upiAutoStatus === 'incomplete' && upiIdInput.trim() && (
                        <span className="text-[10px] font-medium text-amber-700">
                          Enter full VPA (e.g., name@okaxis)
                        </span>
                      )}
                    </div>
                    <input
                      id="upi-vpa"
                      type="text"
                      maxLength={256}
                      value={upiIdInput}
                      onChange={(e) => handleMerchantUpiChange(e.target.value)}
                      onBlur={() => {
                        const trimmedUpi = upiIdInput.trim();
                        const trimmedQr = upiQrImageUrl.trim();
                        const trimmedPayee = upiPayeeName.trim() || 'SafarGo Travels';
                        const currentSig = `${trimmedPayee}|${trimmedUpi}|${trimmedQr}`;
                        if (
                          trimmedUpi &&
                          isValidMerchantVpa(trimmedUpi) &&
                          currentSig !== lastSavedUpiSigRef.current &&
                          !savingUpiSettings
                        ) {
                          void persistUpiSettings(
                            {
                              payeeName: trimmedPayee,
                              upiId: trimmedUpi,
                              qrImageUrl: trimmedQr,
                            },
                            { auto: true }
                          );
                        }
                      }}
                      placeholder="e.g., yourbusiness@okaxis or 9876543210@ybl"
                      className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 font-mono-tabular text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                        upiAutoStatus === 'accepted'
                          ? 'border-emerald-400 bg-emerald-50/20 focus:border-emerald-600 focus:ring-emerald-600/20'
                          : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20'
                      }`}
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Enter your UPI ID (or paste a <code className="font-mono-tabular">upi://pay</code>{' '}
                      link) — Business Name, UPI Network, Dynamic QR, Deep-Link URI, and Customer Checkout are configured automatically.
                    </p>
                  </div>

                  {isValidMerchantVpa(upiIdInput) && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Auto-Configured UPI Settings
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-emerald-800 border border-emerald-200">
                          {detectUpiProvider(upiIdInput)}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px]">
                        <div className="rounded-lg border border-emerald-100 bg-white px-2.5 py-2">
                          <span className="block text-[10px] text-slate-500">Account / Payee Name</span>
                          <span className="font-semibold text-slate-900">
                            {upiPayeeName.trim() || 'SafarGo Travels'}
                          </span>
                        </div>
                        <div className="rounded-lg border border-emerald-100 bg-white px-2.5 py-2">
                          <span className="block text-[10px] text-slate-500">Dynamic Fare QR</span>
                          <span className="font-semibold text-slate-900">
                            {upiQrImageUrl.trim() ? 'Custom QR Image Active' : 'Auto-Generated (INR Locked)'}
                          </span>
                        </div>
                        <div className="rounded-lg border border-emerald-100 bg-white px-2.5 py-2">
                          <span className="block text-[10px] text-slate-500">One-Tap UPI App Link</span>
                          <span className="font-semibold text-slate-900">GPay · PhonePe · Paytm · BHIM</span>
                        </div>
                        <div className="rounded-lg border border-emerald-100 bg-white px-2.5 py-2">
                          <span className="block text-[10px] text-slate-500">Customer Checkout</span>
                          <span className="font-semibold text-emerald-700">
                            {upiConfigured ? 'Active on Bus, Car & Auto' : 'Activating...'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="upi-payee-name"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Business / Account Holder Name (auto-filled, editable)
                    </label>
                    <input
                      id="upi-payee-name"
                      type="text"
                      required
                      maxLength={80}
                      value={upiPayeeName}
                      onChange={(e) => {
                        upiDirtyRef.current = true;
                        payeeManuallyEditedRef.current = true;
                        setUpiPayeeName(e.target.value);
                      }}
                      placeholder="e.g., SafarGo Travels"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <details
                    open={Boolean(upiQrImageUrl)}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                  >
                    <summary className="cursor-pointer select-none text-xs font-semibold text-slate-700 hover:text-slate-900">
                      Optional: Override Auto-QR with Custom QR Image
                    </summary>
                    <div className="mt-3 space-y-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer">
                          <Upload className="h-3.5 w-3.5 text-blue-700" />
                          Upload QR Image (PNG / JPG)
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => {
                              upiDirtyRef.current = true;
                              handleQrFileChange(e);
                            }}
                            className="sr-only"
                          />
                        </label>
                        {upiQrImageUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              upiDirtyRef.current = true;
                              setUpiQrImageUrl('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove QR Image
                          </button>
                        )}
                      </div>
                      <input
                        id="upi-qr-url"
                        type="text"
                        value={upiQrImageUrl.startsWith('data:') ? '' : upiQrImageUrl}
                        onChange={(e) => {
                          upiDirtyRef.current = true;
                          setUpiQrImageUrl(e.target.value);
                        }}
                        placeholder={
                          upiQrImageUrl.startsWith('data:')
                            ? 'Uploaded custom QR image attached (click Remove to replace)'
                            : 'Or paste an HTTPS QR code image URL (optional)'
                        }
                        disabled={upiQrImageUrl.startsWith('data:')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </details>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                    {upiConfigured ? (
                      <button
                        type="button"
                        disabled={savingUpiSettings}
                        onClick={() => {
                          payeeManuallyEditedRef.current = false;
                          void persistUpiSettings({
                            payeeName: 'SafarGo Travels',
                            upiId: '',
                            qrImageUrl: '',
                          });
                        }}
                        className="rounded-lg border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                      >
                        Clear UPI Settings
                      </button>
                    ) : (
                      <span />
                    )}

                    <button
                      type="submit"
                      disabled={savingUpiSettings}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {savingUpiSettings ? 'Saving Settings...' : 'Save UPI Settings'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Live Customer Checkout Preview */}
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                    Live Checkout Preview
                  </p>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    What Passengers See on UPI Payment
                  </h3>
                </div>

                {upiIdInput.trim() || upiQrImageUrl.trim() ? (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3 text-center">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-slate-900">
                        {upiPayeeName.trim() || 'SafarGo Travels'}
                      </div>
                      {isValidMerchantVpa(upiIdInput) && (
                        <div className="inline-block rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-blue-800 border border-blue-200">
                          {detectUpiProvider(upiIdInput)}
                        </div>
                      )}
                    </div>
                    {upiQrImageUrl.trim() || upiPreviewQr ? (
                      <div className="mx-auto flex h-44 w-44 items-center justify-center rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs">
                        <img
                          src={upiQrImageUrl.trim() || upiPreviewQr}
                          alt="Live UPI QR preview"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="mx-auto flex h-36 w-44 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-3 text-xs text-slate-400">
                        Enter a valid UPI ID or upload a QR image to preview
                      </div>
                    )}
                    {upiIdInput.trim() && (
                      <div className="inline-block rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono-tabular text-xs font-semibold text-slate-900 break-all">
                        {upiIdInput.trim()}
                      </div>
                    )}
                    {(upiPreviewQr || upiQrImageUrl.startsWith('data:')) && (
                      <div>
                        <a
                          href={upiQrImageUrl.startsWith('data:') ? upiQrImageUrl : upiPreviewQr}
                          download={`safargo-upi-qr-${(upiIdInput.trim() || 'merchant').replace(/[^a-zA-Z0-9._-]/g, '_')}.png`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5 text-blue-700" />
                          Download Merchant QR
                        </a>
                      </div>
                    )}
                    <p className="text-[11px] text-slate-600">
                      Customers can scan this QR, copy your UPI ID, or tap &ldquo;Pay in UPI
                      App&rdquo; with the exact booking amount prefilled.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                    Enter your UPI ID on the left and all UPI payment settings, QR code, and customer checkout options will be configured automatically.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 7: CUSTOMER INQUIRIES */}
          {activeSection === 'inquiries' && (
            <div className="rounded-xl border border-slate-200 bg-white">
              {inquiries.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No customer inquiries submitted yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {inquiries.map((inq) => (
                    <div key={inq.id} className="p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-mono-tabular font-bold text-slate-900">{inq.id}</span>
                        <span>
                          {inq.topic} · {new Date(inq.createdAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-slate-900">
                        {inq.name} <span className="font-normal text-slate-500">({inq.contact})</span>
                      </p>
                      <p className="mt-1.5 text-sm text-slate-700">{inq.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Edit Booking Modal */}
      <EditBookingModal
        booking={editingBooking}
        adminToken={adminToken}
        maxCapacity={editingVehicleCapacity}
        onClose={() => setEditingBooking(null)}
        onSaved={async (updated) => {
          setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
          setEditingBooking(null);
          setDashboardNotice(`Booking ${updated.id} updated successfully.`);
          if (adminToken) await loadAdminData(adminToken);
          onVehiclesUpdated();
        }}
      />

      {/* Add / Edit Bus, Car, or Auto Modal */}
      {vehicleModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/60 p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vehicle-modal-title"
        >
          <div className="my-auto flex w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="shrink-0 flex items-center justify-between border-b border-slate-200 bg-[#0F2942] px-4 py-4 sm:px-6 text-white">
              <div className="min-w-0">
                <p className="text-xs font-medium text-orange-400">
                  SafarGo Fleet Administration
                </p>
                <h2 id="vehicle-modal-title" className="font-display text-lg font-bold truncate">
                  {vehicleForm.id
                    ? `Edit ${transportLabel(vehicleForm.type)}: ${vehicleForm.name}`
                    : `Add New ${transportLabel(vehicleForm.type)}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setVehicleModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
                aria-label="Close vehicle modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVehicle} className="flex-1 overflow-y-auto space-y-4 p-4 sm:p-6">
              {vehicleFormError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{vehicleFormError}</span>
                </div>
              )}

              {/* Row 1: Name + Registration / Type */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="vf-name" className="block text-xs font-semibold text-slate-700">
                    {isBus ? 'Bus Name *' : vehicleForm.type === 'car' ? 'Car Name *' : 'Auto Name *'}
                  </label>
                  <input
                    id="vf-name"
                    type="text"
                    required
                    value={vehicleForm.name}
                    onChange={(e) => setVehicleForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder={
                      isBus
                        ? 'e.g., Konkan Royal Express'
                        : vehicleForm.type === 'car'
                        ? 'e.g., Innova Crysta Executive'
                        : 'e.g., Metro Saver Auto'
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="vf-reg" className="block text-xs font-semibold text-slate-700">
                    {isBus
                      ? 'Bus Number / Registration Number *'
                      : vehicleForm.type === 'car'
                      ? 'Vehicle Number (e.g., MH-12-TR-2024)'
                      : 'Auto Number (e.g., MH-12-AU-4589)'}
                  </label>
                  <input
                    id="vf-reg"
                    type="text"
                    required={isBus}
                    value={vehicleForm.registrationNumber}
                    onChange={(e) =>
                      setVehicleForm((p) => ({
                        ...p,
                        registrationNumber: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder={
                      isBus
                        ? 'e.g., MH-12-SF-4091'
                        : vehicleForm.type === 'car'
                        ? 'e.g., MH-12-TR-8821'
                        : 'e.g., MH-12-AU-4589'
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Row 2: Model / Fleet ID (for Car & Auto) OR Bus Type + Schedule (for Bus) */}
              {isBus ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="vf-bustype" className="block text-xs font-semibold text-slate-700">
                      Bus Type *
                    </label>
                    <select
                      id="vf-bustype"
                      value={
                        BUS_TYPES.includes(vehicleForm.subtitleOrModel as BusCategory)
                          ? vehicleForm.subtitleOrModel
                          : 'AC'
                      }
                      onChange={(e) =>
                        setVehicleForm((p) => ({ ...p, subtitleOrModel: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="AC">AC</option>
                      <option value="Non-AC">Non-AC</option>
                      <option value="Sleeper">Sleeper</option>
                      <option value="Seater">Seater</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="vf-schedule" className="block text-xs font-semibold text-slate-700">
                        Journey Date or Operating Days *
                      </label>
                      <div className="flex items-center gap-2 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() =>
                            setVehicleForm((p) => ({
                              ...p,
                              scheduleMode: 'days',
                              scheduleDays: /^\d{4}-\d{2}-\d{2}$/.test(p.scheduleDays)
                                ? 'Daily'
                                : p.scheduleDays,
                            }))
                          }
                          className={`cursor-pointer ${
                            vehicleForm.scheduleMode === 'days'
                              ? 'text-blue-700 underline'
                              : 'text-slate-500'
                          }`}
                        >
                          Operating Days
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() =>
                            setVehicleForm((p) => ({
                              ...p,
                              scheduleMode: 'date',
                              scheduleDays: /^\d{4}-\d{2}-\d{2}$/.test(p.scheduleDays)
                                ? p.scheduleDays
                                : todayISODate(),
                            }))
                          }
                          className={`cursor-pointer ${
                            vehicleForm.scheduleMode === 'date'
                              ? 'text-blue-700 underline'
                              : 'text-slate-500'
                          }`}
                        >
                          Specific Date
                        </button>
                      </div>
                    </div>

                    {vehicleForm.scheduleMode === 'date' ? (
                      <input
                        id="vf-schedule"
                        type="date"
                        required
                        min={todayISODate()}
                        value={vehicleForm.scheduleDays}
                        onChange={(e) =>
                          setVehicleForm((p) => ({ ...p, scheduleDays: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
                      />
                    ) : (
                      <input
                        id="vf-schedule"
                        type="text"
                        required
                        value={vehicleForm.scheduleDays}
                        onChange={(e) =>
                          setVehicleForm((p) => ({ ...p, scheduleDays: e.target.value }))
                        }
                        placeholder="e.g., Daily or Mon, Wed, Fri"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <label htmlFor="vf-model" className="block text-xs font-semibold text-slate-700">
                    {vehicleForm.type === 'car' ? 'Car Model *' : 'Fleet Identifier *'}
                  </label>
                  <input
                    id="vf-model"
                    type="text"
                    required
                    value={vehicleForm.subtitleOrModel}
                    onChange={(e) =>
                      setVehicleForm((p) => ({ ...p, subtitleOrModel: e.target.value }))
                    }
                    placeholder={
                      vehicleForm.type === 'car'
                        ? 'e.g., Toyota Innova Crysta 2024'
                        : 'e.g., Bajaj RE CNG Fleet'
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              )}

              {/* Row 3: From City + To City (Route) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="vf-from" className="block text-xs font-semibold text-slate-700">
                    From City / Pickup Zone *
                  </label>
                  <input
                    id="vf-from"
                    list="india-districts-list"
                    type="text"
                    required
                    value={vehicleForm.from}
                    onChange={(e) => setVehicleForm((p) => ({ ...p, from: e.target.value }))}
                    placeholder="Type any Indian district or city"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="vf-to" className="block text-xs font-semibold text-slate-700">
                    To City / Drop Zone *
                  </label>
                  <input
                    id="vf-to"
                    list="india-districts-list"
                    type="text"
                    required
                    value={vehicleForm.to}
                    onChange={(e) => setVehicleForm((p) => ({ ...p, to: e.target.value }))}
                    placeholder="Type any Indian district or city"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <datalist id="india-districts-list">
                  {allIndianDistricts.map((dist) => (
                    <option key={dist} value={dist} />
                  ))}
                </datalist>
              </div>

              {/* Row 4: Departure & Arrival Time */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="vf-dep" className="block text-xs font-semibold text-slate-700">
                    {isBus ? 'Departure Time *' : 'Pickup Window *'}
                  </label>
                  <input
                    id="vf-dep"
                    type="text"
                    required
                    value={vehicleForm.departureTime}
                    onChange={(e) =>
                      setVehicleForm((p) => ({ ...p, departureTime: e.target.value }))
                    }
                    placeholder="e.g., 09:30 PM"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="vf-arr" className="block text-xs font-semibold text-slate-700">
                    {isBus ? 'Arrival Time *' : 'Estimated Duration *'}
                  </label>
                  <input
                    id="vf-arr"
                    type="text"
                    required
                    value={vehicleForm.arrivalTime}
                    onChange={(e) =>
                      setVehicleForm((p) => ({ ...p, arrivalTime: e.target.value }))
                    }
                    placeholder="e.g., 06:45 AM"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
                  />
                </div>
              </div>

              {/* Row 5: Seats/Capacity & Fare */}
              <div className={`grid grid-cols-1 gap-4 ${isBus ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                <div>
                  <label htmlFor="vf-cap" className="block text-xs font-semibold text-slate-700">
                    {isBus ? 'Total Seats *' : 'Passenger Capacity *'}
                  </label>
                  <input
                    id="vf-cap"
                    type="number"
                    required
                    min={1}
                    max={80}
                    value={vehicleForm.capacity}
                    onChange={(e) => {
                      const nextCap = Number(e.target.value);
                      setVehicleForm((p) => ({
                        ...p,
                        capacity: nextCap,
                        availableSeats:
                          p.type !== 'bus' || p.seatsSynced
                            ? nextCap
                            : Math.min(p.availableSeats, nextCap),
                      }));
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
                  />
                </div>

                {isBus && (
                  <div>
                    <label htmlFor="vf-avail" className="block text-xs font-semibold text-slate-700">
                      Available Seats *
                    </label>
                    <input
                      id="vf-avail"
                      type="number"
                      required
                      min={0}
                      max={80}
                      value={vehicleForm.availableSeats}
                      onChange={(e) =>
                        setVehicleForm((p) => ({
                          ...p,
                          availableSeats: Number(e.target.value),
                          seatsSynced: false,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="vf-fare" className="block text-xs font-semibold text-slate-700">
                    {isBus ? 'Ticket Price / Passenger (₹) *' : 'Fare (₹) *'}
                  </label>
                  <input
                    id="vf-fare"
                    type="number"
                    required
                    min={20}
                    max={100000}
                    value={vehicleForm.fare}
                    onChange={(e) => setVehicleForm((p) => ({ ...p, fare: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
                  />
                </div>
              </div>

              {/* Row 6: Optional Driver Details (for Buses) */}
              {isBus && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="vf-dname" className="block text-xs font-semibold text-slate-700">
                      Driver Name (optional)
                    </label>
                    <input
                      id="vf-dname"
                      type="text"
                      value={vehicleForm.driverName}
                      onChange={(e) =>
                        setVehicleForm((p) => ({ ...p, driverName: e.target.value }))
                      }
                      placeholder="e.g., Suresh Deshmukh"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="vf-dphone" className="block text-xs font-semibold text-slate-700">
                      Driver Contact (optional)
                    </label>
                    <input
                      id="vf-dphone"
                      type="tel"
                      value={vehicleForm.driverContact}
                      onChange={(e) =>
                        setVehicleForm((p) => ({ ...p, driverContact: e.target.value }))
                      }
                      placeholder="10-digit mobile number"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900"
                    />
                  </div>
                </div>
              )}

              {/* Row 7: Optional Image + Amenities */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="vf-img" className="block text-xs font-semibold text-slate-700">
                    {isBus ? 'Bus Image URL (optional)' : 'Vehicle Image URL (optional)'}
                  </label>
                  <input
                    id="vf-img"
                    type="text"
                    value={vehicleForm.imageUrl}
                    onChange={(e) => setVehicleForm((p) => ({ ...p, imageUrl: e.target.value }))}
                    placeholder="Leave blank for default fleet photo"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="vf-amenities" className="block text-xs font-semibold text-slate-700">
                    Amenities (comma-separated)
                  </label>
                  <input
                    id="vf-amenities"
                    type="text"
                    value={vehicleForm.amenitiesText}
                    onChange={(e) =>
                      setVehicleForm((p) => ({ ...p, amenitiesText: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              {/* Availability Status (Active / Inactive) */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Availability Status
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Only Active vehicles appear on the public website for customer booking.
                  </div>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-white p-1 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setVehicleForm((p) => ({ ...p, active: true }))}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      vehicleForm.active
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setVehicleForm((p) => ({ ...p, active: false }))}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      !vehicleForm.active
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Inactive
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setVehicleModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingVehicle}
                  className="rounded-lg bg-orange-600 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingVehicle
                    ? 'Saving...'
                    : vehicleForm.id
                    ? 'Save Changes'
                    : `Add ${transportLabel(vehicleForm.type)}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Admin Password & Recovery Modal */}
      {passwordModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/60 p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="change-password-title"
        >
          <div className="my-auto flex w-full max-w-md max-h-[calc(100dvh-1.5rem)] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="shrink-0 flex items-center justify-between border-b border-slate-200 bg-[#0F2942] px-4 py-4 sm:px-6 text-white">
              <div>
                <p className="text-xs font-medium text-orange-400">Admin Security</p>
                <h2 id="change-password-title" className="font-display text-lg font-bold">
                  Password &amp; Recovery
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                aria-label="Close change password modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-4 sm:p-6 overflow-y-auto">
              {passwordError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}

              {envConfigured && authStatus === 'env' && (
                <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
                  <span>
                    Currently signing in with the server secret{' '}
                    <code className="font-mono-tabular font-semibold">ADMIN_PASSCODE</code>.
                    Setting a new password below activates your custom portal password immediately.
                  </span>
                </div>
              )}

              <div
                className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1"
                role="tablist"
                aria-label="Password update method"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={portalResetMode === 'password'}
                  onClick={() => {
                    setPortalResetMode('password');
                    setPasswordError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    portalResetMode === 'password'
                      ? 'bg-white text-[#0F2942] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  Current Password
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={portalResetMode === 'otp'}
                  onClick={() => {
                    setPortalResetMode('otp');
                    setPasswordError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    portalResetMode === 'otp'
                      ? 'bg-white text-[#0F2942] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Reset via Mobile OTP
                </button>
              </div>

              {portalResetMode === 'password' ? (
                <form onSubmit={handleChangePassword} className="space-y-3.5">
                  <div>
                    <label htmlFor="admin-cur-pass" className="block text-xs font-semibold text-slate-700">
                      Current Password *
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="admin-cur-pass"
                        type={showCurrentPwd ? 'text' : 'password'}
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Enter current admin password"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPwd((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={showCurrentPwd ? 'Hide current password' : 'Show current password'}
                      >
                        {showCurrentPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="admin-new-pwd" className="block text-xs font-semibold text-slate-700">
                      New Password (min 8 characters) *
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="admin-new-pwd"
                        type={showNewPwd ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={64}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPwd((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                      >
                        {showNewPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="admin-cfm-pwd" className="block text-xs font-semibold text-slate-700">
                      Confirm New Password *
                    </label>
                    <input
                      id="admin-cfm-pwd"
                      type={showNewPwd ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={64}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={reloginAfterChange}
                      onChange={(e) => setReloginAfterChange(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>Sign out after updating so I can log in using the new passcode</span>
                  </label>

                  <div className="flex justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setPasswordModalOpen(false)}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={changingPassword}
                      className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                    >
                      {changingPassword
                        ? 'Updating...'
                        : reloginAfterChange
                        ? 'Update & Go to Login'
                        : 'Update Password'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700">
                    <span>
                      Send a 6-digit OTP to{' '}
                      {mobileConfigured ? (
                        <strong className="font-mono-tabular text-slate-900">{mobileHint}</strong>
                      ) : (
                        'your 10-digit admin mobile'
                      )}{' '}
                      to reset the admin password without entering your old passcode.
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        smsGatewayConfigured
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {smsGatewayConfigured ? 'SMS Ready' : 'Portal Fallback'}
                    </span>
                  </div>

                  <form onSubmit={handleSendPortalResetOtp} className="space-y-2.5">
                    <div>
                      <label htmlFor="portal-otp-mobile" className="block text-xs font-semibold text-slate-700">
                        {mobileConfigured
                          ? `Mobile Number (optional — defaults to ${mobileHint})`
                          : 'Mobile Number for OTP *'}
                      </label>
                      <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                        <input
                          id="portal-otp-mobile"
                          type="tel"
                          inputMode="numeric"
                          required={!mobileConfigured}
                          value={portalResetMobile}
                          onChange={(e) => setPortalResetMobile(e.target.value)}
                          placeholder={
                            mobileConfigured
                              ? `Confirm ${mobileHint} or leave blank`
                              : '10-digit mobile (e.g. 9876543210)'
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                        <button
                          type="submit"
                          disabled={sendingPortalOtp}
                          className="shrink-0 rounded-lg bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          {sendingPortalOtp
                            ? 'Sending OTP...'
                            : portalResetRequestId
                            ? 'Resend OTP'
                            : 'Send OTP to Mobile'}
                        </button>
                      </div>
                    </div>
                  </form>

                  {portalOtpDelivery && (
                    <div
                      className={`rounded-xl border p-3 space-y-2 text-xs ${
                        portalOtpDelivery.smsDispatched
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                          : 'border-amber-200 bg-amber-50 text-amber-950'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold">{portalOtpDelivery.message}</span>
                        <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold uppercase">
                          {portalOtpDelivery.channel}
                        </span>
                      </div>

                      {portalOtpDelivery.fallbackOtp && (
                        <div className="rounded-lg border border-amber-300 bg-white px-3 py-2 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-700">
                              Portal Fallback OTP (15 min)
                            </span>
                            <span className="font-mono-tabular text-base font-extrabold tracking-widest text-slate-900 select-all">
                              {portalOtpDelivery.fallbackOtp}
                            </span>
                          </div>
                          <p className="text-[10px] leading-relaxed text-slate-500">
                            To deliver OTPs directly over SMS, add{' '}
                            <code className="font-mono-tabular">FAST2SMS_API_KEY</code>, Twilio secrets, or{' '}
                            <code className="font-mono-tabular">ADMIN_OTP_WEBHOOK_URL</code> in Settings → Secrets.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {portalResetRequestId && (
                    <form onSubmit={handleConfirmPortalResetOtp} className="space-y-3 border-t border-slate-200 pt-3">
                      <div>
                        <label htmlFor="portal-otp-code" className="block text-xs font-semibold text-slate-700">
                          6-Digit OTP *
                        </label>
                        <input
                          id="portal-otp-code"
                          type="text"
                          inputMode="numeric"
                          required
                          maxLength={6}
                          value={portalResetOtp}
                          onChange={(e) => setPortalResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Enter 6-digit OTP"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-center font-mono-tabular text-base font-bold tracking-[0.3em] text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>

                      <div>
                        <label htmlFor="portal-otp-new-pwd" className="block text-xs font-semibold text-slate-700">
                          New Password (min 8 characters) *
                        </label>
                        <div className="relative mt-1">
                          <input
                            id="portal-otp-new-pwd"
                            type={showNewPwd ? 'text' : 'password'}
                            required
                            minLength={8}
                            maxLength={64}
                            value={portalResetNewPwd}
                            onChange={(e) => setPortalResetNewPwd(e.target.value)}
                            placeholder="Minimum 8 characters"
                            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPwd((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                            aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                          >
                            {showNewPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="portal-otp-cfm-pwd" className="block text-xs font-semibold text-slate-700">
                          Confirm New Password *
                        </label>
                        <input
                          id="portal-otp-cfm-pwd"
                          type={showNewPwd ? 'text' : 'password'}
                          required
                          minLength={8}
                          maxLength={64}
                          value={portalResetConfirmPwd}
                          onChange={(e) => setPortalResetConfirmPwd(e.target.value)}
                          placeholder="Re-enter new password"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>

                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={reloginAfterChange}
                          onChange={(e) => setReloginAfterChange(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <span>Sign out after reset so I can log in using the new passcode</span>
                      </label>

                      <div className="flex justify-end gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setPasswordModalOpen(false)}
                          className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={confirmingPortalOtp}
                          className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                        >
                          {confirmingPortalOtp
                            ? 'Verifying...'
                            : reloginAfterChange
                            ? 'Reset & Go to Login'
                            : 'Verify OTP & Reset Password'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      Authorized Recovery Mobile
                    </h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                      Link an admin mobile number so Forgot Password requests can be verified or
                      forwarded here.
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                      mobileConfigured
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border border-slate-200 bg-slate-100 text-slate-600'
                    }`}
                  >
                    {mobileConfigured ? mobileHint : 'Not set'}
                  </span>
                </div>

                {securityNotice && (
                  <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[11px] text-emerald-900">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{securityNotice}</span>
                  </div>
                )}

                <form onSubmit={handleSaveRecoveryMobile} className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={recoveryMobileInput}
                    onChange={(e) => setRecoveryMobileInput(e.target.value)}
                    placeholder="10-digit mobile (e.g. 9876543210)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="submit"
                      disabled={savingRecoveryMobile}
                      className="rounded-lg bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {savingRecoveryMobile ? 'Saving...' : 'Save Mobile'}
                    </button>
                    {mobileSource === 'portal' && (
                      <button
                        type="button"
                        onClick={handleClearPortalMobile}
                        disabled={savingRecoveryMobile}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </form>

                {pendingMobileRequests.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50/70 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-orange-950">
                        Forwarded Mobile Requests ({pendingMobileRequests.length})
                      </span>
                      <span className="text-[10px] font-medium text-orange-700">
                        Expires automatically
                      </span>
                    </div>

                    <div className="space-y-2">
                      {pendingMobileRequests.map((reqItem) => {
                        const issuedCode = issuedOtpMap[reqItem.id];
                        const busy = processingRequestId === reqItem.id;
                        return (
                          <div
                            key={reqItem.id}
                            className="rounded-lg border border-orange-200 bg-white p-2.5 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs">
                                <Smartphone className="h-3.5 w-3.5 text-blue-700" />
                                <span className="font-mono-tabular font-bold text-slate-900">
                                  {reqItem.mobileHint}
                                </span>
                                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800">
                                  {reqItem.actionType === 'password_change'
                                    ? 'Password Change'
                                    : 'Portal Access'}
                                </span>
                              </div>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  reqItem.status === 'Approved'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {reqItem.status}
                              </span>
                            </div>

                            {issuedCode && (
                              <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5">
                                <div>
                                  <span className="block text-[10px] font-semibold text-emerald-800">
                                    One-time 6-digit code
                                  </span>
                                  <span className="font-mono-tabular text-sm font-extrabold tracking-widest text-emerald-950">
                                    {issuedCode}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(issuedCode);
                                      setCopiedOtpRequestId(reqItem.id);
                                      window.setTimeout(() => setCopiedOtpRequestId(null), 2000);
                                    } catch {
                                      // ignore clipboard failure
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-1 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                                >
                                  {copiedOtpRequestId === reqItem.id ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      Copy
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleApproveMobileRequest(reqItem.id, false)}
                                className="rounded-md bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                              >
                                {reqItem.status === 'Approved'
                                  ? 'Re-issue 6-Digit Code'
                                  : 'Approve & Issue Code'}
                              </button>
                              {reqItem.actionType === 'password_change' &&
                                reqItem.hasRequestedPassword && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleApproveMobileRequest(reqItem.id, true)}
                                    className="rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                                  >
                                    Apply Password Now
                                  </button>
                                )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDismissMobileRequest(reqItem.id)}
                                className="rounded-md border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">Backup Recovery Code</h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                      Save a one-time recovery code to reset a forgotten password directly from the
                      login screen.
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                      hasRecoveryCode
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {hasRecoveryCode ? 'Active' : 'Not set'}
                  </span>
                </div>

                {hasRecoveryCode && recoveryCreatedAt && !generatedRecoveryCode && (
                  <p className="text-[11px] text-slate-500">
                    Generated on {formatReadableDate(recoveryCreatedAt.slice(0, 10))}. Generating a
                    new code invalidates the previous one.
                  </p>
                )}

                {generatedRecoveryCode && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-amber-900">
                        Save this recovery code (shown once)
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyRecoveryCode}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                      >
                        {copiedRecoveryCode ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <div className="select-all rounded-lg border border-amber-200 bg-white px-3 py-2 text-center font-mono-tabular text-sm font-bold tracking-wider text-slate-900">
                      {generatedRecoveryCode}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleGenerateRecoveryCode}
                  disabled={generatingRecovery}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5 text-blue-700" />
                  {generatingRecovery
                    ? 'Generating Code...'
                    : hasRecoveryCode
                    ? 'Generate New Backup Recovery Code'
                    : 'Generate Backup Recovery Code'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
