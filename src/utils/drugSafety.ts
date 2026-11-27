export interface DrugSafetyAlert {
  id: string;
  severity: 'danger' | 'warning' | 'info';
  category: 'interaction' | 'duplicate_generic' | 'pediatric' | 'pregnancy' | 'controlled';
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

export function checkCartDrugSafety(params: {
  items: SafetyCheckItem[];
  patientAge?: string | number;
  patientSex?: string;
  isPregnantOrLactating?: boolean;
}): DrugSafetyAlert[] {
  const { items, patientAge, isPregnantOrLactating } = params;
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

  // 6. Controlled / Antibiotic advisory tag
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
