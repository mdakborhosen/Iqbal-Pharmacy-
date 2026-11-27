export interface DrugSafetyAlert {
  id: string;
  severity: 'danger' | 'warning' | 'info';
  category: 'interaction' | 'duplicate_generic' | 'pediatric' | 'pregnancy' | 'controlled' | 'allergy' | 'dosage';
  titleBn: string;
  messageBn: string;
  involvedDrugs: string[];
}

export type ControlledScheduleCategory =
  | 'Antibiotic'
  | 'Narcotic/Sedative'
  | 'Schedule/Psychotropic'
  | 'Steroid';

interface SafetyCheckItem {
  medicineId?: string;
  brandName: string;
  genericName: string;
  strength?: string;
  dosageForm?: string;
  therapeuticClass?: string;
}

function norm(s?: string): string {
  return (s || '').trim().toLowerCase();
}

interface InteractionRule {
  id: string;
  severity: 'danger' | 'warning';
  groupA: RegExp;
  groupB: RegExp;
  titleBn: string;
  messageBn: string;
}

const INTERACTION_RULES: InteractionRule[] = [
  {
    id: 'qt_prolongation_macro_domp',
    severity: 'danger',
    groupA: /\b(azithromycin|erythromycin|clarithromycin|ciprofloxacin|levofloxacin|moxifloxacin)\b/i,
    groupB: /\b(domperidone|ondansetron|fluconazole)\b/i,
    titleBn: 'গুরুতর হার্ট-রিদম (QT) ঝুঁকি',
    messageBn: 'ম্যাক্রোলাইড/ফ্লুরোকুইনোলন ও Domperidone/Ondansetron একসাথে হৃদস্পন্দনের (QT) জটিলতা বাড়াতে পারে। সতর্কতা অবলম্বন করুন।',
  },
  {
    id: 'dual_nsaid_bleed',
    severity: 'danger',
    groupA: /\b(ketorolac|diclofenac|naproxen|ibuprofen|aceclofenac|indomethacin|etoricoxib|piroxicam)\b/i,
    groupB: /\b(aspirin|clopidogrel|warfarin|rivaroxaban|prednisolone|dexamethasone|methylprednisolone)\b/i,
    titleBn: 'পাকস্থলীতে রক্তক্ষরণ (GI Bleed) ঝুঁকি',
    messageBn: 'NSAID ব্যথানাশকের সাথে অ্যান্টি-প্লাটিলেট/স্টেরয়েড একসাথে দিলে গ্যাস্ট্রিক আলসার ও রক্তক্ষরণের ঝুঁকি অনেক বাড়ে।',
  },
  {
    id: 'metronidazole_warfarin',
    severity: 'danger',
    groupA: /\b(metronidazole|fluconazole|ciprofloxacin)\b/i,
    groupB: /\b(warfarin|rivaroxaban)\b/i,
    titleBn: 'রক্ত পাতলা করার ওষুধের সাথে মিথস্ক্রিয়া',
    messageBn: 'রক্ত জমাট বাঁধা প্রতিরোধক (Anticoagulant) ওষুধের কার্যকারিতা হঠাৎ বেড়ে রক্তক্ষরণ হতে পারে।',
  },
  {
    id: 'fluoroquinolone_antacid',
    severity: 'warning',
    groupA: /\b(ciprofloxacin|levofloxacin|moxifloxacin|doxycycline|tetracycline|azithromycin)\b/i,
    groupB: /\b(calcium|iron|ferrum|zinc|magaldrate|aluminium|antacid|sucralfate)\b/i,
    titleBn: 'অ্যান্টিবায়োটিক শোষণ হ্রাস (Chelation)',
    messageBn: 'ক্যালসিয়াম/আয়রন/জিংক/অ্যান্টাসিডের সাথে এই অ্যান্টিবায়োটিক কমপক্ষে ২ ঘণ্টার ব্যবধানে সেবন করা উচিত।',
  },
  {
    id: 'nitrate_sildenafil',
    severity: 'danger',
    groupA: /\b(sildenafil|tadalafil|vardenafil)\b/i,
    groupB: /\b(nitroglycerin|isosorbide|glyceryl trinitrate)\b/i,
    titleBn: 'মারাত্মক রক্তচাপ পতন (Severe Hypotension)',
    messageBn: 'নাইট্রেট জাতীয় হার্টের ওষুধের সাথে Sildenafil/Tadalafil একসাথে দেওয়া বিপজ্জনক।',
  },
  {
    id: 'ace_arb_potassium',
    severity: 'warning',
    groupA: /\b(losartan|valsartan|telmisartan|olmesartan|ramipril|enalapril)\b/i,
    groupB: /\b(spironolactone|potassium|amiloride)\b/i,
    titleBn: 'উচ্চ পটাশিয়াম (Hyperkalemia) সতর্কতা',
    messageBn: 'ARB/ACE ইনহিবিটরের সাথে পটাশিয়াম-স্পেয়ারিং ডাইইউরেটিক রক্তে পটাশিয়াম বাড়াতে পারে।',
  },
];

