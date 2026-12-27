import type {
  ClinicalAppointment,
  InvoiceSealType,
  PublicQueueChamberSummary,
  RxPadMedicineItem,
  RxPadSettings,
  RxPadTemplate,
} from '../types';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function toEnglishDigits(input: string): string {
  return String(input).replace(/[০-৯]/g, (ch) => {
    const idx = BN_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

export const MEAL_TIMING_LABELS: Record<
  RxPadMedicineItem['mealTiming'],
  { en: string; bn: string }
> = {
  after_meal: { en: 'After meal', bn: 'খাওয়ার পর' },
  before_meal: { en: 'Before meal', bn: 'খাওয়ার ৩০ মিনিট আগে' },
  with_meal: { en: 'With meal', bn: 'খাওয়ার সাথে' },
  empty_stomach: { en: 'Empty stomach', bn: 'খালি পেটে' },
  sos: { en: 'If needed (SOS)', bn: 'প্রয়োজন হলে' },
  custom: { en: '', bn: '' },
};

export function formatDosageSchedule(schedule: string, lang: 'bn' | 'en'): string {
  const clean = toEnglishDigits(schedule || '').trim();
  if (!clean) return '';

  if (lang === 'en') {
    if (/^sos$/i.test(clean)) return 'SOS (As needed)';
    if (/^\d+(\.\d+)?\+\d+(\.\d+)?\+\d+(\.\d+)?$/.test(clean)) return clean;
    return clean;
  }

  // Bangla conversion
  if (/^sos$/i.test(clean)) return 'প্রয়োজন হলে (জ্বর/ব্যথা থাকলে)';
  if (/^0\+0\+1$/.test(clean)) return 'রাতে ১টি';
  if (/^1\+0\+0$/.test(clean)) return 'সকালে ১টি';
  if (/^0\+1\+0$/.test(clean)) return 'দুপুরে ১টি';
  if (/^1\+0\+1$/.test(clean)) return 'সকাল ১টি + রাত ১টি';
  if (/^1\+1\+1$/.test(clean)) return 'সকাল ১টি + দুপুর ১টি + রাত ১টি';
  if (/^1\+1\+0$/.test(clean)) return 'সকাল ১টি + দুপুর ১টি';
  if (/^0\+1\+1$/.test(clean)) return 'দুপুর ১টি + রাত ১টি';
  if (/^1\+1\+1\+1$/.test(clean)) return 'দিনে ৪ বার (প্রতি ৬ ঘণ্টা পর)';

  const tripleMatch = clean.match(/^(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)$/);
  if (tripleMatch) {
    const [, m, n, e] = tripleMatch;
    const parts: string[] = [];
    if (Number(m) > 0) parts.push(`সকাল ${toBanglaDigits(m)}`);
    if (Number(n) > 0) parts.push(`দুপুর ${toBanglaDigits(n)}`);
    if (Number(e) > 0) parts.push(`রাত ${toBanglaDigits(e)}`);
    return parts.join(' + ');
  }

  return toBanglaDigits(clean);
}

export function formatDuration(duration: string, lang: 'bn' | 'en'): string {
  const raw = (duration || '').trim();
  if (!raw) return '';
  const norm = toEnglishDigits(raw).toLowerCase();

  if (lang === 'en') {
    const bnDayMatch = raw.match(/([০-৯\d]+)\s*দিন/);
    if (bnDayMatch) return `${toEnglishDigits(bnDayMatch[1])} Days`;
    const bnWeekMatch = raw.match(/([০-৯\d]+)\s*সপ্তাহ/);
    if (bnWeekMatch) return `${toEnglishDigits(bnWeekMatch[1])} Weeks`;
    const bnMonthMatch = raw.match(/([০-৯\d]+)\s*মাস/);
    if (bnMonthMatch) return `${toEnglishDigits(bnMonthMatch[1])} Months`;
    if (raw.includes('চলবে') || raw.includes('চলমান')) return 'Continue';
    return raw;
  }

  // Convert English duration to Bangla
  if (/^cont(inue|inued|\.)?$/i.test(norm) || norm.includes('ongoing')) {
    return 'চলমান (পরবর্তী সাক্ষাৎ পর্যন্ত)';
  }
  const dayMatch = norm.match(/^(\d+)\s*(?:d|day|days)$/);
  if (dayMatch) return `${toBanglaDigits(dayMatch[1])} দিন`;

  const weekMatch = norm.match(/^(\d+)\s*(?:w|wk|week|weeks)$/);
  if (weekMatch) return `${toBanglaDigits(weekMatch[1])} সপ্তাহ`;

  const monthMatch = norm.match(/^(\d+)\s*(?:m|mo|month|months)$/);
  if (monthMatch) return `${toBanglaDigits(monthMatch[1])} মাস`;

  if (/once|stat|single/.test(norm)) return 'একবার';
  return toBanglaDigits(raw);
}

export function formatInstructionNote(note: string | undefined, lang: 'bn' | 'en'): string {
  if (!note) return '';
  const raw = note.trim();
  if (!raw) return '';
  if (lang === 'bn') {
    return raw
      .replace(/\bafter meal(s)?\b/gi, 'খাওয়ার পর')
      .replace(/\bbefore meal(s)?\b/gi, 'খাওয়ার আগে')
      .replace(/\bwith warm water\b/gi, 'কুসুম গরম পানিসহ')
      .replace(/\bgargle\b/gi, 'কুলি করুন')
      .replace(/\bapply locally\b/gi, 'আক্রান্ত স্থানে লাগান')
      .replace(/\bif pain\b/gi, 'ব্যথা হলে')
      .replace(/\bif fever\b/gi, 'জ্বর হলে');
  }
  return raw
    .replace(/খাওয়ার পর/g, 'After meal')
    .replace(/খাওয়ার আগে/g, 'Before meal')
    .replace(/কুসুম গরম পানিসহ/g, 'With warm water')
    .replace(/কুলি করুন/g, 'Gargle')
    .replace(/আক্রান্ত স্থানে লাগান/g, 'Apply locally')
    .replace(/ব্যথা হলে/g, 'If pain')
    .replace(/জ্বর হলে/g, 'If fever');
}

export function formatMedicineInstructionLine(
  item: Pick<RxPadMedicineItem, 'doseSchedule' | 'mealTiming' | 'duration' | 'instructionNote'>,
  lang: 'bn' | 'en'
): string {
  const parts: string[] = [];
  const sched = formatDosageSchedule(item.doseSchedule, lang);
  if (sched) parts.push(sched);

  const meal = MEAL_TIMING_LABELS[item.mealTiming]?.[lang];
  if (meal) parts.push(meal);

  const dur = formatDuration(item.duration, lang);
  if (dur) parts.push(dur);

  const note = formatInstructionNote(item.instructionNote, lang);
  if (note) parts.push(note);

  return parts.join(' · ');
}

export function formatAdviceLine(advice: string, lang: 'bn' | 'en'): string {
  if (!advice.trim()) return '';
  if (lang === 'bn') return advice;
  return advice
    .replace(/প্রচুর পানি পান করুন/g, 'Drink plenty of water')
    .replace(/কুসুম গরম লবণ পানি দিয়ে কুলি করুন/g, 'Warm saline gargle 3 times daily')
    .replace(/দিনে ২ বার ব্রাশ করুন/g, 'Brush twice daily')
    .replace(/নরম খাবার খান/g, 'Take soft food')
    .replace(/অতিরিক্ত ঠান্ডা বা গরম খাবার এড়িয়ে চলুন/g, 'Avoid very cold or hot food');
}

export const DEFAULT_RX_PAD_SETTINGS: RxPadSettings = {
  doctorName: 'ডেন্টিস্ট ইকবাল মাহমুদ',
  degrees: 'ডি.এম.টি.ডি (ডেন্টাল) · এল.এম.এ.এফ (ঢাকা) · আর.এম.পি (ঢাকা) · ফার্মাসিস্ট',
  specialty: 'ওরাল এন্ড ডেন্টাল টেকনোলজিস্ট ও ফার্মাসিস্ট',
  bmdcNo: '',
  chamberTitle: 'ইকবাল ডেন্টাল কেয়ার এন্ড ফার্মেসী',
  address: 'চন্দ্রগঞ্জ, লক্ষ্মীপুর (শাখা-১) ও ওদারহাট, নোয়াখালী (শাখা-২)',
  phone: '01812-358839',
  visitingHours: 'সকাল ৯টা – দুপুর ১টা ও বিকাল ৪টা – রাত ৯টা',
  paperSize: 'A4',
  defaultLanguage: 'bn',
  customPadOpacity: 0.25,
  marginTopMm: 14,
  marginBottomMm: 14,
  marginLeftMm: 12,
  marginRightMm: 12,
  showHeaderFooter: true,
  signatureLabel: 'ডাক্তারের স্বাক্ষর ও সিল',
  telehealthFeeBdt: 300,
  telehealthPaymentNumber: '01812-358839',
};

export const DEFAULT_RX_TEMPLATES: RxPadTemplate[] = [
  {
    id: 'tpl_dental_pain',
    name: 'দাঁতে তীব্র ব্যথা / Pulpitis',
    category: 'dental',
    chiefComplaints: 'Severe toothache, sensitivity to hot/cold',
    examination: 'Deep dental caries, tender on percussion',
    diagnosis: 'Acute Pulpitis',
    investigations: 'IOPA X-Ray',
    advice: 'কুসুম গরম লবণ পানি দিয়ে কুলি করুন\nদিনে ২ বার ব্রাশ করুন\nঅতিরিক্ত ঠান্ডা বা গরম খাবার এড়িয়ে চলুন',
    medicines: [
      {
        brandName: 'Ketorolac (Rolac)',
        genericName: 'Ketorolac Tromethamine',
        strength: '10 mg',
        dosageForm: 'Tablet',
        doseSchedule: '1+0+1',
        mealTiming: 'after_meal',
        duration: '5 Days',
        instructionNote: 'ব্যথা হলে',
      },
      {
        brandName: 'Seclo',
        genericName: 'Omeprazole',
        strength: '20 mg',
        dosageForm: 'Capsule',
        doseSchedule: '1+0+1',
        mealTiming: 'before_meal',
        duration: '7 Days',
      },
      {
        brandName: 'Moxacil',
        genericName: 'Amoxicillin',
        strength: '500 mg',
        dosageForm: 'Capsule',
        doseSchedule: '1+1+1',
        mealTiming: 'after_meal',
        duration: '7 Days',
      },
    ],
  },
  {
    id: 'tpl_post_extraction',
    name: 'দাঁত তোলার পর (Post-Extraction)',
    category: 'dental',
    chiefComplaints: 'Post tooth extraction follow-up',
    examination: 'Socket intact, mild swelling',
    diagnosis: 'Post-Extraction Care',
    investigations: '',
    advice: 'নরম খাবার খান\n২৪ ঘণ্টা কুলি করবেন না ও থুতু ফেলবেন না\nপরবর্তী দিন থেকে কুসুম গরম লবণ পানি দিয়ে কুলি করুন',
    medicines: [
      {
        brandName: 'Napa Extra',
        genericName: 'Paracetamol + Caffeine',
        strength: '500+65 mg',
        dosageForm: 'Tablet',
        doseSchedule: '1+1+1',
        mealTiming: 'after_meal',
        duration: '5 Days',
      },
      {
        brandName: 'Sergel',
        genericName: 'Esomeprazole',
        strength: '20 mg',
        dosageForm: 'Capsule',
        doseSchedule: '1+0+1',
        mealTiming: 'before_meal',
        duration: '7 Days',
      },
      {
        brandName: 'Amodis',
        genericName: 'Metronidazole',
        strength: '400 mg',
        dosageForm: 'Tablet',
        doseSchedule: '1+1+1',
        mealTiming: 'after_meal',
        duration: '5 Days',
      },
    ],
  },
  {
    id: 'tpl_scaling_gingivitis',
    name: 'মাড়ি দিয়ে রক্ত / Scaling & Gingivitis',
    category: 'dental',
    chiefComplaints: 'Bleeding gums, bad breath (halitosis)',
    examination: 'Calculus present, gingival inflammation',
    diagnosis: 'Chronic Gingivitis',
    investigations: '',
    advice: 'দিনে ২ বার ব্রাশ করুন\nকুসুম গরম লবণ পানি দিয়ে কুলি করুন',
    medicines: [
      {
        brandName: 'Hexisol Mouthwash',
        genericName: 'Chlorhexidine Gluconate',
        strength: '0.2%',
        dosageForm: 'Syrup',
        doseSchedule: '1+0+1',
        mealTiming: 'after_meal',
        duration: '14 Days',
        instructionNote: 'কুলি করুন',
      },
      {
        brandName: 'Ceevit',
        genericName: 'Vitamin C',
        strength: '250 mg',
        dosageForm: 'Tablet',
        doseSchedule: '1+0+1',
        mealTiming: 'after_meal',
        duration: '15 Days',
      },
    ],
  },
  {
    id: 'tpl_fever_pain',
    name: 'জ্বর ও গায়ে ব্যথা (Fever / Viral)',
    category: 'general',
    chiefComplaints: 'Fever, body ache, headache for 2 days',
    examination: 'Temp elevated, throat mildly congested',
    diagnosis: 'Acute Viral Fever',
    investigations: 'CBC (if fever > 3 days)',
    advice: 'প্রচুর পানি পান করুন\nপর্যাপ্ত বিশ্রাম নিন',
    medicines: [
      {
        brandName: 'Napa',
        genericName: 'Paracetamol',
        strength: '500 mg',
        dosageForm: 'Tablet',
        doseSchedule: '1+1+1',
        mealTiming: 'after_meal',
        duration: '5 Days',
        instructionNote: 'জ্বর হলে',
      },
      {
        brandName: 'Fexo',
        genericName: 'Fexofenadine',
        strength: '120 mg',
        dosageForm: 'Tablet',
        doseSchedule: '0+0+1',
        mealTiming: 'after_meal',
        duration: '7 Days',
      },
    ],
  },
  {
    id: 'tpl_gastric_gerd',
    name: 'গ্যাস্ট্রিক ও বুক জ্বালাপোড়া (GERD)',
    category: 'general',
    chiefComplaints: 'Epigastric burning, bloating, acidity',
    examination: 'Mild epigastric tenderness',
    diagnosis: 'PUD / GERD',
    investigations: '',
    advice: 'তৈলাক্ত ও অতিরিক্ত ঝাল খাবার এড়িয়ে চলুন\nসময়মতো খাবার গ্রহণ করুন',
    medicines: [
      {
        brandName: 'Maxpro',
        genericName: 'Esomeprazole',
        strength: '20 mg',
        dosageForm: 'Capsule',
        doseSchedule: '1+0+1',
        mealTiming: 'before_meal',
        duration: '14 Days',
      },
      {
        brandName: 'Entacyd Plus',
        genericName: 'Antacid + Simethicone',
        strength: '400+400+30 mg',
        dosageForm: 'Tablet',
        doseSchedule: '1+1+1',
        mealTiming: 'after_meal',
        duration: '7 Days',
      },
    ],
  },
  {
    id: 'tpl_cold_allergy',
    name: 'সর্দি, কাশি ও অ্যালার্জি',
    category: 'general',
    chiefComplaints: 'Runny nose, sneezing, dry cough',
    examination: 'Chest clear bilaterally',
    diagnosis: 'Allergic Rhinitis / URTI',
    investigations: '',
    advice: 'কুসুম গরম লবণ পানি দিয়ে কুলি করুন\nপ্রচুর পানি পান করুন',
    medicines: [
      {
        brandName: 'Monas',
        genericName: 'Montelukast',
        strength: '10 mg',
        dosageForm: 'Tablet',
        doseSchedule: '0+0+1',
        mealTiming: 'after_meal',
        duration: '14 Days',
      },
      {
        brandName: 'Alatrol',
        genericName: 'Cetirizine',
        strength: '10 mg',
        dosageForm: 'Tablet',
        doseSchedule: '0+0+1',
        mealTiming: 'after_meal',
        duration: '7 Days',
      },
    ],
  },
];

export const CHAMBER_META: Record<
  InvoiceSealType,
  { label: string; shortLabel: string; address: string }
> = {
  dental_care_1: {
    label: 'ইকবাল ডেন্টাল কেয়ার-১',
    shortLabel: 'ডেন্টাল কেয়ার-১',
    address: 'নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর',
  },
  dental_care_2: {
    label: 'ইকবাল ডেন্টাল কেয়ার-২',
    shortLabel: 'ডেন্টাল কেয়ার-২',
    address: 'ওদারহাট, নোয়াখালী',
  },
  iqbal_pharmacy: {
    label: 'ইকবাল ফার্মেসী কনসালটেশন',
    shortLabel: 'ফার্মেসী চেম্বার',
    address: 'চন্দ্রগঞ্জ, লক্ষ্মীপুর',
  },
};

export function computeQueueSummaries(
  appointments: ClinicalAppointment[],
  targetDateStr?: string
): PublicQueueChamberSummary[] {
  const todayStr = targetDateStr || new Date().toISOString().slice(0, 10);
  const chambers: InvoiceSealType[] = ['dental_care_1', 'dental_care_2', 'iqbal_pharmacy'];

  return chambers.map((chamber) => {
    const todays = appointments.filter(
      (a) => a.chamber === chamber && a.dateStr === todayStr && a.status !== 'cancelled'
    );
    const inConsultation = todays
      .filter((a) => a.status === 'in_consultation')
      .sort((a, b) => a.serialNo - b.serialNo);
    const completed = todays.filter((a) => a.status === 'completed');
    const waiting = todays.filter((a) => a.status === 'waiting');
    const telehealthCount = todays.filter((a) => a.visitType === 'telehealth').length;

    const lastCompletedSerial = completed.reduce((mx, a) => Math.max(mx, a.serialNo), 0);
    const runningSerial =
      inConsultation.length > 0
        ? inConsultation[0].serialNo
        : lastCompletedSerial;
    const lastSerial = todays.reduce((mx, a) => Math.max(mx, a.serialNo), 0);

    return {
      chamber,
      label: CHAMBER_META[chamber].label,
      address: CHAMBER_META[chamber].address,
      runningSerial,
      lastSerial,
      waitingCount: waiting.length,
      completedCount: completed.length,
      telehealthCount,
      dateStr: todayStr,
    };
  });
}

export function buildTelehealthMeetLink(
  method: 'whatsapp' | 'google_meet' | 'zoom' | undefined,
  patientPhone: string,
  patientName: string,
  serialNo: number
): string {
  const digits = (patientPhone || '').replace(/[^0-9]/g, '');
  const waPhone = digits.startsWith('880')
    ? digits
    : digits.startsWith('0')
    ? `88${digits}`
    : digits
    ? `880${digits}`
    : '';
  if (method === 'google_meet') {
    return 'https://meet.google.com/new';
  }
  if (method === 'zoom') {
    return 'https://zoom.us/start/videomeeting';
  }
  const text = encodeURIComponent(
    `আসসালামু আলাইকুম ${patientName}, আপনার অনলাইন ভিডিও কনসালটেশন (সিরিয়াল #${serialNo}) এখন শুরু হচ্ছে। অনুগ্রহ করে প্রস্তুত থাকুন।`
  );
  return waPhone ? `https://wa.me/${waPhone}?text=${text}` : `https://wa.me/?text=${text}`;
}
