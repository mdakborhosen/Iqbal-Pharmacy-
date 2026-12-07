import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Image,
  Key,
  Layers,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Stamp,
  Store,
  Trash2,
  Truck,
  Upload,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { ShopCloudSession } from '../firebase';
import { AppLanguage } from '../i18n';
import {
  CustomInvoiceSettings,
  getDueTransactionKind,
  isMandatoryOwner,
  isStrictPlatformAdmin,
  ShopBranch,
  ShopExpense,
  ShopProfile,
  ShopRegistration,
  ShopSaasPlan,
  StaffAttendanceRecord,
  StaffMember,
  StaffRoleTitle,
  SupplierPharmacy,
  Transaction,
} from '../types';
import { generateSafeId } from '../utils/safeId';
import { getTelHref, getWhatsAppChatHref } from '../utils/whatsappShare';

interface StaffAndShopViewProps {
  shopProfile: ShopProfile;
  staffList: StaffMember[];
  activeStaff: StaffMember;
  transactions: Transaction[];
  supplierPharmacies?: SupplierPharmacy[];
  onSaveSupplierPharmacy?: (
    data: Omit<SupplierPharmacy, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<SupplierPharmacy>;
  onDeleteSupplierPharmacy?: (supplierId: string) => Promise<void>;
  cloudSession: ShopCloudSession | null;
  isCloudLoggedIn: boolean;
  seedingCloud: boolean;
  lang?: AppLanguage;
  shopRegistrations?: ShopRegistration[];
  onOpenCloudLoginModal: () => void;
  onQuickCloudLogin: () => Promise<void>;
  onCloudLogout: () => Promise<void>;
  onSyncCloudData: () => Promise<void>;
  onSelectActiveStaff: (staff: StaffMember) => void;
  onUpdateShopProfile: (
    data: Omit<ShopProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onSaveStaffMember: (
    data: Omit<StaffMember, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteStaffMember: (id: string) => Promise<void>;
  onApproveShopRegistration?: (regId: string) => Promise<void>;
  onRejectShopRegistration?: (regId: string) => Promise<void>;
  onCreateShopAccountByAdmin?: (params: {
    shopName: string;
    ownerName: string;
    phone: string;
    email?: string;
    address?: string;
    password: string;
    autoApprove?: boolean;
  }) => Promise<void>;
  expenses?: ShopExpense[];
  onCreateExpense?: (exp: Omit<ShopExpense, 'id' | 'createdAtMs'>) => Promise<void> | void;
  onDeleteExpense?: (id: string) => Promise<void> | void;
  attendance?: StaffAttendanceRecord[];
  onMarkAttendance?: (rec: Omit<StaffAttendanceRecord, 'id' | 'updatedAtMs'>) => Promise<void> | void;
  accessibilityMode?: boolean;
  onToggleAccessibilityMode?: () => void;
  onNavigate?: (
    section: 'dashboard' | 'pos_accounts' | 'inventory' | 'customer_ledger' | 'compare' | 'staff_shop' | 'public_portal',
    subTab?: string,
    scrollTargetId?: string
  ) => void;
}

export const StaffAndShopView: React.FC<StaffAndShopViewProps> = ({
  shopProfile,
  staffList,
  activeStaff,
  transactions,
  supplierPharmacies = [],
  onSaveSupplierPharmacy,
  onDeleteSupplierPharmacy,
  cloudSession,
  isCloudLoggedIn,
  seedingCloud,
  lang = 'bn',
  shopRegistrations = [],
  onOpenCloudLoginModal,
  onQuickCloudLogin,
  onCloudLogout,
  onSyncCloudData,
  onSelectActiveStaff,
  onUpdateShopProfile,
  onSaveStaffMember,
  onDeleteStaffMember,
  onApproveShopRegistration,
  onRejectShopRegistration,
  onCreateShopAccountByAdmin,
  expenses = [],
  onCreateExpense,
  onDeleteExpense,
  attendance = [],
  onMarkAttendance,
  accessibilityMode = false,
  onToggleAccessibilityMode,
  onNavigate,
}) => {
  // Navigation Sub-Tabs
  const isStrictOwnerBoot = isCloudLoggedIn && isStrictPlatformAdmin(cloudSession);
  const [activeTab, setActiveTab] = useState<'staff' | 'suppliers' | 'expenses' | 'branches' | 'invoice_designer' | 'admin_approvals'>(() =>
    isStrictOwnerBoot &&
    shopRegistrations.some((r) => r.status === 'pending_approval')
      ? 'admin_approvals'
      : 'staff'
  );

  // Expenses form states
  const [expCategory, setExpCategory] = useState<ShopExpense['category']>('দোকান ভাড়া');
  const [expAmount, setExpAmount] = useState('');
  const [expNote, setExpNote] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savingExpense, setSavingExpense] = useState(false);

  // License expiry & SaaS plan states
  const [drugLicenseExpiry, setDrugLicenseExpiry] = useState(shopProfile.drugLicenseExpiry || '');
  const [tradeLicenseExpiry, setTradeLicenseExpiry] = useState(shopProfile.tradeLicenseExpiry || '');
  const [saasTier, setSaasTier] = useState<ShopSaasPlan['tier']>(shopProfile.saasPlan?.tier || 'pro');
  const [savingCompliance, setSavingCompliance] = useState(false);
  const [complianceSavedMsg, setComplianceSavedMsg] = useState<string | null>(null);

  // Supplier Pharmacies State (সকল কোম্পানির ঔষধ সরবরাহকারী ফার্মেসী)
  const [supplierSearch, setSupplierSearch] = useState('');
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierPharmacy | null>(null);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supWhatsapp, setSupWhatsapp] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supNotes, setSupNotes] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [confirmDeleteSupplierId, setConfirmDeleteSupplierId] = useState<string | null>(null);
  const [confirmDeleteStaffId, setConfirmDeleteStaffId] = useState<string | null>(null);
  const [confirmDeleteBranchId, setConfirmDeleteBranchId] = useState<string | null>(null);
  const [branchNotice, setBranchNotice] = useState<string | null>(null);

  // Multi-Institution / Branches State
  const defaultBranches: ShopBranch[] = useMemo(() => {
    if (shopProfile.branches && shopProfile.branches.length > 0) {
      return shopProfile.branches;
    }
    return [
      {
        id: 'branch-main',
        name: shopProfile.shopName || 'ইকবাল ফার্মেসী - প্রধান শাখা',
        branchCode: 'MAIN-01',
        address: shopProfile.address || 'নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর',
        phone: shopProfile.phone || '01812-358839, 01315645076',
        drugLicenseNo: shopProfile.licenseNo || 'DGDA-12904 / নোয়াখালী-লক্ষ্মীপুর',
        vatRegNo: 'BIN: 002948192-0201',
        isDefault: true,
      },
    ];
  }, [shopProfile]);