export function classifyControlledDrug(
  genericName?: string,
  therapeuticClass?: string,
  brandName?: string
): ControlledScheduleCategory | null {
  const combined = `${genericName || ''} ${therapeuticClass || ''} ${brandName || ''}`.toLowerCase();
  if (!combined.trim()) return null;

  if (
    /\b(clonazepam|diazepam|bromazepam|alprazolam|lorazepam|midazolam|zolpidem|eszopiclone|tramadol|morphine|pethidine|codeine|phenobarbital|amitriptyline|sertraline|escitalopram|risperidone)\b/i.test(
      combined
    ) ||
    /\b(benzodiazepine|sedative|hypnotic|anxiolytic|opioid|narcotic|psychotropic|antidepressant)\b/i.test(
      combined
    )
  ) {
    return /\b(tramadol|morphine|pethidine|codeine|clonazepam|diazepam|alprazolam|midazolam|zolpidem)\b/i.test(combined)
      ? 'Narcotic/Sedative'
      : 'Schedule/Psychotropic';
  }

  if (
    /\b(azithromycin|amoxicillin|clavulanate|cefixime|ceftriaxone|cefuroxime|cefpodoxime|cephalexin|ciprofloxacin|levofloxacin|moxifloxacin|metronidazole|doxycycline|linezolid|meropenem|flucloxacillin|clindamycin|erythromycin|clarithromycin)\b/i.test(
      combined
    ) ||
    /\b(antibiotic|cephalosporin|macrolide|fluoroquinolone|penicillin|carbapenem)\b/i.test(combined)
  ) {
    return 'Antibiotic';
  }

  if (
    /\b(prednisolone|dexamethasone|methylprednisolone|hydrocortisone|betamethasone|deflazacort)\b/i.test(combined)
  ) {
    return 'Steroid';
  }

  return null;
}

export interface PediatricDosageGuidance {
  drugKey: string;
  labelBn: string;
  recommendedDailyMgPerKg: string;
  calculatedDailyRangeBn: string;
  maxSingleDoseNoteBn: string;
}

const PEDIATRIC_WEIGHT_GUIDE: Array<{
  pattern: RegExp;
  labelBn: string;
  minMgPerKg: number;
  maxMgPerKg: number;
  maxDailyMg: number;
  frequencyBn: string;
}> = [
  {
    pattern: /\b(paracetamol|acetaminophen|napa|ace)\b/i,
    labelBn: 'Paracetamol (প্যারাসিটামল)',
    minMgPerKg: 10,
    maxMgPerKg: 15,
    maxDailyMg: 4000,
    frequencyBn: 'প্রতি ৪-৬ ঘণ্টায় (সর্বোচ্চ ৪ বার)',
  },
  {
    pattern: /\b(amoxicillin|moxacil|fimoxyl)\b/i,
    labelBn: 'Amoxicillin',
    minMgPerKg: 25,
    maxMgPerKg: 50,
    maxDailyMg: 3000,
    frequencyBn: 'প্রতি ৮ ঘণ্টায় বিভক্ত ডোজ',
  },
  {
    pattern: /\b(azithromycin|azith|zimax)\b/i,
    labelBn: 'Azithromycin',
    minMgPerKg: 10,
    maxMgPerKg: 10,
    maxDailyMg: 500,
    frequencyBn: 'দৈনিক ১ বার (৩-৫ দিন)',
  },
  {
    pattern: /\b(cefixime|cefim|denvar)\b/i,
    labelBn: 'Cefixime',
    minMgPerKg: 8,
    maxMgPerKg: 8,
    maxDailyMg: 400,
    frequencyBn: 'দৈনিক ১ বা ২ বার',
  },
  {
    pattern: /\b(ibuprofen|flamex)\b/i,
    labelBn: 'Ibuprofen',
    minMgPerKg: 5,
    maxMgPerKg: 10,
    maxDailyMg: 1200,
    frequencyBn: 'প্রতি ৬-৮ ঘণ্টায় (খাবারের পর)',
  },
];

export function calculateWeightBasedDoseGuidance(
  items: SafetyCheckItem[],
  weightKg?: number
): PediatricDosageGuidance[] {
  if (!weightKg || !Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 150) return [];
  const results: PediatricDosageGuidance[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const text = `${item.genericName} ${item.brandName}`;
    for (const rule of PEDIATRIC_WEIGHT_GUIDE) {
      if (rule.pattern.test(text) && !seen.has(rule.labelBn)) {
        seen.add(rule.labelBn);
        const low = Math.min(rule.maxDailyMg, Math.round(weightKg * rule.minMgPerKg));
        const high = Math.min(rule.maxDailyMg, Math.round(weightKg * rule.maxMgPerKg));
        results.push({
          drugKey: item.brandName,
          labelBn: rule.labelBn,
          recommendedDailyMgPerKg:
            rule.minMgPerKg === rule.maxMgPerKg
              ? `${rule.minMgPerKg} mg/kg`
              : `${rule.minMgPerKg}–${rule.maxMgPerKg} mg/kg`,
          calculatedDailyRangeBn: low === high ? `${low} mg` : `${low}–${high} mg`,
          maxSingleDoseNoteBn: `${rule.frequencyBn} (দৈনিক সর্বোচ্চ ${rule.maxDailyMg} mg)`,
        });
      }
    }
  }
  return results;
}