  const [branches, setBranches] = useState<ShopBranch[]>(defaultBranches);
  const [activeBranchId, setActiveBranchId] = useState<string>(
    shopProfile.activeBranchId || defaultBranches[0]?.id || 'branch-main'
  );
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState<ShopBranch | null>(null);
  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchPhone, setBranchPhone] = useState('');
  const [branchLicense, setBranchLicense] = useState('');
  const [branchVat, setBranchVat] = useState('');
  const [savingBranch, setSavingBranch] = useState(false);

  // Custom Invoice Settings State
  const defaultInvoiceSettings: CustomInvoiceSettings = useMemo(() => {
    return (
      shopProfile.customInvoiceSettings || {
        invoiceTitle: shopProfile.shopName || 'ইকবাল ফার্মেসী',
        tagline: 'সুলভ মূল্যে আসল ও মানসম্মত দেশি-বিদেশি ঔষধের নির্ভরযোগ্য প্রতিষ্ঠান',
        address: shopProfile.address || 'নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর',
        phone: shopProfile.phone || '01812-358839, 01315645076',
        licenseNo: shopProfile.licenseNo || 'DGDA-12904 / নোয়াখালী-লক্ষ্মীপুর',
        sealType: 'paid',
        customSealText: 'PAID · পরিশোধিত',
        footerNotes: [
          'বিক্রিত ঔষধ অক্ষত ফয়েল/প্যাক থাকলে ক্যাশ মেমোসহ ৭ দিনের মধ্যে পরিবর্তনযোগ্য।',
          'কাটা/ছেঁড়া পাতা বা ইনসুলিন ও ফ্রিজের ওষুধ ফেরত বা পরিবর্তনযোগ্য নয়।',
          'সকল ওষুধ আলো ও তাপ থেকে দূরে ঠাণ্ডা ও শুষ্ক স্থানে রাখুন।',
        ],
        termsAndConditions: 'পরবর্তী সাক্ষাতের সময় ব্যবস্থাপত্র সঙ্গে আনবেন।',
        showDrugLicense: true,
        vatRegNo: 'BIN: 002948192-0201',
      }
    );
  }, [shopProfile]);

  const [invoiceSettings, setInvoiceSettings] = useState<CustomInvoiceSettings>(defaultInvoiceSettings);
  const [previewInvoiceType, setPreviewInvoiceType] = useState<'sale' | 'purchase'>('sale');
  const [savingInvoiceSettings, setSavingInvoiceSettings] = useState(false);
  const [invoiceSettingsSaved, setInvoiceSettingsSaved] = useState(false);

  // Shop basic form
  const [shopName, setShopName] = useState(shopProfile.shopName);
  const [licenseNo, setLicenseNo] = useState(shopProfile.licenseNo);
  const [phone, setPhone] = useState(shopProfile.phone);
  const [address, setAddress] = useState(shopProfile.address);
  const [savingShop, setSavingShop] = useState(false);
  const [shopSaved, setShopSaved] = useState(false);

  // Add / Edit Staff modal
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [staffName, setStaffName] = useState('');
  const [roleTitle, setRoleTitle] = useState<StaffMember['roleTitle']>('salesman');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffModalError, setStaffModalError] = useState<string | null>(null);
  const [showModalPassword, setShowModalPassword] = useState(false);
  const [shift, setShift] = useState('সকাল ৯টা - বিকাল ৫টা');
  const [counterName, setCounterName] = useState('কাউন্টার ২ (স্টাফ)');
  const [staffSalary, setStaffSalary] = useState('');
  const [staffCommissionPct, setStaffCommissionPct] = useState('');
  const [savingStaff, setSavingStaff] = useState(false);
  const [copiedStaffId, setCopiedStaffId] = useState<string | null>(null);

  // Keep local form states synchronized when switching shops or logging out/in
  useEffect(() => {
    setBranches(defaultBranches);
    setActiveBranchId(shopProfile.activeBranchId || defaultBranches[0]?.id || 'branch-main');
    setInvoiceSettings(defaultInvoiceSettings);
    setShopName(shopProfile.shopName || '');
    setLicenseNo(shopProfile.licenseNo || '');
    setPhone(shopProfile.phone || '');
    setAddress(shopProfile.address || '');
    setDrugLicenseExpiry(shopProfile.drugLicenseExpiry || '');
    setTradeLicenseExpiry(shopProfile.tradeLicenseExpiry || '');
    setSaasTier(shopProfile.saasPlan?.tier || 'pro');
  }, [shopProfile, defaultBranches, defaultInvoiceSettings]);

  // Admin Create New Shop Account Form State (STRICTLY ONLY for 01629845006 / mhakbor2001@gmail.com)
  const [showCreateShopForm, setShowCreateShopForm] = useState(false);
  const [newShopName, setNewShopName] = useState('');
  const [newShopOwnerName, setNewShopOwnerName] = useState('');
  const [newShopPhone, setNewShopPhone] = useState('');
  const [newShopEmail, setNewShopEmail] = useState('');
  const [newShopAddress, setNewShopAddress] = useState('');
  const [newShopPassword, setNewShopPassword] = useState('');
  const [showNewShopPassword, setShowNewShopPassword] = useState(false);
  const [newShopAutoApprove, setNewShopAutoApprove] = useState(true);
  const [creatingNewShop, setCreatingNewShop] = useState(false);
  const [createShopFeedback, setCreateShopFeedback] = useState<string | null>(null);

  // Strict Check: ONLY 01629845006 / mhakbor2001@gmail.com can see App Owner Controls & create new shop accounts
  const isAppOwner = isCloudLoggedIn && isStrictPlatformAdmin(cloudSession);

  useEffect(() => {
    if (!isAppOwner && activeTab === 'admin_approvals') {
      setActiveTab('staff');
    }
  }, [isAppOwner, activeTab]);

  const handleCreateNewShopSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAppOwner || !onCreateShopAccountByAdmin) return;
    if (!newShopName.trim() || !newShopOwnerName.trim() || !newShopPhone.trim() || !newShopPassword.trim()) {
      setCreateShopFeedback('দোকানের নাম, মালিকের নাম, মোবাইল ও পাসওয়ার্ড পূরণ করুন।');
      return;
    }
    setCreatingNewShop(true);
    setCreateShopFeedback(null);
    try {
      await onCreateShopAccountByAdmin({
        shopName: newShopName.trim(),
        ownerName: newShopOwnerName.trim(),
        phone: newShopPhone.trim(),
        email: newShopEmail.trim() || undefined,
        address: newShopAddress.trim() || undefined,
        password: newShopPassword.trim(),
        autoApprove: newShopAutoApprove,
      });
      setNewShopName('');
      setNewShopOwnerName('');
      setNewShopPhone('');
      setNewShopEmail('');
      setNewShopAddress('');
      setNewShopPassword('');
      setShowCreateShopForm(false);
      setCreateShopFeedback('নতুন শপ একাউন্ট সফলভাবে তৈরি ও যুক্ত করা হয়েছে!');
      setTimeout(() => setCreateShopFeedback(null), 4000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setCreateShopFeedback(msg || 'শপ একাউন্ট তৈরি করতে সমস্যা হয়েছে');
    } finally {
      setCreatingNewShop(false);
    }
  };

  // One-click copy staff login contact info (without exposing credentials)
  const handleCopyStaffCredentials = (st: StaffMember) => {
    const credText = `ফার্মেসী স্টাফ তথ্য:\nনাম: ${st.roleTitle === 'owner' ? 'Owner' : st.name}\nমোবাইল: ${st.phone}\nইমেইল: ${st.email || 'N/A'}\nকাউন্টার: ${st.counterName}`;
    navigator.clipboard?.writeText(credText);
    setCopiedStaffId(st.id);
    setTimeout(() => setCopiedStaffId(null), 2500);
  };

  // Calculate Sales & Collection per Staff Member
  const staffPerformance = useMemo(() => {
    const map = new Map<
      string,
      {
        memoCount: number;
        totalSaleAmount: number;
        cashCollected: number;
      }
    >();

    for (const tx of transactions) {
      const dueKind = getDueTransactionKind(tx, transactions);
      if (tx.txType === 'sale' || dueKind === 'due_collection') {
        const key = tx.staffRole === 'owner' ? 'Owner' : tx.staffName;
        const prev = map.get(key) || {
          memoCount: 0,
          totalSaleAmount: 0,
          cashCollected: 0,
        };
        if (tx.txType === 'sale') {
          prev.memoCount += 1;
          prev.totalSaleAmount += tx.grandTotal;
        }
        prev.cashCollected += tx.paidAmount;
        map.set(key, prev);
      }
    }
    return map;
  }, [transactions]);

  // Save Shop Basic Profile
  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShop(true);
    try {
      await onUpdateShopProfile({
        shopName: shopName.trim(),
        licenseNo: licenseNo.trim(),
        phone: phone.trim(),
        address: address.trim(),
        branches,
        activeBranchId,
        customInvoiceSettings: invoiceSettings,
        drugLicenseExpiry: drugLicenseExpiry || undefined,
        tradeLicenseExpiry: tradeLicenseExpiry || undefined,
        saasPlan: {
          tier: saasTier,
          status: shopProfile.saasPlan?.status || 'active',
          renewalDate: shopProfile.saasPlan?.renewalDate,
          monthlyFeeBdt: saasTier === 'enterprise' ? 1499 : saasTier === 'pro' ? 699 : 299,
        },
        notice: shopProfile.notice,
      });
      setShopSaved(true);
      setTimeout(() => setShopSaved(false), 2000);
    } finally {
      setSavingShop(false);
    }
  };

  // Save Custom Invoice Settings
  const handleSaveInvoiceCustomization = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInvoiceSettings(true);
    try {
      await onUpdateShopProfile({
        shopName: invoiceSettings.invoiceTitle || shopName.trim(),
        licenseNo: invoiceSettings.licenseNo || licenseNo.trim(),
        phone: invoiceSettings.phone || phone.trim(),
        address: invoiceSettings.address || address.trim(),
        branches,
        activeBranchId,
        customInvoiceSettings: invoiceSettings,
        drugLicenseExpiry: drugLicenseExpiry || undefined,
        tradeLicenseExpiry: tradeLicenseExpiry || undefined,
        saasPlan: shopProfile.saasPlan,
        notice: shopProfile.notice,
      });
      setInvoiceSettingsSaved(true);
      setTimeout(() => setInvoiceSettingsSaved(false), 2000);
    } finally {
      setSavingInvoiceSettings(false);
    }
  };

  const handleSaveComplianceAndPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCompliance(true);
    setComplianceSavedMsg(null);
    try {
      await onUpdateShopProfile({
        shopName: shopProfile.shopName,
        licenseNo: shopProfile.licenseNo,
        phone: shopProfile.phone,
        address: shopProfile.address,
        branches,
        activeBranchId,
        customInvoiceSettings: invoiceSettings,
        drugLicenseExpiry: drugLicenseExpiry || undefined,
        tradeLicenseExpiry: tradeLicenseExpiry || undefined,
        saasPlan: {
          tier: saasTier,
          status: 'active',
          renewalDate: shopProfile.saasPlan?.renewalDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
          monthlyFeeBdt: saasTier === 'enterprise' ? 1499 : saasTier === 'pro' ? 699 : 299,
        },
        notice: shopProfile.notice,
      });
      setComplianceSavedMsg('লাইসেন্স নবায়ন তারিখ ও প্ল্যান সংরক্ষিত হয়েছে!');
      setTimeout(() => setComplianceSavedMsg(null), 3000);
    } finally {
      setSavingCompliance(false);
    }
  };

  const handleCreateExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateExpense) return;
    const amt = parseFloat(expAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setSavingExpense(true);
    try {
      await onCreateExpense({
        dateStr: expDate,
        category: expCategory,
        amount: amt,
        note: expNote.trim() || expCategory,
        paidBy: activeStaff.roleTitle === 'owner' ? 'Owner' : activeStaff.name,
      });
      setExpAmount('');
      setExpNote('');
    } finally {
      setSavingExpense(false);
    }
  };

  // Helper to compress images via canvas to keep within Firestore doc limits (< 50KB)
  const compressImageFile = (file: File, maxDim: number = 300): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = document.createElement('img');
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(e.target?.result as string);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/png', 0.85));
        };
        img.onerror = reject;
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 280);
      setInvoiceSettings((prev) => ({ ...prev, logoImageDataUrl: compressed }));
    } catch (err) {
      console.error('Failed to compress logo', err);
    }
  };

  const handleSealUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 220);
      setInvoiceSettings((prev) => ({ ...prev, sealImageDataUrl: compressed }));
    } catch (err) {
      console.error('Failed to compress seal image', err);
    }
  };

  // Branch Modal Openers
  const openNewBranchModal = () => {
    setEditingBranch(null);
    setBranchName('');
    setBranchCode(`BR-${branches.length + 1}`);
    setBranchAddress(shopProfile.address || '');
    setBranchPhone(shopProfile.phone || '');
    setBranchLicense(shopProfile.licenseNo || '');
    setBranchVat('BIN: 002948192-0201');
    setShowBranchModal(true);
  };

  const openEditBranchModal = (br: ShopBranch) => {
    setEditingBranch(br);
    setBranchName(br.name);
    setBranchCode(br.branchCode || '');
    setBranchAddress(br.address);
    setBranchPhone(br.phone);
    setBranchLicense(br.drugLicenseNo || '');
    setBranchVat(br.vatRegNo || '');
    setShowBranchModal(true);
  };

  // Save or Add Branch
  const handleSaveBranchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchName.trim()) return;
    setSavingBranch(true);
    try {
      let updatedBranches: ShopBranch[];
      if (editingBranch) {
        updatedBranches = branches.map((b) =>
          b.id === editingBranch.id
            ? {
                ...b,
                name: branchName.trim(),
                branchCode: branchCode.trim(),
                address: branchAddress.trim(),
                phone: branchPhone.trim(),
                drugLicenseNo: branchLicense.trim(),
                vatRegNo: branchVat.trim(),
              }
            : b
        );
      } else {
        const newBranch: ShopBranch = {
          id: generateSafeId('branch'),
          name: branchName.trim(),
          branchCode: branchCode.trim() || `BR-${branches.length + 1}`,
          address: branchAddress.trim(),
          phone: branchPhone.trim(),
          drugLicenseNo: branchLicense.trim(),
          vatRegNo: branchVat.trim(),
          isDefault: branches.length === 0,
        };
        updatedBranches = [...branches, newBranch];
      }
      setBranches(updatedBranches);
      await onUpdateShopProfile({
        shopName: shopProfile.shopName,
        licenseNo: shopProfile.licenseNo,
        phone: shopProfile.phone,
        address: shopProfile.address,
        branches: updatedBranches,
        activeBranchId: activeBranchId || updatedBranches[0]?.id,
        customInvoiceSettings: invoiceSettings,
        drugLicenseExpiry: shopProfile.drugLicenseExpiry,
        tradeLicenseExpiry: shopProfile.tradeLicenseExpiry,
        saasPlan: shopProfile.saasPlan,
        notice: shopProfile.notice,
      });
      setShowBranchModal(false);
    } finally {
      setSavingBranch(false);
    }
  };

  // Switch Active Branch
  const handleSetActiveBranch = async (branchId: string) => {
    setActiveBranchId(branchId);
    await onUpdateShopProfile({
      shopName: shopProfile.shopName,
      licenseNo: shopProfile.licenseNo,
      phone: shopProfile.phone,
      address: shopProfile.address,
      branches,
      activeBranchId: branchId,
      customInvoiceSettings: invoiceSettings,
      drugLicenseExpiry: shopProfile.drugLicenseExpiry,
      tradeLicenseExpiry: shopProfile.tradeLicenseExpiry,
      saasPlan: shopProfile.saasPlan,
      notice: shopProfile.notice,
    });
  };

  // Delete Branch
  const handleDeleteBranch = async (branchId: string) => {
    if (branches.length <= 1) {
      setBranchNotice('কমপক্ষে একটি প্রধান প্রতিষ্ঠান / শাখা থাকা আবশ্যক!');
      setTimeout(() => setBranchNotice(null), 3500);
      return;
    }
    const updated = branches.filter((b) => b.id !== branchId);
    setBranches(updated);
    setConfirmDeleteBranchId(null);
    const nextActive = activeBranchId === branchId ? updated[0]?.id : activeBranchId;
    setActiveBranchId(nextActive);
    await onUpdateShopProfile({
      shopName: shopProfile.shopName,
      licenseNo: shopProfile.licenseNo,
      phone: shopProfile.phone,
      address: shopProfile.address,
      branches: updated,
      activeBranchId: nextActive,
      customInvoiceSettings: invoiceSettings,
      drugLicenseExpiry: shopProfile.drugLicenseExpiry,
      tradeLicenseExpiry: shopProfile.tradeLicenseExpiry,
      saasPlan: shopProfile.saasPlan,
      notice: shopProfile.notice,
    });
  };

  // Filtered Supplier Pharmacies & Handlers
  const filteredSupplierPharmacies = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    if (!q) return supplierPharmacies;
    return supplierPharmacies.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.whatsappNumber || '').toLowerCase().includes(q) ||
        (s.address || '').toLowerCase().includes(q)
    );
  }, [supplierPharmacies, supplierSearch]);

  const openNewSupplierModal = () => {
    setEditingSupplier(null);
    setSupName('');
    setSupPhone('');
    setSupWhatsapp('');
    setSupAddress('');
    setSupNotes('');
    setShowSupplierModal(true);
  };

  const openEditSupplierModal = (sp: SupplierPharmacy) => {
    setEditingSupplier(sp);
    setSupName(sp.name);
    setSupPhone(sp.phone || '');
    setSupWhatsapp(sp.whatsappNumber || sp.phone || '');
    setSupAddress(sp.address || '');
    setSupNotes(sp.notes || '');
    setShowSupplierModal(true);
  };

  const handleSaveSupplierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim() || !onSaveSupplierPharmacy) return;
    setSavingSupplier(true);
    try {
      await onSaveSupplierPharmacy({
        id: editingSupplier?.id,
        shopId: shopProfile.id,
        name: supName.trim(),
        phone: supPhone.trim(),
        whatsappNumber: supWhatsapp.trim() || supPhone.trim(),
        address: supAddress.trim(),
        notes: supNotes.trim(),
        sellsAllCompanies: true,
        updatedAtMs: Date.now(),
      });
      setShowSupplierModal(false);
      setEditingSupplier(null);
    } finally {
      setSavingSupplier(false);
    }
  };

  // Staff Modal Openers
  const openNewStaffModal = () => {
    setEditingStaff(null);
    setStaffName('');
    setRoleTitle('salesman');
    setStaffPhone('');
    setStaffEmail('');
    setStaffPassword('');
    setStaffModalError(null);
    setShowModalPassword(false);
    setShift('সকাল ৯টা - বিকাল ৫টা');
    setCounterName('কাউন্টার ২ (স্টাফ)');
    setStaffSalary('');
    setStaffCommissionPct('');
    setShowStaffModal(true);
  };

  const openEditStaffModal = (st: StaffMember) => {
    setEditingStaff(st);
    const isMand = isMandatoryOwner(st);
    setStaffName(isMand ? 'Owner' : st.name);
    setRoleTitle(isMand ? 'owner' : st.roleTitle === 'owner' ? 'sub_owner' : st.roleTitle);
    setStaffPhone(st.phone);
    setStaffEmail(st.email || '');
    setStaffPassword('');
    setStaffModalError(null);
    setShowModalPassword(false);
    setShift(st.shift);
    setCounterName(st.counterName);
    setStaffSalary(st.salaryBdt ? String(st.salaryBdt) : '');
    setStaffCommissionPct(st.commissionPct ? String(st.commissionPct) : '');
    setShowStaffModal(true);
  };

  const handleSaveStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isMand = editingStaff ? isMandatoryOwner(editingStaff) : false;
    const finalRole: StaffMember['roleTitle'] = isMand
      ? 'owner'
      : roleTitle === 'owner'
      ? 'sub_owner'
      : roleTitle;
    const finalName = finalRole === 'owner' ? 'Owner' : staffName.trim();
    if (!finalName) return;

    const trimmedPass = staffPassword.trim();
    if (!editingStaff && trimmedPass.length < 6) {
      setStaffModalError('নতুন স্টাফের জন্য নূন্যতম ৬ অক্ষরের পাসওয়ার্ড দিন।');
      return;
    }
    if (trimmedPass && trimmedPass.length < 6) {
      setStaffModalError('পাসওয়ার্ড পরিবর্তন করলে নূন্যতম ৬ অক্ষরের হতে হবে।');
      return;
    }

    const salaryNum = parseFloat(staffSalary);
    const commNum = parseFloat(staffCommissionPct);

    setStaffModalError(null);
    setSavingStaff(true);
    try {
      await onSaveStaffMember(
        {
          name: finalName,
          roleTitle: finalRole,
          phone: staffPhone.trim() || '01700-000000',
          email: staffEmail.trim() || undefined,
          ...(trimmedPass ? { password: trimmedPass, hasPassword: true } : { hasPassword: editingStaff?.hasPassword ?? true }),
          shift: shift.trim(),
          counterName: counterName.trim(),
          salaryBdt: Number.isFinite(salaryNum) && salaryNum >= 0 ? salaryNum : undefined,
          commissionPct: Number.isFinite(commNum) && commNum >= 0 ? commNum : undefined,
          active: true,
        },
        editingStaff?.id
      );
      setShowStaffModal(false);
    } catch (err: unknown) {
      setStaffModalError(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি');
    } finally {
      setSavingStaff(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner: Firestore Database Status */}
      <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#3BE5B9]">
            <Cloud className="w-4 h-4" />
            <span>
              {lang === 'bn'
                ? 'ফায়ারস্টোর ডাটাবেস ও রিয়েল-টাইম মাল্টি-ডিভাইস সিঙ্ক'
                : 'Firestore Live Database & Multi-Device Sync'}
            </span>
            {!isCloudLoggedIn && (
              <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-950/80 text-amber-300 rounded-full border border-amber-700/50">
                গেস্ট মোড
              </span>
            )}
          </div>
          <h2 className="text-base font-bold text-white">
            {isCloudLoggedIn
              ? `ফায়ারস্টোর সক্রিয়: ${cloudSession?.shopName || shopProfile.shopName} (${cloudSession?.email || cloudSession?.phone || 'Owner'})`
              : 'ফায়ারস্টোর ডাটাবেস: লগইন করে সব ডিভাইসে লাইভ ডেটা সিঙ্ক করুন'}
          </h2>
          <p className="text-xs text-emerald-200/70">
            {isCloudLoggedIn
              ? `লগইনকৃত আইডি: ${cloudSession?.displayName || 'দোকান মালিক'} · মোবাইল: ${cloudSession?.phone || shopProfile.phone}`
              : 'সব ডিভাইসে লাইভ ডেটা সিঙ্ক ও পরিচালনার জন্য আপনার একাউন্টে লগইন করুন।'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isCloudLoggedIn ? (
            <>
              <button
                type="button"
                onClick={onSyncCloudData}
                disabled={seedingCloud}
                className="px-3.5 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${seedingCloud ? 'animate-spin' : ''}`} />
                <span>ক্লাউড সিঙ্ক</span>
              </button>
              <button
                type="button"
                onClick={onCloudLogout}
                className="px-3.5 py-2 text-xs font-semibold text-rose-300 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/60 rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>লগআউট</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenCloudLoginModal}
              className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl flex items-center gap-2 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" />
              <span>লগইন করুন</span>
            </button>
          )}
        </div>
      </div>

      {/* Logged-out Guest Mode Guard */}
      {!isCloudLoggedIn ? (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-amber-950/70 border border-amber-700/50 text-amber-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-white">
            {lang === 'bn'
              ? 'কোনো ব্যবহারকারী লগইন অবস্থায় নেই'
              : 'No User Logged In'}
          </h3>
          <p className="text-xs text-emerald-200/75 max-w-md mx-auto leading-relaxed">
            {lang === 'bn'
              ? 'সফলভাবে লগআউট সম্পন্ন হয়েছে। স্টাফ তালিকা, সাপ্লায়ার ফার্মেসী ও দোকানের সেটিংস দেখতে অনুগ্রহ করে লগইন করুন।'
              : 'You are currently logged out. Please log in to view staff accounts, supplier pharmacies, shop branches, and invoice settings.'}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenCloudLoginModal}
              className="px-5 py-2.5 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl inline-flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <LogIn className="w-4 h-4" />
              <span>{lang === 'bn' ? 'লগইন করুন' : 'Login'}</span>
            </button>
          </div>
        </div>
      ) : (
      <>
      {/* Navigation Sub-Tabs Bar */}
      <div className="flex border border-emerald-800/50 bg-[#0B1F1A] rounded-2xl overflow-x-auto no-scrollbar scroll-smooth-touch p-1.5 gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('staff')}
          className={`min-h-[40px] flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'staff'
              ? 'bg-[#153D32] text-[#45EBBE] border border-emerald-700/50'
              : 'text-emerald-200/70 hover:text-white hover:bg-[#112620]'
          }`}
        >
          <Users className="w-4 h-4 text-[#3BE5B9]" />
          <span>স্টাফ ও রোল ({staffList.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('suppliers')}
          className={`min-h-[40px] flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'suppliers'
              ? 'bg-[#153D32] text-[#45EBBE] border border-emerald-700/50'
              : 'text-emerald-200/70 hover:text-white hover:bg-[#112620]'
          }`}
        >
          <Truck className="w-4 h-4 text-[#3BE5B9]" />
          <span>সাপ্লায়ার ফার্মেসী ({supplierPharmacies.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('expenses')}
          className={`min-h-[40px] flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'expenses'
              ? 'bg-[#153D32] text-[#45EBBE] border border-emerald-700/50'
              : 'text-emerald-200/70 hover:text-white hover:bg-[#112620]'
          }`}
        >
          <Wallet className="w-4 h-4 text-[#3BE5B9]" />
          <span>দৈনিক খরচ খাতা ({expenses.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('branches')}
          className={`min-h-[40px] flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'branches'
              ? 'bg-[#153D32] text-[#45EBBE] border border-emerald-700/50'
              : 'text-emerald-200/70 hover:text-white hover:bg-[#112620]'
          }`}
        >
          <Building2 className="w-4 h-4 text-[#3BE5B9]" />
          <span>প্রতিষ্ঠান, লাইসেন্স ও শাখা ({branches.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('invoice_designer')}
          className={`min-h-[40px] flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'invoice_designer'
              ? 'bg-[#153D32] text-[#45EBBE] border border-emerald-700/50'
              : 'text-emerald-200/70 hover:text-white hover:bg-[#112620]'
          }`}
        >
          <Stamp className="w-4 h-4 text-[#3BE5B9]" />
          <span>ইনভয়েস কাস্টমাইজেশন ও সিল</span>
        </button>

        {isAppOwner && (
          <button
            type="button"
            onClick={() => setActiveTab('admin_approvals')}
            className={`min-h-[40px] flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 rounded-xl transition-colors cursor-pointer ${
              activeTab === 'admin_approvals'
                ? 'bg-rose-950/70 text-rose-300 border border-rose-700/60'
                : 'text-emerald-200/70 hover:text-white hover:bg-[#112620]'
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-rose-400" />
            <span>অ্যাপস মালিক: শপ অনুমোদন</span>
            {shopRegistrations.filter((r) => r.status === 'pending_approval').length > 0 && (
              <span className="px-1.5 py-0.2 bg-rose-600 text-white rounded-full text-[10px] font-bold tabular-nums">
                {shopRegistrations.filter((r) => r.status === 'pending_approval').length}
              </span>
            )}
          </button>
        )}
      </div>

      {/* TAB 1: STAFF & ROLE MANAGEMENT */}
      {activeTab === 'staff' && (
        <div className="space-y-5">
          {/* Active Operator Banner */}
          <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#24CFA4] text-[#042A21] flex items-center justify-center font-black text-sm shrink-0">
                {isMandatoryOwner(activeStaff) ? 'MO' : activeStaff.roleTitle === 'sub_owner' ? 'SO' : 'ST'}
              </div>
              <div>
                <div className="font-bold text-sm text-white">
                  বর্তমান সক্রিয় মেমো অপারেটর: {isMandatoryOwner(activeStaff) ? 'Owner' : activeStaff.name} (
                  {isMandatoryOwner(activeStaff)
                    ? 'প্রধান মালিক'
                    : activeStaff.roleTitle === 'sub_owner'
                    ? 'সাব-মালিক'
                    : 'স্টাফ'}
                  )
                </div>
                <div className="text-[#3BE5B9]/85 text-[11px] mt-0.5">
                  কাউন্টার: {activeStaff.counterName} · শিফট: {activeStaff.shift} · মোবাইল: {activeStaff.phone}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={openNewStaffModal}
              className="px-4 py-2 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold rounded-xl flex items-center gap-1.5 self-start sm:self-auto cursor-pointer shadow-xs whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>নতুন স্টাফ / সাব-মালিক যোগ করুন</span>
            </button>
          </div>

          {/* Staff Table */}
          <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 border-b border-emerald-800/50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">
                  স্টাফ তালিকা ও দায়িত্ব বন্টন
                </h3>
                <p className="text-xs text-emerald-200/65 mt-0.5">
                  প্রধান মালিক (Mandatory) স্থায়ী থাকবেন। সাব-মালিক ও সকল স্টাফদের ভূমিকা পরিবর্তন বা মুছে ফেলা যাবে।
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#0E201B] border-b border-emerald-800/50 font-semibold text-emerald-200/75">
                  <tr>
                    <th className="py-2.5 px-4">নাম ও পদবী</th>
                    <th className="py-2.5 px-3">মোবাইল ও ইমেইল</th>
                    <th className="py-2.5 px-3">পাসওয়ার্ড</th>
                    <th className="py-2.5 px-3">কাউন্টার ও শিফট</th>
                    <th className="py-2.5 px-3 text-right">মেমো ও বিক্রয়</th>
                    <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-800/40">
                  {staffList.map((st) => {
                    const isMand = isMandatoryOwner(st);
                    const isSub = st.roleTitle === 'sub_owner';
                    const isCurrent = activeStaff.id === st.id;
                    const perf = staffPerformance.get(isMand ? 'Owner' : st.name) || {
                      memoCount: 0,
                      totalSaleAmount: 0,
                      cashCollected: 0,
                    };

                    return (
                      <tr
                        key={st.id}
                        className={`hover:bg-[#17362D] transition-colors ${
                          isCurrent ? 'bg-[#153D32]/50' : ''
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white text-sm">
                              {isMand ? 'Owner' : st.name}
                            </span>
                            {isMand ? (
                              <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-950/70 text-amber-300 border border-amber-700/50 rounded-full flex items-center gap-1">
                                <ShieldCheck className="w-3 h-3 text-amber-400" />
                                <span>প্রধান মালিক (স্থায়ী)</span>
                              </span>
                            ) : isSub ? (
                              <span className="px-2 py-0.5 text-[10px] font-bold bg-[#153D32] text-[#45EBBE] border border-emerald-700/50 rounded-full">
                                সাব-মালিক (Sub Owner)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 text-[10px] font-semibold bg-[#0E201B] text-emerald-200 border border-emerald-800/50 rounded">
                                {st.roleTitle}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-mono tabular-nums text-emerald-100">{st.phone}</div>
                          {st.email && (
                            <div className="text-[11px] text-emerald-200/60 font-mono truncate max-w-[160px]">
                              {st.email}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5 text-emerald-100">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                st.hasPassword || st.password
                                  ? 'bg-[#153D32] text-[#45EBBE] border-emerald-700/50'
                                  : 'bg-amber-950/70 text-amber-300 border-amber-700/50'
                              }`}
                            >
                              {st.hasPassword || st.password ? 'সুরক্ষিত (Hashed)' : 'সেট করা নেই'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyStaffCredentials(st)}
                              className="p-1 text-emerald-300/60 hover:text-[#3BE5B9] rounded cursor-pointer"
                              title="স্টাফ তথ্য কপি করুন"
                            >
                              {copiedStaffId === st.id ? <Check className="w-3 h-3 text-[#3BE5B9]" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-emerald-100/80">
                          <div>{st.counterName}</div>
                          <div className="text-[11px] text-emerald-200/55">{st.shift}</div>
                          {(st.salaryBdt || st.commissionPct) ? (
                            <div className="text-[10.5px] font-mono text-[#45EBBE] mt-0.5">
                              {st.salaryBdt ? `বেতন: ৳${st.salaryBdt}` : ''}
                              {st.salaryBdt && st.commissionPct ? ' · ' : ''}
                              {st.commissionPct ? `কমিশন: ${st.commissionPct}%` : ''}
                            </div>
                          ) : null}
                        </td>

                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <div className="font-bold text-white">৳{perf.totalSaleAmount.toFixed(0)}</div>
                          <div className="text-[11px] text-emerald-200/60">{perf.memoCount} মেমো</div>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {!isCurrent && (
                              <button
                                type="button"
                                onClick={() => onSelectActiveStaff(st)}
                                className="px-2.5 py-1 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/50 font-semibold rounded text-xs cursor-pointer whitespace-nowrap shrink-0"
                              >
                                সক্রিয় করুন
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openEditStaffModal(st)}
                              className="p-1.5 text-emerald-200/80 hover:bg-[#15322A] hover:text-white rounded cursor-pointer"
                              title="তথ্য পরিবর্তন করুন"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>

                            {!isMand && (
                              confirmDeleteStaffId === st.id ? (
                                <div className="inline-flex items-center gap-1 bg-rose-950/90 border border-rose-700/60 rounded px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onDeleteStaffMember(st.id);
                                      setConfirmDeleteStaffId(null);
                                    }}
                                    className="text-[10px] font-bold text-rose-200 hover:text-white px-1 cursor-pointer whitespace-nowrap"
                                  >
                                    নিশ্চিত মুছুন
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteStaffId(null)}
                                    className="text-[10px] text-emerald-200/70 hover:text-white px-1 cursor-pointer"
                                  >
                                    বাতিল
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteStaffId(st.id)}
                                  className="p-1.5 text-rose-400 hover:bg-rose-950/70 rounded cursor-pointer"
                                  title="মুছে ফেলুন"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Daily Staff Attendance Strip */}
          {onMarkAttendance && (
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#45EBBE]" />
                    দৈনিক স্টাফ হাজিরা ({new Date().toISOString().slice(0, 10)})
                  </h3>
                  <p className="text-xs text-emerald-200/65">
                    প্রতিদিন স্টাফদের উপস্থিতি (Present / Late / Absent / Leave) রেকর্ড করুন
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {staffList.map((st) => {
                  const todayStr = new Date().toISOString().slice(0, 10);
                  const rec = attendance.find(
                    (a) => a.staffId === st.id && a.dateStr === todayStr
                  );
                  return (
                    <div
                      key={st.id}
                      className="p-3 rounded-xl bg-[#0E201B] border border-emerald-800/50 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-white">
                          {isMandatoryOwner(st) ? 'Owner' : st.name}
                        </div>
                        <div className="text-[11px] text-emerald-200/60">
                          {rec ? `চেক-ইন: ${rec.checkInTime || '-'} · ${rec.status}` : 'আজ হাজিরা মার্ক হয়নি'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { id: 'present', label: 'উপস্থিত' },
                            { id: 'late', label: 'বিলম্ব' },
                            { id: 'absent', label: 'অনুপস্থিত' },
                            { id: 'leave', label: 'ছুটি' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onMarkAttendance({
                                staffId: st.id,
                                staffName: isMandatoryOwner(st) ? 'Owner' : st.name,
                                dateStr: todayStr,
                                status: opt.id,
                                checkInTime:
                                  opt.id === 'present' || opt.id === 'late'
                                    ? new Date().toLocaleTimeString('en-GB', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : undefined,
                              })
                            }
                            className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer ${
                              rec?.status === opt.id
                                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                                : 'bg-[#0A1915] text-emerald-200/75 border-emerald-800/60 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1B: SUPPLIER PHARMACIES (সাপ্লায়ার ফার্মেসী — সকল কোম্পানির ঔষধ বিক্রি করে) */}
      {activeTab === 'suppliers' && (
        <div className="space-y-5">
          <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#3BE5B9]" />
                <h3 className="font-bold text-sm text-white">
                  সাপ্লায়ার ফার্মেসী তালিকা (সকল কোম্পানির ঔষধ)
                </h3>
              </div>
              <p className="text-emerald-200/70 text-xs">
                একাধিক সাপ্লায়ার ফার্মেসী যুক্ত করুন যারা সকল কোম্পানির ঔষধ সরবরাহ করে। মোবাইল বা হোয়াটসঅ্যাপ নম্বরে ক্লিক করে সরাসরি কল বা WhatsApp মেসেজ পাঠাতে পারবেন।
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              {onNavigate && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('customer_ledger', 'supplier')}
                    className="px-3 py-2 bg-[#0E241E] hover:bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    সাপ্লায়ার বাকি খাতা
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('pos_accounts', 'purchase_entry')}
                    className="px-3 py-2 bg-[#0E241E] hover:bg-[#153D32] text-sky-200 border border-sky-700/60 text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    ক্রয় ইনভয়েস ও ফোল্ডার
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={openNewSupplierModal}
                className="px-4 py-2 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>+ নতুন সাপ্লায়ার ফার্মেসী যোগ</span>
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-emerald-300/60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={supplierSearch}
              onChange={(e) => setSupplierSearch(e.target.value)}
              placeholder="সাপ্লায়ার ফার্মেসীর নাম, মোবাইল বা WhatsApp নম্বর দিয়ে খুঁজুন..."
              className="w-full pl-10 pr-9 py-2.5 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl focus:border-[#24CFA4] focus:outline-none"
            />
            {supplierSearch && (
              <button
                type="button"
                onClick={() => setSupplierSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-300/60 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {filteredSupplierPharmacies.length === 0 ? (
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-8 text-center space-y-3">
              <Truck className="w-10 h-10 text-[#3BE5B9]/70 mx-auto" />
              <div className="text-sm font-bold text-white">
                {supplierPharmacies.length === 0
                  ? 'এখনো কোনো সাপ্লায়ার ফার্মেসী যোগ করা হয়নি'
                  : 'সার্চের সাথে মিলে যাওয়া সাপ্লায়ার ফার্মেসী পাওয়া যায়নি'}
              </div>
              <p className="text-xs text-emerald-200/65 max-w-md mx-auto">
                বড় পাইকারি বা রিটেইল সাপ্লায়ার ফার্মেসী (যারা সকল কোম্পানির ঔষধ দেয়) যোগ করে রাখলে ক্রয় চালানে এক ক্লিকেই সিলেক্ট ও WhatsApp-এ অর্ডার পাঠানো যাবে।
              </p>
              <button
                type="button"
                onClick={openNewSupplierModal}
                className="px-4 py-2 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>প্রথম সাপ্লায়ার ফার্মেসী যোগ করুন</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSupplierPharmacies.map((sp) => {
                const telHref = getTelHref(sp.phone);
                const waNumber = sp.whatsappNumber || sp.phone;
                const waHref = getWhatsAppChatHref(
                  waNumber,
                  `আসসালামু আলাইকুম ${sp.name}, ${shopProfile.shopName || 'ইকবাল ফার্মেসী'} থেকে ঔষধের অর্ডার/তথ্যের জন্য যোগাযোগ করছি।`
                );
                const spNameLow = sp.name.trim().toLowerCase();
                const spPurchaseStats = transactions.reduce(
                  (acc, t) => {
                    if (t.txType !== 'purchase') return acc;
                    const tNorm = (t.partyName || '').replace(/\s*\(ডিপো চালান\)\s*$/, '').trim().toLowerCase();
                    if (tNorm === spNameLow) {
                      acc.totalPurchase += t.grandTotal || 0;
                      acc.totalDue += t.dueAmount || 0;
                    }
                    return acc;
                  },
                  { totalPurchase: 0, totalDue: 0 }
                );

                return (
                  <div
                    key={sp.id}
                    className="bg-[#112620] border border-emerald-800/50 hover:border-[#24CFA4]/60 rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#153D32] border border-emerald-700/50 text-[#45EBBE] flex items-center justify-center shrink-0">
                            <Store className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-bold text-white text-sm truncate">{sp.name}</h4>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              <span className="inline-block px-2 py-0.5 text-[10px] font-bold bg-[#153D32] text-[#45EBBE] border border-emerald-700/50 rounded-full">
                                সকল কোম্পানির ঔষধ
                              </span>
                              {spPurchaseStats.totalDue > 0 && (
                                <span className="inline-block px-2 py-0.5 text-[10px] font-mono font-bold bg-rose-950/80 text-rose-300 border border-rose-700/50 rounded-full">
                                  বকেয়া: ৳{Math.round(spPurchaseStats.totalDue)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditSupplierModal(sp)}
                            className="p-1.5 text-emerald-200/80 hover:bg-[#15322A] hover:text-white rounded-lg cursor-pointer"
                            title="তথ্য পরিবর্তন করুন"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {onDeleteSupplierPharmacy && (
                            confirmDeleteSupplierId === sp.id ? (
                              <div className="inline-flex items-center gap-1 bg-rose-950/90 border border-rose-700/60 rounded-lg px-1.5 py-0.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteSupplierPharmacy(sp.id);
                                    setConfirmDeleteSupplierId(null);
                                  }}
                                  className="text-[10px] font-bold text-rose-200 hover:text-white px-1 cursor-pointer"
                                >
                                  মুছুন
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSupplierId(null)}
                                  className="text-[10px] text-emerald-200/70 hover:text-white px-1 cursor-pointer"
                                >
                                  না
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSupplierId(sp.id)}
                                className="p-1.5 text-rose-400 hover:bg-rose-950/70 rounded-lg cursor-pointer"
                                title="সাপ্লায়ার মুছুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-emerald-800/40 text-xs">
                        {sp.address && (
                          <div className="flex items-center gap-1.5 text-emerald-200/75">
                            <MapPin className="w-3.5 h-3.5 text-emerald-400/70 shrink-0" />
                            <span className="truncate">{sp.address}</span>
                          </div>
                        )}
                        {sp.phone && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-emerald-200/60 flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-emerald-400/70 shrink-0" />
                              <span>মোবাইল:</span>
                            </span>
                            {telHref ? (
                              <a
                                href={telHref}
                                className="font-mono tabular-nums font-bold text-[#45EBBE] hover:underline"
                              >
                                {sp.phone}
                              </a>
                            ) : (
                              <span className="font-mono text-emerald-100">{sp.phone}</span>
                            )}
                          </div>
                        )}
                        {waNumber && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-emerald-200/60 flex items-center gap-1.5">
                              <MessageCircle className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
                              <span>হোয়াটসঅ্যাপ:</span>
                            </span>
                            {waHref ? (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono tabular-nums font-bold text-[#25D366] hover:underline"
                              >
                                {waNumber}
                              </a>
                            ) : (
                              <span className="font-mono text-emerald-100">{waNumber}</span>
                            )}
                          </div>
                        )}
                        {sp.notes && (
                          <div className="text-[11px] text-emerald-200/60 bg-[#0E201B] border border-emerald-800/40 rounded-lg px-2.5 py-1.5">
                            {sp.notes}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-800/40">
                      {telHref ? (
                        <a
                          href={telHref}
                          className="px-3 py-2 text-xs font-bold text-emerald-100 bg-[#15322A] hover:bg-[#1B4237] border border-emerald-800/60 rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#3BE5B9]" />
                          <span>কল করুন</span>
                        </a>
                      ) : (
                        <span className="px-3 py-2 text-xs text-emerald-200/40 bg-[#0E201B] border border-emerald-800/40 rounded-xl text-center">
                          মোবাইল নেই
                        </span>
                      )}

                      {waHref ? (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 text-xs font-extrabold text-white bg-[#25D366] hover:bg-[#1ebe5d] rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap shadow-2xs"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp মেসেজ</span>
                        </a>
                      ) : (
                        <span className="px-3 py-2 text-xs text-emerald-200/40 bg-[#0E201B] border border-emerald-800/40 rounded-xl text-center">
                          WhatsApp নেই
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 1C: DAILY OPERATING EXPENSES (দৈনিক খরচ খাতা) */}
      {activeTab === 'expenses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#45EBBE]" />
                নতুন পরিচালন খরচ এন্ট্রি
              </h3>
              <p className="text-xs text-emerald-200/65 mt-0.5">
                দোকান ভাড়া, বিদ্যুৎ বিল, স্টাফ বেতন বা অন্যান্য খরচ যোগ করলে নিট লাভ স্বয়ংক্রিয়ভাবে সমন্বয় হবে
              </p>
            </div>
            <form onSubmit={handleCreateExpenseSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">তারিখ</label>
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">খরচের খাত *</label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ShopExpense['category'])}
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl focus:border-[#24CFA4] focus:outline-none"
                >
                  <option value="দোকান ভাড়া">দোকান ভাড়া</option>
                  <option value="বিদ্যুৎ বিল">বিদ্যুৎ বিল</option>
                  <option value="স্টাফ বেতন">স্টাফ বেতন</option>
                  <option value="পরিবহন">পরিবহন</option>
                  <option value="ডেন্টাল সামগ্রী">ডেন্টাল সামগ্রী</option>
                  <option value="অন্যান্য">অন্যান্য</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">টাকার পরিমাণ (৳) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="যেমন: 1500"
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">বিবরণ / নোট</label>
                <input
                  type="text"
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  placeholder="যেমন: নভেম্বর মাসের বিদ্যুৎ বিল"
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingExpense || !onCreateExpense}
                className="w-full py-2.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{savingExpense ? 'যোগ হচ্ছে...' : 'খরচ লিপিবদ্ধ করুন'}</span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-emerald-800/50 bg-[#0E201B] flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">খরচের তালিকা ({expenses.length}টি)</h3>
              <span className="text-xs font-mono font-bold text-rose-300">
                মোট: ৳{expenses.reduce((s, e) => s + (e.amount || 0), 0).toFixed(2)}
              </span>
            </div>
            <div className="divide-y divide-emerald-800/40 max-h-[460px] overflow-y-auto">
              {expenses.length === 0 ? (
                <div className="py-12 text-center text-xs text-emerald-200/60">
                  এখনো কোনো খরচ এন্ট্রি করা হয়নি।
                </div>
              ) : (
                expenses.map((exp) => (
                  <div key={exp.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-white">{exp.category}</div>
                      <div className="text-[11px] text-emerald-200/65">
                        {exp.dateStr} · {exp.note} · এন্ট্রি: {exp.paidBy}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-extrabold text-rose-300 text-sm">
                        ৳{exp.amount.toFixed(2)}
                      </span>
                      {onDeleteExpense && (
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp.id)}
                          className="p-1.5 text-rose-400 hover:bg-rose-950/70 rounded-lg cursor-pointer"
                          title="মুছে ফেলুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MULTI-INSTITUTION / BRANCHES MANAGEMENT */}
      {activeTab === 'branches' && (
        <div className="space-y-5">
          {branchNotice && (
            <div className="p-3 rounded-xl bg-amber-950/75 border border-amber-700/60 text-amber-200 text-xs font-semibold flex items-center justify-between">
              <span>{branchNotice}</span>
              <button
                type="button"
                onClick={() => setBranchNotice(null)}
                className="text-amber-300 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div>
              <h3 className="font-bold text-sm text-white">
                বিভিন্ন প্রতিষ্ঠান ও শাখা ব্যবস্থাপনা (Multi-Branch Management)
              </h3>
              <p className="text-emerald-200/70 text-xs mt-0.5">
                আপনার ফার্মেসীর অধীনে বিভিন্ন শাখা, পয়েন্ট বা চেম্বার তৈরি করুন। সক্রিয় শাখা নির্বাচন করলে মেমোতে স্বয়ংক্রিয়ভাবে সেই প্রতিষ্ঠানের সিল ও নাম যুক্ত হবে।
              </p>
            </div>

            <button
              type="button"
              onClick={openNewBranchModal}
              className="px-4 py-2 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold rounded-xl flex items-center gap-1.5 self-start sm:self-auto cursor-pointer shadow-xs whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>নতুন শাখা / প্রতিষ্ঠান যোগ করুন</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {branches.map((br) => {
              const isActive = br.id === activeBranchId;
              return (
                <div
                  key={br.id}
                  className={`bg-[#112620] border rounded-2xl p-5 shadow-sm transition-all relative flex flex-col justify-between ${
                    isActive ? 'border-[#24CFA4] ring-2 ring-[#24CFA4]/20' : 'border-emerald-800/50 hover:border-emerald-700'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Store className="w-5 h-5 text-[#3BE5B9] shrink-0" />
                        <div>
                          <h4 className="font-bold text-white text-sm">{br.name}</h4>
                          <span className="text-[10px] font-mono text-emerald-200/60">{br.branchCode}</span>
                        </div>
                      </div>
                      {isActive && (
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-[#153D32] text-[#45EBBE] rounded-full border border-emerald-700/50">
                          সক্রিয় শাখা
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-emerald-200/75 space-y-1 pt-2 border-t border-emerald-800/40">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-400/60 shrink-0" />
                        <span className="truncate">{br.address || 'ঠিকানা নির্ধারিত নেই'}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-emerald-400/60 shrink-0" />
                        <span className="font-mono tabular-nums">{br.phone || 'মোবাইল নেই'}</span>
                      </div>
                      {br.drugLicenseNo && (
                        <div className="text-[11px] text-emerald-200/60">
                          ড্রাগ লাইসেন্স: <strong className="font-mono text-emerald-100">{br.drugLicenseNo}</strong>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-4 mt-3 border-t border-emerald-800/40 flex items-center justify-between gap-2">
                    {!isActive ? (
                      <button
                        type="button"
                        onClick={() => handleSetActiveBranch(br.id)}
                        className="px-3 py-1.5 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/50 font-semibold rounded-lg text-xs cursor-pointer whitespace-nowrap"
                      >
                        সক্রিয় শাখা করুন
                      </button>
                    ) : (
                      <span className="text-xs text-[#3BE5B9] font-semibold flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" /> ইনভয়েসে ব্যবহৃত হচ্ছে
                      </span>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditBranchModal(br)}
                        className="p-1.5 text-emerald-200/80 hover:bg-[#15322A] hover:text-white rounded cursor-pointer"
                        title="সম্পাদনা করুন"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {branches.length > 1 && (
                        confirmDeleteBranchId === br.id ? (
                          <div className="inline-flex items-center gap-1 bg-rose-950/90 border border-rose-700/60 rounded px-1.5 py-0.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteBranch(br.id)}
                              className="text-[10px] font-bold text-rose-200 hover:text-white px-1 cursor-pointer"
                            >
                              মুছুন
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBranchId(null)}
                              className="text-[10px] text-emerald-200/70 hover:text-white px-1 cursor-pointer"
                            >
                              না
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBranchId(br.id)}
                            className="p-1.5 text-rose-400 hover:bg-rose-950/70 rounded cursor-pointer"
                            title="শাখা মুছুন"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* License Expiry, SaaS Plan & Accessibility Settings Card */}
          <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[#3BE5B9]" />
                  লাইসেন্স নবায়ন, SaaS প্ল্যান ও অ্যাক্সেসিবিলিটি
                </h3>
                <p className="text-xs text-emerald-200/70 mt-0.5">
                  ড্রাগ ও ট্রেড লাইসেন্সের মেয়াদ শেষ হওয়ার ৬০ দিন আগে ড্যাশবোর্ডে সতর্কবার্তা দেখাবে
                </p>
              </div>
              {onToggleAccessibilityMode && (
                <button
                  type="button"
                  onClick={onToggleAccessibilityMode}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
                    accessibilityMode
                      ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                      : 'bg-[#0A1915] text-emerald-100 border-emerald-700/60 hover:bg-[#153D32]'
                  }`}
                >
                  {accessibilityMode ? '✓ বড় ফন্ট ও হাই-কন্ট্রাস্ট চালু' : 'বড় ফন্ট ও হাই-কন্ট্রাস্ট চালু করুন'}
                </button>
              )}
            </div>

            <form onSubmit={handleSaveComplianceAndPlan} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-end">
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">
                  ড্রাগ লাইসেন্স নবায়ন তারিখ
                </label>
                <input
                  type="date"
                  value={drugLicenseExpiry}
                  onChange={(e) => setDrugLicenseExpiry(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">
                  ট্রেড লাইসেন্স নবায়ন তারিখ
                </label>
                <input
                  type="date"
                  value={tradeLicenseExpiry}
                  onChange={(e) => setTradeLicenseExpiry(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">
                  SaaS সাবস্ক্রিপশন প্ল্যান
                </label>
                <select
                  value={saasTier}
                  onChange={(e) => setSaasTier(e.target.value as ShopSaasPlan['tier'])}
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl focus:border-[#24CFA4] focus:outline-none"
                >
                  <option value="starter">Starter (৳২৯৯/মাস)</option>
                  <option value="pro">Pro Pharma (৳৬৯৯/মাস)</option>
                  <option value="enterprise">Enterprise Multi-Branch (৳১৪৯৯/মাস)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={savingCompliance}
                className="px-4 py-2 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-xl cursor-pointer disabled:opacity-50"
              >
                {savingCompliance ? 'সেভ হচ্ছে...' : 'লাইসেন্স ও প্ল্যান সেভ'}
              </button>
            </form>
            {complianceSavedMsg && (
              <div className="text-xs font-semibold text-[#45EBBE]">{complianceSavedMsg}</div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: INVOICE CUSTOMIZATION & OFFICIAL SEAL DESIGNER */}
      {activeTab === 'invoice_designer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 6 Cols: Customization Form */}
          <div className="lg:col-span-6 bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 shadow-sm space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Stamp className="w-4 h-4 text-[#3BE5B9]" />
                <span>ক্রয় ও বিক্রয় ইনভয়েস এবং সিল কাস্টমাইজেশন</span>
              </h3>
              <p className="text-xs text-emerald-200/65 mt-0.5">
                ইনভয়েসের হেডার, সিল, স্লোগান, ঠিকানা ও শর্তাবলী আপনার পছন্দমতো সাজিয়ে নিন
              </p>
            </div>

            <form onSubmit={handleSaveInvoiceCustomization} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-emerald-200/80 mb-1">
                  প্রতিষ্ঠানের নাম / ইনভয়েস হেডার *
                </label>
                <input
                  type="text"
                  required
                  value={invoiceSettings.invoiceTitle || ''}
                  onChange={(e) => setInvoiceSettings({ ...invoiceSettings, invoiceTitle: e.target.value })}
                  placeholder="যেমন: ইকবাল ফার্মেসী"
                  className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 rounded-xl font-semibold text-white placeholder:text-emerald-200/40 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-200/80 mb-1">
                  স্লোগান / ট্যাগলাইন
                </label>
                <input
                  type="text"
                  value={invoiceSettings.tagline || ''}
                  onChange={(e) => setInvoiceSettings({ ...invoiceSettings, tagline: e.target.value })}
                  placeholder="যেমন: সুলভ মূল্যে জেনুইন ঔষধের বিশ্বস্ত প্রতিষ্ঠান"
                  className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white placeholder:text-emerald-200/40 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">
                    মোবাইল নম্বর / হটলাইন
                  </label>
                  <input
                    type="text"
                    value={invoiceSettings.phone || ''}
                    onChange={(e) => setInvoiceSettings({ ...invoiceSettings, phone: e.target.value })}
                    placeholder="01812-358839"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 rounded-xl font-mono text-white placeholder:text-emerald-200/40 focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">
                    ড্রাগ লাইসেন্স নং
                  </label>
                  <input
                    type="text"
                    value={invoiceSettings.licenseNo || ''}
                    onChange={(e) => setInvoiceSettings({ ...invoiceSettings, licenseNo: e.target.value })}
                    placeholder="DGDA-12904"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 rounded-xl font-mono text-white placeholder:text-emerald-200/40 focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-200/80 mb-1">
                  প্রতিষ্ঠানের পূর্ণাঙ্গ ঠিকানা
                </label>
                <textarea
                  rows={2}
                  value={invoiceSettings.address || ''}
                  onChange={(e) => setInvoiceSettings({ ...invoiceSettings, address: e.target.value })}
                  placeholder="যেমন: নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর"
                  className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white placeholder:text-emerald-200/40 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              {/* Shop Logo & Seal Uploads */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#0E201B] border border-emerald-800/50 rounded-xl">
                {/* Logo Upload */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-emerald-100">
                    দোকানের লোগো (Shop Logo)
                  </label>
                  {invoiceSettings.logoImageDataUrl ? (
                    <div className="flex items-center gap-3 bg-[#0A1915] p-2 border border-emerald-800/60 rounded-lg">
                      <img
                        src={invoiceSettings.logoImageDataUrl}
                        alt="Shop Logo Preview"
                        className="w-12 h-12 object-contain rounded border border-emerald-800/40 bg-white"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[11px] font-semibold text-[#3BE5B9]">লোগো আপলোড করা হয়েছে ✓</div>
                        <button
                          type="button"
                          onClick={() => setInvoiceSettings({ ...invoiceSettings, logoImageDataUrl: undefined })}
                          className="mt-1 text-[10px] text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
                        >
                          লোগো মুছে ফেলুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-3 border-2 border-dashed border-emerald-700/60 hover:border-[#24CFA4] rounded-lg bg-[#0A1915] cursor-pointer transition-colors text-center">
                      <Upload className="w-5 h-5 text-[#3BE5B9] mb-1" />
                      <span className="text-[11px] font-semibold text-emerald-100">লোগো ছবি নির্বাচন করুন</span>
                      <span className="text-[9.5px] text-emerald-200/55">PNG, JPG (সর্বোচ্চ 2MB)</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* Seal Image Upload */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-emerald-100">
                    দোকানের অফিসিয়াল সিল ছবি (Official Seal Stamp)
                  </label>
                  {invoiceSettings.sealImageDataUrl ? (
                    <div className="flex items-center gap-3 bg-[#0A1915] p-2 border border-emerald-800/60 rounded-lg">
                      <img
                        src={invoiceSettings.sealImageDataUrl}
                        alt="Seal Preview"
                        className="w-12 h-12 object-contain rounded border border-emerald-800/40 bg-white"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[11px] font-semibold text-[#3BE5B9]">সিল আপলোড করা হয়েছে ✓</div>
                        <button
                          type="button"
                          onClick={() => setInvoiceSettings({ ...invoiceSettings, sealImageDataUrl: undefined })}
                          className="mt-1 text-[10px] text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
                        >
                          সিল ছবি মুছে ফেলুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-3 border-2 border-dashed border-emerald-700/60 hover:border-[#24CFA4] rounded-lg bg-[#0A1915] cursor-pointer transition-colors text-center">
                      <Stamp className="w-5 h-5 text-[#3BE5B9] mb-1" />
                      <span className="text-[11px] font-semibold text-emerald-100">সিল বা স্ট্যাম্প ইমেজ নির্বাচন করুন</span>
                      <span className="text-[9.5px] text-emerald-200/55">স্বচ্ছ PNG বা রাবার সিল স্ক্যান</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleSealUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Official Seal Settings */}
              <div className="p-3.5 bg-[#0E201B] border border-emerald-800/50 rounded-xl space-y-3">
                <div className="font-bold text-xs text-white flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Stamp className="w-3.5 h-3.5 text-[#3BE5B9]" />
                    <span>অফিসিয়াল সিল ও স্ট্যাম্প সেটিংস</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                      সিল টাইপ (Seal Type)
                    </label>
                    <select
                      value={invoiceSettings.sealType || 'paid'}
                      onChange={(e) =>
                        setInvoiceSettings({
                          ...invoiceSettings,
                          sealType: e.target.value as CustomInvoiceSettings['sealType'],
                          customSealText:
                            e.target.value === 'paid'
                              ? 'PAID · পরিশোধিত'
                              : e.target.value === 'cash_received'
                              ? 'নগদ আদায়কৃত'
                              : e.target.value === 'due'
                              ? 'বকেয়া বিল'
                              : invoiceSettings.customSealText || 'অনুমোদিত সিল',
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-emerald-800/70 rounded-lg bg-[#0A1915] text-white focus:border-[#24CFA4] focus:outline-none"
                    >
                      <option value="paid">PAID / পরিশোধিত</option>
                      <option value="cash_received">নগদ আদায়কৃত (Cash Received)</option>
                      <option value="due">বকেয়া বিল (Due Bill)</option>
                      <option value="custom">কাস্টম লেখা (Custom Seal)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                      সিলের লেখা (Seal Stamp Text)
                    </label>
                    <input
                      type="text"
                      value={invoiceSettings.customSealText || 'PAID · পরিশোধিত'}
                      onChange={(e) => setInvoiceSettings({ ...invoiceSettings, customSealText: e.target.value })}
                      placeholder="যেমন: PAID, পরিশোধিত"
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0A1915] border border-emerald-800/70 rounded-lg font-semibold text-[#45EBBE] focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-200/80 mb-1">
                  ফুটার শর্তাবলী ও পরিবর্তন নির্দেশিকা
                </label>
                <textarea
                  rows={2}
                  value={invoiceSettings.termsAndConditions || ''}
                  onChange={(e) => setInvoiceSettings({ ...invoiceSettings, termsAndConditions: e.target.value })}
                  placeholder="যেমন: বিক্রিত ঔষধ ৭ দিনের মধ্যে ক্যাশ মেমোসহ পরিবর্তনযোগ্য (ফ্রিজের ঔষধ ব্যতীত)।"
                  className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white placeholder:text-emerald-200/40 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-[#3BE5B9] font-semibold">
                  {invoiceSettingsSaved ? 'সেটিংস সফলভাবে সংরক্ষিত হয়েছে! ✓' : ''}
                </span>

                <button
                  type="submit"
                  disabled={savingInvoiceSettings}
                  className="px-4 py-2 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingInvoiceSettings ? 'সংরক্ষণ হচ্ছে...' : 'ইনভয়েস সেটিংস সেভ করুন'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Right 6 Cols: Live Interactive Invoice Preview */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5 text-[#3BE5B9]" />
                <span>লাইভ ইনভয়েস প্রিভিউ</span>
              </span>

              <div className="flex bg-[#0B1F1A] p-1 rounded-xl border border-emerald-800/50 gap-1">
                <button
                  type="button"
                  onClick={() => setPreviewInvoiceType('sale')}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                    previewInvoiceType === 'sale' ? 'bg-[#24CFA4] text-[#042A21] font-bold' : 'text-emerald-200/75 hover:text-white'
                  }`}
                >
                  বিক্রয় মেমো
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewInvoiceType('purchase')}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                    previewInvoiceType === 'purchase' ? 'bg-[#24CFA4] text-[#042A21] font-bold' : 'text-emerald-200/75 hover:text-white'
                  }`}
                >
                  ক্রয় চালান
                </button>
              </div>
            </div>

            {/* Printed Invoice Sheet Simulation */}
            <div className="bg-white border-2 border-slate-300 rounded-xl p-5 shadow-sm space-y-4 text-xs font-sans">
              {/* Header Box */}
              <div className="border-b-2 border-slate-800 pb-3 flex justify-between items-start gap-3">
                <div className="flex items-start gap-3">
                  {invoiceSettings.logoImageDataUrl && (
                    <img
                      src={invoiceSettings.logoImageDataUrl}
                      alt="Shop Logo"
                      className="w-14 h-14 object-contain rounded border border-slate-200 bg-white p-0.5 shrink-0"
                    />
                  )}
                  <div>
                    <h3 className="text-lg font-black text-slate-900 tracking-tight">
                      {invoiceSettings.invoiceTitle || shopProfile.shopName || 'ইকবাল ফার্মেসী'}
                    </h3>
                    <div className="text-[11px] text-teal-800 font-semibold mt-0.5">
                      {invoiceSettings.tagline || 'সুলভ মূল্যে জেনুইন ঔষধের বিশ্বস্ত প্রতিষ্ঠান'}
                    </div>
                    <div className="text-[10px] text-slate-600 mt-1">
                      ঠিকানা: {invoiceSettings.address || shopProfile.address || 'নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর'}
                    </div>
                    <div className="text-[10px] font-mono text-slate-700 font-bold">
                      মোবাইল: {invoiceSettings.phone || shopProfile.phone || '01812-358839'} · লাইসেন্স:{' '}
                      {invoiceSettings.licenseNo || shopProfile.licenseNo || 'DGDA-12904'}
                    </div>
                  </div>
                </div>

                <div className="text-right font-mono text-[10px] bg-slate-50 p-2 rounded border border-slate-200 shrink-0">
                  <div className="font-bold text-slate-800">
                    {previewInvoiceType === 'sale' ? 'ক্যাশ মেমো (INVOICE)' : 'স্টক-ইন চালান (PURCHASE)'}
                  </div>
                  <div className="text-slate-500">নং: INV-2026-0042</div>
                  <div className="text-slate-500">তারিখ: {new Date().toLocaleDateString('bn-BD')}</div>
                </div>
              </div>

              {/* Sample Items Table */}
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600 font-semibold bg-slate-50">
                    <th className="py-1 px-2">ঔষধের নাম</th>
                    <th className="py-1 px-1 text-center">পরিমাণ</th>
                    <th className="py-1 px-2 text-right">দর (৳)</th>
                    <th className="py-1 px-2 text-right">মোট (৳)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  <tr>
                    <td className="py-1.5 px-2 font-sans font-medium text-slate-900">
                      A-Cal DX (500 mg+400 IU) - ACME
                    </td>
                    <td className="py-1.5 px-1 text-center">30 পিস</td>
                    <td className="py-1.5 px-2 text-right">৳7.50</td>
                    <td className="py-1.5 px-2 text-right font-bold">৳225.00</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2 font-sans font-medium text-slate-900">
                      Seclo 20 mg - Square Pharma
                    </td>
                    <td className="py-1.5 px-1 text-center">10 পিস</td>
                    <td className="py-1.5 px-2 text-right">৳6.00</td>
                    <td className="py-1.5 px-2 text-right font-bold">৳60.00</td>
                  </tr>
                </tbody>
              </table>

              {/* Totals & Stamped Official Seal */}
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                {/* Official Stamp Render */}
                {invoiceSettings.sealImageDataUrl ? (
                  <div className="relative p-1 select-none">
                    <img
                      src={invoiceSettings.sealImageDataUrl}
                      alt="Uploaded Seal"
                      className="w-20 h-20 object-contain drop-shadow-xs transform -rotate-3"
                    />
                    <div className="text-[8px] font-mono text-center text-slate-400 mt-0.5">OFFICIAL SEAL</div>
                  </div>
                ) : (
                  <div className="relative border-2 border-emerald-600 text-emerald-700 px-4 py-2 rounded-lg font-black uppercase tracking-wider text-center transform -rotate-3 select-none bg-emerald-50/40">
                    <div className="text-[10px] tracking-widest">{invoiceSettings.invoiceTitle || 'ইকবাল ফার্মেসী'}</div>
                    <div className="text-sm font-extrabold">{invoiceSettings.customSealText || 'PAID · পরিশোধিত'}</div>
                    <div className="text-[8px] font-mono tracking-tight">VERIFIED OFFICIAL SEAL</div>
                  </div>
                )}

                <div className="font-mono text-right text-xs space-y-0.5">
                  <div className="text-slate-500">মোট মূল্য: ৳285.00</div>
                  <div className="text-slate-900 font-black text-sm">সর্বমোট বিল: ৳285.00</div>
                  <div className="text-emerald-700 font-bold">নগদ পরিশোধ: ৳285.00</div>
                </div>
              </div>

              {/* Footer Note */}
              <div className="pt-2 border-t border-slate-200 text-[9.5px] text-slate-500 space-y-0.5 leading-relaxed">
                <div>
                  <strong>শর্তাবলী:</strong>{' '}
                  {invoiceSettings.termsAndConditions ||
                    'বিক্রিত ঔষধ অক্ষত ফয়েল/প্যাক থাকলে ক্যাশ মেমোসহ ৭ দিনের মধ্যে পরিবর্তনযোগ্য।'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: APP OWNER SHOP APPROVALS DASHBOARD */}
      {activeTab === 'admin_approvals' && isAppOwner && (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden shadow-sm space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-rose-400" />
                <span>অ্যাপস মালিক কন্ট্রোল প্যানেল: শপ একাউন্ট অনুমোদন ও নতুন একাউন্ট তৈরি</span>
              </h3>
              <p className="text-xs text-emerald-200/65 mt-0.5">
                শুধুমাত্র 01629845006 / mhakbor2001@gmail.com থেকে নতুন শপ একাউন্ট তৈরি ও অনুমোদন/বাতিল করা যাবে
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-amber-950/75 text-amber-300 font-bold border border-amber-700/50">
                অপেক্ষমান: {shopRegistrations.filter((r) => r.status === 'pending_approval').length}টি
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#153D32] text-[#45EBBE] font-bold border border-emerald-700/50">
                অনুমোদিত: {shopRegistrations.filter((r) => r.status === 'approved').length}টি
              </span>
              {onCreateShopAccountByAdmin && (
                <button
                  type="button"
                  onClick={() => setShowCreateShopForm((prev) => !prev)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showCreateShopForm ? 'ফর্ম বন্ধ করুন' : 'নতুন শপ একাউন্ট যুক্ত করুন'}</span>
                </button>
              )}
            </div>
          </div>

          {createShopFeedback && (
            <div className="p-3 rounded-xl bg-[#153D32] border border-emerald-700/50 text-[#45EBBE] text-xs font-semibold flex items-center justify-between">
              <span>{createShopFeedback}</span>
              <button
                type="button"
                onClick={() => setCreateShopFeedback(null)}
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {showCreateShopForm && onCreateShopAccountByAdmin && (
            <form
              onSubmit={handleCreateNewShopSubmit}
              className="p-4 bg-[#0E201B] border border-emerald-800/50 rounded-xl space-y-3"
            >
              <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-[#3BE5B9]" />
                  <span>নতুন শপ / Owner একাউন্ট তৈরি করুন (অ্যাডমিন কন্ট্রোল)</span>
                </div>
                <span className="text-[10px] font-semibold text-rose-300 bg-rose-950/70 px-2 py-0.5 rounded border border-rose-800/60">
                  Admin: 01629845006 / mhakbor2001@gmail.com
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">দোকানের নাম (Shop Name) *</label>
                  <input
                    type="text"
                    required
                    value={newShopName}
                    onChange={(e) => setNewShopName(e.target.value)}
                    placeholder="যেমন: মদিনা ফার্মেসী"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">মালিকের নাম (Owner Name) *</label>
                  <input
                    type="text"
                    required
                    value={newShopOwnerName}
                    onChange={(e) => setNewShopOwnerName(e.target.value)}
                    placeholder="যেমন: মো. করিম"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">মোবাইল নম্বর *</label>
                  <input
                    type="text"
                    required
                    value={newShopPhone}
                    onChange={(e) => setNewShopPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg font-mono focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">ইমেইল / জিমেইল (ঐচ্ছিক)</label>
                  <input
                    type="email"
                    value={newShopEmail}
                    onChange={(e) => setNewShopEmail(e.target.value)}
                    placeholder="shop@gmail.com"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg font-mono focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">ঠিকানা (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={newShopAddress}
                    onChange={(e) => setNewShopAddress(e.target.value)}
                    placeholder="বাজার রোড, জেলা"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-emerald-200/80">লগইন পাসওয়ার্ড *</label>
                    <button
                      type="button"
                      onClick={() => setShowNewShopPassword((p) => !p)}
                      className="text-[11px] text-[#3BE5B9] hover:text-white cursor-pointer inline-flex items-center gap-1"
                    >
                      {showNewShopPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {showNewShopPassword ? 'লুকান' : 'দেখুন'}
                    </button>
                  </div>
                  <input
                    type={showNewShopPassword ? 'text' : 'password'}
                    required
                    value={newShopPassword}
                    onChange={(e) => setNewShopPassword(e.target.value)}
                    placeholder="কমপক্ষে ৬ অক্ষর"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg font-mono focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-emerald-800/50 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-emerald-100">
                  <input
                    type="checkbox"
                    checked={newShopAutoApprove}
                    onChange={(e) => setNewShopAutoApprove(e.target.checked)}
                    className="w-4 h-4 rounded text-[#24CFA4] border-emerald-700 cursor-pointer accent-[#24CFA4]"
                  />
                  <span>তৈরির সাথে সাথেই সরাসরি অনুমোদিত (Approved) করুন</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateShopForm(false)}
                    className="px-3.5 py-2 text-emerald-100 hover:text-white bg-[#15322A] hover:bg-[#1B4237] border border-emerald-800/60 rounded-lg font-semibold cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={creatingNewShop}
                    className="px-4 py-2 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shadow-xs"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{creatingNewShop ? 'তৈরি হচ্ছে...' : 'নতুন শপ একাউন্ট তৈরি করুন'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#0E201B] border-b border-emerald-800/50 font-semibold text-emerald-200/75">
                <tr>
                  <th className="py-2.5 px-3">দোকানের নাম</th>
                  <th className="py-2.5 px-3">মালিকের নাম</th>
                  <th className="py-2.5 px-3">মোবাইল ও ইমেইল</th>
                  <th className="py-2.5 px-3">স্ট্যাটাস</th>
                  <th className="py-2.5 px-3">তারিখ</th>
                  <th className="py-2.5 px-3 text-right">অনুমোদন অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-800/40">
                {shopRegistrations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-emerald-200/55">
                      কোনো অপেক্ষমান শপ রেজিস্ট্রেশন পাওয়া যায়নি।
                    </td>
                  </tr>
                ) : (
                  shopRegistrations.map((reg) => (
                    <tr key={reg.id} className="hover:bg-[#17362D]">
                      <td className="py-3 px-3 font-bold text-white">{reg.shopName}</td>
                      <td className="py-3 px-3 text-emerald-100">{reg.ownerName}</td>
                      <td className="py-3 px-3 font-mono text-emerald-100">
                        <div>{reg.phone}</div>
                        <div className="text-[11px] text-emerald-200/55">{reg.email}</div>
                      </td>
                      <td className="py-3 px-3">
                        {reg.status === 'approved' ? (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-[#153D32] text-[#45EBBE] rounded-full border border-emerald-700/50">
                            অনুমোদিত (Approved)
                          </span>
                        ) : reg.status === 'rejected' ? (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-rose-950/75 text-rose-300 rounded-full border border-rose-800/60">
                            ক্যানসেল / বাতিল (Cancelled)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-950/75 text-amber-300 rounded-full border border-amber-700/50">
                            অপেক্ষমান (Pending)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-emerald-200/65 font-mono text-[11px]">
                        {new Date(reg.registeredAtMs).toLocaleDateString('bn-BD')}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {reg.status !== 'approved' && onApproveShopRegistration && (
                            <button
                              type="button"
                              onClick={() => onApproveShopRegistration(reg.id)}
                              className="px-3 py-1 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded text-xs cursor-pointer shadow-2xs"
                            >
                              এপ্রুভ করুন (Approve)
                            </button>
                          )}
                          {reg.status !== 'rejected' && onRejectShopRegistration && (
                            <button
                              type="button"
                              onClick={() => onRejectShopRegistration(reg.id)}
                              className="px-2.5 py-1 bg-rose-950/70 hover:bg-rose-900/80 text-rose-300 font-semibold border border-rose-800/60 rounded text-xs cursor-pointer"
                            >
                              {reg.status === 'pending_approval' ? 'ক্যানসেল করুন (Cancel)' : 'স্থগিত / ক্যানসেল'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </>
      )}

      {/* MODAL: Add / Edit Supplier Pharmacy */}
      {showSupplierModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-[#112620] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-emerald-800/60 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-emerald-800/50">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#3BE5B9]" />
                <span>{editingSupplier ? 'সাপ্লায়ার ফার্মেসী সম্পাদনা' : 'নতুন সাপ্লায়ার ফার্মেসী যোগ করুন'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="text-emerald-200/70 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSupplierSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">
                  সাপ্লায়ার ফার্মেসীর নাম *
                </label>
                <input
                  type="text"
                  required
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  placeholder="যেমন: মা ফার্মেসী / বেলাল ফার্মেসী ওদারহাট"
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-semibold focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">
                    মোবাইল নম্বর *
                  </label>
                  <input
                    type="text"
                    required
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    placeholder="018XXXXXXXX"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-emerald-200/80">হোয়াটসঅ্যাপ নম্বর</label>
                    {supPhone && (
                      <button
                        type="button"
                        onClick={() => setSupWhatsapp(supPhone)}
                        className="text-[10px] font-bold text-[#3BE5B9] hover:underline cursor-pointer"
                      >
                        মোবাইলের মতোই
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={supWhatsapp}
                    onChange={(e) => setSupWhatsapp(e.target.value)}
                    placeholder="018XXXXXXXX"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">ঠিকানা / বাজার</label>
                <input
                  type="text"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  placeholder="যেমন: ওদারহাট / মাইজদী / চৌমুহনী"
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">বিশেষ নোট (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={supNotes}
                  onChange={(e) => setSupNotes(e.target.value)}
                  placeholder="যেমন: সকল কোম্পানির ঔষধ ও সার্জিক্যাল সামগ্রী পাওয়া যায়"
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-[#0E201B] border border-emerald-800/50 text-[11px] text-[#3BE5B9]">
                ✓ এই সাপ্লায়ার ফার্মেসী ক্রয় চালানে সকল ফার্মা কোম্পানির ঔষধ সরবরাহকারী হিসেবে সিলেক্ট করা যাবে।
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSupplierModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-emerald-100 bg-[#15322A] hover:bg-[#1B4237] border border-emerald-800/60 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingSupplier}
                  className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {savingSupplier ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Add / Edit Institution Branch */}
      {showBranchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-[#112620] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-emerald-800/60 animate-in fade-in zoom-in-95">
            <h3 className="text-base font-bold text-white mb-3">
              {editingBranch ? 'শাখা / প্রতিষ্ঠান সম্পাদনা' : 'নতুন শাখা / প্রতিষ্ঠান যোগ করুন'}
            </h3>

            <form onSubmit={handleSaveBranchSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-emerald-200/80 mb-1">
                  শাখা / প্রতিষ্ঠানের নাম *
                </label>
                <input
                  type="text"
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="যেমন: ইকবাল ফার্মেসী - মেডিকেল রোড শাখা"
                  className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-semibold focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">শাখা কোড</label>
                  <input
                    type="text"
                    value={branchCode}
                    onChange={(e) => setBranchCode(e.target.value)}
                    placeholder="BR-02"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">মোবাইল নম্বর</label>
                  <input
                    type="text"
                    value={branchPhone}
                    onChange={(e) => setBranchPhone(e.target.value)}
                    placeholder="01812-358839"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-200/80 mb-1">ঠিকানা</label>
                <input
                  type="text"
                  value={branchAddress}
                  onChange={(e) => setBranchAddress(e.target.value)}
                  placeholder="চন্দ্রগঞ্জ বাজার, লক্ষ্মীপুর"
                  className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">ড্রাগ লাইসেন্স নং</label>
                  <input
                    type="text"
                    value={branchLicense}
                    onChange={(e) => setBranchLicense(e.target.value)}
                    placeholder="DGDA-XXXX"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">মূসক / ভ্যাট নং</label>
                  <input
                    type="text"
                    value={branchVat}
                    onChange={(e) => setBranchVat(e.target.value)}
                    placeholder="BIN: XXXXXXXX"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowBranchModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-emerald-100 bg-[#15322A] hover:bg-[#1B4237] border border-emerald-800/60 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingBranch}
                  className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {savingBranch ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Add / Edit Staff Member */}
      {showStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-[#112620] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-emerald-800/60 animate-in fade-in zoom-in-95">
            <h3 className="text-base font-bold text-white mb-3">
              {editingStaff ? 'স্টাফ / সাব-মালিকের তথ্য পরিবর্তন' : 'নতুন স্টাফ / সাব-মালিক যোগ করুন'}
            </h3>

            <form onSubmit={handleSaveStaffSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-emerald-200/80 mb-1">পূর্ণ নাম *</label>
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="যেমন: মোঃ ইকবাল"
                  className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-semibold focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">ভূমিকা / পদবী *</label>
                  <select
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value as StaffRoleTitle)}
                    className="w-full px-2.5 py-2 text-xs border border-emerald-800/70 rounded-xl bg-[#0A1915] text-white font-medium focus:border-[#24CFA4] focus:outline-none"
                  >
                    <option value="sub_owner">সাব-মালিক (Sub Owner)</option>
                    <option value="pharmacist">ফার্মাসিস্ট (Pharmacist)</option>
                    <option value="salesman">সেলসম্যান (Salesman)</option>
                    <option value="cashier">ক্যাশিয়ার (Cashier)</option>
                    <option value="manager">ম্যানেজার (Manager)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">মোবাইল নম্বর *</label>
                  <input
                    type="text"
                    required
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="01700-000000"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-200/80 mb-1">ইমেইল / জিমেইল (ঐচ্ছিক)</label>
                <input
                  type="email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="staff@gmail.com"
                  className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-200/80 mb-1">
                  {editingStaff ? 'নতুন পাসওয়ার্ড (পরিবর্তন করতে চাইলে দিন, নূন্যতম ৬ অক্ষর)' : 'লগইন পাসওয়ার্ড * (নূন্যতম ৬ অক্ষর)'}
                </label>
                <div className="relative">
                  <input
                    type={showModalPassword ? 'text' : 'password'}
                    required={!editingStaff}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder={editingStaff ? 'অপরিবর্তিত রাখতে ফাঁকা রাখুন' : 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড'}
                    className="w-full px-3 py-2 pr-9 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono font-bold focus:border-[#24CFA4] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowModalPassword(!showModalPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-300/60 hover:text-white cursor-pointer"
                  >
                    {showModalPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                {staffModalError && (
                  <p className="mt-1 text-[11px] font-semibold text-rose-400">{staffModalError}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">শিফট</label>
                  <input
                    type="text"
                    value={shift}
                    onChange={(e) => setShift(e.target.value)}
                    placeholder="সকাল ৯টা - বিকাল ৫টা"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">কাউন্টার</label>
                  <input
                    type="text"
                    value={counterName}
                    onChange={(e) => setCounterName(e.target.value)}
                    placeholder="কাউন্টার ২"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">মাসিক বেতন (৳)</label>
                  <input
                    type="number"
                    min="0"
                    value={staffSalary}
                    onChange={(e) => setStaffSalary(e.target.value)}
                    placeholder="যেমন: 12000"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white font-mono placeholder:text-emerald-200/40 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/80 mb-1">বিক্রয় কমিশন (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={staffCommissionPct}
                    onChange={(e) => setStaffCommissionPct(e.target.value)}
                    placeholder="যেমন: 1.5"
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/70 text-white font-mono placeholder:text-emerald-200/40 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowStaffModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-emerald-100 bg-[#15322A] hover:bg-[#1B4237] border border-emerald-800/60 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingStaff}
                  className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {savingStaff ? 'সংরক্ষণ হচ্ছে...' : 'স্টাফ সেভ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