export function checkCartDrugSafety(params: {
  items: SafetyCheckItem[];
  patientAge?: string | number;
  patientSex?: string;
  patientWeightKg?: number;
  patientAllergies?: string[];
  isPregnantOrLactating?: boolean;
}): DrugSafetyAlert[] {
  const { items, patientAge, patientWeightKg, patientAllergies = [], isPregnantOrLactating } = params;
  const activeItems = items.filter(
    (i) => i.brandName && !/^(due|previous due|বকেয়া)/i.test(i.brandName.trim())
  );
  if (activeItems.length === 0) return [];

  const alerts: DrugSafetyAlert[] = [];
  const seenIds = new Set<string>();

  // 1. Duplicate Generic Check
  const byGeneric = new Map<string, string[]>();
  for (const item of activeItems) {
    const gen = norm(item.genericName);
    if (!gen || gen === 'n/a' || gen === 'unknown') continue;
    const list = byGeneric.get(gen) || [];
    list.push(item.brandName);
    byGeneric.set(gen, list);
  }
  for (const [gen, brands] of byGeneric.entries()) {
    if (brands.length > 1) {
      const id = `dup_${gen}`;
      seenIds.add(id);
      alerts.push({
        id,
        severity: 'warning',
        category: 'duplicate_generic',
        titleBn: `একই জেনেরিক (${gen}) একাধিকবার`,
        messageBn: `${brands.join(' ও ')} একই জেনেরিক ওষুধ। ওভারডোজ এড়াতে ডোজ নিশ্চিত করুন।`,
        involvedDrugs: brands,
      });
    }
  }

  // 2. Pairwise Interaction Rules
  for (let i = 0; i < activeItems.length; i++) {
    for (let j = i + 1; j < activeItems.length; j++) {
      const a = activeItems[i];
      const b = activeItems[j];
      const textA = `${a.genericName} ${a.brandName}`;
      const textB = `${b.genericName} ${b.brandName}`;

      for (const rule of INTERACTION_RULES) {
        const matchForward = rule.groupA.test(textA) && rule.groupB.test(textB);
        const matchReverse = rule.groupA.test(textB) && rule.groupB.test(textA);
        if (matchForward || matchReverse) {
          const id = `${rule.id}_${[a.brandName, b.brandName].sort().join('_')}`;
          if (!seenIds.has(id)) {
            seenIds.add(id);
            alerts.push({
              id,
              severity: rule.severity,
              category: 'interaction',
              titleBn: rule.titleBn,
              messageBn: `${a.brandName} + ${b.brandName}: ${rule.messageBn}`,
              involvedDrugs: [a.brandName, b.brandName],
            });
          }
        }
      }
    }
  }

  // 3. Dual NSAID check (same class)
  const nsaidItems = activeItems.filter((it) =>
    /\b(ketorolac|diclofenac|naproxen|ibuprofen|aceclofenac|indomethacin|etoricoxib|piroxicam|mefenamic)\b/i.test(
      `${it.genericName} ${it.brandName}`
    )
  );
  if (nsaidItems.length > 1 && !seenIds.has('dual_nsaid_same')) {
    seenIds.add('dual_nsaid_same');
    alerts.push({
      id: 'dual_nsaid_same',
      severity: 'warning',
      category: 'interaction',
      titleBn: 'একাধিক NSAID ব্যথানাশক একসাথে',
      messageBn: `${nsaidItems.map((n) => n.brandName).join(' ও ')} দুটিই ব্যথানাশক। পেটে জ্বালাপোড়া বা কিডনির ঝুঁকি এড়াতে সতর্ক থাকুন।`,
      involvedDrugs: nsaidItems.map((n) => n.brandName),
    });
  }

  // 4. Pediatric Age (< 12 years) Safety Checks
  const rawAge = String(patientAge ?? '').replace(/[^\d.]/g, '');
  const ageNum = rawAge ? Number(rawAge) : NaN;
  const ageText = String(patientAge ?? '').toLowerCase();
  const isChildByUnit = /month|mas|মাস|দিন|day|infant|child/i.test(ageText);
  if ((!Number.isNaN(ageNum) && ageNum > 0 && ageNum < 12) || isChildByUnit) {
    for (const item of activeItems) {
      const comb = `${item.genericName} ${item.brandName}`;
      if (/\b(ciprofloxacin|levofloxacin|moxifloxacin|doxycycline|tetracycline|aspirin|nimesulide)\b/i.test(comb)) {
        const id = `ped_${item.brandName}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          alerts.push({
            id,
            severity: 'danger',
            category: 'pediatric',
            titleBn: `শিশু রোগীর ডোজ/ওষুধ সতর্কতা (${item.brandName})`,
            messageBn: `${item.brandName} (${item.genericName}) সাধারণত ১২ বছরের কম বয়সী শিশুদের জন্য নিষিদ্ধ বা বিশেষ সতর্কতা প্রয়োজন।`,
            involvedDrugs: [item.brandName],
          });
        }
      } else if (/tablet|capsule/i.test(item.dosageForm || '') && !Number.isNaN(ageNum) && ageNum <= 5) {
        const id = `ped_form_${item.brandName}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          alerts.push({
            id,
            severity: 'info',
            category: 'pediatric',
            titleBn: `শিশু ফর্মুলেশন ও ডোজ যাচাই (${item.brandName})`,
            messageBn: `বয়স ${ageNum} বছর — ট্যাবলেট/ক্যাপসুলের পরিবর্তে সিরাপ/ড্রপ ও ওজন অনুযায়ী ডোজ মিলিয়ে নিন।`,
            involvedDrugs: [item.brandName],
          });
        }
      }
    }
  }

  // 5. Pregnancy / Lactation Safety Flag
  if (isPregnantOrLactating) {
    for (const item of activeItems) {
      const comb = `${item.genericName} ${item.brandName}`;
      if (
        /\b(ketorolac|diclofenac|ibuprofen|naproxen|aceclofenac|atorvastatin|rosuvastatin|losartan|valsartan|telmisartan|ciprofloxacin|doxycycline|tetracycline|misoprostol|isotretinoin|warfarin|fluconazole)\b/i.test(
          comb
        )
      ) {
        const id = `preg_${item.brandName}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          alerts.push({
            id,
            severity: 'danger',
            category: 'pregnancy',
            titleBn: `গর্ভবতী/স্তন্যদানকারী মায়ের জন্য ঝুঁকিপূর্ণ (${item.brandName})`,
            messageBn: `${item.brandName} (${item.genericName}) গর্ভাবস্থায় ভ্রূণের ক্ষতি করতে পারে। চিকিৎসকের অনুমোদন ছাড়া দেবেন না।`,
            involvedDrugs: [item.brandName],
          });
        }
      }
    }
  }

  // 6. Patient Allergy Cross-Check
  if (Array.isArray(patientAllergies) && patientAllergies.length > 0) {
    const cleanAllergies = patientAllergies.map((a) => norm(a)).filter(Boolean);
    for (const item of activeItems) {
      const comb = norm(`${item.genericName} ${item.brandName} ${item.therapeuticClass || ''}`);
      for (const al of cleanAllergies) {
        const penicillinCluster =
          (al.includes('penicillin') || al.includes('পেনিসিলিন') || al.includes('amoxicillin')) &&
          /\b(amoxicillin|ampicillin|flucloxacillin|penicillin|clavulanate|cefuroxime|cefixime|ceftriaxone)\b/i.test(comb);
        const sulfaCluster =
          (al.includes('sulfa') || al.includes('সালফা')) &&
          /\b(sulfamethoxazole|cotrimoxazole|sulfasalazine|furosemide|celecoxib)\b/i.test(comb);
        const nsaidCluster =
          (al.includes('nsaid') || al.includes('painkiller') || al.includes('ব্যথানাশক') || al.includes('aspirin')) &&
          /\b(ketorolac|diclofenac|naproxen|ibuprofen|aceclofenac|aspirin|etoricoxib)\b/i.test(comb);
        if (comb.includes(al) || penicillinCluster || sulfaCluster || nsaidCluster) {
          const id = `allergy_${item.brandName}_${al}`;
          if (!seenIds.has(id)) {
            seenIds.add(id);
            alerts.push({
              id,
              severity: 'danger',
              category: 'allergy',
              titleBn: `রোগীর এলার্জি সতর্কতা (${item.brandName})`,
              messageBn: `রোগীর প্রোফাইলে "${al}" এলার্জি সংরক্ষিত আছে — ${item.brandName} (${item.genericName}) দেওয়ার আগে নিশ্চিত হোন।`,
              involvedDrugs: [item.brandName],
            });
          }
        }
      }
    }
  }

  // 7. Age & Weight Dose Guidance
  if (patientWeightKg && patientWeightKg > 0) {
    const guides = calculateWeightBasedDoseGuidance(activeItems, patientWeightKg);
    if (guides.length > 0 && !seenIds.has('weight_dose_guide')) {
      seenIds.add('weight_dose_guide');
      alerts.push({
        id: 'weight_dose_guide',
        severity: 'info',
        category: 'dosage',
        titleBn: `ওজন অনুযায়ী ডোজ (${patientWeightKg} kg)`,
        messageBn: guides.map((g) => `${g.labelBn}: ${g.calculatedDailyRangeBn} (${g.maxSingleDoseNoteBn})`).join(' · '),
        involvedDrugs: guides.map((g) => g.drugKey),
      });
    }
  }

  // 8. Controlled / Antibiotic advisory tag
  const controlledList = activeItems.filter((it) => classifyControlledDrug(it.genericName, it.therapeuticClass, it.brandName));
  if (controlledList.length > 0 && !seenIds.has('ctrl_info')) {
    seenIds.add('ctrl_info');
    alerts.push({
      id: 'ctrl_info',
      severity: 'info',
      category: 'controlled',
      titleBn: 'অ্যান্টিবায়োটিক / কন্ট্রোল্ড ওষুধ তালিকাভুক্ত',
      messageBn: `${controlledList.map((c) => c.brandName).join(', ')} — সম্পূর্ণ কোর্স ও প্রেসক্রিপশন ছাড়া বিক্রি না করার নির্দেশনা মনে রাখুন।`,
      involvedDrugs: controlledList.map((c) => c.brandName),
    });
  }

  return alerts;
}

